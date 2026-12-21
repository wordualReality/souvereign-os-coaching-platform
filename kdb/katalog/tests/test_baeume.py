import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import baeume  # noqa: E402
import bestand  # noqa: E402
import export  # noqa: E402

KATALOG = bestand.lade(BASIS / "quelle/katalog.json")
PROTOKOLL = bestand.lade(BASIS / "tests/beispiel.json")["protokolle"][0]
BAUM = bestand.lade(BASIS / "tests/beispiel-baum.json")["baeume"][0]
FREI = {"status": "geprueft", "geprueft_von": "Testperson", "geprueft_am": "2026-01-02"}
FACH = {"fachfreigabe_von": "Fachperson", "fachfreigabe_am": "2026-01-02"}


class RegelTest(unittest.TestCase):
    def setUp(self):
        self.baum = copy.deepcopy(BAUM)
        self.protokolle = {PROTOKOLL["id"]: {**PROTOKOLL, **FREI, "freigabe_art": "einzeln"}}

    def fehler(self, **felder):
        return "\n".join(baeume.pruefe_datei(KATALOG, baeume.huelle({**self.baum, **felder}), self.protokolle, "test"))

    def test_beispiel_ist_als_entwurf_und_geprueft_gueltig(self):
        self.assertEqual(self.fehler(), "")
        self.assertEqual(self.fehler(**FREI), "")

    def test_quellenform_ist_dieselbe_wie_bei_protokollen(self):
        def quelle(name):
            return bestand.lade(BASIS / f"schema/{name}.schema.json")["$defs"]["quelle"]
        self.assertEqual(quelle("baeume.v1"), quelle("protokolle.v1_1"))

    def test_schema_lehnt_fremde_felder_und_leere_texte_ab(self):
        self.assertIn("extra", self.fehler(extra=1))
        self.assertIn("darf nicht leer sein", self.fehler(titel="  "))
        self.baum["cross"][0]["art"] = "vielleicht"
        self.assertIn("nicht erlaubt", self.fehler())

    def test_aufbau(self):
        faelle = {
            "braucht sich über Umwege selbst": lambda b: b["faehigkeiten"][0]["braucht"].append("fokus-halten"),
            "führt nicht zum Ziel": lambda b: b["faehigkeiten"][1]["braucht"].clear(),
            "unbekannte Fähigkeit fehlt": lambda b: b["faehigkeiten"][1]["braucht"].append("fehlt"),
            "Zwischenziel: unbekannte Fähigkeit": lambda b: b["zwischenziel"].update(faehigkeit="fehlt"),
            "Fähigkeit fokus-waehlen ist doppelt": lambda b: b["faehigkeiten"].insert(0, copy.deepcopy(b["faehigkeiten"][0])),
            "Monate müssen aufsteigen": lambda b: b["meilensteine"].reverse(),
            "liegt nach dem Ende": lambda b: b.update(dauer_monate=1),
            "letzte Stufe muss das Ziel": lambda b: b["faehigkeiten"][0]["test"].update(ziel=9),
            "unbekannte Area GARTEN": lambda b: b["cross"][1].update(area="GARTEN"),
        }
        for text, aendere in faelle.items():
            with self.subTest(text):
                self.baum = copy.deepcopy(BAUM)
                aendere(self.baum)
                self.assertIn(text, self.fehler())

    def test_forschung_braucht_quelle_und_vor_freigabe_die_fundstelle(self):
        self.baum["cross"][0]["fundstelle"] = None
        self.assertEqual(self.fehler(), "")
        self.assertIn("Cross-Referenz 1: Fundstelle fehlt", self.fehler(**FREI))
        self.assertIn("fehlt in der Quellenliste", self.fehler(**FREI, quellen=[]))
        self.baum["cross"][0]["quelle"] = None
        self.assertIn("Klasse FORSCHUNG braucht eine quelle", self.fehler())

    def test_andere_klassen_ohne_quelle_aber_mit_herkunft(self):
        self.baum["cross"][1].update(quelle="12345", herkunft=None)
        self.assertIn("nur bei Klasse FORSCHUNG", self.fehler())
        self.assertIn("herkunft fehlt", self.fehler())

    def test_ernaehrung_und_lizenz_wie_bei_protokollen(self):
        self.baum["cross"][0]["ernaehrung"] = True
        self.assertIn("Claim-Kennung aus dem EU-Register", self.fehler())
        self.baum["quellen"][0]["lizenz"] = "unbekannt"
        self.assertIn("erlaubt die Nutzung", self.fehler())

    def test_nur_ein_mensch_gibt_frei(self):
        self.assertIn("Nur ein Mensch", self.fehler(**{**FREI, "geprueft_von": "Claude"}))
        self.assertIn("braucht geprueft_von", self.fehler(**{**FREI, "geprueft_von": None}))

    def test_eine_verbindung_in_einen_heiklen_bereich_braucht_die_fachperson(self):
        self.baum["cross"][1]["area"] = "FINANCE"
        text = self.fehler(**FREI)
        self.assertIn("braucht fachfreigabe_von", text)
        self.assertIn("Ersetzt keine Beratung", text)
        hinweis = baeume.regeln.BERATUNGSSATZ
        self.assertEqual(self.fehler(**FREI, **FACH, hinweis=hinweis), "")
        self.assertIn("zwei verschiedene Personen", self.fehler(**FREI, **{**FACH, "fachfreigabe_von": "testperson "}, hinweis=hinweis))
        self.assertIn("nicht vor der Fachfreigabe", self.fehler(**FREI, **{**FACH, "fachfreigabe_am": "2026-01-03"}, hinweis=hinweis))

    def test_eine_verbindung_in_den_koerper_braucht_beide_saetze(self):
        self.baum["cross"][1]["area"] = "BODY"
        saetze = [f"{baeume.regeln.BODY_HINWEIS}.", baeume.regeln.BERATUNGSSATZ]
        self.assertIn("Area BODY braucht im hinweis", self.fehler(**FREI, **FACH, hinweis=saetze[1]))
        self.assertEqual(self.fehler(**FREI, **FACH, hinweis=" ".join(saetze)), "")

    def test_ein_heikles_protokoll_macht_den_baum_heikel(self):
        self.assertFalse(baeume.ist_heikel(KATALOG, self.baum, self.protokolle))
        self.protokolle[PROTOKOLL["id"]]["heilkunde_bezug"] = True
        self.assertTrue(baeume.ist_heikel(KATALOG, self.baum, self.protokolle))


