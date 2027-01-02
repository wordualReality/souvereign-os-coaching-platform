#!/usr/bin/env python3
"""Eine Auskunft für alle Apps: ein Satz hinein, höchstens drei Vorschläge heraus (P33, Doc 110 Abschnitt 7).

Sie fasst die vorhandenen Suchen zusammen: Wege aus Anliegen, Skills, Alternativen, Abläufe für Ideen, Programme über Wochen und Protokolle mit eigenen Stichworten. Findet keine etwas, zählt der Titel eines Protokolls.
Dazu kommen in lesen höchstens zwei Wissensartikel. Die KDB sagt, was zusammenpasst. Den Kalender und laufende Ziele rechnet die App.
Feste Regeln, kein Sprachmodell. Dieselben Regeln stehen in kdb/leser/auskunft.ts, beide laufen gegen auskunft-faelle.json.
"""
import argparse
import json
import re
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ablaeufe  # noqa: E402
import alternativen  # noqa: E402
import anliegen as anl  # noqa: E402
import export  # noqa: E402
from bestand import BASIS, Pruefung  # noqa: E402

HOECHSTENS, LESEN = 3, 2
STUFEN = ("einstieg", "mittel", "fortgeschritten")
HEILKUNDE = "Heilkunde, bis zur Rechtsprüfung gesperrt"
FEHLT = "Ein Protokoll fehlt oder ist zurückgezogen"
# nur_im_weg (Doc 105, Abschnitt 5): schnelles Atmen und Luftanhalten nie von selbst, im Weg erst nach den Sicherheitsfragen.
FRAGEN_OFFEN = "Erst die Sicherheitsfragen beantworten"
NUR_IM_WEG = "Nur als Teil eines gewählten Wegs und nach den Sicherheitsfragen"
TEIL_GESPERRT = "Gehört zu etwas, das für dich gesperrt ist"
GERADE_ZU_VIEL = "Passt gerade nicht zu deiner Energie oder Zeit"
# Nur Worte, die ein Bedürfnis klar nennen. Bei allem anderen fragt die App oder der Mensch tippt es an.
BEDUERFNIS_WORTE = {
    "anregung": ["langweilig", "langeweile"], "ausruhen": ["muede", "erschoepft", "ausruhen"], "naehrung": ["hungrig", "durstig", "hunger", "durst"],
    "beruhigung": ["gestresst", "unruhig", "angespannt", "nervoes"], "verbindung": ["einsam"], "belohnung": ["belohnen", "belohnung"],
}
BEDUERFNIS_NAME = {"anregung": "Anregung", "ablenkung": "Ablenkung", "beruhigung": "Beruhigung", "belohnung": "eine Belohnung", "verbindung": "Verbindung", "ausruhen": "Ausruhen", "naehrung": "Essen oder Trinken"}
# Häufige Worte. Sie stehen in Titeln, sagen aber nichts über das Thema. Dieselbe Liste steht in auskunft.ts, ein Test vergleicht beide.
FUELLWORTE = {
    "abend", "abends", "allein", "alles", "alten", "andere", "anderen", "aufnehmen", "beide", "beiden", "beispiel", "bewusst", "bleibe", "bleiben", "bleibt", "brauche",
    "brauchen", "bringen", "danach", "davon", "denken", "diese", "diesem", "diesen", "dieser", "dieses", "dinge", "direkt", "durch", "eigene", "eigenem", "eigenen",
    "eigener", "einem", "einen", "einer", "eines", "einfach", "einmal", "etwas", "feste", "festen", "finde", "finden", "findet", "fragen", "freue", "fuehlen", "fuenf",
    "ganze", "ganzen", "geben", "gehen", "gemacht", "gerade", "gerne", "gesagt", "gestern", "gleich", "gleichen", "grosse", "grossem", "grossen", "guten", "haben", "halte",
    "halten", "hatte", "heute", "hinter", "immer", "jeden", "jemand", "jemandem", "jemanden", "jetzt", "keine", "keinen", "klein", "kleine", "kleinen", "koennen", "komme",
    "kommen", "kommst", "kommt", "kurze", "kurzen", "lange", "langsam", "lassen", "leicht", "leichtes", "letzte", "loesen", "mache", "machen", "macht", "manchmal", "meine",
    "meinem", "meinen", "meiner", "minute", "minuten", "moechte", "moment", "morgen", "muessen", "nachfragen", "naechste", "nehmen", "neuen", "nicht", "nichts", "nochmal",
    "nutzen", "passt", "richtig", "richtigen", "ruhig", "ruhiger", "runde", "runterkommst", "sache", "sachen", "sagen", "schauen", "schnell", "schon", "schwer", "seine",
    "seite", "sicher", "sofort", "sollen", "sollte", "spaeter", "stelle", "stellen", "stunde", "stunden", "suche", "suchen", "ueben", "ueber", "unter", "viele", "vielen",
    "vorstellen", "waehlen", "waere", "warum", "wechsel", "wechseln", "weiter", "wenig", "werden", "werfen", "wieder", "wiederholen", "wissen", "woche", "wochen", "wollen",
    "wuerde", "zuegig", "zurueck", "zuviel", "zwanzig", "zwischen",
}
TEXT = {
    "gesperrt": "Dazu gibt es etwas, es ist für dich gerade gesperrt.",
    "nicht_freigegeben": "Dazu gibt es etwas, es ist aber noch nicht freigegeben.",
    "unbekannt": "Dazu kenne ich nichts.",
    "nur_lesen": "Dazu gibt es etwas zum Lesen.",
}


