import copy
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import export  # noqa: E402
import regeln  # noqa: E402
from ressourcen import mehr_dazu, pruefe_ressourcen, vorschlaege  # noqa: E402

KATALOG = export.lade(BASIS / "quelle/katalog.json")
VIDEO = {
    "id": "erfunden", "titel": "Erfunden", "art": "video", "url": "https://example.org/v", "anbieter": "Erfundener Kanal",
    "start_sekunden": 0, "dauer_min": 15, "niveau": "einstieg", "ausruestung": [], "area": "MIND", "modul": "ATTENTION_OS",
    "weitere_module": [], "vorsicht": None, "vorschlagen": True, "status": "geprueft", "geprueft_von": "Testperson",
    "geprueft_am": "2026-01-02", "fachfreigabe_von": None, "fachfreigabe_am": None}
BODY = {"area": "BODY", "modul": "MOVEMENT_OS", "vorsicht": regeln.BERATUNGSSATZ}


def video(nr=1, **felder):
    return {**copy.deepcopy(VIDEO), "id": f"v-{nr}", "url": f"https://example.org/{nr}", **felder}


def datei(*videos):
    return {"schema": "ressourcen.v1", "version": "1.0.0", "ressourcen": list(videos)}


class RegelTest(unittest.TestCase):
    def fehler(self, *videos):
        return "\n".join(pruefe_ressourcen(KATALOG, datei(*videos)))

    def test_gueltig(self):
        self.assertEqual(self.fehler(video()), "")
        self.assertEqual(self.fehler(video(**BODY, fachfreigabe_von="Fachperson", fachfreigabe_am="2026-01-01")), "")

    def test_abgelehnt(self):
        for text, felder in (
                ("unbekanntes Modul", {"modul": "GIBT_ES_NICHT"}),
                ("unbekanntes Modul", {"weitere_module": ["GIBT_ES_NICHT"]}),
                ("gehört nicht zur Area", {"area": "WORK"}),
                ("noch einmal", {"weitere_module": ["ATTENTION_OS"]}),
                ("url", {"url": "http://example.org"}),
                ("Nur ein Mensch", {"geprueft_von": "Claude"}),
                ("braucht geprueft_von", {"geprueft_von": None}),
                ("braucht dauer_min", {"dauer_min": None}),
                ("braucht ausruestung", {"ausruestung": None}),
                ("Grund in vorsicht", {"vorschlagen": False}),
                ("braucht in vorsicht", {**BODY, "vorsicht": None}),
                ("fachfreigabe_von", BODY),
                ("zwei verschiedene", {**BODY, "fachfreigabe_von": "Testperson", "fachfreigabe_am": "2026-01-01"}),
                ("braucht in vorsicht", {"weitere_module": ["AUTONOMIC_REGULATION_OS"]})):
            with self.subTest(text, felder=felder):
                self.assertIn(text, self.fehler(video(**felder)))

    def test_doppelt(self):
        self.assertIn("doppelt", self.fehler(video(1), video(1, url="https://example.org/x")))
        self.assertIn("doppelt", self.fehler(video(1), video(2, url="https://example.org/1")))
        self.assertEqual(self.fehler(video(1), video(2, url="https://example.org/1", start_sekunden=60)), "")

    def test_rueckzug_geht_immer(self):
        self.assertEqual(self.fehler(video(**{**BODY, "vorsicht": None}, status="zurueckgezogen")), "")


