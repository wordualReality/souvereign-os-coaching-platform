import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import bestand  # noqa: E402
import export  # noqa: E402
import regeln  # noqa: E402


class AngabenTest(unittest.TestCase):
    """Freiwillige Angaben: Etappe 2 aus PB-KDB-20270101-03."""

    @classmethod
    def setUpClass(cls):
        cls.ordner = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.ordner.cleanup)
        ziel = Path(cls.ordner.name)
        export.exportiere(ausgabe=ziel / "test", mit_entwuerfen=True)
        export.exportiere(ausgabe=ziel / "echt")
        cls.test, cls.echt = (json.loads((ziel / n / "katalog.json").read_text("utf-8")) for n in ("test", "echt"))
        cls.alle = {p["id"]: p for p in json.loads((ziel / "test/protokolle.v1_1.json").read_text("utf-8"))["protokolle"]}
        cls.katalog = json.loads((BASIS / "quelle/katalog.json").read_text("utf-8"))

    def eintrag(self, pid="laufen-locker", **angaben):
        p = copy.deepcopy(self.alle[pid])
        p["angaben"].update(angaben)
        return p

    def meldung(self, text, p):
        self.assertTrue(any(text in f for f in regeln.angaben_fehler(self.katalog, p)), regeln.angaben_fehler(self.katalog, p))

    def test_alte_eintraege_ohne_angaben_bleiben_gueltig(self):
        ohne = [p for p in self.alle.values() if "angaben" not in p]
        self.assertGreater(len(ohne), 50)
        for p in ohne:
            self.assertEqual(regeln.angaben_fehler(self.katalog, p), [])

    def test_jeder_bereich_hat_einen_gefuellten_eintrag(self):
        mit = [p for p in self.alle.values() if "angaben" in p]
        self.assertEqual({p["area"] for p in mit}, set(export.stufen.BEREICHE))
        for p in mit:
            self.assertEqual(regeln.angaben_fehler(self.katalog, p), [])

    def test_gegenbelege_sind_markiert(self):
        for p in self.alle.values():
            for a in p["aussagen"]:
                self.assertEqual(a["text"].startswith("Gegenbeleg"), a.get("gegenbeleg", False), a["text"])

    def test_verweise_muessen_stimmen(self):
        self.meldung("unbekannte Subdomain", self.eintrag(subdomains=["BODY_X1"]))
        self.meldung("gehört nicht zur Area", self.eintrag(subdomains=["FIN_F2"]))
        self.meldung("unbekanntes Modul", self.eintrag(zusammenhang=[{"auf": "modul:GIBT_ES_NICHT", "art": "hilft", "warum": "x"}]))
        self.meldung("mit sich selbst", self.eintrag(zusammenhang=[{"auf": "protokoll:laufen-locker", "art": "hilft", "warum": "x"}]))

    def test_abstand_hat_quelle_und_fundstelle_oder_keine_von_beiden(self):
        x = {"lage": "nach", "zu": "essen", "minuten": 60, "quelle_id": None, "fundstelle": None}
        self.assertEqual(regeln.angaben_fehler(self.katalog, self.eintrag(zeitpunkt={"abstand": [x]})), [])
        self.meldung("Quelle und Fundstelle zusammen", self.eintrag(zeitpunkt={"abstand": [{**x, "quelle_id": "lee-2014"}]}))
        self.meldung("steht nicht im Protokoll", self.eintrag(zeitpunkt={"abstand": [{**x, "quelle_id": "fehlt-1", "fundstelle": "x"}]}))

    def test_punkte_nur_mit_heilkunde_und_echtem_schritt(self):
        punkt = {"kennung": "PC6", "lage": "Erfundene Lage.", "schritt": 1}
        self.meldung("heilkunde_bezug", self.eintrag(punkte=[punkt]))
        self.assertEqual(regeln.angaben_fehler(self.katalog, self.eintrag("qigong-kurz", punkte=[punkt])), [])
        self.meldung("gibt es nicht", self.eintrag("qigong-kurz", punkte=[{**punkt, "schritt": 9}]))

    def test_strittiges_wird_nicht_freigegeben(self):
        p = self.eintrag(strittig="Erfundene Streitfrage.")
        self.assertEqual(regeln.angaben_fehler(self.katalog, p), [])
        p["status"] = "geprueft"
        self.meldung("Strittig", p)

    def test_pruefdatum_rechnet_monate_auch_am_monatsende(self):
        p = self.eintrag(pruefen_nach_monaten=1)
        self.assertIsNone(regeln.pruefen_bis(p))
        p.update(status="geprueft", geprueft_am="2027-01-31")
        self.assertEqual(regeln.pruefen_bis(p), "2027-02-28")
        p["angaben"]["pruefen_nach_monaten"] = 12
        self.assertEqual(regeln.pruefen_bis(p), "2028-01-31")
        del p["angaben"]["pruefen_nach_monaten"]
        self.assertIsNone(regeln.pruefen_bis(p))

    def test_subdomains_erst_nach_bestaetigung_im_echten_export(self):
        self.assertEqual(len(self.test["subdomains"]), 34)
        self.assertNotIn("subdomains", self.echt)
        k = copy.deepcopy(self.katalog)
        k["subdomains"][0].update(status="bestaetigt", eltern=k["subdomains"][1]["key"])
        sichtbar = bestand.katalog_fuer_export(k)["subdomains"]
        self.assertEqual([(s["key"], s["eltern"]) for s in sichtbar], [("BODY_A01", None)])

    def test_subdomains_ohne_kreis_und_ohne_doppelte(self):
        def fehler(**werte):
            k = copy.deepcopy(self.katalog)
            k["subdomains"][0].update(werte)
            return " ".join(bestand._subdomain_fehler(k))
        self.assertEqual(fehler(), "")
        self.assertIn("im Kreis", fehler(eltern="BODY_A01"))
        self.assertIn("anderen Area", fehler(eltern="FIN_F1"))
        self.assertIn("unbekannte Subdomain", fehler(eltern="BODY_X"))
        self.assertIn("doppelt", fehler(key="BODY_A02"))


if __name__ == "__main__":
    unittest.main()