def _rang(text, liste):
    """Wie in allen Suchen: mehr Stichworte zuerst, dann das längste, dann die Kennung. Dazu das Wort, das gepasst hat."""
    gefunden = []
    for e in liste:
        worte = [(len(n), s) for s in e["stichworte"] if (n := anl.normal(s)) and anl._treffer(text, [s])]
        if worte:
            lang = max(n for n, _ in worte)
            gefunden.append((-len(worte), -lang, e["id"], next(s for n, s in worte if n == lang), e))
    return sorted(gefunden, key=lambda x: x[:3])


def _aus_dem_satz(satz, stichwort):
    """Das Stichwort so, wie der Mensch es gesagt hat: „jonglieren“ statt „jonglier“."""
    worte, gesucht = satz.split(), anl.normal(stichwort)
    n = len(gesucht.split())
    return next((re.sub(r"^\W+|\W+$", "", x) for x in (" ".join(worte[i:i + n]) for i in range(len(worte))) if anl.normal(x).startswith(gesucht)), stichwort)


def _warnungen(abklaeren, nicht_fuer=None, *weitere):
    return [w for w in (abklaeren, nicht_fuer and f"Nicht geeignet: {nicht_fuer}", *weitere) if w]


class _Auskunft:
    def __init__(self, daten, satz, lage):
        self.daten, self.satz, self.lage = daten, satz, lage
        self.protokolle = {p["id"]: p for p in daten["protokolle"]}
        self.stufen = {e["auf"]: e for e in daten["stufen"]}
        self.gesperrt = []
        self.teile = set()  # Protokolle aus gefundenen Wegen, Skills und Programmen, die gesperrt sind.
        zu, offen = set(), set()
        for ids, grund in self._ganze():
            (zu if grund else offen).update(ids)
        self.nur_gesperrt = zu - offen

    def sperrgrund(self, ids, heilkunde=False):
        if heilkunde or any(self.protokolle[i]["heilkunde_bezug"] for i in ids if i in self.protokolle):
            return HEILKUNDE
        for i in ids:
            if i not in self.protokolle or self.protokolle[i]["status"] == "zurueckgezogen":
                return FEHLT
            if i in self.lage["gesperrt"]:
                return self.lage["gesperrt"][i]
            if (self.protokolle[i].get("einsatz") or {}).get("nur_im_weg") and i not in self.lage["sicher"]:
                return FRAGEN_OFFEN
        return None

    def sperrgrund_allein(self, i):
        """Für ein Protokoll, das ohne Weg vorgeschlagen würde."""
        p = self.protokolle[i]
        e, energie, minuten = p.get("einsatz") or {}, self.lage["energie"], self.lage["minuten"]
        if p["heilkunde_bezug"] or p["status"] == "zurueckgezogen" or i in self.lage["gesperrt"]:
            return self.sperrgrund([i])
        if e.get("nur_im_weg"):
            return NUR_IM_WEG
        zu_viel = energie is not None and e and (e["bereitschaft_min"] > energie or energie <= 2 and "aktivierend" in e["wirkung"])
        return GERADE_ZU_VIEL if zu_viel or minuten is not None and p["dauer_min"] > minuten else None

    def _ganze(self):
        """Jeder Weg, jede Methode und jedes Programm: die Protokolle darin und ob das Ganze gesperrt ist."""
        gilt = lambda liste: [x for x in liste if x["status"] != "zurueckgezogen"]  # noqa: E731
        for a in gilt(self.daten["anliegen"]["anliegen"]):
            for w in a["wege"]:
                yield [p["protokoll"] for p in w["protokolle"]], self.weg_zu(a, w)
        for s in gilt(self.daten["skills"]["skills"]):
            for m in s["methoden"]:
                yield [t["protokoll"] for t in m["techniken"]], self.sperrgrund([t["protokoll"] for t in m["techniken"] if s["stufen"][0]["id"] in t["stufen"]], s["heilkunde_bezug"])
        for p in gilt(self.daten.get("programme", {}).get("programme", [])):
            yield [x["protokoll"] for e in p["etappen"] for x in e["protokolle"]], self.programm_zu(p)

    def weg_zu(self, a, w):
        """Was der Weg unbedingt braucht, sperrt ihn mit. Was nur hilft, steht gekennzeichnet in querbezuege."""
        return self.sperrgrund([p["protokoll"] for p in w["protokolle"]] + [c["protokoll"] for c in w["auswirkungen"] if c.get("protokoll") and c["art"] == "muss"], a["heilkunde_bezug"])

    def programm_zu(self, p):
        return self.sperrgrund([*(x["protokoll"] for e in p["etappen"] for x in e["protokolle"]), p["an_schweren_tagen"]["protokoll"]], p["heilkunde_bezug"])

    def sperre(self, auf, titel, grund):
        if all(g["auf"] != auf for g in self.gesperrt):
            self.gesperrt.append({"auf": auf, "titel": titel, "grund": grund})

    def vorschlag(self, art, auf, titel, area, grund, ids, minuten, je, bezuege=(), pro_woche=None, **mehr):
        e = self.stufen.get(auf) or {}
        return {"art": art, "auf": auf, "titel": titel, "area": area, "grund": grund, "stufe": e.get("stufe"), "zeit": {"minuten": minuten, "je": je},
                "protokolle": [{"id": i, "titel": p["titel"], "dauer_min": p["dauer_min"], "pro_woche": (pro_woche or {}).get(i), "gegenanzeige": p["gegenanzeige"], "hinweis": p["hinweis"]}
                               for i in ids for p in [self.protokolle[i]]],
                "querbezuege": [{**{f: c[f] for f in ("id", "art", "area", "titel")}, "gesperrt": self.sperrgrund([c["protokoll"]]) if c.get("protokoll") else None} for c in bezuege],
                "baut_auf": [{f: v[f] for f in ("auf", "art", "titel")} for v in e.get("baut_auf", [])], "methoden": [], "skills": [], "hinweis": None, "warnungen": [], **mehr}

    def wege(self, text):
        gefunden = _rang(text, [a for a in self.daten["anliegen"]["anliegen"] if a["status"] != "zurueckgezogen"])
        r = []
        for *_, wort, a in gefunden:
            for w in a["wege"]:
                auf, ids = f"weg:{w['id']}", [p["protokoll"] for p in w["protokolle"]]
                if grund := self.weg_zu(a, w):
                    self.sperre(auf, w["titel"], grund)
                    self.teile.update(ids)
                    continue
                pro_woche = {p["protokoll"]: p["tage_pro_woche"] for p in w["protokolle"]}
                r.append(self.vorschlag("weg", auf, w["titel"], a["area"], f"Passt zu „{_aus_dem_satz(self.satz, wort)}“.", ids, sum(self.protokolle[i]["dauer_min"] * n for i, n in pro_woche.items()), "woche",
                                        w["auswirkungen"], pro_woche, hinweis=a["hinweis"], warnungen=_warnungen(a.get("abklaeren"))))
        return gefunden, r

    def skills(self, text):
        """Je Skill ein Vorschlag mit einer Methode für den Start: niedrigste Stufe, dann wenigste Zeit. Die anderen stehen in methoden zur Wahl."""
        gefunden = _rang(text, [s for s in self.daten["skills"]["skills"] if s["status"] != "zurueckgezogen"])
        r = []
        for *_, wort, s in gefunden:
            starts, grund = [], None
            for nr, m in enumerate(s["methoden"]):
                auf, start = f"methode:{s['id']}/{m['id']}", s["stufen"][0]["id"]
                wege = [w for w in self.daten["skills"]["wege"] if (w["skill"], w["methode"], w["stufe"]) == (s["id"], m["id"], start)]
                if not wege:
                    continue
                w = min(wege, key=lambda w: w["minuten_pro_woche"])
                ids = list(dict.fromkeys(t["protokoll"] for t in m["techniken"] if start in t["stufen"]))
                if g := self.sperrgrund(ids, s["heilkunde_bezug"]):
                    grund = grund or g
                    continue
                stufe = (self.stufen.get(auf) or {}).get("stufe")
                starts.append((STUFEN.index(stufe) if stufe else len(STUFEN), w["minuten_pro_woche"], nr, auf, m, w, ids))
            if not starts:
                self.sperre(f"skill:{s['id']}", s["titel"], grund or "Noch kein Weg vorhanden")
                self.teile.update(t["protokoll"] for m in s["methoden"] for t in m["techniken"])
                continue
            _, _, _, auf, m, w, ids = min(starts, key=lambda x: x[:3])
            zu = list(dict.fromkeys(self.protokolle[i]["titel"] if i in self.protokolle else i for t in m["techniken"] for i in [t["protokoll"]] if i not in ids and self.sperrgrund([i])))
            r.append(self.vorschlag("skill", auf, f"{s['titel']}: {m['titel']}", s["area"], f"Passt zu „{_aus_dem_satz(self.satz, wort)}“.", ids, w["minuten_pro_woche"], "woche",
                                    [c for c in w["weg"]["aenderungen"] if not c["id"].startswith("protokoll:")], hinweis=s["hinweis"],
                                    methoden=[x[3] for x in sorted(starts, key=lambda x: x[2])],
                                    warnungen=_warnungen(s.get("abklaeren"), m.get("nicht_fuer"), m.get("vorsicht"), zu and f"Später kommen Übungen, die für dich gesperrt sind: {', '.join(zu)}.")))
        return gefunden, r

    def ablaeufe(self, text):
        gefunden = _rang(text, [a for a in self.daten["skills"].get("ablaeufe", []) if a["status"] != "zurueckgezogen"])
        return gefunden, [self.vorschlag("ablauf", f"ablauf:{a['id']}", f"{a['titel']}: {a['versuch']['titel']}", a["area"], f"Passt zu „{_aus_dem_satz(self.satz, wort)}“.", [], a["versuch"]["minuten"], "mal",
                                         hinweis=a["vorsicht"], skills=a["passende_skills"]) for *_, wort, a in gefunden]

    def programme(self, text):
        """Gezeigt wird die erste Etappe. Gesperrt ist ein Programm, sobald eines seiner Protokolle gesperrt ist."""
        gefunden = _rang(text, [p for p in self.daten.get("programme", {}).get("programme", []) if p["status"] != "zurueckgezogen"])
        r = []
        for *_, wort, p in gefunden:
            auf, start = f"programm:{p['id']}", p["etappen"][0]
            ids = list(dict.fromkeys(x["protokoll"] for e in p["etappen"] for x in e["protokolle"]))
            if grund := self.programm_zu(p):
                self.sperre(auf, p["titel"], grund)
                self.teile.update(ids)
                continue
            bezuege = [{"id": f"protokoll:{i}", "art": "hilft", "area": x["area"], "titel": x["titel"]} for i in ids for x in [self.protokolle[i]] if x["area"] != p["area"]]
            r.append(self.vorschlag("programm", auf, p["titel"], p["area"], f"Passt zu „{_aus_dem_satz(self.satz, wort)}“.", ids, start["minuten_pro_woche"], "woche", bezuege,
                                    {x["protokoll"]: x["mal_pro_woche"] for x in start["protokolle"]}, hinweis=p["hinweis"]))
        return gefunden, r

    def alternativen(self, text):
        worte = _rang(text, [{"id": b, "stichworte": w} for b, w in BEDUERFNIS_WORTE.items()])
        beduerfnis = self.lage["beduerfnis"] or (worte[0][2] if worte else None)
        if not beduerfnis:
            return [], []
        frage = {"energie": self.lage["energie"], "minuten": self.lage["minuten"], "im_weg": self.lage["im_weg"], "geholfen": self.lage["geholfen"], "sicher": self.lage["sicher"]}
        zu = {**dict.fromkeys(self.teile, TEIL_GESPERRT), **self.lage["gesperrt"]}
        ids = alternativen.suche(self.daten["protokolle"], beduerfnis, gesperrt=zu, **frage)
        if not ids:
            for i in alternativen.suche(self.daten["protokolle"], beduerfnis, **frage):
                self.sperre(f"protokoll:{i}", self.protokolle[i]["titel"], zu[i])
        rang = [x[:3] for x in worte if x[2] == beduerfnis] or [(-1, 0, beduerfnis)]
        return rang if ids else [], [self.einzeln("alternative", i, f"Passt, wenn du {BEDUERFNIS_NAME[beduerfnis]} suchst.") for i in ids]

    def einzeln(self, art, i, grund):
        p = self.protokolle[i]
        return self.vorschlag(art, f"protokoll:{i}", p["titel"], p["area"], grund, [i], p["dauer_min"], "mal", hinweis=p["hinweis"])

    def allein(self, i, grund):
        """Sperrt oder schlägt vor."""
        if g := self.sperrgrund_allein(i) or (TEIL_GESPERRT if i in self.teile | self.nur_gesperrt else None):
            self.sperre(f"protokoll:{i}", self.protokolle[i]["titel"], g)
            return []
        return [self.einzeln("protokoll", i, grund)]

    def stichworte(self, text):
        """Protokolle mit eigenen Stichworten, etwa für den Moment, in dem es zu viel wird."""
        liste = [{"id": p["id"], "stichworte": p["einsatz"]["stichworte"]} for p in self.daten["protokolle"] if p["status"] != "zurueckgezogen" and (p.get("einsatz") or {}).get("stichworte")]
        gefunden = _rang(text, liste)
        return gefunden, [v for *_, wort, p in gefunden for v in self.allein(p["id"], f"Passt zu „{_aus_dem_satz(self.satz, wort)}“.")]

    def titel(self, text):
        """Erst wenn sonst nichts passt. Ein ganzes Wort aus dem Titel muss im Satz stehen, häufige Worte zählen nicht."""
        worte, r = {w for w in text.split() if len(w) >= anl.KURZ} - FUELLWORTE, []
        for p in sorted(self.daten["protokolle"], key=lambda p: p["id"]):
            wort = next((w for w in anl.normal(p["titel"]).split() if w in worte), None)
            if not wort or p["status"] == "zurueckgezogen":
                continue
            r += self.allein(p["id"], f"Im Titel steht „{wort}“.")
        return r


