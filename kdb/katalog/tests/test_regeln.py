"""Regeln für Schema v1.1 (Auftrag PB-KDB-20261221-02 v1.2, Teile A, B und E). Kein Netz."""
import copy
import json
import re
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import bestand  # noqa: E402
import export  # noqa: E402
import regeln  # noqa: E402

KATALOG = bestand.lade(BASIS / "quelle/katalog.json")
BEISPIEL = bestand.lade(BASIS / "tests/beispiel.json")["protokolle"][0]


def geprueft(**felder):
    return {**copy.deepcopy(BEISPIEL), "status": "geprueft", "version": "1.0.0", "geprueft_von": "Testperson",
            "geprueft_am": "2026-01-02", "freigabe_art": "einzeln", **felder}


def body(**felder):
    p = geprueft(area="BODY", modul="MOVEMENT_OS", gegenanzeige="Erfundene Gegenanzeige", fachfreigabe_von="Erfundene Fachperson",
                 fachfreigabe_am="2026-01-01", hinweis=f"{regeln.BODY_HINWEIS}. {regeln.BERATUNGSSATZ}")
    return {**p, **felder}


class RegelTest(unittest.TestCase):
    def fehler(self, p):
        return "\n".join(bestand.pruefe_protokolle(KATALOG, bestand.huelle(p)))

    def gruen(self, p):
        self.assertEqual(self.fehler(p), "")

    def rot(self, p, text):
        self.assertIn(text, self.fehler(p))

    def mit_aussage(self, basis=geprueft, **felder):
        p = basis()
        p["aussagen"][0].update(felder)
        return p

    def mit_quelle(self, **felder):
        p = geprueft()
        p["quellen"][0].update(felder)
        return p

    # Gültig
    def test_gueltige_faelle(self):
        self.gruen(BEISPIEL)
        self.gruen(geprueft())
        self.gruen(body())

    # Leichtere Stufen (KDB-C22)
    @staticmethod
    def stufe(**felder):
        return {"stufe": "leichter", "schritte": [1, 2, 3], "pflicht": [2], "dauer_min": 5, "quelle_id": "aeon-2021",
                "fundstelle": "Erfundene Fundstelle.", **felder}

    def test_leichtere_stufen_gueltig(self):
        self.gruen(geprueft(leichtere_stufen=[self.stufe(), self.stufe(stufe="kleinste", schritte=[2], dauer_min=2)]))
        self.gruen(geprueft(leichtere_stufen=[self.stufe(quelle_id=None, fundstelle=None)]))

    def test_leichtere_stufen_abgelehnt(self):
        klein = self.stufe(stufe="kleinste", schritte=[2], dauer_min=2)
        for stufen, text in (
                ([klein, self.stufe()], "erst leichter"),
                ([self.stufe(), self.stufe(dauer_min=3)], "nur einmal"),
                ([self.stufe(schritte=[2, 9])], "aus der größeren Stufe"),
                ([self.stufe(schritte=[3, 2])], "derselben Reihenfolge"),
                ([self.stufe(), {**klein, "schritte": [2, 4]}], "aus der größeren Stufe"),
                ([self.stufe(schritte=[1])], "Pflichtschritt fehlt: 2"),
                ([self.stufe(pflicht=[1, 2]), klein], "Pflichtschritt fehlt: 1"),
                ([self.stufe(dauer_min=10)], "kürzer sein als 10"),
                ([self.stufe(), {**klein, "dauer_min": 5}], "kürzer sein als 5"),
                ([self.stufe(quelle_id="fremd")], "keine gültige Quelle"),
                ([self.stufe(fundstelle="Eins. Zwei. Drei.")], "mehr als zwei Sätze")):
            with self.subTest(text=text):
                self.rot(geprueft(leichtere_stufen=stufen), text)

    def test_stufe_ohne_beleg_geht_nicht_in_den_export(self):
        offen = self.stufe(stufe="kleinste", schritte=[2], dauer_min=2, fundstelle=" ")
        p = geprueft(leichtere_stufen=[self.stufe(), offen])
        self.assertEqual([s["stufe"] for s in regeln.nur_belegte_stufen(p)["leichtere_stufen"]], ["leichter"])
        self.assertEqual(len(p["leichtere_stufen"]), 2)
        self.assertNotIn("leichtere_stufen", regeln.nur_belegte_stufen(geprueft(leichtere_stufen=[offen])))

    # Teil B
    def test_geprueft_ohne_quelle(self):
        self.rot(geprueft(quellen=[], aussagen=[]), "mindestens eine Quelle")
        self.rot(geprueft(quelle=None), "braucht quelle")

    def test_geprueft_ohne_aussage(self):
        self.rot(geprueft(aussagen=[]), "mindestens eine Aussage")

    def test_aussage_ohne_fundstelle(self):
        self.rot(self.mit_aussage(fundstelle="  "), "Fundstelle fehlt")

    def test_aussage_ohne_gueltige_quelle(self):
        self.rot(self.mit_aussage(quelle_id="gibt-es-nicht"), "keine gültige Quelle")

    def test_fundstelle_hoechstens_zwei_saetze(self):
        self.gruen(self.mit_aussage(fundstelle="Erster Satz, z. B. nach Aeon et al. und ca. 5 Studien. Zweiter Satz."))
        self.rot(self.mit_aussage(fundstelle="Eins ist da. Zwei ist da. Drei ist da."), "mehr als zwei Sätze")
        self.rot(self.mit_aussage(fundstelle="Eins ist da. Zwei ist da. Drei ohne Punkt"), "mehr als zwei Sätze")

    def test_kennung_format(self):
        gut = [("doi", "10.1000/xyz-1"), ("pmid", "33428644"), ("url", "https://www.ema.europa.eu/en/x")]
        schlecht = [("doi", "doi.org/10.1000/1"), ("doi", "10.1/x"), ("pmid", "PMID 12"), ("pmid", "0"), ("pmid", ""),
                    ("url", "ftp://a.de"), ("url", "https://nur-host"), ("url", "https://a b.de"), ("url", "https://[")]
        for art, wert in gut:
            with self.subTest(wert):
                self.gruen(self.mit_quelle(kennung={"art": art, "wert": wert}))
        for art, wert in schlecht:
            with self.subTest(wert):
                self.rot(self.mit_quelle(kennung={"art": art, "wert": wert}), "hat nicht das Format")

    def test_lizenz_erlaubt_nutzung(self):
        self.gruen(self.mit_quelle(lizenz="alle-rechte-vorbehalten", nutzung="zusammenfassen"))
        for lizenz, nutzung in (("alle-rechte-vorbehalten", "volltext"), ("cc-by-nc", "volltext"), ("unbekannt", "zusammenfassen")):
            with self.subTest(lizenz):
                self.rot(self.mit_quelle(lizenz=lizenz, nutzung=nutzung), "erlaubt die Nutzung")

    def test_jede_lizenz_im_schema_hat_eine_regel(self):
        schema = bestand.lade(BASIS / "schema/protokolle.v1_1.schema.json")
        self.assertEqual(set(schema["$defs"]["quelle"]["properties"]["lizenz"]["enum"]), set(regeln.LIZENZ_ERLAUBT))

    def test_stufe_und_note_nur_bei_forschung(self):
        for herkunft in ("tradition", "erfahrung"):
            for stufe, note in ((3, None), (None, "B")):
                with self.subTest((herkunft, stufe, note)):
                    self.rot(geprueft(evidenzklasse=herkunft, evidenz={"herkunft": herkunft, "stufe_cebm": stufe, "note": note}),
                             "nur bei Herkunft forschung")
            self.gruen(geprueft(evidenzklasse=herkunft, evidenz={"herkunft": herkunft, "stufe_cebm": None, "note": None}))

    def test_forschung_geprueft_braucht_stufe_und_note(self):
        self.rot(geprueft(evidenz={"herkunft": "forschung", "stufe_cebm": None, "note": "B"}), "braucht stufe_cebm")

    def test_evidenzklasse_folgt_herkunft(self):
        self.rot(geprueft(evidenzklasse="tradition"), "gleich evidenz.herkunft")

    def test_body_ohne_hinweis_und_gegenanzeige(self):
        self.rot(body(hinweis=None), "Area BODY braucht im hinweis")
        self.rot(body(gegenanzeige=None), "braucht eine gegenanzeige")

    def test_heilkunde_ohne_fachfreigabe(self):
        self.rot(geprueft(heilkunde_bezug=True), "braucht fachfreigabe_von")

    def test_heilkunde_braucht_beratungssatz_in_jeder_domain(self):
        fach = {"heilkunde_bezug": True, "fachfreigabe_von": "Erfundene Fachperson", "fachfreigabe_am": "2026-01-01"}
        self.assertFalse(regeln.ist_heikel(KATALOG, BEISPIEL))
        self.rot(geprueft(**fach, hinweis=None), regeln.BERATUNGSSATZ)
        self.gruen(geprueft(**fach, hinweis=regeln.BERATUNGSSATZ))

    def test_nur_leerzeichen_gilt_als_leer(self):
        for feld in ("titel", "haeufigkeit", "voraussetzung", "gegenanzeige", "hinweis", "quelle"):
            with self.subTest(feld):
                self.rot({**BEISPIEL, feld: " \n"}, f"{feld}: darf nicht leer sein")
        self.rot({**BEISPIEL, "schritte": ["Erster Schritt", "  "]}, "schritte[1]: darf nicht leer sein")
        self.rot(self.mit_aussage(text="  "), "text: darf nicht leer sein")
        self.rot(self.mit_quelle(titel="  "), "titel: darf nicht leer sein")

    def test_freigabe_nicht_vor_fachfreigabe(self):
        self.rot(body(geprueft_am="2020-01-01"), "nicht vor der Fachfreigabe")
        self.gruen(body(geprueft_am="2026-01-01"))

    def test_ernaehrungsaussage_ohne_claim(self):
        nahrung = body(modul="NUTRITION_OS")
        self.rot(nahrung, "Claim-Kennung")
        self.rot(self.mit_aussage(ernaehrung=True), "Claim-Kennung")
        self.rot(self.mit_aussage(ernaehrung=True, claim_kennung="irgendwas"), "falsches Format")
        self.gruen(self.mit_aussage(ernaehrung=True, claim_kennung="EFSA-Q-2008-323"))

    # Teil E
    def test_jede_domain_hat_heikel(self):
        self.assertTrue(all(isinstance(d.get("heikel"), bool) for d in KATALOG["domains"]))

    def test_heikle_domain_geprueft_ohne_fachfreigabe(self):
        self.rot(body(fachfreigabe_von=None), "braucht fachfreigabe_von")
        self.rot(body(fachfreigabe_am=None), "braucht fachfreigabe_am")

    def test_heikle_domain_ohne_beratungssatz(self):
        self.rot(body(status="entwurf", hinweis=regeln.BODY_HINWEIS), regeln.BERATUNGSSATZ)

    def test_heikel_braucht_zwei_personen(self):
        self.rot(body(fachfreigabe_von=" testperson "), "zwei verschiedene Personen")

    def test_heikel_nie_per_stichprobe(self):
        self.rot(body(freigabe_art="stichprobe", stichprobe="20260102-abcdef01"), "keine Sammelfreigabe")

    def test_ohne_modul_zaehlt_die_ganze_area(self):
        self.assertTrue(regeln.ist_heikel(KATALOG, {"area": "RHYTHM", "modul": None}))
        self.assertFalse(regeln.ist_heikel(KATALOG, {"area": "HOME", "modul": None}))
        self.assertFalse(regeln.ist_heikel(KATALOG, {"area": "RHYTHM", "modul": "TIME_ALLOCATION_OS"}))

    def test_fehlendes_feld_heikel_gilt_als_heikel(self):
        katalog = copy.deepcopy(KATALOG)
        for d in katalog["domains"]:
            d.pop("heikel")
        self.assertTrue(regeln.ist_heikel(katalog, BEISPIEL))

    def test_v1_kann_heikles_nicht_freigeben(self):
        v1 = bestand.lade(BASIS / "quelle/protokolle.json")
        next(p for p in v1["protokolle"] if p["area"] == "BODY").update(
            status="geprueft", geprueft_von="Testperson", geprueft_am="2026-01-02", quelle="Erfunden")
        self.assertIn("v1 kennt keine Fachfreigabe", "\n".join(bestand.pruefe_protokolle(KATALOG, v1)))

    # Nur ein Mensch gibt frei
    def test_ki_kann_nicht_freigeben(self):
        for name in ("Claude", "claude opus 5", "ChatGPT", "GPT-5", "Eine KI", "Cursor Agent", "Codex"):
            with self.subTest(name):
                self.rot(geprueft(geprueft_von=name), "Nur ein Mensch gibt frei")
        for name in ("Claude Dupont", "Kira Beispiel", "Aiko Muster"):
            with self.subTest(name):
                self.gruen(geprueft(geprueft_von=name))

    def test_rueckzug_geht_auch_bei_neuer_regel(self):
        self.gruen(body(status="zurueckgezogen", hinweis=None, zurueckgezogen_von="Testperson", zurueckgezogen_am="2026-01-03"))
        self.rot(body(status="zurueckgezogen"), "braucht zurueckgezogen_von")


