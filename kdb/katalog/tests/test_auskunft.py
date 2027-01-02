import copy
import json
import re
import sys
import tempfile
import unittest
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import auskunft as A  # noqa: E402
import export  # noqa: E402

FAELLE = json.loads((BASIS.parent / "leser/auskunft-faelle.json").read_text("utf-8"))


class AuskunftTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        ordner = tempfile.TemporaryDirectory()
        cls.addClassCleanup(ordner.cleanup)
        export.exportiere(ausgabe=Path(ordner.name) / "test", mit_entwuerfen=True)
        export.exportiere(ausgabe=Path(ordner.name) / "echt")
        cls.test, _ = A.lade_ausgabe(Path(ordner.name) / "test")
        cls.echt, _ = A.lade_ausgabe(Path(ordner.name) / "echt")

    def test_gemeinsame_faelle(self):
        for f in FAELLE["faelle"]:
            with self.subTest(f["name"]):
                self.assertEqual(A.auskunft(FAELLE["daten"], f["satz"], f["lage"]), f["ergebnis"])

    def test_notfall_zeigt_hilfe_und_nie_vorschlaege(self):
        """Dieselben Sätze wie bei den Anliegen, hier auf dem ganzen Weg durch die Auskunft."""
        saetze = json.loads((BASIS.parent / "leser/notfall-faelle.json").read_text("utf-8"))
        for daten in (self.test, self.echt):
            for satz in [s for liste in saetze["notfall"].values() for s in liste]:
                with self.subTest(satz):
                    r = A.auskunft(daten, satz, {"gesperrt": {}})
                    self.assertEqual((r["stand"], r["vorschlaege"], bool(r["notfall"])), ("notfall", [], True))
            for satz in saetze["kein_notfall"]:
                with self.subTest(satz):
                    self.assertEqual(A.auskunft(daten, satz, {"gesperrt": {}})["notfall"], [])

    def test_faelle_sagen_was_sie_sollen(self):
        """Von Hand geschrieben, damit nicht nur beide Fassungen dasselbe Falsche tun."""
        r = {f["name"]: f["ergebnis"] for f in FAELLE["faelle"]}
        auf = {n: [v["auf"] for v in e["vorschlaege"]] for n, e in r.items()}
        self.assertEqual(auf["Vier Suchen, ein Satz"], ["methode:malen/linie", "ablauf:gestalten"])
        self.assertEqual(auf["Ein Anliegen mit drei Wegen"], ["weg:kopf-a", "weg:kopf-b", "weg:kopf-c"])
        self.assertEqual(auf["Gesperrte Protokolle nehmen den Weg heraus"], ["weg:kopf-a"])
        self.assertEqual(auf["Gesperrte Methode, die nächste rückt nach"], ["methode:malen/form"])
        for name in ("Alles gesperrt", "Heilkunde bleibt zu", "Heilkunde auch über den Titel", "Protokoll fehlt", "Alternative gesperrt"):
            self.assertEqual((r[name]["stand"], auf[name], len(r[name]["gesperrt"])), ("gesperrt", [], 1), name)
        for name in ("Unbekannt erfindet nichts", "Zurückgezogenes kommt nie", "Füllworte im Titel zählen nicht", "Leerer Satz"):
            self.assertEqual((r[name]["stand"], auf[name], r[name]["zur_wahl"]), ("unbekannt", [], ["gestalten", "bauen"]), name)
        self.assertEqual((r["Notfall geht vor"]["stand"], auf["Notfall geht vor"]), ("notfall", []))
        self.assertEqual(auf["Bedürfnis angetippt, wenig Zeit"], ["protokoll:pause"])
        self.assertEqual(auf["Ein Programm über Wochen"], ["programm:ruhe-wochen"])
        self.assertEqual(r["Ein Programm über Wochen"]["vorschlaege"][0]["zeit"], {"minuten": 20, "je": "woche"})
        self.assertEqual((r["Programm gesperrt durch eine spätere Etappe"]["stand"], auf["Programm gesperrt durch eine spätere Etappe"]), ("gesperrt", []))
        self.assertEqual(r["Programm noch nicht freigegeben"]["stand"], "nicht_freigegeben")
        self.assertEqual((r["Nur ein Artikel passt"]["stand"], auf["Nur ein Artikel passt"], [x["auf"] for x in r["Nur ein Artikel passt"]["lesen"]]), ("treffer", [], ["artikel:lesen-b", "artikel:lesen-a"]))
        self.assertEqual([r[n]["lesen"] for n in ("Artikel zu Heilkunde bleibt zu", "Zurückgezogener Artikel kommt nie", "Artikel noch nicht freigegeben")], [[], [], []])
        weg = r["Gesperrte Protokolle nehmen den Weg heraus"]["vorschlaege"][0]
        self.assertEqual((weg["zeit"], [b["art"] for b in weg["querbezuege"]], weg["stufe"]), ({"minuten": 30, "je": "woche"}, ["muss", "stoert"], "einstieg"))

    def test_sperren_und_warnungen_gehen_durch_jede_suche(self):
        r = {f["name"]: f["ergebnis"] for f in FAELLE["faelle"]}
        auf = {n: [v["auf"] for v in e["vorschlaege"]] for n, e in r.items()}
        for name in ("Luftanhalten nie über den Titel", "Luftanhalten im Weg ohne Sicherheitsfragen", "Titel passt, Energie zu klein", "Titel passt, Zeit zu kurz", "Eigene Stichworte, aber gesperrt"):
            self.assertEqual((r[name]["stand"], auf[name], len(r[name]["gesperrt"])), ("gesperrt", [], 1), name)
        self.assertEqual(auf["Luftanhalten im Weg nach den Sicherheitsfragen"], ["weg:wach-a"])
        self.assertEqual(auf["Titel passt, Energie und Zeit reichen"], ["protokoll:springen"])
        for name in ("Gerade und nicht zählen nicht", "Nicht allein zählt nicht"):
            self.assertEqual((r[name]["stand"], auf[name]), ("unbekannt", []), name)
        self.assertEqual((auf["Eigene Stichworte beim Streit"], auf["Eigene Stichworte, wenn es zu viel ist"]), (["protokoll:streit-pause"], ["protokoll:zu-viel"]))
        for name, gehen in (("Heilkunde in den Auswirkungen", None), ("Gesperrtes in den Auswirkungen", "Erfundener Grund")):
            self.assertEqual((auf[name], [g["auf"] for g in r[name]["gesperrt"]]), (["weg:bad-hilft"], ["weg:bad-muss"]))
            self.assertEqual([q["gesperrt"] for q in r[name]["vorschlaege"][0]["querbezuege"]], [A.HEILKUNDE, gehen])
        self.assertEqual(r["Spätere Stufe gesperrt, Warnungen am Skill"]["vorschlaege"][0]["warnungen"], [
            "Erfunden: Bei Schmerz zur Praxis.", "Nicht geeignet: Bei Schwindel.", "Langsam anfangen.", "Später kommen Übungen, die für dich gesperrt sind: Einhändig balancieren."])

    def test_teile_von_gesperrtem_kommen_nie_einzeln(self):
        r = {f["name"]: f["ergebnis"] for f in FAELLE["faelle"]}
        for name, letztes in (("Skill gesperrt, seine Übungen nicht einzeln", "protokoll:wand"), ("Übung aus gesperrtem Skill über den Titel", "protokoll:spaeter"), ("Alternative aus gesperrtem Programm", "protokoll:zettel")):
            self.assertEqual((r[name]["stand"], r[name]["vorschlaege"], r[name]["gesperrt"][-1]["auf"]), ("gesperrt", [], letztes), name)
        zu = {"handstand-bauch-zur-wand": "Passt nicht bei: schulter", "handstand-aufwaermen": "Passt nicht bei: schulter"}
        for satz in ("Handstand lernen", "aufschwingen", "Handgelenk"):
            self.assertEqual(A.auskunft(self.test, satz, {"gesperrt": zu})["vorschlaege"], [], satz)
        for satz in ("Ich streite gerade", "Mir ist gerade alles zu viel", "Ich liege wach"):  # Hilfe im Moment bleibt, auch wenn vieles andere zu ist.
            self.assertTrue(A.auskunft(self.test, satz, {"gesperrt": zu})["vorschlaege"], satz)

    def test_luftanhalten_in_skill_und_programm(self):
        d = copy.deepcopy(FAELLE["daten"])
        next(p for p in d["protokolle"] if p["id"] == "wand")["einsatz"] = next(p for p in d["protokolle"] if p["id"] == "atem-wild")["einsatz"]
        next(p for p in d["protokolle"] if p["id"] == "gehen")["einsatz"] = next(p for p in d["protokolle"] if p["id"] == "atem-wild")["einsatz"]
        for satz, i in (("hände", "wand"), ("ruhewochen", "gehen")):
            zu, offen = A.auskunft(d, satz, {"gesperrt": {}}), A.auskunft(d, satz, {"gesperrt": {}, "sicher": [i]})
            self.assertEqual((zu["stand"], zu["gesperrt"][0]["grund"], offen["stand"]), ("gesperrt", A.FRAGEN_OFFEN, "treffer"), satz)

    def test_haeufige_worte_in_beiden_sprachen_gleich(self):
        ts = (BASIS.parent / "leser/auskunft.ts").read_text("utf-8")
        liste = re.search(r"FUELLWORTE = \[(.*?)\];", ts, re.S).group(1)
        self.assertEqual(set(re.findall(r"'(\w+)'", liste)), A.FUELLWORTE)
        self.assertEqual({A.anl.normal(w) for w in A.FUELLWORTE}, A.FUELLWORTE)

    def test_alltagssaetze_mit_echten_entwuerfen(self):
        auf = lambda satz: [v["auf"] for v in A.auskunft(self.test, satz, {"gesperrt": {}})["vorschlaege"]]  # noqa: E731
        for satz in ("Ich finde meinen Schlüssel nicht", "Mein Drucker geht gerade nicht", "Das Auto muss zum TÜV", "Ich warte immer noch auf die Antwort", "Meine Schwester kommt nächste Woche",
                     "Wir brauchen einen neuen Kühlschrank", "Kann ich das später machen", "Alles erledigt für heute", "Ich stelle mich morgen beim neuen Chef vor", "Das hat zwanzig Minuten gedauert"):
            with self.subTest(satz):
                self.assertEqual(auf(satz), [])
        for satz, erwartet in (("Ich streite gerade mit meiner Partnerin", "akut-streit-pause"), ("Wir hatten wieder Streit", "akut-streit-pause"), ("Mir ist gerade alles zu viel", "akut-zu-viel"),
                               ("Mir wird das alles zu viel", "akut-zu-viel"), ("Ich liege wach", "akut-abends-wach")):
            with self.subTest(satz):
                self.assertIn(f"protokoll:{erwartet}", auf(satz))

    def test_echte_entwuerfe_mit_dem_satz_aus_dem_auftrag(self):
        r = A.auskunft(self.test, "ich möchte abends malen statt Handy", {"gesperrt": {}})
        self.assertEqual([v["art"] for v in r["vorschlaege"]], ["skill", "ablauf"])
        self.assertTrue(all(v["auf"].startswith("methode:zeichnen-malen/") or v["auf"] == "ablauf:gestalten" for v in r["vorschlaege"]))

    def test_jeder_verweis_steht_auch_in_stufen(self):
        bekannt = {e["auf"] for e in self.test["stufen"]}
        for a in self.test["anliegen"]["anliegen"] + self.test["skills"]["skills"]:
            r = A.auskunft(self.test, a["stichworte"][0], {"gesperrt": {}})
            self.assertLessEqual(len(r["vorschlaege"]), 3)
            self.assertIn(r["stand"], ("treffer", "gesperrt"), a["id"])
            for v in r["vorschlaege"]:
                self.assertTrue(v["art"] in ("ablauf", "programm") or v["auf"] in bekannt, v["auf"])

    def test_ohne_freigabe_schlaegt_die_auskunft_nichts_vor(self):
        for satz in ("Ich möchte malen", "Mein Rücken tut weh", "ich bin müde", "Mein Kopf ist voll"):
            r = A.auskunft(self.echt, satz, {"gesperrt": {}})
            self.assertEqual(r["vorschlaege"], [], satz)


if __name__ == "__main__":
    unittest.main()
