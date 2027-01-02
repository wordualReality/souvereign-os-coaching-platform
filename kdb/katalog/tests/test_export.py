import contextlib
import copy
import hashlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import export  # noqa: E402


class ExportTest(unittest.TestCase):
    def setUp(self):
        self.katalog = export.lade(BASIS / "quelle/katalog.json")
        self.protokolle = export.lade(BASIS / "quelle/protokolle.json")
        ordner = tempfile.TemporaryDirectory()
        self.addCleanup(ordner.cleanup)
        self.quelle, self.ausgabe = Path(ordner.name) / "quelle", Path(ordner.name) / "ausgabe"
        self.quelle.mkdir()

    def protokoll(self, area):
        return next(p for p in self.protokolle["protokolle"] if p["area"] == area)

    def geprueft(self):
        p = self.protokoll("HOME")
        p.update(status="geprueft", geprueft_von="Testperson", geprueft_am="2026-01-02", quelle="Erfundene Quelle")
        return p

    def schreibe(self):
        for name, daten in (("katalog", self.katalog), ("protokolle", self.protokolle)):
            (self.quelle / f"{name}.json").write_text(json.dumps(daten), encoding="utf-8")

    def lies(self):
        return {p.name: p.read_bytes() for p in self.ausgabe.iterdir()}

    def exportiere(self, **optionen):
        self.schreibe()
        export.exportiere(self.quelle, self.ausgabe, **optionen)
        return json.loads(self.lies()["protokolle.json"])["protokolle"]

    def abgelehnt(self, text):
        with self.assertRaisesRegex(export.Pruefung, text):
            export.pruefe(self.katalog, self.protokolle)

    # Gültige Daten
    def test_quelle_ist_gueltig(self):
        export.pruefe(self.katalog, self.protokolle)

    def test_geprueft_mit_allen_angaben_ist_gueltig(self):
        self.geprueft()
        export.pruefe(self.katalog, self.protokolle)

    # Regeln
    def test_geprueft_braucht_jede_angabe(self):
        for feld in ("geprueft_von", "geprueft_am", "quelle"):
            with self.subTest(feld):
                self.geprueft()[feld] = None
                self.abgelehnt(f"braucht {feld}")

    def test_geprueft_von_nur_leerzeichen(self):
        self.geprueft()["geprueft_von"] = "  "
        self.abgelehnt("braucht geprueft_von")

    def test_geprueft_am_muss_ein_datum_sein(self):
        self.geprueft()["geprueft_am"] = "2026-13-40"
        self.abgelehnt("geprueft_am")

    def test_body_ohne_hinweis(self):
        for wert in (None, "Etwas anderes"):
            with self.subTest(wert):
                self.protokoll("BODY")["hinweis"] = wert
                self.abgelehnt("Area BODY braucht")

    def test_doppelte_protokoll_id(self):
        self.protokolle["protokolle"].append(copy.deepcopy(self.protokoll("HOME")))
        self.abgelehnt("id beispiel-schreibtisch ist doppelt")

    def test_doppelter_schluessel_im_katalog(self):
        self.katalog["areas"][1] = copy.deepcopy(self.katalog["areas"][0])
        self.abgelehnt("Schlüssel ADMIN ist doppelt")

    def test_unbekannte_area(self):
        self.protokoll("HOME")["area"] = "GARTEN"
        self.abgelehnt("unbekannte Area GARTEN")

    def test_unbekanntes_modul(self):
        self.protokoll("HOME")["modul"] = "TESTMODUL"
        self.abgelehnt("unbekanntes Modul TESTMODUL")

    def test_modul_aus_anderer_area(self):
        self.protokoll("HOME")["modul"] = "MOVEMENT_OS"
        self.abgelehnt("gehört nicht zur Area HOME")

    def test_domain_mit_unbekannter_area(self):
        self.katalog["domains"].append({"key": "TESTDOMAIN", "name": "Testdomain", "area": "GARTEN"})
        self.abgelehnt("GARTEN")

    def test_vollstaendig_nur_mit_soll_anzahl(self):
        self.katalog["module"].pop()
        self.abgelehnt("68 statt 69 module")

    def test_modul_mit_unbekannter_domain(self):
        self.katalog["module"][0]["domain"] = "TESTDOMAIN"
        self.abgelehnt("unbekannte Domain TESTDOMAIN")

    def test_modul_mit_domain_aus_anderer_area(self):
        self.katalog["module"][0]["area"] = "WORK"
        self.abgelehnt("gehört nicht zur Area WORK")

    def test_unbekanntes_feld(self):
        self.protokoll("HOME")["extra"] = 1
        self.abgelehnt("extra")

    # Export
    def test_entwuerfe_nur_mit_schalter(self):
        self.assertEqual(self.exportiere(), [])
        self.assertEqual(len(self.exportiere(mit_entwuerfen=True)), 2)

    def test_v1_geprueft_ohne_quellenliste_wird_nicht_exportiert(self):
        self.geprueft()
        with self.assertRaisesRegex(export.Pruefung, "mindestens eine Quelle"):
            self.exportiere()
        self.assertFalse(self.ausgabe.exists())

    def test_jede_v1_1_ausgabe_besteht_die_eigenen_regeln(self):
        self.exportiere(mit_entwuerfen=True)
        export.pruefe(self.katalog, json.loads(self.lies()["protokolle.v1_1.json"]))
        self.protokoll("BODY")["gegenanzeige"] = None  # in v1 erlaubt, in v1.1 nicht
        with self.assertRaisesRegex(export.Pruefung, "gegenanzeige"):
            self.exportiere(mit_entwuerfen=True)

    def test_manifest_hat_version_und_pruefsumme(self):
        self.exportiere()
        inhalt = self.lies()
        eintraege = json.loads(inhalt["manifest.json"])["dateien"]
        self.assertEqual(set(eintraege), {"katalog.json", "protokolle.json", "protokolle.v1_1.json", "baeume.json", "belege.json", "ressourcen.json", "anliegen.json", "wege.json", "skills.json", "stufen.json", "programme.json", "artikel.json", "pflanzen.json"})
        for name, eintrag in eintraege.items():
            self.assertEqual(eintrag["sha256"], hashlib.sha256(inhalt[name]).hexdigest())
            self.assertEqual(eintrag["version"], (self.katalog if name == "katalog.json" else self.protokolle)["version"])

    def test_zwei_laeufe_sind_bytegleich(self):
        self.exportiere()
        erster = self.lies()
        self.exportiere()
        self.assertEqual(erster, self.lies())

    def test_fehler_laesst_alte_ausgabe_stehen(self):
        self.exportiere()
        vorher = self.lies()
        self.protokoll("HOME")["area"] = "GARTEN"
        self.schreibe()
        with contextlib.redirect_stderr(io.StringIO()) as meldung:
            code = export.main(["--quelle", str(self.quelle), "--ausgabe", str(self.ausgabe)])
        self.assertEqual(code, 1)
        self.assertIn("unbekannte Area GARTEN", meldung.getvalue())
        self.assertEqual(vorher, self.lies())

    def test_doppelter_feldname_in_der_datei(self):
        self.schreibe()
        (self.quelle / "katalog.json").write_text('{"version": "1.0.0", "version": "2.0.0"}', encoding="utf-8")
        with self.assertRaisesRegex(export.Pruefung, "doppelt"):
            export.exportiere(self.quelle, self.ausgabe)
        self.assertFalse(self.ausgabe.exists())

    def test_eingecheckte_ausgabe_ist_aktuell(self):
        export.exportiere(ausgabe=self.ausgabe)
        for name, inhalt in self.lies().items():
            self.assertEqual(inhalt, (BASIS / "ausgabe" / name).read_bytes(), name)


if __name__ == "__main__":
    unittest.main()