class VorschlagTest(unittest.TestCase):
    def ids(self, videos, *args, **optionen):
        return [r["id"] for r in vorschlaege(videos, *args, **optionen)]

    def test_viertelstunde(self):
        videos = [video(1, dauer_min=9), video(2, dauer_min=15), video(3, dauer_min=16), video(4, dauer_min=None, status="entwurf")]
        self.assertEqual(self.ids(videos, 15), ["v-2", "v-1"])
        self.assertEqual(self.ids(videos, 600, mit_entwuerfen=True), ["v-3", "v-2", "v-1"])

    def test_nur_freigegebenes_und_nie_warnungen(self):
        videos = [video(1, status="entwurf"), video(2, status="zurueckgezogen"), video(3, vorschlagen=False, vorsicht="Nur Warnung")]
        self.assertEqual(self.ids(videos, 60), [])
        self.assertEqual(self.ids(videos, 60, mit_entwuerfen=True), ["v-1"])

    def test_ausruestung(self):
        videos = [video(1), video(2, ausruestung=["Matte"]), video(3, ausruestung=None)]
        self.assertEqual(self.ids(videos, 60), ["v-1", "v-2", "v-3"])
        self.assertEqual(self.ids(videos, 60, vorhanden=[]), ["v-1"])
        self.assertEqual(self.ids(videos, 60, vorhanden=["matte"]), ["v-1", "v-2"])

    def test_niveau_ist_obergrenze(self):
        videos = [video(1), video(2, niveau="mittel"), video(3, niveau="fortgeschritten"), video(4, niveau=None)]
        self.assertEqual(self.ids(videos, 60, niveau="mittel"), ["v-1", "v-2"])

    def test_ort(self):
        videos = [video(1), video(2, area="RHYTHM", modul="ROUTINE_CADENCE_OS", weitere_module=["ATTENTION_OS"])]
        self.assertEqual(self.ids(videos, 60, area="RHYTHM"), ["v-2"])
        self.assertEqual(self.ids(videos, 60, modul="ATTENTION_OS"), ["v-1", "v-2"])


class MehrDazuTest(unittest.TestCase):
    BUCH = {"art": "buch", "dauer_min": None, "niveau": None, "ausruestung": None, "sprache": "de", "kosten": "kostenpflichtig"}

    def test_buch_braucht_keine_dauer_aber_kosten(self):
        self.assertEqual(pruefe_ressourcen(KATALOG, datei(video(**self.BUCH))), [])
        self.assertIn("braucht kosten", "".join(pruefe_ressourcen(KATALOG, datei(video(**{**self.BUCH, "kosten": None})))))

    def test_verweis_auf_protokoll(self):
        daten = datei(video(**self.BUCH, zu=["gibt-es-nicht"]))
        self.assertIn("gibt-es-nicht gibt es nicht", "".join(pruefe_ressourcen(KATALOG, daten, protokolle={})))

    def test_nie_nach_zeit_und_kostenloses_zuerst(self):
        liste = [video(1, **self.BUCH, zu=["p"]), video(2, **{**self.BUCH, "art": "seite", "kosten": "kostenlos"}, zu=["p"]),
                 video(3, zu=["p"], status="entwurf"), video(4, **{**self.BUCH, "dauer_min": 5})]
        self.assertEqual([r["id"] for r in vorschlaege(liste, 60)], [])
        self.assertEqual([r["id"] for r in mehr_dazu(liste, "p")], ["v-2", "v-1"])
        self.assertEqual([r["id"] for r in mehr_dazu(liste, area="MIND")], ["v-2", "v-1", "v-4"])
        self.assertEqual(mehr_dazu(liste, area="WORK"), [])

    def test_echte_liste_sagt_was_gelesen_wurde(self):
        daten = export.lade(BASIS / "quelle/ressourcen.json")
        self.assertTrue(daten["ressourcen"] and all(r.get("gelesen") and r.get("worum") for r in daten["ressourcen"]))


class ExportTest(unittest.TestCase):
    def setUp(self):
        ordner = tempfile.TemporaryDirectory()
        self.addCleanup(ordner.cleanup)
        self.quelle, self.ausgabe = Path(ordner.name) / "quelle", Path(ordner.name) / "ausgabe"
        shutil.copytree(BASIS / "quelle", self.quelle)

    def schreibe(self, name, *videos):
        (self.quelle / name).write_text(json.dumps(datei(*videos)), encoding="utf-8")

    def test_export_ohne_entwuerfe_und_ohne_private_datei(self):
        self.schreibe("ressourcen.json", video(1), video(2, status="entwurf"), video(3, status="zurueckgezogen"))
        self.schreibe("ressourcen.privat.json", video(4))
        export.exportiere(self.quelle, self.ausgabe)
        daten = export.lade(self.ausgabe / "ressourcen.json")
        self.assertEqual([r["id"] for r in daten["ressourcen"]], ["v-1", "v-3"])
        self.assertIn("ressourcen.json", export.lade(self.ausgabe / "manifest.json")["dateien"])

    def test_fehler_schreibt_nichts(self):
        self.schreibe("ressourcen.json", video(1, geprueft_von="Claude"))
        with self.assertRaisesRegex(export.Pruefung, "Nur ein Mensch"):
            export.exportiere(self.quelle, self.ausgabe)
        self.assertFalse(self.ausgabe.exists())


if __name__ == "__main__":
    unittest.main()