class ExportTest(unittest.TestCase):
    def setUp(self):
        ordner = tempfile.TemporaryDirectory()
        self.addCleanup(ordner.cleanup)
        self.quelle, self.ausgabe = Path(ordner.name) / "quelle", Path(ordner.name) / "ausgabe"
        self.schreibe("katalog.json", KATALOG)
        self.schreibe("protokolle.json", {"schema": "protokolle.v1", "version": "1.0.0", "protokolle": []})

    def schreibe(self, name, daten):
        ziel = self.quelle / name
        ziel.parent.mkdir(parents=True, exist_ok=True)
        ziel.write_bytes(bestand.als_bytes(daten))

    def protokoll(self, nr="0001", **felder):
        p = {**PROTOKOLL, **FREI, "freigabe_art": "einzeln", "version": "1.0.0", **felder}
        self.schreibe(f"revisionen/{p['id']}/{nr}.json", bestand.huelle(p))

    def baum(self, **felder):
        self.schreibe(f"baeume/revisionen/{BAUM['id']}/0001.json", baeume.huelle({**BAUM, **FREI, "version": "1.0.0", **felder}))

    def exportiere(self, **optionen):
        r = export.exportiere(self.quelle, self.ausgabe, **optionen)
        return r, json.loads((self.ausgabe / "baeume.json").read_text(encoding="utf-8"))

    def test_freigegebener_baum_steht_vollstaendig_im_export(self):
        self.protokoll()
        self.baum()
        r, datei = self.exportiere()
        self.assertEqual((r["baeume"], r["ruhend"]), (1, []))
        self.assertEqual(datei["baeume"], [{**baeume.LEER, **BAUM, **FREI, "version": "1.0.0"}])
        self.assertIn("baeume.json", json.loads((self.ausgabe / "manifest.json").read_text())["dateien"])

    def test_baum_ruht_wenn_ein_protokoll_zurueckgezogen_wird(self):
        self.protokoll()
        self.baum()
        _, vorher = self.exportiere()
        self.protokoll("0002", status="zurueckgezogen", zurueckgezogen_von="Testperson", zurueckgezogen_am="2026-01-03", rueckzug_grund="Erfunden")
        r, nachher = self.exportiere()
        self.assertEqual((nachher["baeume"], r["ruhend"]), ([], [BAUM["id"]]))
        self.assertGreater(nachher["version"], vorher["version"])

    def test_zurueckgezogener_baum_bleibt_mit_status_im_export(self):
        self.baum(status="zurueckgezogen", zurueckgezogen_von="Testperson", zurueckgezogen_am="2026-01-03", rueckzug_grund="Erfunden")
        self.assertEqual(self.exportiere()[1]["baeume"][0]["status"], "zurueckgezogen")

    def test_entwurf_nur_im_testexport(self):
        self.schreibe(f"baeume/entwuerfe/{BAUM['id']}.json", baeume.huelle(BAUM))
        self.assertEqual(self.exportiere()[1]["baeume"], [])
        self.assertEqual(self.exportiere(mit_entwuerfen=True)[1]["baeume"][0]["status"], "entwurf")

    def test_entwurf_darf_keine_freigabe_vortaeuschen(self):
        for felder in (FREI, FACH):
            with self.subTest(felder):
                self.schreibe(f"baeume/entwuerfe/{BAUM['id']}.json", baeume.huelle({**BAUM, **felder}))
                with self.assertRaisesRegex(export.Pruefung, "nur in der Werkstatt"):
                    self.exportiere()

    def test_kaputter_baum_haelt_den_export_an(self):
        self.baum(faehigkeiten=[])
        with self.assertRaises(export.Pruefung):
            self.exportiere()
        self.assertFalse(self.ausgabe.exists())


if __name__ == "__main__":
    unittest.main()
