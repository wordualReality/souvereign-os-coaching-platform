import copy
import http.client
import json
import shutil
import sys
import tempfile
import threading
import unittest
from pathlib import Path

APP = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(APP))
import werkstatt  # noqa: E402
from ablage import Abgelehnt, Ablage, gegenanzeigen, kdb, regeln  # noqa: E402

KDB = werkstatt.REPO / "kdb/katalog"
BEISPIEL = kdb.lade(KDB / "tests/beispiel.json")["protokolle"][0]
TAG = "2026-01-02"


class Basis(unittest.TestCase):
    def setUp(self):
        ordner = tempfile.TemporaryDirectory()
        self.addCleanup(ordner.cleanup)
        self.quelle = Path(ordner.name) / "quelle"
        shutil.copytree(KDB / "quelle", self.quelle)
        for name in ("revisionen", "stichproben", "entwuerfe", "sperren"):
            shutil.rmtree(self.quelle / name, ignore_errors=True)
        (self.quelle / "entwuerfe").mkdir()
        (self.quelle / "ressourcen.json").unlink()  # ihre Verweise zeigen auf die entfernten Entwürfe
        (self.quelle / "entwuerfe/beispiel-tagesfokus.json").write_bytes(kdb.als_bytes(kdb.huelle(BEISPIEL)))
        self.a = Ablage(self.quelle, Path(ordner.name) / "ausgabe", Path(ordner.name) / "test")

    def neu(self, titel, **felder):
        p = {k: v for k, v in copy.deepcopy(BEISPIEL).items() if k != "id"}
        return self.a.speichern({**p, "titel": titel, **felder})["id"]

    def koerper(self, **felder):
        return self.neu("Erfundene Bewegung", **{
            "area": "BODY", "modul": "MOVEMENT_OS", "gegenanzeige": "Erfunden",
            "hinweis": f"{regeln.BODY_HINWEIS}. {regeln.BERATUNGSSATZ}", **felder})

    def stand(self, pid):
        return self.a.protokoll(pid)["stand"]

    def frei(self, pid, name="Testperson"):
        if not self.a.protokoll(pid)["stufe"]:
            self.a.stufe(pid, "einstieg")
        return self.a.freigabe(pid, self.stand(pid), name, TAG, False)

    def abgelehnt(self, text, aktion, *args, **kwargs):
        with self.assertRaisesRegex(Abgelehnt, text):
            aktion(*args, **kwargs)

    def dateien(self):
        return {str(p.relative_to(self.quelle)): p.read_bytes() for p in self.quelle.rglob("*") if p.is_file()}


