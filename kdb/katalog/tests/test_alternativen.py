import copy
import json
import sys
import unittest
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import alternativen as alt  # noqa: E402
import export  # noqa: E402
import regeln  # noqa: E402
from bestand import hebe_an  # noqa: E402

FAELLE = json.loads((BASIS.parent / "leser/alternativen-faelle.json").read_text("utf-8"))


def erfunden(p):
    r = {"id": p["id"], "dauer_min": p.get("min", 1), "status": p.get("status", "geprueft"), "heilkunde_bezug": p.get("heilkunde", False)}
    if "bed" in p:
        r["einsatz"] = {"beduerfnis": p["bed"], "bereitschaft_min": p["energie"], "wirkung": p["wirkung"], "akut_tauglich": p.get("akut", True), "nur_im_weg": p.get("nur_im_weg", False)}
    return r


class AlternativenTest(unittest.TestCase):
    def setUp(self):
        self.bestand = export.Bestand(BASIS / "quelle")
        self.alle = [hebe_an(p) for p in self.bestand.auswahl(True)]
        self.nach_id = {p["id"]: p for p in self.alle}

    def test_gemeinsame_faelle(self):
        protokolle = [erfunden(p) for p in FAELLE["protokolle"]]
        for f in FAELLE["faelle"]:
            with self.subTest(f["name"]):
                anfrage = {k: v for k, v in f.items() if k not in ("name", "ergebnis")}
                self.assertEqual(alt.suche(protokolle, **anfrage), f["ergebnis"])

    def test_ausruhen_mit_wenig_energie_und_anregung_mit_viel(self):
        ruhe = alt.suche(self.alle, "ausruhen", 1, 10)
        self.assertTrue(ruhe)
        for i in ruhe:
            self.assertNotIn("aktivierend", self.nach_id[i]["einsatz"]["wirkung"])
        neu = alt.suche(self.alle, "anregung", 4)
        self.assertIn("aktivierend", self.nach_id[neu[0]]["einsatz"]["wirkung"])
        self.assertNotEqual(ruhe, neu)

    def test_je_beduerfnis_drei_entwuerfe_mit_quelle_und_betreuung(self):
        for b in alt.BEDUERFNISSE:
            with self.subTest(b):
                da = [p for p in self.alle if not p["heilkunde_bezug"] and b in p.get("einsatz", {}).get("beduerfnis", [])]
                self.assertGreaterEqual(len(da), 3)
                self.assertTrue(any(p["einsatz"]["bereitschaft_min"] <= 2 for p in da))
                self.assertTrue(all(p["quellen"] and p["aussagen"] and p["einsatz"]["betreuung"] for p in da))

    def test_gegenanzeige_sperrt_nur_den_betroffenen(self):
        belege = {"ungeprueft": [], "belege": [
            {"protokoll": "pause-ohne-handy", "gegenanzeigen": [{"schluessel": ["schwindel"]}], "sperre": []},
            {"protokoll": "blick-ins-gruene", "gegenanzeigen": [], "sperre": []}]}
        self.assertIn("pause-ohne-handy", alt.suche(self.alle, "ausruhen", 1, 10, alt.sperren_fuer(belege, [])))
        self.assertNotIn("pause-ohne-handy", alt.suche(self.alle, "ausruhen", 1, 10, alt.sperren_fuer(belege, ["schwindel"])))

    def test_ungepruefte_gegenanzeigen_sperren_alles(self):
        entwuerfe = self.bestand.auswahl(True)
        _, _, sperren = export.pruefe_quelle(BASIS / "quelle")
        gesperrt = alt.sperren_fuer(sperren.datei(entwuerfe), [])
        for b in alt.BEDUERFNISSE:
            self.assertEqual(alt.suche(self.alle, b, 5, None, gesperrt), [], b)

    def test_heilkunde_bleibt_gesperrt_auch_im_weg(self):
        self.assertTrue(self.nach_id["atem-ruhig"]["heilkunde_bezug"])
        self.assertNotIn("atem-ruhig", alt.suche(self.alle, "beruhigung", 5, None, (), ["atem-ruhig"], {"atem-ruhig": 9}))

    def fehler(self, pid="jonglieren-ein-ball", **neu):
        p = copy.deepcopy(self.nach_id[pid])
        titel = neu.pop("titel", None)
        p["titel"] = titel or p["titel"]
        p["status"] = neu.pop("status", p["status"])
        p["einsatz"].update(neu)
        return "\n".join(regeln.einsatz_fehler(p))

    def test_regeln_zum_einsatz(self):
        self.assertEqual(self.fehler(), "")
        self.assertIn("mindestens Energie 3", self.fehler(bereitschaft_min=2))
        self.assertEqual(self.fehler(beduerfnis=[], wirkung=[], betreuung=None), "")
        self.assertEqual(self.fehler(beduerfnis=[], wirkung=[], betreuung=None, status="geprueft").count("geprueft braucht"), 3)
        b = self.nach_id["jonglieren-ein-ball"]["einsatz"]["betreuung"]
        self.assertIn("gültige Quelle", self.fehler(betreuung={**b, "quelle_id": "gibt-es-nicht"}))

    def test_schnelles_atmen_nur_im_weg(self):
        for titel in ("Atmen nach Wim Hof", "Schnell und tief atmen", "Die Luft anhalten", "Halte nach dem Ausatmen die Luft an."):
            with self.subTest(titel):
                self.assertIn("nur_im_weg", self.fehler(titel=titel))
                self.assertEqual(self.fehler(titel=titel, nur_im_weg=True), "")
        self.assertEqual(self.fehler(titel="Langsam ausatmen"), "")

    def test_riskantes_atmen_ohne_einsatz_und_in_anderen_worten(self):
        ruhig = copy.deepcopy(self.nach_id["jonglieren-ein-ball"])
        ruhig.pop("einsatz")
        self.assertEqual(regeln.einsatz_fehler(ruhig), [])
        for schritt in ("Atme ein und halte vier Sekunden.", "Halte den Atem vier Takte lang.", "Bleib danach ohne Luft, bis du atmen musst.", "Atempause von 90 Sekunden nach dem Ausatmen.",
                        "Atme vier Sekunden ein. Halte vier Sekunden.", "Einatmen, vier Takte halten, ausatmen.", "Atme tief und schnell.", "Mach dreißig tiefe Atemzüge.", "Atme aus und bleib lange so, ohne zu atmen.",
                        "Halt nach dem Ausatmen 60 Sekunden lang still die Luft an.", "Atme 30 mal tief und kräftig.", "Dreißigmal tief ein- und ausatmen."):
            with self.subTest(schritt):
                self.assertIn("nur_im_weg", "".join(regeln.einsatz_fehler({**ruhig, "schritte": [schritt]})))
        for schritt in ("Atme vier Sekunden ein und sechs Sekunden aus.", "Halte die Luft nicht an.", "Spann den Bauch an, ohne die Luft anzuhalten.", "Mach eine Pause und atme ruhig.",
                        "Halte den Ball locker und atme weiter.", "Geh zügig und atme ruhig.", "Geh an die frische Luft und halte nach Vögeln Ausschau.",
                        "Halte die Hand auf den Bauch und spür den Atem.", "Atme zehnmal ruhig aus.", "Halte die Arme 30 Sekunden oben und atme weiter.", "Nimm ein Tuch. Halte es zehn Sekunden.", "Atme ruhig. Halte die Arme zehn Sekunden oben."):
            with self.subTest(schritt):
                self.assertFalse(regeln.riskantes_atmen({**ruhig, "schritte": [schritt]}))
        self.assertEqual([p["id"] for p in self.alle if regeln.riskantes_atmen(p)], [])

    def test_luftanhalten_hat_keine_eigenen_stichworte(self):
        self.assertIn("schließen sich aus", self.fehler(nur_im_weg=True, stichworte=["langweilig"]))

    def test_alte_eintraege_ohne_einsatz_laden_weiter(self):
        ohne = [p for p in self.alle if "einsatz" not in p]
        self.assertTrue(ohne)
        self.assertEqual(alt.suche(ohne, "ausruhen", 5), [])


if __name__ == "__main__":
    unittest.main()