def auskunft(daten, satz, lage):
    """daten: anliegen, skills (je die ganze Exportdatei), protokolle (Liste aus protokolle.v1_1), stufen (Liste eintraege), programme und artikel (je die ganze Datei, freiwillig).

    lage.gesperrt ist Pflicht: je Protokoll der Grund, aus dem die App es für diesen Menschen sperrt. Die Auskunft prüft Gegenanzeigen nicht selbst.
    """
    lage = {"beduerfnis": None, "energie": None, "minuten": None, "im_weg": [], "geholfen": {}, "sicher": [], **lage}
    a, text = _Auskunft(daten, satz, lage), anl.normal(satz)
    leer = {"notfall": [], "vorsicht": None, "vorschlaege": [], "weitere": 0, "gesperrt": [], "offen": [], "zur_wahl": [], "lesen": [], "text": None}
    # Den Notfall erkennt nur anl.suche(), damit es dafür genau eine Regel gibt.
    erkannt = anl.suche(daten["anliegen"], satz)["notfall"]
    notfall = [n["text"] for n in daten["anliegen"]["notfall"] if n["id"] in erkannt]
    if notfall:
        return {**leer, "stand": "notfall", "notfall": notfall}
    vorsicht = daten["anliegen"]["vorsicht"]
    leer["vorsicht"] = vorsicht["text"] if anl._treffer(text, vorsicht["stichworte"]) else None

    # Aus jeder Suche zuerst das Beste, dann das Zweitbeste. So verdrängt ein Anliegen mit drei Wegen nicht den passenden Skill.
    wege, skills, ablauf, programme = a.wege(text), a.skills(text), a.ablaeufe(text), a.programme(text)  # Erst das Ganze, dann Einzelnes: Teile von Gesperrtem bleiben zu.
    quellen = [(rang[0][:2], nr, liste) for nr, (rang, liste) in enumerate([wege, skills, ablauf, a.alternativen(text), programme, a.stichworte(text)]) if rang and liste]
    quellen.sort(key=lambda q: q[:2])
    alle = [liste[i] for i in range(max((len(q[2]) for q in quellen), default=0)) for *_, liste in quellen if i < len(liste)]
    alle = alle or a.titel(text)
    # Was schon in einem Weg, Skill oder Programm steckt, kommt nicht noch einmal allein, und jedes nur einmal.
    enthalten = {p["id"] for v in alle if v["art"] in ("weg", "skill", "programm") for p in v["protokolle"]}
    einmal = {}
    for v in alle:
        if v["art"] not in ("alternative", "protokoll") or v["protokolle"][0]["id"] not in enthalten:
            einmal.setdefault(v["auf"], v)
    vorschlaege = list(einmal.values())
    ungeprueft = [*daten["anliegen"].get("ungeprueft", []), *daten["skills"]["ungeprueft"], *daten["skills"].get("ablaeufe_ungeprueft", []), *daten.get("programme", {}).get("ungeprueft", []), *daten.get("artikel", {}).get("ungeprueft", [])]
    offen = list(dict.fromkeys(x[4]["titel"] for x in _rang(text, ungeprueft)))
    # Heilkunde bleibt auch beim Lesen zu. Ein Artikel verdrängt nie einen Vorschlag.
    artikel = _rang(text, [x for x in daten.get("artikel", {}).get("artikel", []) if x["status"] != "zurueckgezogen" and not x["heilkunde_bezug"]])
    lesen = [{"auf": f"artikel:{x[4]['id']}", "titel": x[4]["titel"], "area": x[4]["area"], "minuten": x[4]["lesedauer_min"]} for x in artikel[:LESEN]]
    stand = "treffer" if vorschlaege else "gesperrt" if a.gesperrt else "nicht_freigegeben" if offen else "treffer" if lesen else "unbekannt"
    frei = {x["id"] for x in daten["skills"].get("ablaeufe", []) if x["status"] != "zurueckgezogen"}
    return {**leer, "stand": stand, "vorschlaege": vorschlaege[:HOECHSTENS], "weitere": max(0, len(vorschlaege) - HOECHSTENS), "gesperrt": a.gesperrt, "offen": offen,
            "zur_wahl": [i for i in ablaeufe.ZUR_WAHL if i in frei] if stand == "unbekannt" else [], "lesen": lesen, "text": TEXT["nur_lesen"] if stand == "treffer" and not vorschlaege else TEXT.get(stand)}