class AblageTest(Basis):
    def test_fragen_ohne_antwort_aus_arcava(self):
        datei = self.quelle.parent / "store.json"
        self.assertEqual(self.a.stand()["luecken"], [])
        self.a.arcava = datei
        self.assertIn("nicht lesbar", self.a.stand()["luecken_fehler"])
        datei.write_text(json.dumps({"clients": [{"name": "Erfundener Mensch"}], "kdb_luecken": [
            {"id": "1", "text": "Erfundene  Frage", "created_at": "2027-01-02T08:00:00Z", "client_id": "c1"}]}))
        vorher, stand = datei.read_bytes(), self.a.stand()
        self.assertEqual(stand["luecken"], [{"text": "Erfundene Frage", "am": "2027-01-02"}])
        self.assertNotIn("Erfundener Mensch", json.dumps(stand, ensure_ascii=False))
        self.a.thema("Anderer Titel", "erfundene frage", "MIND", None, "breite")
        self.assertEqual(self.a.stand()["luecken"], [])
        self.assertEqual(datei.read_bytes(), vorher)

    def test_durchlauf_freigeben_und_exportieren(self):
        pid = "beispiel-tagesfokus"
        self.assertEqual(self.a.exportiere()["anzahl"], 0)
        self.assertEqual(self.frei(pid)["version"], "1.0.0")
        self.assertEqual(self.a.exportiere()["anzahl"], 1)
        for name in ("protokolle.json", "protokolle.v1_1.json"):
            p = kdb.lade(self.a.ausgabe / name)["protokolle"][0]
            self.assertEqual((p["id"], p["status"], p["geprueft_von"], p["geprueft_am"]), (pid, "geprueft", "Testperson", TAG))
        self.assertFalse((self.quelle / f"entwuerfe/{pid}.json").exists())
        self.assertEqual([r["protokoll"]["status"] for r in self.a.protokoll(pid)["verlauf"]], ["entwurf", "geprueft"])

    def test_stand_liefert_suchtext_und_offene_gegenanzeigen(self):
        e = next(e for e in self.a.stand()["eintraege"] if e["id"] == BEISPIEL["id"])
        self.assertIn("Trage dafür eine feste Zeit in den Kalender ein.", e["suchtext"])
        self.assertIn("Does time management work", e["suchtext"])
        self.assertFalse(e["gegenanzeigen_geprueft"])

    def test_ablehnung_schreibt_nichts(self):
        vorher = self.dateien()
        ohne = {**BEISPIEL, "quellen": [], "aussagen": [], "quelle": None}
        self.abgelehnt("Area BODY braucht", self.koerper, hinweis=None)
        self.abgelehnt("Beratung", self.koerper, hinweis=regeln.BODY_HINWEIS)
        self.abgelehnt("gibt es schon", self.a.speichern, BEISPIEL)
        self.abgelehnt("darf nicht leer sein", self.a.speichern, {**ohne, "schritte": []}, self.stand(BEISPIEL["id"]))
        self.assertEqual(vorher, self.dateien())

    def test_freigabe_ohne_quelle(self):
        pid = self.neu("Ohne Quelle", quellen=[], aussagen=[], quelle=None)
        self.assertTrue(self.a.protokoll(pid)["freigabe_fehler"])
        self.abgelehnt("mindestens eine Quelle", self.frei, pid)

    def test_client_kann_sich_nicht_selbst_freigeben(self):
        pid = self.neu("Vorgetäuscht", status="geprueft", geprueft_von="Testperson", geprueft_am=TAG, version="9.0.0",
                       fachfreigabe_von="Erfunden", fachfreigabe_am=TAG)
        p = self.a.protokoll(pid)["protokoll"]
        self.assertEqual((p["status"], p["geprueft_von"], p["fachfreigabe_von"], p["version"]), ("entwurf", None, None, "0.1.0"))

    def test_ki_und_leerer_name_und_zukunft(self):
        self.abgelehnt("Nur ein Mensch", self.frei, BEISPIEL["id"], "Claude")
        self.abgelehnt("Name fehlt", self.frei, BEISPIEL["id"], " ")
        self.abgelehnt("Zukunft", self.a.freigabe, BEISPIEL["id"], self.stand(BEISPIEL["id"]), "Testperson", "2999-01-01")

    def test_heikel_braucht_fachperson_und_zweite_person(self):
        pid = self.koerper()
        self.abgelehnt("braucht fachfreigabe_von", self.frei, pid)
        self.a.fachfreigabe(pid, self.stand(pid), "Erfundene Fachperson", TAG)
        self.abgelehnt("zwei verschiedene Personen", self.frei, pid, "Erfundene Fachperson")
        self.assertEqual(self.frei(pid)["version"], "1.0.0")

    def test_aenderung_hebt_fachfreigabe_auf(self):
        pid = self.koerper()
        self.a.fachfreigabe(pid, self.stand(pid), "Erfundene Fachperson", TAG)
        d = self.a.protokoll(pid)
        self.a.speichern({**d["protokoll"], "titel": "Geändert"}, d["stand"])
        self.abgelehnt("braucht fachfreigabe_von", self.frei, pid)

    def test_freigabe_gilt_nur_fuer_den_gelesenen_stand(self):
        pid, alt = BEISPIEL["id"], self.stand(BEISPIEL["id"])
        self.a.speichern({**BEISPIEL, "titel": "Geändert"}, alt)
        self.abgelehnt("inzwischen geändert", self.a.freigabe, pid, alt, "Testperson", TAG)

    def test_neue_revision_laesst_alte_stehen(self):
        pid = BEISPIEL["id"]
        self.frei(pid)
        alt = {k: v for k, v in self.dateien().items() if k.startswith("revisionen/")}
        d = self.a.protokoll(pid)
        self.a.speichern({**d["protokoll"], "titel": "Zweite Fassung"}, d["stand"])
        self.a.exportiere()
        self.assertEqual(kdb.lade(self.a.ausgabe / "protokolle.json")["protokolle"][0]["titel"], BEISPIEL["titel"])
        self.assertEqual(self.frei(pid)["version"], "1.1.0")
        neu = self.dateien()
        self.assertTrue(alt and all(neu[k] == v for k, v in alt.items()))

    def test_strittig_sperrt_freigabe_und_zeit_erinnert(self):
        pid = BEISPIEL["id"]
        def setze(**angaben):
            d = self.a.protokoll(pid)
            self.a.speichern({**d["protokoll"], "angaben": angaben}, d["stand"])
        def zeile():
            return next(e for e in self.a.stand()["eintraege"] if e["id"] == pid)
        setze(pruefen_nach_monaten=12, strittig="Erfundene Streitfrage.")
        self.abgelehnt("Strittig", self.frei, pid)
        self.assertIsNone(zeile()["pruefen_bis"])
        setze(pruefen_nach_monaten=12)
        self.frei(pid)
        self.assertEqual(zeile()["pruefen_bis"], f"{int(TAG[:4]) + 1}{TAG[4:]}")

    def test_rueckzug_bleibt_im_export(self):
        pid = BEISPIEL["id"]
        self.abgelehnt("Nur ein freigegebener", self.a.rueckzug, pid, "Testperson", TAG, "Grund")
        self.frei(pid)
        self.abgelehnt("Grund fehlt", self.a.rueckzug, pid, "Testperson", TAG, "")
        self.a.rueckzug(pid, "Testperson", TAG, "Erfundener Grund")
        self.a.exportiere()
        self.assertEqual(kdb.lade(self.a.ausgabe / "protokolle.json")["protokolle"][0]["status"], "zurueckgezogen")

    def test_v1_entwurf_laesst_sich_weiterbearbeiten(self):
        d = self.a.protokoll("beispiel-schreibtisch")
        self.a.speichern({**d["protokoll"], "titel": "Neu"}, d["stand"])
        self.assertEqual([r["nr"] for r in self.a.protokoll("beispiel-schreibtisch")["verlauf"]], ["v1", "offen"])
        self.assertEqual(self.a.exportiere(True)["anzahl"], 3)

    # Stufen und Grundpfeiler
    def test_ohne_stufe_keine_freigabe(self):
        pid = self.neu("Erfunden ohne Stufe")
        vorher = self.dateien()
        self.assertIn("Stufe fehlt", "".join(self.a.protokoll(pid)["freigabe_fehler"]))
        self.abgelehnt("Stufe fehlt", self.a.freigabe, pid, self.stand(pid), "Testperson", TAG)
        self.abgelehnt("drei Stufen", self.a.stufe, pid, "profi")
        self.abgelehnt("gibt es nicht", self.a.stufe, "fehlt", "mittel")
        self.assertEqual(vorher, self.dateien())
        self.a.stufe(pid, "mittel")
        self.a.stufe(pid, "einstieg")
        self.assertEqual((self.a.protokoll(pid)["stufe"], self.a.protokoll(pid)["freigabe_fehler"]), ("einstieg", []))

    def test_grundpfeiler_stufe_laesst_sich_nicht_anheben(self):
        (self.quelle / "entwuerfe/pause-ohne-handy.json").write_bytes((KDB / "quelle/entwuerfe/pause-ohne-handy.json").read_bytes())
        self.abgelehnt("muss die Stufe einstieg haben", self.a.stufe, "pause-ohne-handy", "mittel")

    def test_grundpfeiler_freigeben(self):
        shutil.copytree(KDB / "quelle/entwuerfe", self.quelle / "entwuerfe", dirs_exist_ok=True)
        b = next(b for b in self.a.stand()["stufen"]["bereiche"] if b["area"] == "MIND")
        self.abgelehnt("Nur ein Mensch", self.a.grundpfeiler_freigabe, "MIND", b["stand"], "Claude", TAG)
        self.abgelehnt("inzwischen geändert", self.a.grundpfeiler_freigabe, "MIND", "alt", "Testperson", TAG)
        self.a.grundpfeiler_freigabe("MIND", b["stand"], "Testperson", TAG)
        self.a.exportiere()
        self.assertEqual([x["area"] for x in kdb.lade(self.a.ausgabe / "stufen.json")["bereiche"]], ["MIND"])
        self.abgelehnt("nichts freizugeben", self.a.grundpfeiler_freigabe, "MIND", b["stand"], "Testperson", TAG)

    def test_freigabe_fragt_nach_luftanhalten(self):
        pid = self.neu("Erfundene Übung")
        self.a.stufe(pid, "einstieg")
        vorher = self.dateien()
        for antwort in (None, "nein", 0):
            self.abgelehnt("Beantworte zuerst", self.a.freigabe, pid, self.stand(pid), "Testperson", TAG, antwort)
        self.abgelehnt("nur_im_weg: Erfundene Übung", self.a.freigabe, pid, self.stand(pid), "Testperson", TAG, True)
        self.assertEqual(vorher, self.dateien())
        self.a.freigabe(pid, self.stand(pid), "Testperson", TAG, False)

    # Sammelfreigabe
    def test_sammelfreigabe_erst_nach_gelesener_stichprobe(self):
        ids = [BEISPIEL["id"]] + [self.neu(f"Erfundener Eintrag {i}") for i in range(6)]
        for i in ids:
            self.a.stufe(i, "einstieg")
        s = self.a.stichprobe_ziehen(ids)
        self.assertEqual(len(s["gezogen"]), 2)  # 7 Einträge, mindestens jeder fünfte
        self.assertEqual(self.a.stichprobe_ziehen(ids)["id"], s["id"])  # kein neues Los für dieselbe Menge
        self.abgelehnt("Erst die Stichprobe", self.a.sammelfreigabe, s["id"], "Testperson", TAG)
        self.a.stichprobe_gelesen(s["id"], s["gezogen"][0])
        self.abgelehnt("Erst die Stichprobe", self.a.sammelfreigabe, s["id"], "Testperson", TAG)
        nicht_gezogen = next(i for i in ids if i not in s["gezogen"])
        self.abgelehnt("gehört nicht", self.a.stichprobe_gelesen, s["id"], nicht_gezogen)
        self.a.stichprobe_gelesen(s["id"], s["gezogen"][1])
        self.abgelehnt("Beantworte zuerst", self.a.sammelfreigabe, s["id"], "Testperson", TAG)
        self.abgelehnt("einzeln frei", self.a.sammelfreigabe, s["id"], "Testperson", TAG, True)
        self.assertEqual(self.a.sammelfreigabe(s["id"], "Testperson", TAG, False)["anzahl"], 7)
        self.assertEqual(self.a.exportiere()["anzahl"], 7)
        for p in kdb.lade(self.a.ausgabe / "protokolle.v1_1.json")["protokolle"]:
            self.assertEqual((p["freigabe_art"], p["stichprobe"], p["geprueft_von"], p["geprueft_am"]), ("stichprobe", s["id"], "Testperson", TAG))
        self.abgelehnt("schon abgeschlossen", self.a.sammelfreigabe, s["id"], "Testperson", TAG)

    def test_stichprobe_nie_mit_heiklen_oder_geaenderten(self):
        self.abgelehnt("keine Sammelfreigabe", self.a.stichprobe_ziehen, [self.koerper()])
        self.abgelehnt("auswählen", self.a.stichprobe_ziehen, [])
        pid = BEISPIEL["id"]
        s = self.a.stichprobe_ziehen([pid])
        self.a.stichprobe_gelesen(s["id"], pid)
        self.a.speichern({**BEISPIEL, "titel": "Nachträglich geändert"}, self.stand(pid))
        self.abgelehnt("nach dem Ziehen geändert", self.a.sammelfreigabe, s["id"], "Testperson", TAG)

    def test_veraltete_stichprobe_laesst_sich_verwerfen(self):
        ids = [BEISPIEL["id"]] + [self.neu(f"Erfundener Eintrag {i}") for i in range(5)]
        for i in ids:
            self.a.stufe(i, "einstieg")
        s = self.a.stichprobe_ziehen(ids)
        self.assertEqual(self.a.stand()["stichproben"][0]["veraltet"], [])
        self.abgelehnt("gilt noch", self.a.stichprobe_verwerfen, s["id"])  # sonst ließe sich eine bequemere ziehen
        self.frei(ids[0])
        self.assertEqual(self.a.stand()["stichproben"][0]["veraltet"], [ids[0]])
        self.a.stichprobe_verwerfen(s["id"])
        self.assertEqual(self.a.stand()["stichproben"], [])
        self.assertTrue((self.quelle / f"stichproben/{s['id']}.json").exists())
        self.abgelehnt("wurde verworfen", self.a.sammelfreigabe, s["id"], "Testperson", TAG)
        self.assertNotEqual(self.a.stichprobe_ziehen(ids[1:])["id"], s["id"])

    def test_abgelegter_entwurf_mit_leerem_schritt(self):
        pfad = self.quelle / "entwuerfe/beispiel-tagesfokus.json"
        pfad.write_bytes(kdb.als_bytes(kdb.huelle({**BEISPIEL, "schritte": ["Echter Schritt", "   "]})))
        self.abgelehnt("darf nicht leer sein", self.frei, BEISPIEL["id"])

    # Listen und Anzeige
    def test_thema_wird_mit_protokoll_geschlossen(self):
        t = self.a.thema("Größere Pause", "Wie lang?", "WORK", None, "breite")
        self.assertEqual(t["id"], "groessere-pause")
        offen = lambda: next(x["offen"] for x in self.a.stand()["themen"] if x["id"] == t["id"])  # noqa: E731
        self.assertTrue(offen())
        self.neu("Größere Pause", id=t["id"])
        self.assertFalse(offen())
        self.abgelehnt("gehört nicht zur Area", self.a.thema, "Falsch", "Frage", "HOME", "MOVEMENT_OS", "sov")

    def test_quelle_wird_geprueft(self):
        gut = {k: v for k, v in BEISPIEL["quellen"][0].items() if k != "id"}
        self.assertTrue(self.a.neue_quelle(gut)["id"])
        self.abgelehnt("Format doi", self.a.neue_quelle, {**gut, "kennung": {"art": "doi", "wert": "falsch"}})
        self.abgelehnt("erlaubt die Nutzung", self.a.neue_quelle, {**gut, "lizenz": "unbekannt"})

    def test_kaputter_entwurf_wird_angezeigt_und_sperrt_export(self):
        (self.quelle / "entwuerfe/kaputt.json").write_text('{"schema": "protokolle.v1_1"}', encoding="utf-8")
        self.assertEqual([d["id"] for d in self.a.stand()["defekt"]], ["kaputt"])
        self.abgelehnt("Feld fehlt", self.a.exportiere)

    def test_recherche_auftrag_ist_ausgefuellt(self):
        text = self.a.recherche("fokusblock")["text"]
        self.assertIn("ID: fokusblock", text)
        self.assertIn("entwuerfe/fokusblock.json", text)
        self.assertNotIn("{{", text)
        self.assertNotIn("```", text)

    def test_jeder_schluessel_hat_eine_deutsche_bezeichnung(self):
        namen, katalog = kdb.lade(APP / "statisch/bezeichnungen.json"), kdb.lade(KDB / "quelle/katalog.json")
        for liste in ("areas", "domains", "module"):
            self.assertEqual(set(namen[liste]), {e["key"] for e in katalog[liste]})


