import copy
import json
import sys
import unittest
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import anliegen  # noqa: E402
import export  # noqa: E402
import skills  # noqa: E402

TESTFAELLE = {"Handstand": ("handstand", "BODY"), "Ich möchte Geige spielen lernen": ("geige", "MIND"), "jonglieren lernen": ("jonglieren", "MIND"),
              "Journaling": ("journaling", "MIND"), "Mantra": ("mantra", "SPIRIT"), "schwierige Gespräche in der Beziehung": ("schwierige-gespraeche", "RELATIONSHIPS")}


class SkillsTest(unittest.TestCase):
    def setUp(self):
        self.bestand = export.Bestand(BASIS / "quelle")
        self.katalog, self.protokolle = self.bestand.katalog, anliegen.protokolle_von(self.bestand)
        self.daten = skills.lies(BASIS / "quelle/skills.json")
        self.test = skills.export_datei(self.daten, self.protokolle, self.katalog, True)
        self.handstand = next(s for s in self.daten["skills"] if s["id"] == "handstand")

    def fehler(self, aendern, skill="handstand"):
        d = copy.deepcopy(self.daten)
        aendern(next(s for s in d["skills"] if s["id"] == skill))
        return "\n".join(skills.pruefe_skills(self.katalog, d, self.protokolle))

    def frei(self):
        """Handstand mit allen Techniken, erfundene Freigabe nur im Speicher."""
        s = copy.deepcopy(self.handstand)
        s.update(status="geprueft", geprueft_von="Testperson Eins", geprueft_am="2027-01-02", fachfreigabe_von="Testperson Zwei", fachfreigabe_am="2027-01-01")
        p = {k: {**v, "status": "geprueft"} if k.startswith("handstand-") else v for k, v in self.protokolle.items()}
        return s, p

    def test_sechs_testfaelle_liefern_bereich_und_zwei_methoden_mit_quelle(self):
        nach_id = {s["id"]: s for s in self.test["skills"]}
        for anfrage, (sid, area) in TESTFAELLE.items():
            with self.subTest(anfrage):
                self.assertEqual(skills.suche(self.test, anfrage)["treffer"], [sid])
                s = nach_id[sid]
                self.assertEqual(s["area"], area)
                self.assertGreaterEqual(len(s["methoden"]), 2)
                quellen = {q["id"] for q in s["quellen"]}
                self.assertTrue(all(b["quelle"] in quellen for m in s["methoden"] for b in m["belege"]))

    def test_jeder_lebensbereich_hat_einen_skill_mit_zwei_methoden(self):
        self.assertEqual({s["area"] for s in self.daten["skills"] if len(s["methoden"]) >= 2}, set(anliegen.AREAS))

    def test_jede_technik_gibt_es_und_jeder_weg_beantwortet_alle_neun_bereiche(self):
        self.assertEqual({p for s in self.daten["skills"] for m in s["methoden"] for p in skills.genannte_protokolle(m)} - set(self.protokolle), set())
        soll = sum(len(s["stufen"]) * len(m["einheiten_pro_woche"]) for s in self.daten["skills"] for m in s["methoden"])
        self.assertEqual(len(self.test["wege"]), soll)
        for w in self.test["wege"]:
            with self.subTest(w["weg"]["id"]):
                self.assertNotIn("ungeprueft", [b["antwort"] for b in w["weg"]["bereiche"]])

    def test_zwei_methoden_zum_handstand_ergeben_zwei_wege(self):
        a, b = (skills.waehle(self.test, "handstand", m, "neu", 90)["weg"] for m in ("wand-zuerst", "handgelenk-steuern"))
        self.assertNotEqual([p["id"] for p in a["protokolle"]], [p["id"] for p in b["protokolle"]])
        self.assertNotEqual(a["wochen"], b["wochen"])
        for w in (a, b):
            self.assertTrue(w["mittel"] and w["gewohnheiten"] and w["eintraege"])

    def test_techniken_einer_einheit_liegen_nacheinander(self):
        for w in self.test["wege"]:
            ende = {}
            for e in w["weg"]["eintraege"]:
                beginn = int(e["uhrzeit"][:2]) * 60 + int(e["uhrzeit"][3:])
                self.assertEqual(beginn, ende.get(e["tag"], beginn), w["weg"]["id"])
                ende[e["tag"]] = beginn + e["minuten"]

    def test_startniveau_und_zeit_aendern_den_weg_der_test_bleibt_beim_skill(self):
        neu, sicher = (skills.waehle(self.test, "handstand", "wand-zuerst", s)["weg"] for s in ("neu", "sicher"))
        self.assertNotEqual([p["id"] for p in neu["protokolle"]], [p["id"] for p in sicher["protokolle"]])
        self.assertLess(skills.waehle(self.test, "handstand", "wand-zuerst", "neu", 45)["minuten_pro_woche"], skills.waehle(self.test, "handstand", "wand-zuerst", "neu", 90)["minuten_pro_woche"])
        self.assertTrue(all("test" not in m for m in self.handstand["methoden"]))

    def test_regeln(self):
        def setze(**f):
            return lambda s: s.update(f)
        faelle = [(lambda s: s.pop("area"), "Feld fehlt: area"), (setze(area="NIX"), "unbekannte Area"), (setze(modul="VALUES_INTEGRITY_OS"), "gehört nicht zur Area"),
                  (lambda s: s["methoden"][0].update(belege=[]), "darf nicht leer sein"), (lambda s: s["methoden"][0]["belege"][0].pop("quelle"), "Feld fehlt: quelle"),
                  (lambda s: s["methoden"][0]["belege"][0].update(quelle="fehlt"), "unbekannte Quelle"), (lambda s: s["methoden"][0]["belege"][0].update(fundstelle=" "), "darf nicht leer sein"),
                  (lambda s: s["methoden"].pop(), "braucht keine_zweite"), (setze(keine_zweite="Nur eine ist belegt."), "sonst bleibt das Feld leer"),
                  (lambda s: s["methoden"][0].update(von="coach"), "liegen in Arcava"), (lambda s: s["methoden"][0].update(einheiten_pro_woche=[4, 2]), "aufsteigen"),
                  (lambda s: s["methoden"][0]["techniken"][0].update(stufen=["mond"]), "unbekannte Stufe"), (setze(nicht_betroffen=["BODY"]), "ist aber betroffen"),
                  (setze(hinweis=None), "braucht im hinweis"), (setze(status="geprueft", geprueft_von="Claude"), "Nur ein Mensch"), (setze(status="geprueft", geprueft_von="Testperson"), "Fachfreigabe")]
        for aendern, text in faelle:
            with self.subTest(text):
                self.assertIn(text.lower(), self.fehler(aendern).lower())
        self.assertEqual(self.fehler(lambda s: (s["methoden"].pop(), s.update(keine_zweite="Eine zweite Methode ist nicht belegt."))), "")

    def test_ohne_freigabe_geht_nur_der_name_hinaus(self):
        entwuerfe = {s["id"] for s in self.daten["skills"] if s["status"] == "entwurf"}
        r = skills.export_datei(self.daten, self.protokolle, self.katalog)
        self.assertEqual({u["id"] for u in r["ungeprueft"]} & entwuerfe, entwuerfe)
        self.assertFalse(entwuerfe & {s["id"] for s in r["skills"]} | entwuerfe & {w["skill"] for w in r["wege"]})
        self.assertEqual(set(r["ungeprueft"][0]), {"id", "titel", "stichworte", "art", "area", "grund"})

    def test_freigabe_und_offene_technik(self):
        s, p = self.frei()
        d = {**self.daten, "skills": [s]}
        self.assertEqual(skills.pruefe_skills(self.katalog, d, p), [])
        self.assertEqual(len(skills.export_datei(d, p, self.katalog)["skills"][0]["methoden"]), 2)
        p["handstand-schere"]["status"] = "entwurf"
        r = skills.export_datei(d, p, self.katalog)
        self.assertEqual(([m["id"] for m in r["skills"][0]["methoden"]], r["skills"][0]["methoden_offen"]), (["handgelenk-steuern"], ["Erst die Wand, dann frei"]))
        self.assertEqual({w["methode"] for w in r["wege"]}, {"handgelenk-steuern"})
        p["handstand-aufwaermen"]["status"] = "zurueckgezogen"
        self.assertEqual(skills.export_datei(d, p, self.katalog)["ungeprueft"][0]["grund"], "wartet auf seine Protokolle")
        self.assertEqual(skills.pruefe_skills(self.katalog, {**d, "skills": [{**s, "status": "zurueckgezogen"}]}, {}), [])

    def test_entwurf_darf_auf_ein_protokoll_warten_freigegebenes_nicht(self):
        s, p = self.frei()
        del p["handstand-schere"]
        self.assertIn("unbekanntes Protokoll handstand-schere", "\n".join(skills.pruefe_skills(self.katalog, {**self.daten, "skills": [s]}, p)))
        d = {**self.daten, "skills": [self.handstand]}
        self.assertEqual(skills.pruefe_skills(self.katalog, d, p), [])
        self.assertEqual({w["methode"] for w in skills.export_datei(d, p, self.katalog, True)["wege"]}, {"handgelenk-steuern"})

    def test_unbekannter_skill_bleibt_leer(self):
        self.assertEqual(skills.suche(self.test, "Töpfern"), {"treffer": [], "gesperrt": []})

    def test_gleiche_faelle_wie_der_leser(self):
        f = json.loads((BASIS.parent / "leser/skills-faelle.json").read_text(encoding="utf-8"))
        for x in f["suche"]:
            self.assertEqual(skills.suche(f["daten"], x["anfrage"]), {k: x[k] for k in ("treffer", "gesperrt")})
        for x in f["wahl"]:
            r = skills.waehle(f["daten"], "test-stand", x["methode"], x["stufe"], x["minuten"])
            self.assertEqual(r and {"einheiten": r["einheiten_pro_woche"], "passt": r["passt"]}, x["ergebnis"])


if __name__ == "__main__":
    unittest.main()
