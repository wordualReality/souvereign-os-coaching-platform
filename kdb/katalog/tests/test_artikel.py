import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import anliegen as anl  # noqa: E402
import artikel as W  # noqa: E402
import auskunft  # noqa: E402
import export  # noqa: E402
import programme  # noqa: E402
from bestand import Bestand, lade  # noqa: E402


class ArtikelTest(unittest.TestCase):
    """Wissensartikel je Modul: KDB-C06."""

    @classmethod
    def setUpClass(cls):
        ordner = tempfile.TemporaryDirectory()
        cls.addClassCleanup(ordner.cleanup)
        export.exportiere(ausgabe=Path(ordner.name) / "test", mit_entwuerfen=True)
        export.exportiere(ausgabe=Path(ordner.name) / "echt")
        cls.test, _ = auskunft.lade_ausgabe(Path(ordner.name) / "test")
        cls.echt, _ = auskunft.lade_ausgabe(Path(ordner.name) / "echt")
        bestand = Bestand(BASIS / "quelle")
        cls.katalog = bestand.katalog
        cls.ziele = W.ziele_von(anl.protokolle_von(bestand), anl.lies(BASIS / "quelle/anliegen.json"), programme.lies(BASIS / "quelle/programme.json"))
        cls.quelle = W.lies(BASIS / "quelle/artikel.json")

    def fehler(self, aendere, aid="schritte-am-tag"):
        a = copy.deepcopy(next(a for a in self.quelle["artikel"] if a["id"] == aid))
        aendere(a)
        return " ".join(W.pruefe_artikel(self.katalog, {**self.quelle, "artikel": [a]}, self.ziele))

    def test_jeder_verweis_stimmt(self):
        for a in self.quelle["artikel"]:
            for x in a["ausprobieren"]:
                self.assertIn(x["auf"], self.ziele, a["id"])

    def test_quelle_hat_dieselbe_form_wie_am_protokoll(self):
        defs = [lade(BASIS / "schema" / f"{n}.schema.json")["$defs"]["quelle"] for n in ("artikel.v1", "protokolle.v1_1")]
        self.assertEqual(*defs)

    def test_regeln(self):
        self.assertEqual(self.fehler(lambda a: None), "")
        self.assertIn("keine gültige Quelle", self.fehler(lambda a: a["abschnitte"][0]["aussagen"][0].update(quelle_id="fehlt")))
        self.assertIn("wird nirgends genannt", self.fehler(lambda a: a["abschnitte"].pop()))
        self.assertIn("Fundstelle hat mehr als zwei", self.fehler(lambda a: a["abschnitte"][0]["aussagen"][0].update(fundstelle="Eins. Zwei. Drei.")))
        self.assertIn("darf nicht leer sein", self.fehler(lambda a: a.update(offen=" ")))
        self.assertIn("Kein Ersatz für ärztlichen Rat", self.fehler(lambda a: a.update(hinweis=None)))
        self.assertIn("gehört nicht zur Area", self.fehler(lambda a: a.update(area="MIND")))
        self.assertIn("nur der Export", self.fehler(lambda a: a.update(lesedauer_min=2)))
        self.assertIn("ist doppelt", self.fehler(lambda a: a["ausprobieren"].append(a["ausprobieren"][0])))
        frei = {"status": "geprueft", "geprueft_von": "Testperson", "geprueft_am": "2027-01-02"}
        self.assertIn("fachfreigabe_von", self.fehler(lambda a: a.update(frei)))
        self.assertIn("gibt es nicht", self.fehler(lambda a: (a.update(frei), a["ausprobieren"][0].update(auf="protokoll:fehlt"))))
        self.assertIn("Claim-Kennung", self.fehler(lambda a: a.update(modul=next(m["key"] for m in self.katalog["module"] if m["domain"] == "NUTRITION_METABOLISM"))))

    def test_entwuerfe_gehen_nur_mit_namen_hinaus(self):
        self.assertEqual(self.echt["artikel"]["artikel"], [])
        self.assertEqual({frozenset(u) for u in self.echt["artikel"]["ungeprueft"]}, {frozenset(("id", "titel", "stichworte", "area", "grund"))})

    def test_auskunft_nennt_artikel_zum_lesen(self):
        r = auskunft.auskunft(self.test, "Wie viele Schritte am Tag?", {"gesperrt": {}})
        self.assertEqual([x["auf"] for x in r["lesen"]], ["artikel:schritte-am-tag"])
        ohne = {k: w for k, w in self.test.items() if k != "artikel"}
        self.assertEqual(auskunft.auskunft(ohne, "Wie viele Schritte am Tag?", {"gesperrt": {}})["lesen"], [])
        self.assertEqual(auskunft.auskunft(self.test, "Ich möchte sterben, ich kann nicht einschlafen", {"gesperrt": {}})["lesen"], [])

    def test_gemeinsame_faelle(self):
        f = json.loads((BASIS.parent / "leser/artikel-faelle.json").read_text("utf-8"))
        for fall in f["faelle"]:
            with self.subTest(fall["name"]):
                self.assertEqual(W.artikel_zu(f["artikel"], fall["auf"], fall["modul"]), fall["ergebnis"])


if __name__ == "__main__":
    unittest.main()
