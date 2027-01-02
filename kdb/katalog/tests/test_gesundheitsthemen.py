import sys
import unittest
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import anliegen  # noqa: E402
import export  # noqa: E402
import tagesplan  # noqa: E402

# Querbezüge laut CEO-Projekt vom 01.01.2027, je Thema über alle Wege zusammen.
QUER = {"schmerzen-unterer-ruecken": {"RHYTHM", "WORK", "MIND", "HOME"}, "yang-mangel": {"RHYTHM", "MIND", "HOME"}, "parasitenreinigung": {"ADMIN", "HOME"}}


class GesundheitsthemenTest(unittest.TestCase):
    """Rücken, Nieren-Yang-Mangel und Parasitenreinigung: gefunden, mit Querbezügen, und nichts geht ohne Freigabe hinaus."""

    def setUp(self):
        self.bestand = export.Bestand(BASIS / "quelle")
        self.protokolle = anliegen.protokolle_von(self.bestand)
        self.daten = anliegen.lies(BASIS / "quelle/anliegen.json")
        self.themen = {a["id"]: a for a in self.daten["anliegen"] if a["id"] in QUER}

    def test_anfrage_in_eigenen_worten(self):
        offen = anliegen.export_datei(self.daten, self.protokolle, True)
        for text, treffer in (("Nieren-Yang-Mangel", ["yang-mangel"]), ("Ich will mein Nieren Yang stärken", ["yang-mangel"]), ("Yin-Mangel", ["yin-mangel"]),
                              ("Ich möchte eine Parasitenreinigung machen", ["parasitenreinigung"]), ("Habe ich Würmer im Stuhl?", ["parasitenreinigung"]), ("Parasitenkur", ["parasitenreinigung"])):
            with self.subTest(text):
                self.assertEqual(anliegen.suche(offen, text)["treffer"], treffer)
        self.assertEqual(anliegen.suche(offen, "Ich bin ein Bücherwurm")["treffer"], [])

    def test_export_der_wege_zeigt_die_querbezuege(self):
        d = tagesplan.datei({"version": "1.0.0", "anliegen": list(self.themen.values())}, self.protokolle, self.bestand.katalog)
        self.assertEqual({w["anliegen"] for w in d["wege"]}, set(QUER))
        for w in d["wege"]:
            with self.subTest(w["id"]):
                mit = {b["area"] for b in w["bereiche"] if b["aenderungen"]}
                self.assertLessEqual(QUER[w["anliegen"]], mit)
                self.assertTrue(all(b["antwort"] != "ungeprueft" for b in w["bereiche"]))

    def test_essensplan_bei_yang_und_parasiten(self):
        for i in ("yang-mangel", "parasitenreinigung"):
            self.assertTrue(any(c["was"] == "mahlzeit" for w in self.themen[i]["wege"] for c in w["auswirkungen"]))

    def test_parasiten_ehrliche_einordnung_steht_vorn(self):
        a = self.themen["parasitenreinigung"]
        self.assertIn("nicht belegt", a["kurz"].split(".")[0])
        self.assertEqual(a["wege"][0]["id"], "erst-abklaeren")
        self.assertIn("Blut im Stuhl", a["abklaeren"])

    def test_ohne_freigabe_geht_nichts_hinaus(self):
        r = anliegen.export_datei(self.daten, self.protokolle)
        for i, a in self.themen.items():
            if a["status"] == "entwurf":
                self.assertNotIn(i, [x["id"] for x in r["anliegen"]])
                self.assertTrue(a["heilkunde_bezug"])


if __name__ == "__main__":
    unittest.main()
