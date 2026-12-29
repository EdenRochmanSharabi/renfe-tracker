"""Checks of the filled-field check of validate_data.py. usage: test_validate_data.py"""
import json, tempfile, unittest
from pathlib import Path
from validate_data import check

DAY = "2026-12-30"
ROWS = 10
OLD_VEHICLE = ["23553", "C1", 3747990, -593995, 0, "50703", None]
VEHICLE = [*OLD_VEHICLE, "3062M23553C1", 1798559700, "50704", None, 1798559565]
TRAIN = ["02152", 4040000, -369000, 7, "60000", "71801", "29/12/2026 16:00:00", 1798559565, "112", 11]

def but(row, position, value):
    return [*row[:position], value, *row[position + 1:]]

class FilledTest(unittest.TestCase):
    def problems(self, kind, key, rows):
        """The filled-field problems of a day with one capture of `kind` that holds `rows`."""
        with tempfile.TemporaryDirectory() as root:
            capture = Path(root) / kind / DAY / "12-00.json"
            capture.parent.mkdir(parents=True)
            capture.write_text(json.dumps({key: rows}))
            return [p for p in check(root, DAY) if " filled in " in p]

    def test_filled_rows_pass(self):
        self.assertEqual(self.problems("cercanias", "v", [VEHICLE] * ROWS), [])
        self.assertEqual(self.problems("extra", "tr", [TRAIN] * ROWS), [])

    def test_a_dropped_field_is_reported(self):
        for kind, key, row, position, empty, field in (
                ("cercanias", "v", VEHICLE, 8, None, "expected arrival"), ("extra", "tr", TRAIN, 3, 0, "delay"),
                ("extra", "tr", TRAIN, 4, "", "previous station"), ("extra", "tr", TRAIN, 5, "", "next station")):
            with self.subTest(field=field):
                found = self.problems(kind, key, [but(row, position, empty)] * ROWS)
                self.assertEqual(len(found), 1, found)
                self.assertIn(f"{kind}/{DAY}: {field} filled in 0 of {ROWS} rows", found[0])

    def test_a_few_empty_values_pass(self):
        self.assertEqual(self.problems("cercanias", "v", [but(VEHICLE, 8, None)] + [VEHICLE] * (ROWS - 1)), [])

    def test_rows_of_the_older_format_do_not_count(self):
        self.assertEqual(self.problems("cercanias", "v", [OLD_VEHICLE] * ROWS), [])
        self.assertEqual(self.problems("cercanias", "v", [OLD_VEHICLE] * ROWS + [VEHICLE]), [])

if __name__ == "__main__":
    unittest.main()
