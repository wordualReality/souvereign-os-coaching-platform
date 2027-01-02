import json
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
