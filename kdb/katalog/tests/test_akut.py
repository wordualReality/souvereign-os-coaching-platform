"""Akut-Protokolle (KDB-C08): Kennungen für Arcava und SOV, die sich nicht still ändern dürfen."""
import json
import unittest
from pathlib import Path

ENTWUERFE = Path(__file__).resolve().parents[1] / "quelle/entwuerfe"
KENNUNGEN = ("akut-zu-viel", "akut-abends-wach", "akut-streit-pause")


class AkutTest(unittest.TestCase):
    def lade(self, pid):
        datei = ENTWUERFE / f"{pid}.json"
        if not datei.exists():
            self.skipTest(f"{pid} ist kein Entwurf mehr")
        return json.loads(datei.read_text(encoding="utf-8"))["protokolle"][0]

    def test_sofort_nutzbar_und_ohne_luftanhalten(self):
        for pid in KENNUNGEN:
            with self.subTest(pid):
                p = self.lade(pid)
                self.assertTrue(p["einsatz"]["akut_tauglich"])
                self.assertFalse(p.get("vorbereitung"))
                self.assertNotRegex(" ".join(p["schritte"]).lower(), r"anhalten|halte die luft|schnell atmen")

    def test_nennt_einen_weg_zu_hilfe(self):
        self.assertIn("112", self.lade("akut-zu-viel")["hinweis"])
        self.assertIn("Arztpraxis", self.lade("akut-abends-wach")["hinweis"])
        self.assertIn("110", self.lade("akut-streit-pause")["gegenanzeige"])

    def test_sov_sperrt_sie_nicht_versehentlich(self):
        # SOV sperrt jeden Text mit den Buchstaben sucht, auch in untersucht.
        for pid in KENNUNGEN:
            p = self.lade(pid)
            self.assertNotIn("sucht", " ".join(p[f] or "" for f in ("hinweis", "gegenanzeige", "voraussetzung")).lower())


if __name__ == "__main__":
    unittest.main()