def lade_ausgabe(ordner):
    lies = lambda name: json.loads((Path(ordner) / name).read_text("utf-8"))  # noqa: E731
    return {"anliegen": lies("anliegen.json"), "skills": lies("skills.json"), "protokolle": lies("protokolle.v1_1.json")["protokolle"], "stufen": lies("stufen.json")["eintraege"], "programme": lies("programme.json"), "artikel": lies("artikel.json")}, lies("belege.json")


def zeige(r):
    zeilen = [*(f"Zum Lesen: {x['titel']}" for x in r["lesen"]), *r["notfall"], *([r["vorsicht"]] if r["vorsicht"] else [])]
    for nr, v in enumerate(r["vorschlaege"], 1):
        zeilen.append(f"{nr}. {v['titel']} ({v['art']}, {v['area']}, {v['zeit']['minuten']} Minuten {'pro Woche' if v['zeit']['je'] == 'woche' else 'einmal'}, Stufe {v['stufe'] or 'keine'})")
        zeilen.append(f"   {v['grund']}")
        for p in v["protokolle"]:
            zeilen.append(f"   Protokoll: {p['titel']}" + (f". Nicht geeignet: {p['gegenanzeige']}" if p["gegenanzeige"] else ""))
        zeilen += [f"   Achtung: {w}" for w in v["warnungen"]]
        zeilen += [f"   {b['art']}: {b['titel']} ({b['area']})" + (f". Gesperrt: {b['gesperrt']}" if b["gesperrt"] else "") for b in v["querbezuege"]]
        zeilen += [f"   baut auf, {b['art']}: {b['titel']}" for b in v["baut_auf"]]
    zeilen += [f"Gesperrt: {g['titel']}. {g['grund']}" for g in r["gesperrt"]]
    return "\n".join(zeilen + ([r["text"]] if r["text"] else []) + [f"  Zur Wahl: {i}" for i in r["zur_wahl"]])