class ServerTest(Basis):
    def setUp(self):
        super().setUp()
        self.server = werkstatt.baue_server(self.a)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.port = self.server.server_address[1]

    def anfrage(self, art, pfad, daten=None, **kopf):
        v = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        self.addCleanup(v.close)
        kopf = {"Content-Type": "application/json", **{k.replace("_", "-"): w for k, w in kopf.items()}}
        v.request(art, pfad, json.dumps(daten) if daten is not None else None, kopf)
        antwort = v.getresponse()
        return antwort.status, antwort.read()

    def test_nur_auf_diesem_rechner(self):
        self.assertEqual(self.server.server_address[0], "127.0.0.1")

    def test_seiten_und_stand(self):
        for pfad in werkstatt.STATISCH:
            self.assertEqual(self.anfrage("GET", pfad)[0], 200, pfad)
        self.assertEqual(self.anfrage("GET", "/api/stand")[0], 200)
        for pfad in ("/werkstatt.py", "/../ablage.py", "/api/protokoll/..%2f..%2fx"):
            self.assertNotEqual(self.anfrage("GET", pfad)[0], 200, pfad)

    def test_fremde_seite_kann_nichts_ausloesen(self):
        daten = {"mit_entwuerfen": False}
        self.assertEqual(self.anfrage("POST", "/api/exportiere", daten, Origin="https://boese.example")[0], 403)
        self.assertEqual(self.anfrage("POST", "/api/exportiere", daten, Host="boese.example")[0], 403)
        self.assertEqual(self.anfrage("POST", "/api/exportiere", daten, Content_Type="text/plain")[0], 403)
        self.assertEqual(self.anfrage("GET", "/api/stand", Host="boese.example")[0], 403)
        self.assertFalse(self.a.ausgabe.exists())

    def test_falsche_anfragen_brechen_den_server_nicht(self):
        for pfad, daten, code in (("/api/_schreibe", {}, 404), ("/api/freigabe", {}, 400), ("/api/freigabe", [1], 400),
                                  ("/api/speichern", {"protokoll": {"titel": 5}}, 422), ("/api/thema", dict.fromkeys(
                                      ("titel", "frage", "area", "modul", "reihe"), 5), 400)):
            with self.subTest(pfad=pfad, daten=daten):
                self.assertEqual(self.anfrage("POST", pfad, daten)[0], code)


