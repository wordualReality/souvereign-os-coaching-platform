import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import export  # noqa: E402
import regeln  # noqa: E402
import skills  # noqa: E402


class VorbereitungTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ordner = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.ordner.cleanup)
        ziel = Path(cls.ordner.name)
        export.exportiere(ausgabe=ziel / "test", mit_entwuerfen=True)
        export.exportiere(ausgabe=ziel / "echt")
        cls.alle = {p["id"]: p for p in cls.lade(ziel / "test/protokolle.v1_1.json")["protokolle"]}

    @staticmethod
    def lade(pfad):
        return json.loads(pfad.read_text("utf-8"))

    def test_laufen_liefert_vorbereitung_mit_dauer_und_vorlauf(self):
        p = self.alle["laufen-locker"]
        self.assertEqual((p["vorbereitung"]["vorlauf"], p["vorbereitung"]["dauer_min"]), ("vorabend", 2))
        self.assertIn("Schuhe", p["vorbereitung"]["schritte"][0])
        self.assertIn("kochen", p["danach_schwer"])

    def test_jeder_bereich_hat_eine_vorbereitung(self):
        self.assertEqual({p["area"] for p in self.alle.values() if "vorbereitung" in p}, set(export.stufen.BEREICHE))

    def test_tage_gibt_es_genau_bei_tage_vorher(self):
        p = copy.deepcopy(self.alle["vorkochen"])
        self.assertEqual(regeln.vorbereitung_fehler(p), [])
        p["vorbereitung"]["tage"] = None
        self.assertTrue(regeln.vorbereitung_fehler(p))
        p["vorbereitung"].update(vorlauf="vorabend", tage=2)
        self.assertTrue(regeln.vorbereitung_fehler(p))

    def test_was_vorlauf_braucht_ist_im_moment_nicht_nutzbar(self):
        p = {**self.alle["laufen-locker"], "einsatz": {"akut_tauglich": True}}
        self.assertIn("akut_tauglich", "".join(regeln.vorbereitung_fehler(p)))
        p["vorbereitung"] = {**p["vorbereitung"], "vorlauf": "gleicher_tag"}
        self.assertEqual(regeln.vorbereitung_fehler(p), [])

    def test_methoden_zeigen_quelle_staerke_und_grenze(self):
        s = next(s for s in self.lade(Path(self.ordner.name) / "test/skills.json")["skills"] if s["id"] == "gewohnheit")
        m = {m["id"]: m for m in s["methoden"]}
        self.assertEqual(list(m), ["wenn-dann", "andocken", "umgebung-gestalten", "hindernisse-vorausdenken"])
        self.assertTrue(any(b["text"].startswith("Nur online wirkt es weniger") and "0,14" in b["fundstelle"] for b in m["hindernisse-vorausdenken"]["belege"]))
        self.assertTrue(any("642 Tests" in b["text"] for b in m["wenn-dann"]["belege"]))

    def test_im_echten_export_steht_nichts_davon(self):
        echt = Path(self.ordner.name) / "echt"
        for name in ("protokolle.v1_1.json", "protokolle.json", "wege.json", "skills.json"):
            self.assertNotIn("vorbereitung", (echt / name).read_text("utf-8"))
        self.assertEqual(self.lade(echt / "skills.json")["skills"], [])
        self.assertNotIn("vorbereitung", (Path(self.ordner.name) / "test/protokolle.json").read_text("utf-8"))


if __name__ == "__main__":
    unittest.main()
