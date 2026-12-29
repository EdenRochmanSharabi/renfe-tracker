"""Checks of ingest.py's exit codes and of report-issue.sh against a fake gh. usage: test_ingest.py"""
import json, os, subprocess, sys, tempfile, unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
DAY = "2026-01-02"
TITLE = "database build failed"
FAKE_GH = """#!/usr/bin/env bash
if [ "$2" = list ]; then cat "$FAKE_DIR/issues.json"; exit 0; fi
printf '%s\\n' "$@" > "$FAKE_DIR/call"
cat > "$FAKE_DIR/body"
"""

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
        capture.write_text(json.dumps({"ts": "1767330000", "a": [], "c": ["trip"], "cl": []}))
        for args in ([self.dir / "pub"], [self.dir / "rebuilt", "--verify", self.dir / "pub"]):
            r = self.ingest(*args)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertTrue((args[0] / f"{DAY}.duckdb").exists())
        self.assertIn(f"{DAY} verify:", r.stdout)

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