class SperrenTest(Basis):
    def pruefe(self, pid, stand=None, **felder):
        self.a.sperren_pruefen(pid, stand or self.stand(pid), **{
            "name": "Testperson", "datum": TAG, "sperre": ["knie"], "begruendung": "", "art": "neutral", "familie": "ordnung",
            "alternative": None, "schritt_sekunden": [], "indirekt": False, **felder})

    def belege(self):
        ungeprueft = self.a.exportiere()["ungeprueft"]
        return {b["protokoll"]: b["sperre"] for b in kdb.lade(self.a.ausgabe / "belege.json")["belege"]}, ungeprueft

    def test_ungeprueft_bleibt_sichtbar_bis_ein_mensch_prueft(self):
        pid = "beispiel-tagesfokus"
        self.frei(pid)
        self.assertIn("noch nicht geprüft", self.a.protokoll(pid)["sperren_grund"])
        self.assertEqual(self.belege(), ({}, [pid]))
        vorher = self.dateien()
        self.abgelehnt("braucht eine Begründung", self.pruefe, pid, sperre=[])
        self.abgelehnt("Nur ein Mensch", self.pruefe, pid, name="Claude")
        self.abgelehnt("Alternative gibt es nicht", self.pruefe, pid, alternative="fehlt")
        self.abgelehnt("ist nicht erlaubt", self.pruefe, pid, sperre=["ellenbogen"])
        self.abgelehnt("inzwischen geändert", self.pruefe, pid, stand="alt")
        self.assertEqual(vorher, self.dateien())
        self.pruefe(pid)
        self.assertEqual(self.belege(), ({pid: ["knie"]}, []))
        self.pruefe(pid, sperre=[], begruendung="Nur Schreiben im Sitzen.")
        self.assertEqual(self.belege(), ({pid: []}, []))
        self.assertEqual(len(list((self.quelle / f"sperren/{pid}").iterdir())), 2)

    def test_pruefung_am_entwurf_gilt_nach_der_freigabe_und_endet_mit_der_naechsten_aenderung(self):
        pid = "beispiel-tagesfokus"
        self.pruefe(pid)
        self.frei(pid)
        self.assertEqual(self.belege(), ({pid: ["knie"]}, []))
        self.a.speichern({**self.a.protokoll(pid)["protokoll"], "haeufigkeit": "jeden zweiten Tag"}, self.stand(pid))
        self.assertIn("geändert", self.a.protokoll(pid)["sperren_grund"])
        self.assertEqual(self.belege(), ({pid: ["knie"]}, []))  # Die freigegebene Version ist unverändert.
        self.frei(pid)
        self.assertEqual(self.belege(), ({}, [pid]))

    def test_heilkunde_nennt_die_sperre_in_sov_vor_und_nach_der_pruefung(self):
        pid = self.koerper(heilkunde_bezug=True)
        self.assertEqual(self.a.protokoll(pid)["sov_gruende"], [gegenanzeigen.HEILKUNDE])
        self.a.fachfreigabe(pid, self.stand(pid), "Fachperson", TAG)
        self.pruefe(pid, name="Fachperson")
        self.assertEqual(self.a.protokoll(pid)["sov_gruende"], [gegenanzeigen.HEILKUNDE])

    def test_heikles_prueft_die_fachperson_der_fachfreigabe(self):
        pid = self.koerper()
        self.abgelehnt("erst die Fachfreigabe", self.pruefe, pid)
        self.a.fachfreigabe(pid, self.stand(pid), "Fachperson", TAG)
        self.abgelehnt("dieselbe Fachperson", self.pruefe, pid)
        self.pruefe(pid, name="Fachperson")
        self.frei(pid)
        self.assertEqual(self.belege(), ({}, [pid]))  # Der Text "Erfunden" hat noch keinen Schlüssel.
        self.assertEqual(self.a.protokoll(pid)["gegenanzeigen"], [{"feld": "gegenanzeige", "text": "Erfunden", "schluessel": [], "vorschlag": [],
             "sov_sperrt": "„Erfunden“: SOV hat dafür keine eigene Frage"}])
        self.assertEqual(self.a.protokoll(pid)["sov_gruende"], [])  # Ohne Schlüssel nennt es schon sperren_offen.
        self.pruefe(pid, name="Fachperson", zuordnung=[{"feld": "gegenanzeige", "text": "Erfunden", "schluessel": ["knie"]}])
        self.assertEqual(self.belege(), ({pid: ["knie"]}, []))
        self.assertEqual(self.a.protokoll(pid)["sov_gruende"], ["„Erfunden“: SOV hat dafür keine eigene Frage"])
        self.pruefe(pid, name="Fachperson", zuordnung=[{"feld": "gegenanzeige", "text": "Erfunden", "schluessel": ["knie", "akut"]}])
        self.assertEqual(self.a.protokoll(pid)["sperren_offen"], [])  # SOV fragt auch nach einem weiteren Schlüssel.
        self.assertEqual(self.belege(), ({pid: ["knie"]}, []))
        self.abgelehnt("passt nicht zum Text", self.pruefe, pid, name="Fachperson", zuordnung=[{"feld": "gegenanzeige", "text": "Anderes", "schluessel": ["knie"]}])


