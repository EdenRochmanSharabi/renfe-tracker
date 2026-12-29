"""Checks of ingest.py (exit codes, new fields, --verify), and of archive-timetable.sh and report-issue.sh against a fake gh.
usage: test_ingest.py"""
import json, os, subprocess, sys, tempfile, unittest, zipfile
from pathlib import Path
import duckdb
from federate import attach
from ingest import checksums

HERE = Path(__file__).resolve().parent
DAY = "2026-12-30"
CAPTURED = 1798606800
ARRIVAL = CAPTURED + 300
TITLE = "database build failed"
FAKE_GH = """#!/usr/bin/env bash
if [ "$2" = list ]; then cat "$FAKE_DIR/issues.json"; exit 0; fi
printf '%s\\n' "$@" > "$FAKE_DIR/call"
cat > "$FAKE_DIR/body"
"""
FAKE_RELEASE = """#!/usr/bin/env bash
case "$2" in
  view) [ -d "$RELEASE_DIR" ] && ls "$RELEASE_DIR" ;;
  create) mkdir "$RELEASE_DIR" ;;
  upload) cp "$4" "$RELEASE_DIR/" ;;
esac
"""
TIMETABLE = ["stop_times.txt", "trips.txt"]
VEHICLE = ["23553", "C1", 3747990, -593995, 0, "50703", None, "3062M23553C1", ARRIVAL, "50704", "6", CAPTURED]
TRAIN = ["00001", 4040000, -369000, 5, "60000", "", "", CAPTURED, "", 0, "4"]
ALERT = ["A1", None, None, 3, "text", ["10T1", "10T2", "10T1"]]
RECENT = ["AVISO_1", CAPTURED, None, "late", ["10T2", "10T1"], ["50703"]]
ROAD = ["S1", "R1", "2026-12-30T05:40:00.000+01:00", "2026-12-30T05:30:00.000+01:00", None, "VehicleObstruction", "obstruction", "brokenDownVehicle", None, "N-400", None,
        [[3999445, -360549, 37.3], [3999373, -360750, None]]]
ADDED = {"cercanias_position": ["trip_id", "arrival_ts", "arrival_stop_id", "platform", "pos_ts"], "ld_position": ["feed_p"], "cap_cercanias": ["n_alerts"]}
ADDED_TABLES = ["alert_route", "cercanias_alert_stop", "cercanias_alert_route", "cercanias_alert_recent", "cercanias_alert_version", "cercanias_alert_seen", "cercanias_alert"]

class TempDirTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name).resolve()