class BestandTest(unittest.TestCase):
    def setUp(self):
        ordner = tempfile.TemporaryDirectory()
        self.addCleanup(ordner.cleanup)
        self.quelle, self.ausgabe = Path(ordner.name) / "quelle", Path(ordner.name) / "ausgabe"
        shutil.copytree(BASIS / "quelle", self.quelle)
        # Der echte Stand darf wachsen, ohne dass diese Tests rot werden.
        for name in ("revisionen", "stichproben", "entwuerfe"):
            shutil.rmtree(self.quelle / name, ignore_errors=True)
        (self.quelle / "ressourcen.json").unlink()  # ihre Verweise zeigen auf die entfernten Entwürfe
        self.schreibe("entwuerfe/beispiel-tagesfokus.json", bestand.huelle(BEISPIEL))

    def schreibe(self, name, daten):
        pfad = self.quelle / name
        pfad.parent.mkdir(parents=True, exist_ok=True)
        pfad.write_bytes(bestand.als_bytes(daten))

    def revision(self, nr, p):
        self.schreibe(f"revisionen/{p['id']}/{nr}.json", bestand.huelle(p))

    def fehler(self):
        return "\n".join(bestand.Bestand(self.quelle).pruefe())

    def ausgabe_von(self, name, **optionen):
        export.exportiere(self.quelle, self.ausgabe, **optionen)
        return json.loads((self.ausgabe / name).read_text(encoding="utf-8"))

    def test_entwurf_ueberdeckt_freigegebenen_stand_nicht(self):
        self.revision("0001", geprueft())
        self.schreibe("entwuerfe/beispiel-tagesfokus.json", bestand.huelle({**BEISPIEL, "titel": "Neuer Entwurf"}))
        self.assertEqual([p["titel"] for p in self.ausgabe_von("protokolle.json")["protokolle"]], [BEISPIEL["titel"]])
        titel = [p["titel"] for p in self.ausgabe_von("protokolle.json", mit_entwuerfen=True)["protokolle"]]
        self.assertIn("Neuer Entwurf", titel)

    def test_v1_ausgabe_passt_zum_alten_schema(self):
        self.revision("0001", geprueft())
        daten = self.ausgabe_von("protokolle.json")
        self.assertEqual(bestand.schema_fehler("protokolle.v1", daten, "v1"), [])
        self.assertEqual(self.ausgabe_von("protokolle.v1_1.json")["protokolle"], [geprueft()])

    def test_version_steigt_mit_jeder_freigabe(self):
        vorher = self.ausgabe_von("protokolle.json")["version"]
        self.revision("0001", geprueft())
        self.assertEqual((vorher, self.ausgabe_von("protokolle.json")["version"]), ("1.0.0", "1.0.1"))

    def test_entwurf_ordner_nimmt_nur_entwuerfe(self):
        self.schreibe("entwuerfe/beispiel-tagesfokus.json", bestand.huelle(geprueft()))
        self.assertIn("nur Status entwurf", self.fehler())

    def test_datei_heisst_wie_die_id(self):
        self.schreibe("entwuerfe/anders.json", bestand.huelle(BEISPIEL))
        self.assertIn("wie der Dateiname", self.fehler())

    def test_freigegebene_revision_wird_geprueft(self):
        self.revision("0001", body(fachfreigabe_von=None))
        self.assertIn("braucht fachfreigabe_von", self.fehler())

    def test_stichprobe_muss_gespeichert_und_gelesen_sein(self):
        p = geprueft(freigabe_art="stichprobe", stichprobe="20260102-abcdef01")
        self.revision("0001", p)
        self.assertIn("nicht gespeichert", self.fehler())
        probe = {"eintraege": {p["id"]: bestand.pruefsumme(bestand.inhalt(p))}, "gezogen": [p["id"]], "gelesen": {}}
        self.schreibe("stichproben/20260102-abcdef01.json", probe)
        self.assertIn("nicht vollständig gelesen", self.fehler())
        self.schreibe("stichproben/20260102-abcdef01.json", {**probe, "gelesen": {p["id"]: "2026-01-02"}})
        self.assertEqual(self.fehler(), "")
        self.schreibe("stichproben/20260102-abcdef01.json", {**probe, "eintraege": {p["id"]: "0" * 64}})
        self.assertIn("nicht zu diesem Inhalt", self.fehler())

    def test_kein_netz_in_den_modulen(self):
        for name in ("regeln.py", "bestand.py", "export.py"):
            text = (BASIS / name).read_text(encoding="utf-8")
            self.assertIsNone(re.search(r"^\s*(import|from) (socket|http|requests|urllib\.request)", text, re.M), name)


if __name__ == "__main__":
    unittest.main()