class BaumTest(Basis):
    BAUM = kdb.lade(KDB / "tests/beispiel-baum.json")["baeume"][0]

    def setUp(self):
        super().setUp()
        self.bid = self.BAUM["id"]
        self.entwurf()

    def entwurf(self, **felder):
        self.a._schreibe(f"baeume/entwuerfe/{self.bid}.json", {"schema": "baeume.v1", "version": "0.1.0", "baeume": [{**copy.deepcopy(self.BAUM), **felder}]})

    def b_stand(self):
        return self.a.baum(self.bid)["stand"]

    def b_frei(self, name="Testperson"):
        return self.a.baum_freigabe(self.bid, self.b_stand(), name, TAG)

    def heikel(self):
        cross = copy.deepcopy(self.BAUM["cross"])
        cross[1]["area"] = "FINANCE"
        return {"cross": cross, "hinweis": regeln.BERATUNGSSATZ}

    def test_weg_vom_entwurf_bis_in_den_export(self):
        self.abgelehnt("beispiel-tagesfokus ist noch nicht freigegeben", self.b_frei)
        self.frei("beispiel-tagesfokus")
        self.abgelehnt("Nur ein Mensch", self.b_frei, "Claude")
        self.assertEqual(self.b_frei()["version"], "1.0.0")
        self.assertEqual(self.a.exportiere()["baeume"], 1)
        self.assertEqual(kdb.lade(self.a.ausgabe / "baeume.json")["baeume"][0]["geprueft_von"], "Testperson")
        self.assertFalse((self.quelle / f"baeume/entwuerfe/{self.bid}.json").exists())
        self.assertEqual(self.a.stand()["baeume"][0]["version"], "1.0.0")

        self.a.rueckzug("beispiel-tagesfokus", "Testperson", TAG, "Erfunden")
        self.assertTrue(self.a.stand()["baeume"][0]["ruht"])
        self.assertEqual(self.a.exportiere()["ruhend"], [self.bid])
        self.abgelehnt("Grund fehlt", self.a.baum_rueckzug, self.bid, "Testperson", TAG, " ")
        self.a.baum_rueckzug(self.bid, "Testperson", TAG, "Erfunden")
        self.assertEqual(self.a.baum(self.bid)["baum"]["status"], "zurueckgezogen")

    def test_zweite_version_nach_neuem_entwurf(self):
        self.frei("beispiel-tagesfokus")
        self.b_frei()
        self.entwurf(titel="Erfundenes Ziel, neu")
        self.assertEqual(self.b_frei()["version"], "1.1.0")

    def test_fachfreigabe_gilt_nur_fuer_den_gelesenen_inhalt(self):
        self.frei("beispiel-tagesfokus")
        self.abgelehnt("braucht keine Fachfreigabe", self.a.baum_fachfreigabe, self.bid, self.b_stand(), "Fachperson", TAG)
        self.entwurf(**self.heikel())
        self.abgelehnt("fachfreigabe_von", self.b_frei)
        self.a.baum_fachfreigabe(self.bid, self.b_stand(), "Fachperson", TAG)
        self.assertEqual(self.a.baum(self.bid)["freigabe_fehler"], [])
        self.abgelehnt("zwei verschiedene Personen", self.b_frei, "Fachperson")
        self.entwurf(**self.heikel(), titel="Heimlich geändert")
        self.assertIsNone(self.a.baum(self.bid)["baum"]["fachfreigabe_von"])
        self.abgelehnt("fachfreigabe_von", self.b_frei)
        self.entwurf(**self.heikel())
        self.assertEqual(self.b_frei()["version"], "1.0.0")

    def test_geaenderter_entwurf_und_unbekannter_baum(self):
        stand = self.b_stand()
        self.entwurf(titel="Geändert")
        self.abgelehnt("inzwischen geändert", self.a.baum_freigabe, self.bid, stand, "Testperson", TAG)
        self.abgelehnt("gibt es nicht", self.a.baum, "../katalog")

    def test_kaputter_entwurf_sperrt_die_werkstatt_nicht(self):
        self.a._schreibe(f"baeume/entwuerfe/{self.bid}.json", {"schema": "baeume.v1"})
        self.assertTrue(self.a.stand()["baeume"][0]["fehler"])
        self.abgelehnt("Feld fehlt", self.a.exportiere)