class IngestTest(TempDirTest):
    def ingest(self, *args):
        return subprocess.run([sys.executable, HERE / "ingest.py", self.dir / "data", *args], capture_output=True, text=True)

    def test_no_day_fails_and_names_the_data_dir(self):
        (self.dir / "data").mkdir()
        for flags in ([], ["--verify", self.dir / "pub"]):
            with self.subTest(flags=flags):
                r = self.ingest(self.dir / "out", *flags)
                self.assertNotEqual(r.returncode, 0)
                self.assertIn(f"no recorded day to build in {self.dir / 'data'}", r.stderr)

    def test_one_day_builds_and_verifies(self):
        capture = self.dir / "data" / "alerts" / DAY / "05.json"
        capture.parent.mkdir(parents=True)
        capture.write_text(json.dumps({"ts": str(CAPTURED),"a": [], "c": ["trip"], "cl": []}))
        for args in ([self.dir / "pub"], [self.dir / "rebuilt", "--verify", self.dir / "pub"]):
            r = self.ingest(*args)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertTrue((args[0] / f"{DAY}.duckdb").exists())
        self.assertIn(f"{DAY} verify:", r.stdout)

    def record(self, vehicle, train, alert):
        """One capture of each source whose rows grew; the second train is outside the bounds, so it is quarantined."""
        out_of_bounds = ["00002", 9000000, *train[2:]]
        for path, capture in {"cercanias": {"f": str(CAPTURED), "v": [vehicle]}, "alerts": {"ts": str(CAPTURED), "a": [alert], "c": [], "cl": []},
                              "extra": {"f": "", "np": None, "tr": [train, out_of_bounds], "v": [["v1", 0, "60000"]]}}.items():
            self.write(path, "05" if path == "alerts" else "05-00", capture)

    def write(self, source, time, capture):
        file = self.dir / "data" / source / DAY / f"{time}.json"
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(json.dumps(capture))

    def publish_old_layout(self):
        """The partition of the recorded day as it was before ADDED and ADDED_TABLES existed, with another wording in its catalog."""
        self.assertEqual(self.ingest(self.dir / "pub").returncode, 0)
        with duckdb.connect(self.dir / "pub" / f"{DAY}.duckdb") as con:
            for view in ("v_ld_position", "v_cercanias_position", "v_cercanias_capture"): con.execute(f"DROP VIEW {view}")
            for table in ADDED_TABLES:
                con.execute(f"DROP VIEW IF EXISTS v_{table}")
                con.execute(f"DROP TABLE {table}")
                for catalog in ("meta_column", "meta_table"): con.execute(f"DELETE FROM {catalog} WHERE table_name = ?", [table])
            for table, columns in ADDED.items():
                con.execute(f"CREATE OR REPLACE TABLE {table} AS SELECT * EXCLUDE ({', '.join(columns)}) FROM {table}")
                con.execute("DELETE FROM meta_column WHERE table_name = ? AND column_name IN (SELECT unnest(?))", [table, columns])
            con.execute("UPDATE meta_column SET description = 'old wording' WHERE table_name = 'regional_pb' AND column_name = 'feed'")
            con.execute("""UPDATE rejected SET raw = replace(raw, ',"feed_p":null', '')""")
            con.execute("DELETE FROM checksum")
            con.executemany("INSERT INTO checksum VALUES (?, ?, ?)", [(t, n, h) for t, (n, h) in checksums(con).items()])

    def test_the_new_fields_are_stored(self):
        self.record(VEHICLE, TRAIN, ALERT)
        self.assertEqual(self.ingest(self.dir / "out").returncode, 0)
        partition = self.dir / "out" / f"{DAY}.duckdb"
        with duckdb.connect(partition, read_only=True) as con:
            self.assertEqual(con.execute("SELECT trip_id, epoch(arrival_ts), arrival_stop_id, platform, epoch(pos_ts) FROM v_cercanias_position").fetchall(),
                             [tuple(VEHICLE[7:])])
            self.assertEqual(con.execute("SELECT feed_p FROM v_ld_position").fetchall(), [("4",)])
            self.assertEqual(con.execute("SELECT alert_id, n_entities, route_id FROM v_alert_route ORDER BY 3").fetchall(), [("A1", 3, "10T1"), ("A1", 3, "10T2")])
        codd = subprocess.run([sys.executable, HERE / "test_codd.py", partition], capture_output=True, text=True)
        self.assertEqual(codd.returncode, 0, codd.stdout)

    def test_each_version_of_a_cercanias_alert_is_stored_once(self):
        self.record(VEHICLE, TRAIN, ALERT)
        changed = [*RECENT[:3], "later", *RECENT[4:]]
        reordered = [*RECENT[:4], RECENT[4][::-1], RECENT[5]]
        for time, alerts in {"05-05": {"al": ["AVISO_1", "AVISO_2", "AVISO_2"], "an": [RECENT]}, "05-10": {"al": ["AVISO_1"], "an": [reordered]},
                             "05-15": {"al": ["AVISO_1"], "an": [changed]}, "05-20": {"al": [], "an": []}}.items():
            self.write("cercanias", time, {"f": str(CAPTURED), "v": [VEHICLE], **alerts})
        self.assertEqual(self.ingest(self.dir / "out").returncode, 0)
        partition = self.dir / "out" / f"{DAY}.duckdb"
        with duckdb.connect(partition, read_only=True) as con:
            for sql, expected in (("SELECT n_alerts FROM v_cercanias_capture ORDER BY ts", [(None,), (3,), (1,), (1,), (0,)]),
                                  ("SELECT alert_id, count(*) FROM v_cercanias_alert_seen GROUP BY 1 ORDER BY 1", [("AVISO_1", 3), ("AVISO_2", 1)]),
                                  ("SELECT alert_id, epoch(start_ts), end_ts, text FROM v_cercanias_alert_recent ORDER BY ts", [("AVISO_1", CAPTURED, None, t) for t in ("late", "late", "later")]),
                                  ("SELECT text FROM cercanias_alert_version ORDER BY 1", [("late",), ("later",)]),
                                  ("SELECT route_id, count(*) FROM v_cercanias_alert_route GROUP BY 1 ORDER BY 1", [("10T1", 3), ("10T2", 3)]),
                                  ("SELECT DISTINCT stop_id FROM v_cercanias_alert_stop", [("50703",)]),
                                  ("SELECT count(*) FROM rejected WHERE table_name <> 'ld_position'", [(0,)])):
                with self.subTest(sql=sql): self.assertEqual(con.execute(sql).fetchall(), expected)
        codd = subprocess.run([sys.executable, HERE / "test_codd.py", partition], capture_output=True, text=True)
        self.assertEqual(codd.returncode, 0, codd.stdout)

    def test_each_version_of_a_road_incident_is_stored_once(self):
        closed = [*ROAD[:4], "2026-12-30T07:00:00.000+01:00", *ROAD[5:]]
        for time, captured in {"05-00": {"kp": {}}, "05-15": {"dgt": []}, "05-30": {"dgt": [ROAD]}, "05-45": {"dgt": [ROAD]}, "06-00": {"dgt": [closed]}}.items():
            self.write("env", time, captured)
        self.assertEqual(self.ingest(self.dir / "out").returncode, 0)
        with duckdb.connect(self.dir / "out" / f"{DAY}.duckdb", read_only=True) as con:
            for sql, expected in (("SELECT n_road_incidents FROM v_env_capture ORDER BY ts", [(None,), (0,), (1,), (1,), (1,)]),
                                  ("SELECT DISTINCT situation_id, record_id, strftime(start_ts, '%H:%M'), strftime(end_ts, '%H:%M'), severity, road FROM v_road_incident ORDER BY 4 NULLS FIRST",
                                   [("S1", "R1", "04:30", None, None, "N-400"), ("S1", "R1", "04:30", "06:00", None, "N-400")]),
                                  ("SELECT count(*) FROM road_incident_version", [(2,)]),
                                  ("SELECT DISTINCT seq, lat::DOUBLE, lon::DOUBLE, km FROM v_road_incident_point ORDER BY 1", [(1, 39.99445, -3.60549, 37.3), (2, 39.99373, -3.6075, None)]),
                                  ("SELECT count(*) FROM rejected", [(0,)])):
                with self.subTest(sql=sql): self.assertEqual(con.execute(sql).fetchall(), expected)

    def test_regional_alerts_are_feeds_of_regional_pb(self):
        self.write("regional", "05-00", {"mb_al": "AQ==", "et_al": "Ag==", "fgc_al": "Aw=="})
        self.assertEqual(self.ingest(self.dir / "out").returncode, 0)
        with duckdb.connect(self.dir / "out" / f"{DAY}.duckdb", read_only=True) as con:
            self.assertEqual(con.execute("SELECT feed, gz FROM v_regional_pb ORDER BY gz").fetchall(), [("mb_al", b"\x01"), ("et_al", b"\x02"), ("fgc_al", b"\x03")])

    def test_raw_data_no_loader_reads_warns_and_fails_verify(self):
        for i, (capture, key, what) in enumerate((({"f": "", "v": [VEHICLE], "zz": 1}, "zz", "unknown key"),
                                                  ({"f": "", "v": [VEHICLE, [*VEHICLE, 1]]}, "v", "rows of 13 fields, 12 known"))):
            with self.subTest(key=key):
                self.write("cercanias", "05-00", capture)
                build = self.ingest(self.dir / f"pub{i}")
                self.assertEqual(build.returncode, 0, build.stderr)
                self.assertIn(f"::warning:: {DAY} cercanias.{key}: {what}", build.stderr)
                verify = self.ingest(self.dir / f"again{i}", "--verify", self.dir / f"pub{i}")
                self.assertEqual(verify.returncode, 1)
                self.assertIn(f"MISMATCH {DAY} cercanias.{key}: {what}", verify.stderr)

    def test_an_old_partition_verifies_until_the_day_holds_a_value_it_lacks(self):
        old = VEHICLE[:7], TRAIN[:10], ALERT[:5]
        self.record(*old)
        self.publish_old_layout()
        r = self.ingest(self.dir / "same", "--verify", self.dir / "pub")
        self.assertEqual(r.returncode, 0, r.stderr)
        for i, (row, missing) in enumerate(((VEHICLE, "cercanias_position.arrival_ts"), (TRAIN, "ld_position.feed_p"), (ALERT, "alert_route.route_id"))):
            with self.subTest(missing=missing):
                self.record(*(row if i == n else o for n, o in enumerate(old)))
                r = self.ingest(self.dir / f"more{i}", "--verify", self.dir / "pub")
                self.assertEqual(r.returncode, 1)
                self.assertIn(f"MISMATCH {DAY} {missing}:", r.stderr)

    def test_a_changed_value_of_an_old_partition_is_a_mismatch(self):
        self.record(VEHICLE[:7], TRAIN[:10], ALERT[:5])
        self.publish_old_layout()
        self.record([*VEHICLE[:6], 60], TRAIN[:10], ALERT[:5])
        r = self.ingest(self.dir / "changed", "--verify", self.dir / "pub")
        self.assertEqual(r.returncode, 1)
        self.assertIn(f"MISMATCH {DAY} cercanias_position: rebuilt", r.stderr)

    def test_old_and_new_partitions_are_one_view(self):
        self.record(VEHICLE, TRAIN, ALERT)
        self.assertEqual(self.ingest(self.dir / "new").returncode, 0)
        self.publish_old_layout()
        (self.dir / "pub" / f"{DAY}.duckdb").rename(self.dir / "old.duckdb")
        with duckdb.connect(self.dir / "old.duckdb") as con: con.execute("CREATE VIEW v_ld_position AS SELECT ts, delay_min FROM ld_position")
        with duckdb.connect() as con:
            attach(con, [str(self.dir / "old.duckdb"), str(self.dir / "new" / f"{DAY}.duckdb")])
            self.assertEqual(con.execute("SELECT feed_p FROM v_ld_position ORDER BY 1 NULLS LAST").fetchall(), [("4",), (None,)])
            self.assertEqual(con.execute("SELECT count(*) FROM v_alert_route").fetchone(), (2,))

