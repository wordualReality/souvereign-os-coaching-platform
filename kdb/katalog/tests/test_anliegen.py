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
import sperren  # noqa: E402
import tagesplan  # noqa: E402

LESER = BASIS.parent / "leser"
KATALOG = export.lade(BASIS / "quelle/katalog.json")
ECHT = export.lade(BASIS / "quelle/anliegen.json")
SATZ = "Ersetzt keine Beratung durch eine Fachperson."
PROTOKOLLE = {"fokusblock": {"area": "MIND", "modul": "ATTENTION_OS", "status": "geprueft"}, "offen": {"area": "MIND", "modul": "ATTENTION_OS", "status": "entwurf"}}


MATTE = {"id": "matte", "titel": "Matte", "art": "geraet", "domains": ["MOVEMENT_PHYSICAL_CAPACITY", "WORLDVIEW_TRANSCENDENCE"], "pflicht": True, "ersatz": None}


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

    def _wege(self):
        """Alle Entwürfe, dazu ein Weg mit mehreren Mahlzeiten und einem begleitenden Protokoll am selben Abend."""
        protokolle = anliegen.protokolle_von(export.Bestand(BASIS / "quelle"))
        daten = copy.deepcopy(ECHT)
        voll = next(a for a in daten["anliegen"] if a["id"] == "yin-mangel")
        essen = next(c for c in voll["wege"][0]["auswirkungen"] if c["was"] == "mahlzeit")
        begleitend = {**essen, "id": "begleitend", "area": "MIND", "modul": None, "was": "protokoll", "rezept": None, "protokoll": "gedanken-sortieren", "tage_pro_woche": 6, "tageszeit": "abends"}
        voll["wege"][0]["auswirkungen"] += [{**essen, "id": "mehr-essen", "tage_pro_woche": 2}, {**essen, "id": "mittags", "rezept": {**essen["rezept"], "mahlzeit": "mittag"}}, begleitend]
        return daten, protokolle, tagesplan.datei({**daten, "ungeprueft": []}, protokolle, KATALOG)

    def test_wege_fuer_notion(self):
        daten, _, d = self._wege()
        self.assertEqual(export.schema_fehler("wege.v1", d, "wege"), [])
        self.assertEqual(len(d["wege"]), sum(len(a["wege"]) for a in daten["anliegen"]))
        for w in d["wege"]:
            with self.subTest(w["id"]):
                self.assertEqual(sorted(b["area"] for b in w["bereiche"]), sorted(a["key"] for a in KATALOG["areas"]))
                self.assertEqual(sorted(i for b in w["bereiche"] for i in b["aenderungen"]), sorted(c["id"] for c in w["aenderungen"]))
                self.assertLessEqual({e["aenderung"] for e in w["eintraege"]}, {c["id"] for c in w["aenderungen"] if c["aendert"]})
                self.assertLessEqual({c["modul"] for c in w["aenderungen"]} - {None}, {m["key"] for m in KATALOG["module"]})
                self.assertTrue(all(1 <= e["tag"] <= w["wochen"] * 7 for e in w["eintraege"]))
        self.assertEqual(tagesplan.datei(anliegen.export_datei(ECHT, {}), {}, KATALOG)["wege"], [])

    @unittest.skipUnless(shutil.which("node") and subprocess.run(["node", "--experimental-strip-types", "-e", ""], capture_output=True).returncode == 0, "braucht node ab 22.6")
    def test_notion_bekommt_dieselben_tage_wie_die_apps(self):
        daten, protokolle, d = self._wege()
        skript = """
import { readFileSync } from 'node:fs';
const A = await import(process.argv[1]), { wege, infos } = JSON.parse(readFileSync(0, 'utf8')), r = {};
for (const w of wege) {
  const plan = A.planStart(w, '2027-01-04'), leer = { gerichte: [], termine: [], freie_minuten: null }, b = A.auswirkungen(w, plan, infos, leer);
  const u = A.uebernahme(w, plan, infos, leer, b.flatMap((x) => x.zeilen.map((z) => z.id))), t = [];
  for (let i = 0; i < w.wochen * 7; i++) {
    const datum = A.tagNach(plan.start, i);
    for (const s of A.serienAm(u.serien, datum)) t.push([i + 1, 'termin', s.titel, s.uhrzeit]);
    for (const m of u.mahlzeiten) if (m.tag === A.wochentag(datum)) t.push([i + 1, 'mahlzeit', m.rezept.titel, m.rezept.mahlzeit]);
  }
  for (const a of u.aufgaben) t.push([1, 'aufgabe', a.titel, null]);
  r[w.id] = { eintraege: t, bereiche: b.map((x) => [x.area, x.stand]) };
}
console.log(JSON.stringify(r));"""
        infos = [{"id": i, "titel": p["titel"], "area": p["area"], "dauer_min": p["dauer_min"], "gesperrt": None} for i, p in protokolle.items()]
        r = subprocess.run(["node", "--experimental-strip-types", "--input-type=module", "-e", skript, (LESER / "anliegen.ts").as_uri()],
                           input=json.dumps({"wege": [w for a in daten["anliegen"] for w in a["wege"]], "infos": infos}), capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        apps = json.loads(r.stdout)
        for w in d["wege"]:
            with self.subTest(w["id"]):
                self.assertEqual(sorted(map(str, apps[w["id"]]["eintraege"])), sorted(str([e["tag"], e["was"], e["titel"], e["mahlzeit"] or e["uhrzeit"]]) for e in w["eintraege"]))
                self.assertEqual(apps[w["id"]]["bereiche"], [[b["area"], b["antwort"]] for b in w["bereiche"]])

    def test_entwuerfe_sind_ausgearbeitet_und_nicht_freigegeben(self):
        bestand = export.Bestand(BASIS / "quelle")
        alle = {a["key"] for a in KATALOG["areas"]}
        for a in ECHT["anliegen"]:
            self.assertEqual(set(anliegen.genannte_protokolle(a)) - set(bestand.ids()), set())
            for w in a["wege"]:
                with self.subTest(a["id"], weg=w["id"]):
                    self.assertEqual(alle - set(w["nicht_betroffen"]) - anliegen.betroffene_areas(w, anliegen.protokolle_von(bestand)), set())

    def test_mittel_zeit_und_schonen(self):
        """Der Weg trägt seine Mittel und die seiner Protokolle, dieselbe Rechnung wie mittelVon in den Apps."""
        daten, protokolle = copy.deepcopy(ECHT), copy.deepcopy(anliegen.protokolle_von(export.Bestand(BASIS / "quelle")))
        a = next(a for a in daten["anliegen"] if a["wege"])
        w, erstes = a["wege"][0], a["wege"][0]["protokolle"][0]["protokoll"]
        w.update(schonen=["knie"], mittel=[{**MATTE, "pflicht": False}])
        weitere = next(c for c in w["auswirkungen"] if c["was"] != "pruefen")
        w["gewohnheiten"] = [{"id": "erfunden", "gehoert_zu": weitere["id"], "titel": "Erfundene Gewohnheit", "mal_pro_woche": 1, "zaehlt_wenn": "Erfunden: fünf Minuten sind geschafft."}]
        protokolle[erstes]["mittel"] = [MATTE, {**MATTE, "id": "tuch", "titel": "Tuch", "ersatz": "Ein Schal"}]
        d = tagesplan.datei({**daten, "ungeprueft": []}, protokolle, KATALOG)
        self.assertEqual(export.schema_fehler("wege.v1", d, "wege"), [])
        r = next(x for x in d["wege"] if x["id"] == w["id"] and x["anliegen"] == a["id"])
        self.assertEqual([(m["id"], m["pflicht"]) for m in r["mittel"]], [("matte", True), ("tuch", True)])
        self.assertEqual(r["mittel"][0]["areas"], ["BODY", "SPIRIT"])
        geist = next(b for b in r["bereiche"] if b["area"] == "SPIRIT")
        self.assertEqual((geist["antwort"], geist["folge"]), ("betroffen", "Dafür brauchst du: Matte, Tuch."))
        self.assertEqual([(x["id"], x["titel"]) for x in r["schonen"]], [("knie", "Knie")])
        self.assertEqual(set(tagesplan.SCHONEN), set(sperren.SPERREN))
        self.assertEqual(r["minuten_pro_woche"], sum(p["tage_pro_woche"] * protokolle[p["protokoll"]]["dauer_min"] for p in w["protokolle"]))
        self.assertEqual(r["gewohnheiten"][-1], {"id": "erfunden", "aenderung": weitere["id"], "titel": "Erfundene Gewohnheit", "rhythmus": "wöchentlich", "mal_pro_woche": 1, "zaehlt_wenn": "Erfunden: fünf Minuten sind geschafft."})
        self.assertEqual([g["aenderung"] for g in r["gewohnheiten"][:-1]], [f"protokoll:{p['protokoll']}" for p in w["protokolle"]])
        self.assertLessEqual({g["aenderung"] for g in r["gewohnheiten"]}, {c["id"] for c in r["aenderungen"]})
        self.assertIn("belastet knie", anliegen.schonen_fehler(daten, [{"protokoll": erstes, "sperre": ["knie"]}])[0])
        self.assertEqual(anliegen.schonen_fehler(daten, [{"protokoll": erstes, "sperre": ["huefte"]}]), [])

    def test_anleitung_zu_jedem_termin(self):
        """Jeder Termin findet seine Schritte, jedes Protokoll steht einmal da, auch ein begleitendes."""
        _, protokolle, d = self._wege()
        self.assertEqual(export.schema_fehler("wege.v1", d, "wege"), [])
        for w in d["wege"]:
            with self.subTest(w["id"]):
                je = {p["id"]: p for p in w["protokolle"]}
                self.assertEqual(len(je), len(w["protokolle"]))
                termine = {(e["protokoll"], e["aenderung"]) for e in w["eintraege"] if e["protokoll"]}
                self.assertEqual({(p["id"], k) for p in w["protokolle"] for k in p["aenderungen"]}, termine)
                for pid, p in je.items():
                    self.assertEqual([s["text"] for s in p["schritte"]], protokolle[pid]["schritte"])
                    self.assertEqual((p["gegenanzeige"], p["hinweis"]), (protokolle[pid]["gegenanzeige"], protokolle[pid]["hinweis"]))
        self.assertTrue(any(p["aenderungen"] == ["begleitend"] for w in d["wege"] for p in w["protokolle"]))

    def test_beispiel_fuer_notion(self):
        """Muster mit erfundenen Daten: Der Export trägt Mittel, Zeit und Gewohnheiten genau so, wie Notion sie liest."""
        b = json.loads((Path(__file__).parent / "wege-beispiel.json").read_text(encoding="utf-8"))
        self.assertEqual(anliegen.pruefe_anliegen(KATALOG, {**ECHT, "anliegen": [b["anliegen"]]}, b["protokolle"]), [])
        d = tagesplan.datei({"version": "1.0.0", "anliegen": [b["anliegen"]]}, b["protokolle"], KATALOG)
        self.assertEqual(export.schema_fehler("wege.v1", d, "wege"), [])
        self.assertEqual(d, b["wege"])
        w = d["wege"][0]
        self.assertEqual((w["minuten_pro_woche"], w["minuten_einmalig"]), (80, 10))
        self.assertEqual([m["areas"] for m in w["mittel"]], [["HOME"], ["BODY"]])
        for x in w["bereiche"]:  # Was der Weg irgendwo nötig braucht, betrifft diesen Bereich, mit einem Satz dazu.
            noetig = [m["titel"] for m in w["mittel"] if m["pflicht"] and x["area"] in m["areas"]]
            self.assertTrue(not noetig or x["antwort"] == "betroffen" and all(t in x["folge"] for t in noetig), x)
        self.assertEqual(w["schonen"][0]["titel"], "Kopf nach unten")
        self.assertEqual([k["id"] for k in w["sprache"]], ["gaertner", "handwerkerin"])
        self.assertEqual((len(w["sprache"][0]["benutzen"]), len(w["sprache"][0]["weglassen"])), (5, 3))
        anleitung = w["protokolle"][0]
        self.assertEqual([s["nr"] for s in anleitung["schritte"]], [1, 2, 3, 4])
        self.assertEqual([s["text"] for s in anleitung["schritte"]], b["protokolle"]["erfunden-lockern"]["schritte"])
        self.assertTrue(anleitung["gegenanzeige"] and anleitung["hinweis"])
        self.assertEqual([(g["titel"], g["rhythmus"], g["mal_pro_woche"]) for g in w["gewohnheiten"]], [("Rücken lockern auf der Matte", "mehrmals pro Woche", 4), ("Jede Stunde kurz aufstehen", "mehrmals pro Woche", 5)])

    def test_sprachkarte(self):
        b = json.loads((Path(__file__).parent / "wege-beispiel.json").read_text(encoding="utf-8"))

        def fehler(**felder):
            a = copy.deepcopy(b["anliegen"])
            a["wege"][0]["sprache"][0].update(felder)
            return "\n".join(anliegen.pruefe_anliegen(KATALOG, {**ECHT, "anliegen": [a]}, b["protokolle"]))
        self.assertEqual(fehler(), "")
        for text, felder in (("Wirkung auf den Körper", {"satz": "Aufrecht stehen senkt mein Cortisol."}), ("Wirkung auf den Körper", {"mantra": {"titel": "Om", "herkunft": "Heilt den Rücken"}}),
                             ("ruhig steht bei benutzen und bei weglassen", {"weglassen": ["Ruhig", "nie", "sofort"]}), ("steht doppelt", {"benutzen": ["pflegen", "Pflegen", "a", "b", "c"]}),
                             ("doppelt", {"id": "handwerkerin"}), ("benutzen", {"benutzen": ["pflegen"]}), ("weglassen", {"weglassen": []}), ("rolle", {"rolle": " "})):
            with self.subTest(text, **felder):
                self.assertIn(text, fehler(**felder))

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
                ("kennt kein Feld rezept", auswirkung(rezept={"titel": "x", "zutaten": ["y"], "mahlzeit": "abend"})),
                ("stoert ändert nichts", auswirkung(art="stoert")),
                ("braucht quelle und fundstelle", auswirkung(fundstelle=None)),
                ("unbekannte Quelle", auswirkung(quelle="nix")),
                ("herkunft fehlt", auswirkung(klasse="COACH", herkunft=None)),
                ("Claim-Kennung", auswirkung(was="mahlzeit", minuten=None, tage_pro_woche=1, rezept={"titel": "x", "zutaten": ["y"], "mahlzeit": "abend"})),
                ("Mittel matte ist doppelt", weg(mittel=[MATTE, MATTE])),
                ("ersatz gibt es nur bei pflicht", weg(mittel=[{**MATTE, "pflicht": False, "ersatz": "Ein Teppich"}])),
                ("domains", weg(mittel=[{**MATTE, "domains": []}])),
                ("domains", weg(mittel=[{**MATTE, "domains": ["BODY"]}])),
                ("schonen", weg(schonen=["nase"])),
                ("gehört zu nichts", weg(gewohnheiten=[{"id": "x", "gehoert_zu": "nix", "titel": "x", "mal_pro_woche": 1, "zaehlt_wenn": "x"}])),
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

    def test_notfall_wird_auch_gebeugt_und_umgestellt_erkannt(self):
        f = json.loads((BASIS.parent / "leser/notfall-faelle.json").read_text())
        for kennung, saetze in f["notfall"].items():
            for satz in saetze:
                with self.subTest(satz):
                    self.assertIn(kennung, anliegen.suche(ECHT, satz)["notfall"])
        for satz in f["kein_notfall"]:
            with self.subTest(satz):
                self.assertEqual(anliegen.suche(ECHT, satz)["notfall"], [])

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