class AnfrageTest(Basis):
    def eintrag(self, text, aid):
        return next(d for d in self.a.anfrage(text)["anliegen"] if d["eintrag"]["id"] == aid)

    def test_suche_mit_entwuerfen(self):
        self.assertEqual([d["eintrag"]["id"] for d in self.a.anfrage("Young Deficiency")["anliegen"]], ["yang-mangel", "yin-mangel"])
        self.assertEqual(len(self.a.anfrage("")["anliegen"]), len(kdb.lade(self.quelle / "anliegen.json")["anliegen"]))
        self.assertEqual(self.a.anfrage("Tagesfokus")["protokolle"], ["beispiel-tagesfokus"])
        r = self.a.anfrage("konzentriert, aber Atemnot")
        self.assertIn("112", r["notfall"][0])
        self.assertEqual(r["anliegen"], [])
        self.abgelehnt("500", self.a.anfrage, "x" * 501)

    def test_freigabe_braucht_zwei_menschen_und_den_gelesenen_stand(self):
        # Hier fehlt das Protokoll fokusblock, deshalb mit dem Beispiel.
        daten = kdb.lade(self.quelle / "anliegen.json")
        a = next(a for a in daten["anliegen"] if a["id"] == "fokus-finden")
        a["wege"][0]["protokolle"][0]["protokoll"] = "beispiel-tagesfokus"
        a["wege"][0]["auswirkungen"].append({**a["wege"][0]["auswirkungen"][1], "id": "geist", "area": "MIND", "modul": "ATTENTION_OS"})
        (self.quelle / "anliegen.json").write_bytes(kdb.als_bytes(daten))
        d = self.eintrag("konzentriere", "fokus-finden")
        fach = {"fach_name": "Fachperson", "fach_datum": TAG}
        self.abgelehnt("Name fehlt", self.a.anliegen_freigabe, "fokus-finden", d["stand"], "Testperson", TAG)
        self.abgelehnt("zwei verschiedene", self.a.anliegen_freigabe, "fokus-finden", d["stand"], "Fachperson", TAG, **fach)
        self.abgelehnt("Nur ein Mensch", self.a.anliegen_freigabe, "fokus-finden", d["stand"], "Claude", TAG, **fach)
        self.abgelehnt("inzwischen geändert", self.a.anliegen_freigabe, "fokus-finden", "alt", "Testperson", TAG, **fach)
        self.assertEqual(self.a.anliegen_freigabe("fokus-finden", d["stand"], "Testperson", TAG, **fach)["version"], "1.0.0")

        def im_export():
            self.a.exportiere()
            r = kdb.lade(self.a.ausgabe / "anliegen.json")
            return [(x["id"], x["status"]) for x in r["anliegen"]]
        self.assertEqual(im_export(), [])  # wartet auf das Protokoll
        self.frei("beispiel-tagesfokus")
        self.assertEqual(im_export(), [("fokus-finden", "geprueft")])
        self.a.anliegen_rueckzug("fokus-finden", self.eintrag("konzentriere", "fokus-finden")["stand"])
        self.assertEqual(im_export(), [("fokus-finden", "zurueckgezogen")])
        self.abgelehnt("gibt es nicht", self.a.anliegen_rueckzug, "nix", "x")


