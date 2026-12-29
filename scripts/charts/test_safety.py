"""Check of the ERAIL chart of safety.py. Usage: python3 scripts/charts/test_safety.py"""
import csv, sys, tempfile, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
import style
from safety import safety2
COLUMNS = ["date", "ERAIL Occurrence", "Location name", "Total fatalities", "Investigation Status"]
URDA = ("2026-10-28", "ES-3", "Urda (Toledo)", "69", "Open")
ANGROIS = ("2013-07-24", "ES-2566", "Near Santiago de Compostela station (La Coruña)", "80", "Closed")
SMALL = [("2008-01-01", "ES-4", "Somewhere", "1", "Closed"), ("2008-01-02", "ES-5", "Somewhere", "0", "Closed"), ("2008-01-03", "ES-6", "Somewhere", "0", "Closed")]
class Erail(unittest.TestCase):
    def chart(self, *rows):
        temp = tempfile.TemporaryDirectory(); self.addCleanup(temp.cleanup); self.addCleanup(plt.close, "all")
        static = Path(temp.name) / "static"; static.mkdir()
        with (static / "erail_es.csv").open("w", newline="", encoding="utf-8") as f: csv.writer(f).writerows([COLUMNS, *rows])
        style.apply("light"); fig = safety2(Path(temp.name)); labels = [t.get_text() for t in fig.axes[0].texts]
        return style.strip(fig), labels
    def test_title_follows_the_data(self):
        self.assertEqual(self.chart(ANGROIS, URDA)[0]["title"], "Urda 2026 is the second deadliest rail accident investigated in Spain since 2013, after Angrois 2013")
        self.assertEqual(self.chart(*SMALL, URDA)[0]["title"], "Urda 2026 is the deadliest rail accident investigated in Spain since 2008")
    def test_counts_and_labels(self):
        texts, labels = self.chart(*SMALL, ANGROIS, URDA, ("2016-09-09", "ES-7", "O Porriño (Pontevedra)", "4", "Closed"))
        self.assertEqual(texts["sub"], "The 3 investigations with 2 or more deaths, of 6 in ERAIL for Spain, 2008-2026; left out: 1 with one death, 2 with none")
        self.assertEqual(labels, ["Angrois 2013: 80", "Urda 2026: 69"])
        self.assertIn("(3 investigations for 2008, 1 for 2026)", texts["foot"])
        self.assertIn("provisional: Urda 2026.", texts["foot"])
    def test_rows_without_date_or_deaths_are_counted_apart(self):
        texts, labels = self.chart(*SMALL, URDA, ("", "ES-8", "Nowhere", "90", "Closed"), ("2010-01-01", "ES-9", "Nowhere", "", "Closed"))
        self.assertTrue(texts["sub"].endswith("of 6 in ERAIL for Spain, 2008-2026; left out: 1 with one death, 2 with none, 2 without a date or a death count"))
        self.assertEqual(labels, ["Urda 2026: 69"])
if __name__ == "__main__":
    unittest.main()
