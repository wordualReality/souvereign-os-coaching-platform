import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import anliegen as anl  # noqa: E402
import auskunft  # noqa: E402
import export  # noqa: E402
import programme as P  # noqa: E402
from bestand import Bestand  # noqa: E402


class ProgrammeTest(unittest.TestCase):
    """Programme über Wochen: KDB-C05, KDB-C29, KDB-C20, SOV-NEU-27."""

    @classmethod
    def setUpClass(cls):
        ordner = tempfile.TemporaryDirectory()
        cls.addClassCleanup(ordner.cleanup)
        export.exportiere(ausgabe=Path(ordner.name) / "test", mit_entwuerfen=True)
        export.exportiere(ausgabe=Path(ordner.name) / "echt")
        cls.daten, _ = auskunft.lade_ausgabe(Path(ordner.name) / "test")
        cls.echt, _ = auskunft.lade_ausgabe(Path(ordner.name) / "echt")
        cls.test = cls.daten["programme"]["programme"]
        bestand = Bestand(BASIS / "quelle")
        cls.katalog, cls.protokolle = bestand.katalog, anl.protokolle_von(bestand)
        cls.anliegen = anl.lies(BASIS / "quelle/anliegen.json")
        cls.quelle = P.lies(BASIS / "quelle/programme.json")

    def fehler(self, aendere, pid="reizpause"):
        p = copy.deepcopy(next(p for p in self.quelle["programme"] if p["id"] == pid))
        aendere(p)
        return " ".join(P.pruefe_programme(self.katalog, {**self.quelle, "programme": [p]}, self.protokolle, self.anliegen))

    def test_je_bereich_ein_programm_zum_stabilisieren(self):
        self.assertEqual({p["area"] for p in self.test if p["phase"] == "S"}, set(export.stufen.BEREICHE))

    def test_themen_aus_dem_archiv_werden_gefunden(self):
        saetze = {"Ich muss einen Vortrag halten": "vortrag-halten", "Ich will kreativ werden": "kreativ-werden", "Ich brauche Struktur im Alltag": "struktur-im-alltag",
                  "Ich will eine Dopamin-Pause": "reizpause", "Ich will bewusster leben": "bewusster-leben", "Ich wünsche mir finanzielle Ruhe": "finanzielle-ruhe"}
        for satz, pid in saetze.items():
            r = auskunft.auskunft(self.daten, satz, {"gesperrt": {}})
            self.assertIn(f"programm:{pid}", [v["auf"] for v in r["vorschlaege"]], satz)

    def test_jeder_verweis_stimmt(self):
        """Ein Entwurf darf auf Fehlendes warten. In der echten Quelle soll trotzdem nichts ins Leere zeigen."""
        wege = P.wege_von(self.anliegen)
        for p in self.quelle["programme"]:
            for s in (s for e in p["etappen"] for s in e["schritte"]):
                art, i = s["auf"].split(":")
                self.assertIn(i, wege if art == "weg" else self.protokolle)
            for i in P.genannte_protokolle(p, wege):
                self.assertNotEqual(self.protokolle[i]["status"], "zurueckgezogen")

    def test_reihenfolge_achtet_auf_voraussetzungen_und_stufe(self):
        stufen = {e["auf"]: e for e in self.daten["stufen"]}
        for p in self.test:
            gesehen = set()
            for e in p["etappen"]:
                jetzt = {f"protokoll:{x['protokoll']}" for x in e["protokolle"]}
                for auf in jetzt & set(stufen):
                    muss = {v["auf"] for v in stufen[auf]["baut_auf"] if v["art"] == "muss"}
                    self.assertLessEqual(muss, gesehen | jetzt, (p["id"], auf))
                    self.assertFalse(p["phase"] == "S" and stufen[auf]["stufe"] == "fortgeschritten", (p["id"], auf))
                gesehen |= jetzt

    def test_export_rechnet_kette_wochen_und_minuten(self):
        p = next(p for p in self.test if p["id"] == "ungestoert-arbeiten")
        self.assertEqual(p["kette"], {"area": "WORK", "domain": next(m["domain"] for m in self.katalog["module"] if m["key"] == p["modul"]), "modul": p["modul"], "subdomain": None})
        self.assertEqual((p["wochen"], p["etappen"][0]["minuten_pro_woche"]), (5, 10))
        self.assertIn({"protokoll": "fokusblock", "mal_pro_woche": 3, "tageszeit": "morgens", "einmal": False}, p["etappen"][1]["protokolle"])

    def test_entwuerfe_gehen_nur_mit_namen_hinaus(self):
        self.assertEqual(self.echt["programme"]["programme"], [])
        self.assertEqual({frozenset(u) for u in self.echt["programme"]["ungeprueft"]}, {frozenset(("id", "titel", "stichworte", "area", "grund"))})
        r = auskunft.auskunft(self.echt, "Ich will eine Dopamin-Pause", {"gesperrt": {}})
        self.assertEqual((r["stand"], r["vorschlaege"]), ("nicht_freigegeben", []))

    def test_apps_ohne_programme_lesen_weiter(self):
        ohne = {k: w for k, w in self.daten.items() if k != "programme"}
        self.assertNotIn("programm", [v["art"] for v in auskunft.auskunft(ohne, "Ich muss einen Vortrag halten", {"gesperrt": {}})["vorschlaege"]])

    def test_regeln(self):
        self.assertEqual(self.fehler(lambda p: None), "")
        self.assertIn("mindestens zwei Sätze", self.fehler(lambda p: p.update(profil=["Nur einer."])))
        self.assertIn("kommt doppelt vor", self.fehler(lambda p: p["etappen"][0]["schritte"].append(dict(p["etappen"][0]["schritte"][0], warum="Noch einmal."))))
        self.assertIn("einmal braucht", self.fehler(lambda p: p["etappen"][1]["schritte"][0].update(mal_pro_woche=2)))
        self.assertIn("genau bei einem Protokoll", self.fehler(lambda p: p["etappen"][0]["schritte"][0].update(mal_pro_woche=None)))
        self.assertIn("braucht im hinweis", self.fehler(lambda p: p.update(hinweis=None)))
        self.assertIn("gibt es in dieser Area nicht", self.fehler(lambda p: p.update(subdomain="FIN_F2")))
        self.assertIn("nur der Export", self.fehler(lambda p: p.update(wochen=4)))
        self.assertIn("heilkunde_bezug", self.fehler(lambda p: p["an_schweren_tagen"].update(protokoll="atem-ruhig")))
        self.assertIn("Nur ein Mensch", self.fehler(lambda p: p.update(status="geprueft", geprueft_von="Claude", geprueft_am="2027-01-02")))

    def test_gemeinsame_faelle_zum_profil(self):
        faelle = json.loads((BASIS.parent / "leser/programme-faelle.json").read_text("utf-8"))
        for f in faelle["faelle"]:
            self.assertEqual(P.nach_profil(faelle["programme"], f["angetippt"]), f["ergebnis"])


if __name__ == "__main__":
    unittest.main()