class ArchiveTimetableTest(TempDirTest):
    def archive(self, *members):
        """Runs the script on a zip of `members` against a fake release kept in a folder."""
        with zipfile.ZipFile(self.dir / "feed.zip", "w") as z:
            for m in members: z.writestr(zipfile.ZipInfo(m, date_time=(2026, 1, 1 + len(self.uploads()), 0, 0, 0)), "row")
        gh = self.dir / "gh"
        gh.write_text(FAKE_RELEASE)
        gh.chmod(0o755)
        env = {"PATH": f"{self.dir}{os.pathsep}{os.environ['PATH']}", "RELEASE_DIR": str(self.dir / "release"), "GITHUB_REPOSITORY": "owner/repo"}
        return subprocess.run(["bash", HERE / "archive-timetable.sh", "cercanias", (self.dir / "feed.zip").as_uri()], env=env, text=True, capture_output=True)

    def uploads(self):
        return sorted(p.name for p in (self.dir / "release").glob("*"))

    def test_each_content_is_uploaded_once(self):
        for members, expected in ((TIMETABLE, 1), (TIMETABLE, 1), ([*TIMETABLE, "stops.txt"], 2)):
            r = self.archive(*members)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(len(self.uploads()), expected, r.stdout)
        self.assertRegex(self.uploads()[0], r"^cercanias-\d{4}-\d{2}-\d{2}-[0-9a-f]{12}\.zip$")

    def test_a_zip_without_stop_times_is_refused(self):
        r = self.archive("trips.txt")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("stop_times.txt is missing", r.stderr)
        self.assertEqual(self.uploads(), [])

