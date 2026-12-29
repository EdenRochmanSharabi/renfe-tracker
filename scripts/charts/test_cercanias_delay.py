"""Check of cercanias_delay.py and of its use in common.py. Usage: python3 scripts/charts/test_cercanias_delay.py"""
import datetime as dt, json, sys, tempfile, unittest, zipfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from cercanias_delay import MAD, Delays, pick
from common import cercanias, span
OLD, NEW = "cercanias-2026-12-29-aaaaaaaaaaaa.zip", "cercanias-2027-01-05-bbbbbbbbbbbb.zip"
HEADER = "trip_id,arrival_time,departure_time,stop_id,stop_sequence   "
def epoch(text): return int(dt.datetime.fromisoformat(text).replace(tzinfo=MAD).timestamp())
def row(delay=None, trip=None, arrival=None, stop=None):
    return ["23561", "C1", 4040000, -370000, 1, "OTHER", delay, trip, arrival and epoch(arrival), stop, None, None]
class CercaniasDelay(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(); self.addCleanup(temp.cleanup); self.root = Path(temp.name)
        self.folder = self.root / "timetables"; self.folder.mkdir()
    def timetable(self, name, *stops):
        with zipfile.ZipFile(self.folder / name, "w") as z:
            z.writestr("stop_times.txt", "\n".join([HEADER] + [f"{t},{at},{at},{stop},001   " for t, at, stop in stops]))
    def delay(self, day, row):
        delays = Delays(self.folder); delays.add(day, row)
        return delays.seconds()[0]
    def test_published_delay_wins(self):
        self.timetable(OLD, ("T", "10:00:00", "S"))
        self.assertEqual(self.delay("2026-12-29", row(60, "T", "2026-12-29T10:05", "S")), 60)
    def test_published_delay_is_unwrapped_at_midnight(self):
        self.assertEqual(self.delay("2026-12-17", row(88980)[:7]), 2580)
    def test_computed_at_the_stop_of_the_arrival(self):
        self.timetable(OLD, ("T", "09:50:00", "OTHER"), ("T", "10:00:00", "S"))
        self.assertEqual(self.delay("2026-12-29", row(None, "T", "2026-12-29T10:05", "S")), 300)
    def test_unknown_trip_stop_or_arrival_stays_null(self):
        self.timetable(OLD, ("T", "10:00:00", "S"))
        for r in (row(None, "U", "2026-12-29T10:05", "S"), row(None, "T", "2026-12-29T10:05", "R"), row(None, "T"), row()[:7]):
            self.assertIsNone(self.delay("2026-12-29", r))
    def test_planned_after_24h(self):
        self.timetable(OLD, ("T", "24:30:00", "S"))
        self.assertEqual(self.delay("2026-12-29", row(None, "T", "2026-12-30T00:32", "S")), 120)
    def test_capture_just_after_midnight(self):
        self.timetable(OLD, ("LATE", "23:58:00", "S"), ("EARLY", "00:10:00", "S"))
        self.assertEqual(self.delay("2026-12-29", row(None, "LATE", "2026-12-30T00:04", "S")), 360)
        self.assertEqual(self.delay("2026-12-29", row(None, "EARLY", "2026-12-29T23:59", "S")), -660)
    def test_daylight_saving(self):
        self.timetable(OLD, ("DAY", "10:00:00", "S"), ("NIGHT", "25:30:00", "S"))
        self.assertEqual(self.delay("2027-03-28", row(None, "DAY", "2027-03-28T10:01", "S")), 60)
        self.assertEqual(self.delay("2027-03-28", row(None, "NIGHT", "2027-03-28T01:31", "S")), 60)
    def test_circular_line_uses_the_nearest_pass(self):
        self.timetable(OLD, ("T", "10:00:00", "S"), ("T", "11:00:00", "S"))
        for arrival in ("2026-12-29T10:02", "2026-12-29T11:02"):
            self.assertEqual(self.delay("2026-12-29", row(None, "T", arrival, "S")), 120)
    def test_choice_of_version(self):
        names = [NEW, OLD, "long-distance-2026-12-29-cccccccccccc.zip"]
        for day, name in (("2026-12-20", OLD), ("2026-12-29", OLD), ("2027-01-04", OLD), ("2027-01-05", NEW), ("2027-02-01", NEW)):
            self.assertEqual(pick(names, day), name)
        self.timetable(OLD, ("T", "10:00:00", "S")); self.timetable(NEW, ("T", "10:03:00", "S"))
        self.assertEqual(self.delay("2027-01-06", row(None, "T", "2027-01-06T10:05", "S")), 120)
    def test_no_timetable_or_a_broken_one(self):
        r = row(None, "T", "2026-12-29T10:05", "S")
        self.assertIsNone(self.delay("2026-12-29", r))
        (self.folder / OLD).write_text("not a zip")
        self.assertIsNone(self.delay("2026-12-29", r))
    def test_common_counts_only_captures_with_a_delay_and_names_the_source(self):
        self.timetable(OLD, ("T", "10:00:00", "S"))
        captures = {"2026-12-17/10-00": [row(60)[:7]], "2026-12-29/08-00": [row()[:7]], "2026-12-29/09-05": [row(), row(None, "T", "2026-12-29T10:05", "S")]}
        for name, rows in captures.items():
            f = self.root / "cercanias" / f"{name}.json"; f.parent.mkdir(parents=True, exist_ok=True); f.write_text(json.dumps({"v": rows}))
        Z = cercanias(self.root)
        self.assertEqual((Z["delay"].tolist(), Z["cap"].tolist(), Z["ncap"], Z["days"]), ([60, 300], [0, 2], 2, ["2026-12-17", "2026-12-29"]))
        self.assertIn("delays from 2026-12-29 are computed", Z["source"])
        self.assertEqual(span(Z["days"]), "2026-12-17 to 2026-12-29 (2 of 13 days have data)")
        self.assertEqual(span(["2026-12-17", "2026-12-18"]), "2026-12-17 to 2026-12-18")
if __name__ == "__main__":
    unittest.main()