def main(argv=None):
    parser = argparse.ArgumentParser(description="Was die KDB zu einem Satz vorschlägt: höchstens drei Wege, Skills, Alternativen oder Abläufe.")
    parser.add_argument("satz")
    parser.add_argument("--mit-entwuerfen", action="store_true", help="nur zum Ausprobieren: Entwürfe ohne geprüfte Gegenanzeigen zeigen")
    parser.add_argument("--betroffen", nargs="*", default=[], help="Gegenanzeigen dieses Menschen, zum Beispiel schwindel")
    parser.add_argument("--energie", type=int, choices=range(1, 6))
    parser.add_argument("--minuten", type=int)
    parser.add_argument("--quelle", type=Path, default=BASIS / "quelle")
    args = parser.parse_args(argv)
    with tempfile.TemporaryDirectory() as ordner:
        try:
            export.exportiere(args.quelle, ordner, args.mit_entwuerfen)
        except Pruefung as f:
            print(f"FEHLER:\n{f}", file=sys.stderr)
            return 1
        daten, belege = lade_ausgabe(ordner)
    gesperrt = alternativen.sperren_fuer({**belege, "ungeprueft": []} if args.mit_entwuerfen else belege, args.betroffen)
    if args.mit_entwuerfen:
        print("Testansicht mit Entwürfen. Nichts davon ist freigegeben, Gegenanzeigen sind nicht geprüft.")
    print(zeige(auskunft(daten, args.satz, {"gesperrt": gesperrt, "energie": args.energie, "minuten": args.minuten})))
    return 0


if __name__ == "__main__":
    sys.exit(main())