class ReportIssueTest(TempDirTest):
    def report(self, *open_titles):
        """The arguments and the body of the gh call that writes."""
        gh = self.dir / "gh"
        gh.write_text(FAKE_GH)
        gh.chmod(0o755)
        issues = [{"number": n, "title": t} for n, t in enumerate(open_titles, start=1)]
        (self.dir / "issues.json").write_text(json.dumps(issues))
        env = {"PATH": f"{self.dir}{os.pathsep}{os.environ['PATH']}", "FAKE_DIR": str(self.dir), "GITHUB_REPOSITORY": "owner/repo",
               "GITHUB_SERVER_URL": "https://github.invalid", "GITHUB_RUN_ID": "7"}
        subprocess.run(["bash", HERE.parent / "report-issue.sh", TITLE], input="what broke", env=env, text=True, check=True, capture_output=True)
        return (self.dir / "call").read_text().splitlines(), (self.dir / "body").read_text()

    def test_creates_when_no_issue_is_open(self):
        call, body = self.report()
        self.assertEqual(call[:2], ["issue", "create"])
        self.assertIn(TITLE, call)
        self.assertIn("what broke", body)
        self.assertIn("/owner/repo/actions/runs/7", body)

    def test_comments_on_the_issue_with_the_same_title(self):
        call, body = self.report("another problem", TITLE)
        self.assertEqual(call[:3], ["issue", "comment", "2"])
        self.assertIn("what broke", body)

    def test_a_similar_title_creates(self):
        call, _ = self.report(f"{TITLE} {DAY}", TITLE.upper())
        self.assertEqual(call[:2], ["issue", "create"])

if __name__ == "__main__":
    unittest.main()
