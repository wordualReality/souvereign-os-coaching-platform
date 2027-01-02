import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import export  # noqa: E402
import stufen  # noqa: E402

FAELLE = json.loads((BASIS.parent / "leser/stufen-faelle.json").read_text("utf-8"))
LEER = {"traegt": [], "laufend": [], "geschafft": [], "abgelehnt": [], "gesperrt": []}


class StufenTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.alle = export.alles_mit_stufe(BASIS / "quelle", export.Bestand(BASIS / "quelle"))
        cls.quelle = stufen.lies(BASIS / "quelle/stufen.json")

    def fehler(self, aendern):
        d = copy.deepcopy(self.quelle)
        aendern(d)
        return "\n".join(stufen.pruefe_stufen(d, self.alle))

    def eintrag(self, d, auf):
        return next(e for e in d["eintraege"] if e["auf"] == auf)

    def test_gemeinsame_faelle(self):
        for f in FAELLE["naechster"]:
            with self.subTest(f["name"]):
                r = stufen.naechster(FAELLE["daten"], f["lage"])
                self.assertEqual(((r["vorschlag"] or {}).get("auf"), r["grund"]), (f["auf"], f["grund"]))
        for f in FAELLE["empfohlen"]:
            with self.subTest(f["auf"]):
                self.assertEqual(stufen.empfohlen_wenn(FAELLE["daten"], f["auf"], f["lage"]), f["ergebnis"])

    def test_alles_in_der_quelle_hat_eine_stufe_und_jeder_verweis_gibt_es(self):
        self.assertEqual(self.fehler(lambda d: None), "")
        self.assertEqual({e["auf"] for e in self.quelle["eintraege"]}, set(self.alle))
        self.assertEqual({b["area"] for b in self.quelle["bereiche"]}, set(stufen.BEREICHE))
        self.assertTrue(all(g["auf"] in self.alle for b in self.quelle["bereiche"] for g in b["grundpfeiler"]))

    def test_weg_methode_und_freigegebenes_protokoll_brauchen_eine_stufe(self):
        for auf in ("weg:gehen-wenig-zeit", "methode:handstand/wand-zuerst", "protokoll:fokusblock"):
            with self.subTest(auf):
                self.assertIn(f"{auf} braucht eine Stufe", self.fehler(lambda d: d["eintraege"].remove(self.eintrag(d, auf))))

    def test_kreis_wird_abgelehnt(self):
        def kreis(d):
            self.eintrag(d, "protokoll:handstand-aussteigen")["baut_auf"] = [{"auf": "protokoll:handstand-aufschwingen", "art": "hilft"}]
        self.assertIn("Kreis in baut_auf", self.fehler(kreis))

    def test_vierter_grundpfeiler_wird_abgelehnt(self):
        def vier(d):
            b = next(b for b in d["bereiche"] if b["area"] == "BODY")
            b["grundpfeiler"].append({**b["grundpfeiler"][0], "auf": "protokoll:glas-wasser"})
        self.assertIn("grundpfeiler", self.fehler(vier))

    def test_grundpfeiler_ist_grundlage_und_machbar(self):
        def g(d):
            return d["bereiche"][0]["grundpfeiler"][0]
        self.assertIn("Stufe einstieg", self.fehler(lambda d: g(d).update(auf="protokoll:handstand-schere")))
        self.assertIn("mehr Tage", self.fehler(lambda d: g(d)["massstab"].update(tage=15)))

    def test_freigabe_gilt_nur_fuer_den_gelesenen_inhalt(self):
        def frei(d, **mehr):
            b = d["bereiche"][0]
            b.update(status="geprueft", geprueft_von="Testperson", geprueft_am="2027-01-02", summe=stufen.inhalt(b), **mehr)
            return b
        self.assertEqual(self.fehler(frei), "")
        self.assertIn("nach der Freigabe geändert", self.fehler(lambda d: frei(d)["grundpfeiler"].pop()))
        self.assertIn("Nur ein Mensch", self.fehler(lambda d: frei(d).update(geprueft_von="Claude")))

    def test_ohne_freigabe_kein_vorschlag(self):
        d = stufen.export_datei(self.quelle, self.alle)
        self.assertEqual([e["auf"] for e in d["eintraege"]], ["protokoll:fokusblock"])
        self.assertEqual(d["bereiche"], [])
        for s in stufen.STUFEN:
            r = stufen.naechster(d, {**LEER, "bereiche": [{"area": a, "stand": s, "phase": "wachsen"} for a in stufen.BEREICHE]})
            self.assertIsNone(r["vorschlag"])
            self.assertIn("noch nichts Freigegebenes", r["grund"])

    def test_drei_testpersonen_mit_den_entwuerfen(self):
        d = stufen.export_datei(self.quelle, self.alle, True)

        def frage(stand, phase, **mehr):
            return stufen.naechster(d, {**LEER, "bereiche": [{"area": "MIND", "stand": stand, "phase": phase}], **mehr})["vorschlag"]
        pfeiler = [g["auf"] for b in d["bereiche"] if b["area"] == "MIND" for g in b["grundpfeiler"]]
        self.assertEqual(frage("einstieg", "ordnen")["auf"], "protokoll:pause-ohne-handy")
        self.assertEqual(frage("einstieg", "wachsen", traegt=pfeiler)["stufe"], "mittel")
        self.assertIsNone(frage("einstieg", "stabilisieren", traegt=pfeiler))

    def test_heilkunde_nie_auch_wenn_alles_offen_steht(self):
        d = stufen.export_datei(self.quelle, self.alle, True)
        for s in stufen.STUFEN:
            v, abgelehnt = True, []
            while v:
                v = stufen.naechster(d, {**LEER, "bereiche": [{"area": "BODY", "stand": s, "phase": "wachsen"}], "abgelehnt": abgelehnt})["vorschlag"]
                if v:
                    self.assertFalse(self.alle[v["auf"]]["heilkunde_bezug"], v["auf"])
                    abgelehnt.append(v["auf"])

    def test_uebersicht_nennt_luecken(self):
        z = {(x["area"], x["stufe"]): x["wege"] for x in stufen.uebersicht(self.quelle, self.alle)}
        self.assertEqual(len(z), 27)
        self.assertEqual(z["RHYTHM", "fortgeschritten"], [])
        self.assertTrue(z["FINANCE", "einstieg"])

    def test_ohne_datei_bleibt_alles_wie_vorher(self):
        self.assertEqual(stufen.pruefe_stufen(None, self.alle), [])
        with tempfile.TemporaryDirectory() as ordner:
            export.exportiere(ausgabe=Path(ordner) / "a")
            for datei in ("protokolle.v1_1.json", "wege.json", "skills.json", "anliegen.json"):
                self.assertNotIn(b'"baut_auf"', (Path(ordner) / "a" / datei).read_bytes())


if __name__ == "__main__":
    unittest.main()