class ProgrammTest(Basis):
    def lege_an(self, **mehr):
        schritt = {"auf": f"protokoll:{BEISPIEL['id']}", "mal_pro_woche": 3, "tageszeit": "morgens", "warum": "Erfunden."}
        etappe = {"titel": "Erfunden", "wochen": 1, "ziel": "Erfunden.", "schritte": [schritt], "weiter_wenn": "Erfunden.", "sonst": "Erfunden."}
        p = {"id": "erfunden", "titel": "Erfundenes Programm", "typ": "wissen", "phase": "S", "stichworte": ["erfunden"], "area": "RHYTHM", "modul": "ROUTINE_CADENCE_OS", "subdomain": None,
             "kurz": "Erfunden.", "profil": [], "endzustand": "Erfunden.", "reihenfolge": "Erfunden.", "etappen": [{"id": "a", **etappe}, {"id": "b", **etappe}],
             "an_schweren_tagen": {"protokoll": BEISPIEL["id"], "text": "Erfunden."}, "danach": "Erfunden.", "heilkunde_bezug": False, "hinweis": None, "version": "0.1.0",
             "status": "entwurf", "geprueft_von": None, "geprueft_am": None, "fachfreigabe_von": None, "fachfreigabe_am": None, **mehr}
        (self.quelle / "programme.json").write_bytes(kdb.als_bytes({"schema": "programme.v1", "version": "1.0.0", "programme": [p]}))

    def stand_jetzt(self):
        return self.a.programme()["programme"][0]["stand"]

    def im_export(self):
        self.a.exportiere()
        r = kdb.lade(self.a.ausgabe / "programme.json")
        return [(p["id"], p["status"]) for p in r["programme"]], [u["grund"] for u in r["ungeprueft"]]

    def test_freigabe_wartet_auf_das_protokoll_und_rueckzug_geht(self):
        self.lege_an()
        self.abgelehnt("Nur ein Mensch", self.a.programm_freigabe, "erfunden", self.stand_jetzt(), "Claude", TAG)
        self.abgelehnt("inzwischen geändert", self.a.programm_freigabe, "erfunden", "alt", "Testperson", TAG)
        self.assertEqual(self.a.programm_freigabe("erfunden", self.stand_jetzt(), "Testperson", TAG)["version"], "1.0.0")
        self.assertEqual(self.im_export(), ([], ["wartet auf seine Protokolle"]))
        self.frei(BEISPIEL["id"])
        self.assertEqual(self.im_export(), ([("erfunden", "geprueft")], []))
        self.a.rueckzug(BEISPIEL["id"], "Testperson", TAG, "Erfundener Grund")
        self.assertEqual(self.im_export(), ([], ["wartet auf seine Protokolle"]))  # Der Rückzug des Protokolls hält den Export nicht auf.
        self.a.programm_rueckzug("erfunden", self.stand_jetzt())
        self.assertEqual(self.im_export(), ([("erfunden", "zurueckgezogen")], []))

    def test_heikles_braucht_zwei_menschen(self):
        self.lege_an(area="FINANCE", modul="BUDGET_FORECASTING_OS", hinweis="Ersetzt keine Beratung durch eine Fachperson.")
        self.abgelehnt("Name fehlt", self.a.programm_freigabe, "erfunden", self.stand_jetzt(), "Testperson", TAG)
        self.abgelehnt("zwei verschiedene", self.a.programm_freigabe, "erfunden", self.stand_jetzt(), "Testperson", TAG, "Testperson", TAG)
        self.a.programm_freigabe("erfunden", self.stand_jetzt(), "Testperson", TAG, "Fachperson", TAG)

    def test_zurueckgezogenes_protokoll_wird_nicht_mit_freigegeben(self):
        self.lege_an()
        self.frei(BEISPIEL["id"])
        self.a.rueckzug(BEISPIEL["id"], "Testperson", TAG, "Erfundener Grund")
        self.abgelehnt("Zurückgezogen und noch im Programm", self.a.programm_freigabe, "erfunden", self.stand_jetzt(), "Testperson", TAG)


class ArtikelTest(Basis):
    def lege_an(self, **mehr):
        q = {"id": "erfunden-2026", "titel": "Erfundene Quelle", "typ": "webseite", "kennung": {"art": "url", "wert": "https://example.org/a"}, "jahr": 2026, "lizenz": "alle-rechte-vorbehalten", "nutzung": "zusammenfassen"}
        a = {"id": "erfunden", "titel": "Erfundener Artikel", "stichworte": ["erfunden"], "area": "RHYTHM", "modul": "ROUTINE_CADENCE_OS", "subdomain": None, "kurz": "Erfunden.",
             "abschnitte": [{"titel": "Erfunden", "aussagen": [{"text": "Erfunden.", "herkunft": "erfahrung", "quelle_id": "erfunden-2026", "fundstelle": "Erfunden."}]}], "offen": "Alles erfunden.",
             "ausprobieren": [{"auf": f"protokoll:{BEISPIEL['id']}", "warum": "Erfunden."}], "quellen": [q], "heilkunde_bezug": False, "hinweis": None, "version": "0.1.0",
             "status": "entwurf", "geprueft_von": None, "geprueft_am": None, "fachfreigabe_von": None, "fachfreigabe_am": None, **mehr}
        (self.quelle / "artikel.json").write_bytes(kdb.als_bytes({"schema": "artikel.v1", "version": "1.0.0", "artikel": [a]}))

    def stand_jetzt(self):
        return self.a.artikel()["artikel"][0]["stand"]

    def im_export(self):
        self.a.exportiere()
        r = kdb.lade(self.a.ausgabe / "artikel.json")
        return [(a["id"], a["status"], len(a["ausprobieren"])) for a in r["artikel"]], [u["id"] for u in r["ungeprueft"]]

    def test_freigabe_verweis_und_rueckzug(self):
        self.lege_an()
        self.assertNotIn("ROUTINE_CADENCE_OS", self.a.artikel()["ohne"])
        self.assertEqual(self.im_export(), ([], ["erfunden"]))
        self.abgelehnt("Nur ein Mensch", self.a.artikel_freigabe, "erfunden", self.stand_jetzt(), "Claude", TAG)
        self.abgelehnt("inzwischen geändert", self.a.artikel_freigabe, "erfunden", "alt", "Testperson", TAG)
        self.assertEqual(self.a.artikel_freigabe("erfunden", self.stand_jetzt(), "Testperson", TAG)["version"], "1.0.0")
        self.assertEqual(self.im_export(), ([("erfunden", "geprueft", 0)], []))  # Lesbar, aber ohne Verweis auf Ungeprüftes.
        self.frei(BEISPIEL["id"])
        self.assertEqual(self.im_export()[0], [("erfunden", "geprueft", 1)])
        self.a.rueckzug(BEISPIEL["id"], "Testperson", TAG, "Erfundener Grund")
        self.assertEqual(self.im_export()[0], [("erfunden", "geprueft", 0)])
        self.a.artikel_rueckzug("erfunden", self.stand_jetzt())
        self.assertEqual(self.im_export()[0], [("erfunden", "zurueckgezogen", 0)])

    def test_heikles_braucht_zwei_menschen(self):
        self.lege_an(area="FINANCE", modul="BUDGET_FORECASTING_OS", hinweis="Ersetzt keine Beratung durch eine Fachperson.")
        self.abgelehnt("Name fehlt", self.a.artikel_freigabe, "erfunden", self.stand_jetzt(), "Testperson", TAG)
        self.a.artikel_freigabe("erfunden", self.stand_jetzt(), "Testperson", TAG, "Fachperson", TAG)


