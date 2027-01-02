"""Abläufe für Ideen und der Skill Zeichnen und Malen (P33, Doc 110)."""
import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import ablaeufe  # noqa: E402
import anliegen  # noqa: E402
import export  # noqa: E402
import skills  # noqa: E402

KRITERIEN = {"Ich möchte malen": "gestalten", "ich möchte eine App bauen": "bauen", "ich möchte eine App umsetzen": "bauen",
             "ich habe eine Geschäftsidee": "geschaeftsidee-pruefen", "Idee für ein Video": "inhalt-veroeffentlichen"}
FREMD = ("Ich möchte auf dem Mond wohnen", "Ich schaue zu viele Videos", "Ich bin müde", "Vertrauen aufbauen", "blubb", "")


class AblaeufeTest(unittest.TestCase):
    def setUp(self):
        self.bestand = export.Bestand(BASIS / "quelle")
        self.protokolle = anliegen.protokolle_von(self.bestand)
        self.daten = skills.lies(BASIS / "quelle/skills.json")
        self.test = skills.export_datei(self.daten, self.protokolle, self.bestand.katalog, True)
        self.echt = skills.export_datei(self.daten, self.protokolle, self.bestand.katalog)

    def fehler(self, aendern, daten=None):
        d = copy.deepcopy(daten or self.daten)
        aendern(next(a for a in d["ablaeufe"] if a["id"] == "gestalten"))
        return "\n".join(skills.pruefe_skills(self.bestand.katalog, d, self.protokolle))

    def test_jeder_satz_aus_dem_auftrag_liefert_genau_einen_ablauf_mit_mitteln_und_versuch(self):
        nach_id = {a["id"]: a for a in self.test["ablaeufe"]}
        for satz, soll in KRITERIEN.items():
            with self.subTest(satz):
                self.assertEqual(ablaeufe.suche_idee(self.test, satz)["ablaeufe"], [soll])
                a = nach_id[soll]
                self.assertTrue(a["mittel"] and a["etappen"] and a["belege"] and a["versuch"]["schritte"])
                self.assertLessEqual(a["versuch"]["minuten"], 60)
                self.assertTrue(all(m["ersatz"] for m in a["mittel"] if m["pflicht"]))
        self.assertEqual(ablaeufe.suche_idee(self.test, "Ich möchte malen")["skills"], ["zeichnen-malen"])

    def test_ein_unbekannter_satz_erfindet_nichts(self):
        for satz in FREMD:
            with self.subTest(satz):
                self.assertEqual(ablaeufe.suche_idee(self.test, satz), {"ablaeufe": [], "skills": [], "gesperrt": [], "zur_wahl": ["gestalten", "bauen"]})

    def test_ohne_freigabe_gehen_nur_name_und_stichworte_hinaus(self):
        entwuerfe = {a["id"] for a in self.daten["ablaeufe"] if a["status"] == "entwurf"}
        self.assertFalse(entwuerfe & {a["id"] for a in self.echt["ablaeufe"]})
        self.assertEqual({a["id"] for a in self.echt["ablaeufe_ungeprueft"]}, entwuerfe)
        self.assertTrue(all(set(a) == {"id", "titel", "stichworte"} for a in self.echt["ablaeufe_ungeprueft"]))
        self.assertEqual(ablaeufe.suche_idee({**self.echt, "ablaeufe": []}, "blubb")["zur_wahl"], [])

    def test_freigegebenes_und_zurueckgezogenes(self):
        d = copy.deepcopy(self.daten)
        a = next(a for a in d["ablaeufe"] if a["id"] == "gestalten")
        a.update(status="geprueft", geprueft_von="Testperson Eins", geprueft_am="2027-01-02")  # erfunden, nur im Speicher
        r = skills.export_datei(d, self.protokolle, self.bestand.katalog)
        self.assertEqual(ablaeufe.suche_idee(r, "Ich möchte malen")["ablaeufe"], ["gestalten"])
        a["status"] = "zurueckgezogen"
        r = skills.export_datei(d, self.protokolle, self.bestand.katalog)
        self.assertEqual(ablaeufe.suche_idee(r, "Ich möchte malen")["ablaeufe"], [])

    def test_alte_datei_ohne_ablaeufe_bleibt_gueltig(self):
        alt = {k: w for k, w in self.daten.items() if k != "ablaeufe"}
        self.assertEqual(skills.pruefe_skills(self.bestand.katalog, alt, self.protokolle), [])
        self.assertEqual(skills.export_datei(alt, self.protokolle, self.bestand.katalog)["ablaeufe"], [])
        self.assertEqual(ablaeufe.suche_idee({k: w for k, w in self.test.items() if not k.startswith("ablaeufe")}, "Ich möchte malen")["ablaeufe"], [])

    def test_regeln(self):
        def setze(**f):
            return lambda a: a.update(f)
        faelle = [(setze(kurz="Damit verdienst du nebenbei."), "Versprechen"), (setze(kurz="Malen heilt."), "Versprechen"), (setze(kurz="Garantierter Erfolg."), "Versprechen"),
                  (lambda a: a["versuch"].update(minuten=61), "minuten"), (lambda a: a["versuch"].update(mittel=["fehlt"]), "unbekanntes Mittel"),
                  (setze(belege=[]), "darf nicht leer sein"), (lambda a: a["belege"][0].update(quelle="fehlt"), "unbekannte Quelle"), (setze(passende_skills=["fehlt"], status="geprueft"), "unbekannter Skill"),
                  (setze(area="FINANCE", modul="BUDGET_FORECASTING_OS"), "heiklen Bereich"), (setze(modul="RECORDS_STEWARDSHIP_OS"), "gehört nicht zur Area"),
                  (setze(status="geprueft", geprueft_von="Claude"), "Nur ein Mensch"), (setze(status="geprueft"), "braucht geprueft_von"), (lambda a: a["etappen"].append(a["etappen"][0]), "doppelt")]
        for aendern, text in faelle:
            with self.subTest(text):
                self.assertIn(text.lower(), self.fehler(aendern).lower())
        self.assertEqual(self.fehler(lambda a: None), "")

    def test_kein_text_verspricht_einnahmen_oder_heilung(self):
        skill = next(s for s in self.daten["skills"] if s["id"] == "zeichnen-malen")
        for text in ablaeufe._texte([self.daten["ablaeufe"], {k: w for k, w in skill.items() if k != "quellen"}]):
            self.assertIsNone(ablaeufe._VERSPRECHEN.search(text), text)

    def test_ablaeufe_stehen_nicht_bei_den_stufen(self):
        # Sonst würde die App eine Idee von sich aus als nächsten Schritt vorschlagen.
        with tempfile.TemporaryDirectory() as ordner:
            export.exportiere(BASIS / "quelle", ordner, True)
            stufen = json.loads((Path(ordner) / "stufen.json").read_text("utf-8"))
        self.assertFalse([e for e in stufen["eintraege"] if e["auf"].startswith("ablauf")])

    def test_skill_zeichnen_hat_mindestens_zwei_methoden_mit_quelle(self):
        s = next(s for s in self.test["skills"] if s["id"] == "zeichnen-malen")
        self.assertGreaterEqual(len(s["methoden"]), 2)
        self.assertTrue(all(i in {x["id"] for x in self.daten["skills"]} for a in self.daten["ablaeufe"] for i in a["passende_skills"]))
        self.assertTrue(all(m["belege"] and m["nicht_fuer"] for m in s["methoden"]))
        self.assertEqual(skills.suche(self.test, "Ich möchte zeichnen lernen")["treffer"], ["zeichnen-malen"])

    def test_gleiche_faelle_wie_der_leser(self):
        f = json.loads((BASIS.parent / "leser/skills-faelle.json").read_text("utf-8"))
        for x in f["ideen"]:
            with self.subTest(x["anfrage"]):
                self.assertEqual(ablaeufe.suche_idee(f["daten"], x["anfrage"]), x["ergebnis"])


if __name__ == "__main__":
    unittest.main()
