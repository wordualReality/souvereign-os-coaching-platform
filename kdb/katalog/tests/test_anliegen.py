import contextlib
import copy
import io
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import anliegen  # noqa: E402
import export  # noqa: E402

LESER = BASIS.parent / "leser"
KATALOG = export.lade(BASIS / "quelle/katalog.json")
ECHT = export.lade(BASIS / "quelle/anliegen.json")
SATZ = "Ersetzt keine Beratung durch eine Fachperson."
PROTOKOLLE = {"fokusblock": {"area": "MIND", "modul": "ATTENTION_OS", "status": "geprueft"}, "offen": {"area": "MIND", "modul": "ATTENTION_OS", "status": "entwurf"}}


def frei(**felder):
    """Ein freigegebener Eintrag, der alle neun Areas beantwortet."""
    a = copy.deepcopy(next(a for a in ECHT["anliegen"] if a["id"] == "fokus-finden"))
    a.update(status="geprueft", geprueft_von="Testperson", geprueft_am="2026-01-02", fachfreigabe_von="Fachperson", fachfreigabe_am="2026-01-01")
    a.update(felder)
    return a


class AnliegenTest(unittest.TestCase):
    def fehler(self, *liste):
        return "\n".join(anliegen.pruefe_anliegen(KATALOG, {**ECHT, "anliegen": list(liste)}, PROTOKOLLE))

    def test_gleiche_suche_wie_die_apps(self):
        f = json.loads((LESER / "faelle.json").read_text(encoding="utf-8"))
        for fall in f["faelle"]:
            with self.subTest(fall["name"]):
                self.assertEqual(anliegen.suche(f["daten"], fall["anfrage"], f["protokolle"]), {k: fall[k] for k in ("notfall", "vorsicht", "treffer", "gesperrt")})

    @unittest.skipUnless(shutil.which("node") and subprocess.run(["node", "--experimental-strip-types", "-e", ""], capture_output=True).returncode == 0, "braucht node ab 22.6")
    def test_leser_der_apps(self):
        r = subprocess.run(["node", "--experimental-strip-types", "--test", str(LESER / "anliegen.test.ts")], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_entwuerfe_sind_ausgearbeitet_und_nicht_freigegeben(self):
        bestand = export.Bestand(BASIS / "quelle")
        alle = {a["key"] for a in KATALOG["areas"]}
        for a in ECHT["anliegen"]:
            self.assertEqual(set(anliegen.genannte_protokolle(a)) - set(bestand.ids()), set())
            for w in a["wege"]:
                with self.subTest(a["id"], weg=w["id"]):
                    self.assertEqual(alle - set(w["nicht_betroffen"]) - anliegen.betroffene_areas(w, anliegen.protokolle_von(bestand)), set())

    def test_freigabe(self):
        self.assertEqual(self.fehler(frei()), "")

    def test_abgelehnt(self):
        def weg(**felder):
            return {"wege": [{**frei()["wege"][0], **felder}]}

        def auswirkung(**felder):
            w = frei()["wege"][0]
            return {"wege": [{**w, "auswirkungen": [{**w["auswirkungen"][0], **felder}, *w["auswirkungen"][1:]]}]}
        for text, felder in (
                ("Nur ein Mensch", {"geprueft_von": "Claude"}),
                ("fachfreigabe_von", {"fachfreigabe_von": None}),
                ("zwei verschiedene", {"fachfreigabe_von": "Testperson"}),
                ("mindestens einen Eintrag in quellen", {"quellen": [], "aussagen": [], "wege": []}),
                (SATZ, {"hinweis": None}),
                ("gehört nicht zur Area", {"area": "WORK"}),
                ("zu wenig Buchstaben", {"stichworte": ["?!."]}),
                ("unbekanntes Protokoll", weg(protokolle=[{"protokoll": "nix", "tage_pro_woche": 1, "tageszeit": "egal"}])),
                ("es fehlt: FINANCE", weg(nicht_betroffen=["ADMIN", "BODY", "SPIRIT"])),
                ("MIND steht unter nicht_betroffen", weg(nicht_betroffen=["ADMIN", "BODY", "SPIRIT", "FINANCE", "MIND"])),
                ("aufgabe braucht minuten", auswirkung(minuten=None)),
                ("kennt kein Feld rezept", auswirkung(rezept={"titel": "x", "zutaten": ["y"]})),
                ("stoert ändert nichts", auswirkung(art="stoert")),
                ("braucht quelle und fundstelle", auswirkung(fundstelle=None)),
                ("unbekannte Quelle", auswirkung(quelle="nix")),
                ("herkunft fehlt", auswirkung(klasse="COACH", herkunft=None)),
                ("Claim-Kennung", auswirkung(was="mahlzeit", minuten=None, tage_pro_woche=1, rezept={"titel": "x", "zutaten": ["y"]})),
                ("$.anliegen[0].wege", {"wege": frei()["wege"] * 4})):
            with self.subTest(text):
                self.assertIn(text, self.fehler(frei(**felder)))
        self.assertIn("doppelt", self.fehler(frei(), frei()))

    def test_mahlzeit_trifft_immer_die_einkaufsliste(self):
        yin = copy.deepcopy(next(a for a in ECHT["anliegen"] if a["id"] == "yin-mangel"))
        yin["wege"][0]["protokolle"] = frei()["wege"][0]["protokolle"]
        yin["wege"][0]["nicht_betroffen"] = ["HOME"]
        self.assertIn("HOME steht unter nicht_betroffen", self.fehler(yin))

    def test_rueckzug_geht_immer(self):
        self.assertEqual(self.fehler(frei(status="zurueckgezogen", geprueft_von=None, quellen=[])), "")

    def test_export_haelt_offenes_zurueck(self):
        wartet = frei(id="wartet")
        wartet["wege"][0]["protokolle"][0]["protokoll"] = "offen"
        r = anliegen.export_datei({**ECHT, "anliegen": [wartet, frei(id="frei"), frei(id="weg", status="zurueckgezogen"), frei(id="entwurf", status="entwurf")]}, PROTOKOLLE)
        self.assertEqual([a["id"] for a in r["anliegen"]], ["frei", "weg"])
        self.assertEqual([(u["id"], u["grund"]) for u in r["ungeprueft"]], [("entwurf", "noch nicht freigegeben"), ("wartet", "wartet auf Protokolle: offen")])
        self.assertEqual(set(r["ungeprueft"][0]), {"id", "titel", "stichworte", "tradition", "grund"})
        self.assertEqual(anliegen.schema_fehler("anliegen.v1", r, "x"), [])

    def test_notfallworte_stehen_immer_im_export(self):
        with tempfile.TemporaryDirectory() as ordner:
            self.assertEqual(anliegen.lies(Path(ordner) / "fehlt.json")["notfall"], ECHT["notfall"])
        self.assertEqual(export.lade(BASIS / "ausgabe/anliegen.json")["notfall"], ECHT["notfall"])

    def test_befehl(self):
        for anfrage, optionen, text in (("Young Deficiency", [], "noch nicht freigegeben"), ("Young Deficiency", ["--mit-entwuerfen"], "Was davon meinst du?"),
                                        ("Atemnot", [], "112"), ("Steuer", [], "noch nichts")):
            with self.subTest(anfrage), contextlib.redirect_stdout(io.StringIO()) as aus:
                self.assertEqual(anliegen.main([anfrage, *optionen]), 0)
                self.assertIn(text, aus.getvalue())


if __name__ == "__main__":
    unittest.main()