class PflanzenTest(Basis):
    def lege_an(self):
        q = {"id": "erfunden-2026", "titel": "Erfundene Quelle", "typ": "webseite", "kennung": {"art": "url", "wert": "https://example.org/a"}, "jahr": 2026, "lizenz": "alle-rechte-vorbehalten", "nutzung": "zusammenfassen"}
        beleg = {"herkunft": "erfahrung", "quelle_id": q["id"], "fundstelle": "Erfunden."}
        p = {"id": "erfunden", "titel": "Erfundene Rübe", "botanisch": "Inventa", "art": "gemuese", "stichworte": ["erfunden"], "area": "BODY", "modul": "NUTRITION_OS", "teile": ["Rübe"],
             "saison": [{"region": "DE", "art": "saison", "teil": None, "monate": [6], **beleg}], "fundort": None, "verwechslung": [], "zubereitung": [], "vorsicht": [], "tradition": [], "offen": "Alles erfunden.",
             "quellen": [q], "heilkunde_bezug": False, "hinweis": "Kein Ersatz für ärztlichen Rat. Ersetzt keine Beratung durch eine Fachperson.", "version": "0.1.0", "status": "entwurf",
             "geprueft_von": None, "geprueft_am": None, "fachfreigabe_von": None, "fachfreigabe_am": None}
        (self.quelle / "pflanzen.json").write_bytes(kdb.als_bytes({"schema": "pflanzen.v1", "version": "1.0.0", "pflanzen": [p], "lehren": []}))

    def stand_jetzt(self):
        return self.a.pflanzen(6)["pflanzen"][0]["stand"]

    def test_saison_freigabe_und_rueckzug(self):
        self.lege_an()
        self.assertEqual([len(self.a.pflanzen(m)["jetzt"]["saison"]) for m in (6, 7)], [1, 0])
        self.abgelehnt("1 bis 12", self.a.pflanzen, 13)
        self.abgelehnt("Name fehlt", self.a.pflanze_freigabe, "erfunden", self.stand_jetzt(), "Testperson", TAG)
        self.abgelehnt("inzwischen geändert", self.a.pflanze_freigabe, "erfunden", "alt", "Testperson", TAG, "Fachperson", TAG)
        self.abgelehnt("zwei verschiedene", self.a.pflanze_freigabe, "erfunden", self.stand_jetzt(), "Testperson", TAG, "Testperson", TAG)
        self.assertEqual(self.a.pflanze_freigabe("erfunden", self.stand_jetzt(), "Testperson", TAG, "Fachperson", TAG)["version"], "1.0.0")
        self.a.exportiere()
        self.assertEqual([p["status"] for p in kdb.lade(self.a.ausgabe / "pflanzen.json")["pflanzen"]], ["geprueft"])
        self.a.pflanze_rueckzug("erfunden", self.stand_jetzt())
        self.assertEqual(self.a.pflanzen(6)["jetzt"]["saison"], [])


class VideoTest(Basis):
    VIDEO = {"id": "v", "titel": "Erfunden", "art": "video", "url": "https://example.org/v", "anbieter": "Erfunden", "start_sekunden": 0,
             "dauer_min": 12, "niveau": None, "ausruestung": None, "area": "MIND", "modul": "ATTENTION_OS", "weitere_module": [],
             "vorsicht": None, "vorschlagen": True, "status": "entwurf", "geprueft_von": None, "geprueft_am": None,
             "fachfreigabe_von": None, "fachfreigabe_am": None}

    def privat(self, *videos):
        (self.quelle / "ressourcen.privat.json").write_bytes(kdb.als_bytes({"schema": "ressourcen.v1", "version": "1.0.0", "ressourcen": list(videos)}))

    def test_private_liste_wird_gezeigt_aber_nicht_exportiert(self):
        self.privat(self.VIDEO)
        r = self.a.videos(15)
        self.assertEqual([(v["id"], v["privat"]) for v in r["treffer"]], [("v", True)])
        self.assertEqual(self.a.videos(10)["treffer"], [])
        self.assertEqual(self.a.videos(15, ohne_geraete=True)["treffer"], [])
        self.a.exportiere(mit_entwuerfen=True)
        self.assertEqual(kdb.lade(self.a.testausgabe / "ressourcen.json")["ressourcen"], [])

    def test_kaputte_private_liste_wird_gemeldet(self):
        self.privat({**self.VIDEO, "modul": "GIBT_ES_NICHT"})
        r = self.a.videos(15)
        self.assertEqual(r["treffer"], [])
        self.assertIn("unbekanntes Modul", r["defekt"][0])

    def test_ungueltige_zeit(self):
        for minuten in (0, 601, "15", True, None):
            with self.subTest(minuten):
                self.abgelehnt("zwischen 1 und 600", self.a.videos, minuten)


if __name__ == "__main__":
    unittest.main()
