import sys
import unittest
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import anliegen  # noqa: E402
import export  # noqa: E402
import tagesplan  # noqa: E402

ID = "schmerzen-unterer-ruecken"


class UntererRueckenTest(unittest.TestCase):
    """Prüffall aus PB-KDB-20270101-03: Die Anfrage findet das Anliegen, und nichts davon geht ohne Freigabe hinaus."""

    def setUp(self):
        self.bestand = export.Bestand(BASIS / "quelle")
        self.protokolle = anliegen.protokolle_von(self.bestand)
        self.daten = anliegen.lies(BASIS / "quelle/anliegen.json")
        self.a = next(a for a in self.daten["anliegen"] if a["id"] == ID)

    def test_anfrage_in_eigenen_worten(self):
        offen = anliegen.export_datei(self.daten, self.protokolle, True)
        for text in ("Ich habe Schmerzen im unteren Rücken", "Mein Rücken tut weh", "Rückenschmerzen seit drei Tagen", "Mir tut das Kreuz weh, Kreuzschmerzen", "Hexenschuss"):
            with self.subTest(text):
                self.assertEqual(anliegen.suche(offen, text)["treffer"], [ID])
        for text in ("Ich will zurück in meinen Beruf", "Kreuzfahrt planen"):
            with self.subTest(text):
                self.assertNotIn(ID, anliegen.suche(offen, text)["treffer"])

    def test_warnzeichen_stehen_im_eintrag_und_an_jedem_protokoll(self):
        for text in [self.a["abklaeren"]] + [self.protokolle[p]["gegenanzeige"] for p in anliegen.genannte_protokolle(self.a)]:
            for wort in ("Genitalbereich", "Blase", "Bein", "Fieber", "Unfall"):
                self.assertIn(wort, text)

    def test_wenig_zeit_ohne_geraete_und_mehr_zeit_mit_matte(self):
        d = tagesplan.datei({"version": "1.0.0", "anliegen": [self.a]}, self.protokolle, self.bestand.katalog)
        w = {x["id"]: x for x in d["wege"]}
        kurz, lang = w["gehen-wenig-zeit"], w["kraeftigen-matte"]
        self.assertEqual([m["id"] for m in kurz["mittel"] if m["pflicht"]], [])
        self.assertEqual([m["id"] for m in lang["mittel"] if m["pflicht"]], ["matte", "platz-am-boden"])
        self.assertLess(kurz["minuten_pro_woche"], lang["minuten_pro_woche"])
        self.assertTrue(all(b["antwort"] != "ungeprueft" for x in w.values() for b in x["bereiche"]))

    def test_ohne_freigabe_nur_titel_und_stichworte(self):
        if self.a["status"] != "entwurf":
            self.skipTest("gilt nur, solange der Eintrag ein Entwurf ist")
        r = anliegen.export_datei(self.daten, self.protokolle)
        self.assertNotIn(ID, [a["id"] for a in r["anliegen"]])
        self.assertEqual(next(u for u in r["ungeprueft"] if u["id"] == ID)["grund"], "noch nicht freigegeben")
        self.assertEqual(anliegen.suche(r, "Schmerzen im unteren Rücken")["gesperrt"], [ID])


if __name__ == "__main__":
    unittest.main()
