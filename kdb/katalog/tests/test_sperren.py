import json
import re
import sys
import tempfile
import unicodedata
import unittest
import unittest.mock
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import bestand  # noqa: E402
import export  # noqa: E402
import sperren  # noqa: E402

PROTOKOLL = bestand.lade(BASIS / "tests/beispiel.json")["protokolle"][0]
PID = PROTOKOLL["id"]
FREI = {"status": "geprueft", "geprueft_von": "Testperson", "geprueft_am": "2026-01-02", "freigabe_art": "einzeln", "version": "1.0.0"}
HEIKEL = {"heilkunde_bezug": True, "hinweis": sperren.regeln.BERATUNGSSATZ, "fachfreigabe_von": "Fachperson", "fachfreigabe_am": "2026-01-02"}


class SperrenTest(unittest.TestCase):
    def setUp(self):
        ordner = tempfile.TemporaryDirectory()
        self.addCleanup(ordner.cleanup)
        self.quelle, self.ausgabe = Path(ordner.name) / "quelle", Path(ordner.name) / "ausgabe"
        self.schreibe("katalog.json", bestand.lade(BASIS / "quelle/katalog.json"))
        self.schreibe("protokolle.json", {"schema": "protokolle.v1", "version": "1.0.0", "protokolle": []})

    def schreibe(self, name, daten):
        ziel = self.quelle / name
        ziel.parent.mkdir(parents=True, exist_ok=True)
        ziel.write_bytes(bestand.als_bytes(daten))

    def protokoll(self, nr="0001", **felder):
        p = {**PROTOKOLL, **FREI, **felder}
        self.schreibe(f"revisionen/{p['id']}/{nr}.json", bestand.huelle(p))
        return p

    def pruefung(self, p, nr="0001", **felder):
        """Wie eine Person, die jedem Vorschlag zustimmt."""
        zuordnung = felder.pop("gegenanzeigen", [{**t, "schluessel": sperren.vorschlag(t["text"])} for t in sperren.teile(p)])
        self.schreibe(f"sperren/{p['id']}/{nr}.json", {
            "schema": "sperren.v1", "protokoll": p["id"], "inhalt": sperren.summe(p), "sperre": ["knie"], "begruendung": None,
            "art": "neutral", "familie": "ordnung", "alternative": None, "schritt_sekunden": [], "indirekt": False,
            "gegenanzeigen": zuordnung, "fragen_summe": sperren.fragen_summe(zuordnung),
            "geprueft_von": "Testperson", "geprueft_am": "2026-01-02", **felder})

    def exportiere(self, **optionen):
        export.exportiere(self.quelle, self.ausgabe, **optionen)
        return json.loads((self.ausgabe / "belege.json").read_text(encoding="utf-8"))

    def ohne_beleg(self, grund):
        """Der Eintrag steht nicht unter belege, auch nicht mit leerer Sperrliste, sondern mit Grund unter ungeprueft."""
        datei = self.exportiere()
        self.assertEqual(datei["belege"], [])
        self.assertEqual([u["protokoll"] for u in datei["ungeprueft"]], [PID])
        self.assertIn(grund, datei["ungeprueft"][0]["grund"])

    def test_ungeprueft_erscheint_nie_als_keine_gegenanzeige(self):
        for text in (None, "Nicht bei Knieschmerzen."):
            with self.subTest(text):
                self.protokoll(gegenanzeige=text)
                self.ohne_beleg("noch nicht geprüft")

    def test_gepruefte_sperre_hat_jedes_feld_das_sov_verlangt(self):
        p = self.protokoll(gegenanzeige="Nicht bei Knieschmerzen.")
        self.pruefung(p)
        datei = self.exportiere()
        self.assertEqual((datei["schema"], datei["quellen"], datei["ungeprueft"]), ("belege.v1", [], []))
        b = datei["belege"][0]
        self.assertEqual((b["protokoll"], b["sperre"], b["klasse"], b["note"], b["ocebm"]),
                         (PID, ["knie"], "FORSCHUNG", p["evidenz"]["note"], p["evidenz"]["stufe_cebm"]))
        self.assertLessEqual({"indirekt", "art", "familie", "alternative", "schritt_sekunden", "aussagen"}, set(b))

    def test_keine_sperre_nur_ausdruecklich_und_mit_begruendung(self):
        p = self.protokoll()
        self.pruefung(p, sperre=[])
        self.ohne_beleg("braucht eine Begründung")
        self.pruefung(p, sperre=[], begruendung="Nur Schreiben im Sitzen.")
        self.assertEqual(self.exportiere()["belege"][0]["sperre"], [])

    def test_schema_laesst_leere_sperre_ohne_begruendung_nicht_hinaus(self):
        p = self.protokoll()
        self.pruefung(p, sperre=[], begruendung="Nur Schreiben im Sitzen.")
        datei = self.exportiere()
        datei["belege"][0]["begruendung"] = None
        self.assertTrue(bestand.schema_fehler("belege.v1", datei, "belege"))

    def test_geaenderter_inhalt_verliert_die_pruefung(self):
        self.pruefung(self.protokoll())
        self.assertEqual(len(self.exportiere()["belege"]), 1)
        self.protokoll("0002", schritte=["Erfundener neuer Schritt."], version="1.1.0")
        self.ohne_beleg("seit der Prüfung der Gegenanzeigen geändert")

    def test_im_text_genannte_koerperstelle_braucht_ihre_sperre(self):
        texte = {"knie": "Bei Knieschmerzen nicht.", "handgelenk": "Schmerzen im Handgelenk", "schulter": "Schulterverletzung",
                 "huefte": "Bei Hüftschmerz", "laufen": "Wer nicht laufen soll", "ueberkopf": "Nicht über Kopf"}
        self.assertEqual(set(texte), set(sperren.SPERREN))
        for key, text in texte.items():
            with self.subTest(key):
                p = self.protokoll(gegenanzeige=text)
                self.pruefung(p, sperre=[], begruendung="Erfunden")
                self.ohne_beleg("die Sperre dafür fehlt")
                self.pruefung(p, sperre=[key])
                self.assertEqual(self.exportiere()["belege"][0]["sperre"], [key])
        self.assertIsNone(re.search(sperren.SPERREN["laufen"][1], "Bei Kreislauferkrankung oder laufender Behandlung", re.I))

    def test_abgleich_liest_jedes_warnfeld_und_jede_schreibweise(self):
        faelle = [{f: "Nicht bei Knieschmerzen."} for f in ("gegenanzeige", "hinweis", "voraussetzung")]
        faelle += [{"gegenanzeige": t} for t in (unicodedata.normalize("NFD", "Hüftoperation"), "Hueftschmerz", "Kn\u200bie", "Kein Kopfstand", "Über-Kopf-Übungen", "Über—Kopf", "Kopfstände",
                                                 unicodedata.normalize("NFD", "Handstände"), "Handstaende",
                                                 unicodedata.normalize("NFD", "Nicht über Kopf"))]
        for felder in faelle:
            with self.subTest(felder):
                self.pruefung(self.protokoll(**felder), sperre=[], begruendung="Erfunden")
                self.ohne_beleg("die Sperre dafür fehlt")

    def test_unsichtbare_zeichen_zaehlen_nicht(self):
        p = self.protokoll()
        self.pruefung(p, sperre=[], begruendung="\u200b")
        self.ohne_beleg("braucht eine Begründung")
        self.pruefung(p, geprueft_von="Cl\u200baude")
        self.ohne_beleg("Nur ein Mensch")
        self.protokoll(**{**HEIKEL, "fachfreigabe_von": "Test\u200bperson"})
        with self.assertRaisesRegex(export.Pruefung, "zwei verschiedene Personen"):
            self.exportiere()

    def test_pruefung_nicht_vor_der_fachfreigabe(self):
        self.pruefung(self.protokoll(**HEIKEL), geprueft_von="Fachperson", geprueft_am="2026-01-01")
        self.ohne_beleg("nicht vor der Fachfreigabe")

    # Schlüssel der Gesundheitsfragen
    def test_schluessel_sind_genau_die_von_sov(self):
        self.assertEqual({s["key"]: s["label"] for s in sperren.TABELLE["sperren"]}, {k: n for k, (n, _) in sperren.SPERREN.items()})
        self.assertEqual(len(sperren.SCHLUESSEL), len(sperren.SPERREN) + len(sperren.FRAGEN))

    def test_schluessel_je_teil_stehen_im_beleg(self):
        p = self.protokoll(gegenanzeige="Bluthochdruck oder Schwindel. Knieschmerzen.")
        self.pruefung(p)
        datei = self.exportiere()
        self.assertEqual({g["text"]: g["schluessel"] for g in datei["belege"][0]["gegenanzeigen"]},
                         {"Bluthochdruck": ["blutdruck"], "Schwindel": ["schwindel"], "Knieschmerzen": ["knie"]})
        self.assertEqual(datei["fragen_version"], sperren.TABELLE["version"])

    def test_der_wortabgleich_setzt_nie_selbst_einen_schluessel(self):
        p = self.protokoll(gegenanzeige="Schwindel")
        self.ohne_beleg("noch nicht geprüft")
        self.assertEqual(self.exportiere()["ungeprueft"][0]["gegenanzeigen"], [{"feld": "gegenanzeige", "text": "Schwindel", "schluessel": []}])
        self.pruefung(p, gegenanzeigen=[{"feld": "gegenanzeige", "text": "Schwindel", "schluessel": []}])
        self.ohne_beleg("ohne passenden Schlüssel: Schwindel")

    def test_unbekanntes_bleibt_zu_und_faellt_nie_weg(self):
        p = self.protokoll(gegenanzeige="Schwindel, Gewalt in der Beziehung oder Atembeschwerden.", hinweis="Bei Epilepsie erst fragen.")
        self.pruefung(p)
        self.ohne_beleg("ohne passenden Schlüssel: Gewalt in der Beziehung, Atembeschwerden")
        self.assertEqual({g["text"]: g["schluessel"] for g in self.exportiere()["ungeprueft"][0]["gegenanzeigen"]},
                         {"Schwindel": ["schwindel"], "Gewalt in der Beziehung": [], "Atembeschwerden": [], "Bei Epilepsie erst fragen": ["krampf"]})

    def test_jeder_gesetzte_schluessel_kommt_im_beleg_an(self):
        """SOV fragt nach den Schlüsseln, nicht nach dem Text der Gegenanzeige. Fehlt einer im Beleg, bliebe die Frage ungestellt."""
        for felder, keys in (({"hinweis": "Nicht bei Herzkrankheit."}, {"herz"}), ({"voraussetzung": "Nicht schwanger"}, {"schwangerschaft"}),
                             ({"gegenanzeige": "Schwindel", "hinweis": "Nicht bei Herzkrankheit."}, {"schwindel", "herz"})):
            with self.subTest(felder):
                p = self.protokoll(**felder)
                self.pruefung(p)
                self.assertEqual({k for g in self.exportiere()["belege"][0]["gegenanzeigen"] for k in g["schluessel"]}, keys)
                self.pruefung(p, gegenanzeigen=[{**t, "schluessel": []} for t in sperren.teile(p)])
                self.ohne_beleg("ohne passenden Schlüssel")
        weitere = [{"feld": "gegenanzeige", "text": "Glaukom", "schluessel": ["augen", "herz"]}]
        self.pruefung(self.protokoll(gegenanzeige="Glaukom"), gegenanzeigen=weitere)
        self.assertEqual(self.exportiere()["belege"][0]["gegenanzeigen"], weitere)

    def test_kooperation_ist_keine_operation(self):
        for text, keys in (("Übung in Kooperation mit einer zweiten Person", []), ("Kooperativ üben", []), ("Kooperation nach Operation", ["operation"]),
                           ("Kooperationsoperation", ["operation"]), ("Nicht nach einer Risikooperation", ["operation"]), ("Hochrisikooperation", ["operation"]), ("Schulteroperation", ["schulter", "operation"]), ("Kooperation bei Herzschwäche", ["herz"])):
            with self.subTest(text):
                self.assertEqual(sperren.vorschlag(text), keys)
                self.assertEqual(len(sperren.teile(self.protokoll(gegenanzeige=None, hinweis=text + "."))), bool(keys))
        self.pruefung(self.protokoll(gegenanzeige="Bluthochdruck", hinweis="Übung in Kooperation mit einer zweiten Person."))
        self.assertEqual([g["text"] for g in self.exportiere()["belege"][0]["gegenanzeigen"]], ["Bluthochdruck"])

    def test_ein_warnsatz_im_hinweis_zaehlt_ganz(self):
        for hinweis in ("Nicht bei Glaukom oder Thrombose. Trink Wasser.", "Nicht bei Glaukom, z. B. auch nicht bei Thrombose. Trink Wasser."):
            with self.subTest(hinweis):
                self.pruefung(self.protokoll(gegenanzeige="Glaukom", hinweis=hinweis))
                self.ohne_beleg("Thrombose")
                self.assertNotIn("Wasser", json.dumps(self.exportiere()))

    def test_werkstatt_sucht_breiter_als_sov(self):
        for satz, key in (("Nicht bei Herzschwäche.", "herz"), ("Nicht nach einer Operation.", "operation"), ("Nicht bei akuter Entzündung.", "akut"),
                          ("Nicht bei Verletzung in der Vorgeschichte.", "operation"), ("Nicht bei Suchterkrankung.", None)):
            for feld in ("hinweis", "voraussetzung"):
                with self.subTest(satz=satz, feld=feld):
                    self.assertFalse(any(m in satz.lower() for f in sperren.TABELLE["fragen"] for m in f["muster"]))
                    self.assertEqual(sperren.vorschlag(satz), [key] if key else [])
                    p, teil = self.protokoll(gegenanzeige=None, **{feld: "Setz dich hin. " + satz}), {"feld": feld, "text": satz.rstrip(".")}
                    self.pruefung(p, sperre=[], begruendung="Erfunden", gegenanzeigen=[{**teil, "schluessel": []}])
                    self.ohne_beleg(sperren.UNBEKANNT + teil["text"])
                    if key:
                        self.pruefung(p, sperre=[], begruendung="Erfunden")
                        self.assertEqual(self.exportiere()["belege"][0]["gegenanzeigen"], [{**teil, "schluessel": [key]}])

    def test_zweites_netz_von_sov(self):
        for text, key, feld, offen in (("Schwanger", "schwangerschaft", "hinweis", None), ("Krampfanfall", "krampf", "gegenanzeige", None),
                                       ("Epileptischer Anfall", "krampf", "hinweis", None), ("Asthmaanfall", "krampf", "hinweis", "anfall"),
                                       ("Schulteroperation", "operation", "hinweis", "operation"),
                                       ("Anfall", "krampf", "hinweis", "anfall"), ("Nach OP", "operation", "hinweis", "op"),
                                       ("Herzschwäche", "herz", "voraussetzung", "herz"), ("Herzschwäche", "herz", "gegenanzeige", "keine eigene Frage"),
                                       ("Akute Krise", "akut", "hinweis", "krise"), ("Handstände", "ueberkopf", "gegenanzeige", "keine eigene Frage"), ("Operation am Knie", "operation", "hinweis", None)):
            with self.subTest(text=text, feld=feld):
                p = self.protokoll(**{**dict.fromkeys(sperren.TEXTE), feld: text + "."})
                self.assertEqual([t["text"] for t in sperren.teile(p)], [text])
                grund = sperren.sov_gruende(p, {"gegenanzeigen": [{"feld": feld, "text": text, "schluessel": [key]}]})
                self.assertEqual(grund, [g] if (g := sperren.sov_sperrt({"feld": feld, "text": text})) else [])
                self.assertEqual(bool(grund), offen is not None)
                self.assertIn(offen or "", " ".join(grund))
        self.assertEqual(sperren.netz_offen("Krampfanfall", ["herz"]), ["anfall"])  # Nur der passende Schlüssel deckt ab.
        self.assertEqual(sperren.netz_offen("Krampfanfall, Anfall", ["krampf"]), ["anfall"])  # Und nur genau die Stelle.
        self.assertEqual(sperren.netz_offen("Kooperation, kooperativ, Galopp", []), [])
        for text in ("Kooperation nach Operation", "Risikooperation", "Hochrisikooperation", "Schulteroperation"):  # Ausnahme nur am Wortanfang.
            self.assertEqual(sperren.netz_offen(text, []), ["operation"], text)

    def test_sov_gruende_am_ganzen_eintrag(self):
        leer = dict.fromkeys(sperren.TEXTE)
        heil = self.protokoll(**{**leer, "heilkunde_bezug": True})
        for d in (None, {"gegenanzeigen": []}):  # Vor und nach der Prüfung, auch ohne einen einzigen Teil.
            self.assertEqual(sperren.sov_gruende(heil, d), [sperren.HEILKUNDE])
        self.assertEqual(sperren.sov_gruende(self.protokoll(**leer), None), [])
        p = self.protokoll(**{**leer, "hinweis": "Grüner", "voraussetzung": "Star"})
        self.assertIn("Augen", " ".join(sperren.sov_gruende(p, {"gegenanzeigen": []})))
        for text, treffer in (("Laufen¹", True), ("joggen_", True), ("Rennen", True), ("Verlaufen", False), ("Laufende", False)):
            with self.subTest(text):
                self.assertEqual("laufen" in sperren.vorschlag(text), treffer)

    def test_neuer_wortlaut_einer_benutzten_frage_verlangt_eine_neue_pruefung(self):
        self.pruefung(self.protokoll(gegenanzeige="Glaukom"))
        for key, bleibt in (("herz", 1), ("augen", 0)):
            with self.subTest(key), unittest.mock.patch.dict(sperren.FRAGEN[key], frage="Anders gefragt?"):
                self.assertEqual(len(self.exportiere()["belege"]), bleibt)
                if not bleibt:
                    self.ohne_beleg("Gesundheitsfragen haben sich geändert")

    def test_zuordnung_muss_vollstaendig_und_echt_sein(self):
        p = self.protokoll(gegenanzeige="Schwindel bei Bluthochdruck, Gewalt")
        ganz = [{**t, "schluessel": sperren.vorschlag(t["text"]) or ["schwindel"]} for t in sperren.teile(p)]
        self.pruefung(p, gegenanzeigen=ganz)
        self.assertEqual(len(self.exportiere()["belege"]), 1)
        faelle = {"nennt auch Schwindel": [{**ganz[0], "schluessel": ["blutdruck"]}, ganz[1]], "Unbekannter Schlüssel gewalt": [ganz[0], {**ganz[1], "schluessel": ["gewalt"]}],
                  "braucht die Sperre Schulter": [ganz[0], {**ganz[1], "schluessel": ["schulter"]}], "passt nicht zum Text": ganz[:1]}
        for grund, liste in faelle.items():
            with self.subTest(grund):
                self.pruefung(p, gegenanzeigen=liste)
                self.ohne_beleg(grund)

    def test_pruefung_ohne_zuordnung_bleibt_lesbar_aber_unbekannt(self):
        p = self.protokoll(gegenanzeige="Schwindel")
        self.pruefung(p)
        pfad = self.quelle / f"sperren/{PID}/0001.json"
        d = json.loads(pfad.read_text(encoding="utf-8"))
        del d["gegenanzeigen"], d["fragen_summe"]
        pfad.write_bytes(bestand.als_bytes(d))
        self.ohne_beleg("ohne passenden Schlüssel: Schwindel")

    def test_ein_heikler_eintrag_braucht_trotz_schluessel_die_fachperson(self):
        p = self.protokoll(**HEIKEL, gegenanzeige="Schwindel")
        self.pruefung(p)
        self.ohne_beleg("dieselbe Fachperson")
        self.pruefung(p, geprueft_von="Fachperson")
        self.assertEqual(len(self.exportiere()["belege"]), 1)

    def test_nur_ein_mensch_und_bei_heiklem_nur_die_fachperson(self):
        self.pruefung(self.protokoll(), geprueft_von="Claude")
        self.ohne_beleg("Nur ein Mensch")
        p = self.protokoll(**HEIKEL)
        self.pruefung(p)
        self.ohne_beleg("dieselbe Fachperson")
        self.pruefung(p, geprueft_von="fachperson ")
        self.assertEqual(len(self.exportiere()["belege"]), 1)

    def test_alternative_nur_wenn_sie_selbst_offen_ist(self):
        self.pruefung(self.protokoll(), alternative="erfunden-zwei")
        zwei = self.protokoll(id="erfunden-zwei")
        self.assertIsNone(self.exportiere()["belege"][0]["alternative"])
        self.pruefung(zwei)
        self.assertIsNone(self.exportiere()["belege"][0]["alternative"])  # Beide sperren bei Knie.
        self.pruefung(zwei, sperre=["schulter"])
        self.assertEqual(self.exportiere()["belege"][0]["alternative"], "erfunden-zwei")

    def test_zurueckgezogen_hat_keinen_beleg_und_entwurf_nur_im_testexport(self):
        self.pruefung(self.protokoll())
        vorher = self.exportiere()
        self.protokoll("0002", status="zurueckgezogen", zurueckgezogen_von="Testperson", zurueckgezogen_am="2026-01-03", rueckzug_grund="Erfunden")
        datei = self.exportiere()
        self.assertEqual((datei["belege"], datei["ungeprueft"]), ([], []))
        self.assertNotEqual(vorher["version"], datei["version"])
        self.schreibe("entwuerfe/erfunden-zwei.json", bestand.huelle({**PROTOKOLL, "id": "erfunden-zwei"}))
        self.assertEqual(self.exportiere()["ungeprueft"], [])
        self.assertEqual(self.exportiere(mit_entwuerfen=True)["ungeprueft"][0]["protokoll"], "erfunden-zwei")

    def test_kaputte_pruefung_haelt_den_export_an(self):
        p = self.protokoll()
        for felder in ({"sperre": ["ellenbogen"]}, {"sperre": None}, {"protokoll": "anderes"}, {"geprueft_von": " "}):
            with self.subTest(felder):
                self.pruefung(p, **felder)
                with self.assertRaises(export.Pruefung):
                    self.exportiere()
        self.assertFalse(self.ausgabe.exists())


if __name__ == "__main__":
    unittest.main()
