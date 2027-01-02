#!/usr/bin/env python3
"""Anliegen: von der Anfrage in eigenen Worten zu Wegen mit Auswirkungen auf alle neun Areas (KDB-C29, KDB-S06)."""
import argparse
import re
import sys
import unicodedata
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import regeln  # noqa: E402
from bestand import BASIS, Bestand, Pruefung, doppelte, lade, ort_fehler, schema_fehler  # noqa: E402

SCHEMA_ANLIEGEN = "anliegen.v1"
AREAS = ("BODY", "MIND", "RHYTHM", "RELATIONSHIPS", "HOME", "WORK", "FINANCE", "ADMIN", "SPIRIT")
KURZ = 5  # Kürzere Stichworte zählen nur als ganzes Wort.
_UMLAUTE = str.maketrans({"ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss"})


def lies(pfad):
    """Ohne Datei gibt es keine Anliegen. Die Notfallworte gelten trotzdem."""
    return lade(pfad) if Path(pfad).exists() else {**lade(BASIS / "quelle/anliegen.json"), "version": "1.0.0", "anliegen": []}


# Suche. Dieselben Regeln stehen in kdb/leser/anliegen.ts, beide laufen gegen kdb/leser/faelle.json.
def normal(text):
    text = "".join(z for z in unicodedata.normalize("NFKC", text) if unicodedata.category(z) != "Cf").lower().translate(_UMLAUTE)
    text = "".join(z for z in unicodedata.normalize("NFD", text) if unicodedata.category(z) != "Mn")
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def _treffer(text, stichworte):
    worte = [normal(s) for s in stichworte]
    return [w for w in worte if w and f" {w}{' ' if len(w) < KURZ else ''}" in f" {text} "]


FENSTER = 10  # So viele Wörter darf eine Wortgruppe höchstens umspannen. „~4“ setzt vier, „~4>“ verlangt dazu die Reihenfolge.


def ist_notfall(text, n):
    """Stichwort oder Wortgruppe. Reihenfolge und Beugung sind egal, lieber einmal zu oft."""
    def passt(wort, stelle):
        return any(wort.startswith(s[:-1]) if s.endswith("*") else wort == s for s in stelle.split("|"))
    # Ausnahmen sind feste Redewendungen wie „tot müde“. Sie werden vorher durch einen Platzhalter ersetzt.
    rest = f" {text} "
    for a in filter(None, map(normal, n.get("ausnahmen", []))):
        rest = rest.replace(f" {a} ", " - ")
    rest = rest.strip()
    if _treffer(rest, n["stichworte"]):
        return True
    worte = rest.split(" ")

    def gruppe(m):
        regel = next((s for s in m if s.startswith("~")), "")
        stellen, fenster = [s for s in m if not s.startswith("~")], int(regel.strip("~>") or FENSTER)

        def ab(i):
            j, teil = 0, worte[i:i + fenster]
            for stelle in stellen:
                wo = next((k for k in range(j, len(teil)) if passt(teil[k], stelle)), None)
                if wo is None:
                    return False
                if regel.endswith(">"):
                    j = wo + 1
            return True
        return any(ab(i) for i in range(len(worte)))
    return any(gruppe(m) for m in n.get("muster", []))


def suche(daten, anfrage, protokolle=()):
    """Notfall geht vor. Passt mehreres, entscheidet der Mensch: Die Liste ist eine Rückfrage, keine Diagnose."""
    text = normal(anfrage)
    notfall = [n["id"] for n in daten["notfall"] if ist_notfall(text, n)]
    if notfall:
        return {"notfall": notfall, "vorsicht": False, "treffer": [], "gesperrt": []}

    def rang(liste):
        """Mehr passende Stichworte zuerst, dann das längste Stichwort, dann die Kennung."""
        gefunden = [(_treffer(text, e["stichworte"]), e["id"]) for e in liste]
        return [i for _, _, i in sorted((-len(w), -max(map(len, w)), i) for w, i in gefunden if w)]

    treffer = rang(a for a in daten["anliegen"] if a["status"] != "zurueckgezogen")
    if not treffer:  # Sonst hilft vielleicht der Titel eines Protokolls.
        lang = [w for w in text.split() if len(w) >= KURZ]
        treffer = [f"protokoll:{p['id']}" for p in sorted(protokolle, key=lambda p: p["id"])
                   if any(t.startswith(w) or w.startswith(t) for t in normal(p["titel"]).split() if len(t) >= KURZ for w in lang)]
    return {"notfall": [], "vorsicht": bool(_treffer(text, daten["vorsicht"]["stichworte"])),
            "treffer": treffer, "gesperrt": rang(daten.get("ungeprueft", []))}


# Regeln
def genannte_protokolle(a):
    return sorted({p["protokoll"] for w in a["wege"] for p in w["protokolle"] + w["auswirkungen"] if p["protokoll"]})


def betroffene_areas(weg, protokolle):
    """Termine treffen immer RHYTHM, Mahlzeiten über die Einkaufsliste immer HOME."""
    return ({c["area"] for c in weg["auswirkungen"]} | {"RHYTHM"}
            | {protokolle[p["protokoll"]]["area"] for p in weg["protokolle"] if protokolle.get(p["protokoll"])}
            | ({"HOME"} if any(c["was"] == "mahlzeit" for c in weg["auswirkungen"]) else set()))


def _auswirkung_fehler(katalog, c, quellen, geprueft):
    fehler = ort_fehler(katalog, c["area"], c["modul"])
    pflicht = {"mahlzeit": ("rezept", "tage_pro_woche"), "protokoll": ("protokoll", "tage_pro_woche", "tageszeit"), "aufgabe": ("minuten",), "pruefen": ()}
    for feld in ("rezept", "minuten", "protokoll", "tage_pro_woche", "tageszeit"):
        if (c[feld] is None) == (feld in pflicht[c["was"]]):
            fehler.append(f"{c['was']} {'braucht' if c[feld] is None else 'kennt kein Feld'} {feld}")
    if c["art"] == "stoert" and c["was"] != "pruefen":
        fehler.append("stoert ändert nichts und braucht was: pruefen")
    if c["quelle"] is not None and c["quelle"] not in quellen:
        fehler.append(f"unbekannte Quelle {c['quelle']}")
    if c["was"] == "mahlzeit" and c["klasse"] == "FORSCHUNG":
        fehler.append("Eine Wirkung von Lebensmitteln gehört mit Claim-Kennung in aussagen, nicht an die Mahlzeit")
    if c["klasse"] in ("FORSCHUNG", "TRADITION"):
        if geprueft and (c["quelle"] is None or regeln.leer(c["fundstelle"])):
            fehler.append(f"Klasse {c['klasse']} braucht quelle und fundstelle")
    elif regeln.leer(c["herkunft"]):
        fehler.append("herkunft fehlt")
    if not regeln.leer(c["fundstelle"]) and regeln.anzahl_saetze(c["fundstelle"]) > 2:
        fehler.append("Fundstelle hat mehr als zwei Sätze")
    return fehler


def mittel_von(w, protokolle):
    """Was der Weg braucht: seine eigenen Mittel und die seiner Protokolle, jede Sache einmal. Pflicht gewinnt."""
    r = {}
    for m in w.get("mittel", []) + [m for p in w["protokolle"] for m in (protokolle.get(p["protokoll"]) or {}).get("mittel", [])]:
        r[m["id"]] = m if m["id"] not in r or m["pflicht"] and not r[m["id"]]["pflicht"] else r[m["id"]]
    return list(r.values())


def bedarf(w, protokolle, katalog):
    """Je Lebensbereich die Titel dessen, was der Weg dort nötig braucht. So ein Bereich ist betroffen, auch wenn nicht_betroffen ihn noch nennt."""
    area_von, r = {d["key"]: d["area"] for d in katalog["domains"]}, {}
    for m in mittel_von(w, protokolle):
        for area in sorted({area_von[d] for d in m["domains"] if d in area_von}) if m["pflicht"] else []:
            r.setdefault(area, []).append(m["titel"])
    return r


def schonen_fehler(daten, belege):
    """Ein Weg darf nicht schonen wollen, was sein eigenes Protokoll belastet."""
    sperre = {b["protokoll"]: set(b["sperre"]) for b in belege}
    return [f"{a['id']}: Weg {w['id']}: {p['protokoll']} belastet {', '.join(sorted(x))}, der Weg will das schonen"
            for a in daten["anliegen"] for w in a["wege"] for p in w["protokolle"] if (x := sperre.get(p["protokoll"], set()) & set(w.get("schonen", [])))]


# Die Sprachkarte hat kein Feld für eine Quelle, also darf sie auch keine Wirkung auf den Körper behaupten.
_WIRKUNG = re.compile(r"hormon|testosteron|[ck]ortisol|dopamin|serotonin|oxytocin|adrenalin|blutdruck|blutzucker|nervensystem|immunsystem|stoffwechsel|heilt|heilung|heilend|lindert|entgift", re.IGNORECASE)


def sprache_fehler(karten):
    """Sprachkarte je Weg (P10). Ob eine Rolle allgemein ist und keine echte Person meint, erkennt nur der Mensch bei der Prüfung."""
    fehler = [f"Sprachkarte {i} ist doppelt" for i in doppelte(k["id"] for k in karten)]
    for k in karten:
        nutzen, lassen = ({normal(x) for x in k[f]} for f in ("benutzen", "weglassen"))
        fehler += [f"Sprachkarte {k['id']}: {x} steht bei benutzen und bei weglassen" for x in sorted(nutzen & lassen)]
        if len(nutzen) < len(k["benutzen"]) or len(lassen) < len(k["weglassen"]):
            fehler.append(f"Sprachkarte {k['id']}: Ein Wort steht doppelt")
        texte = [k["rolle"], k["satz"], *k["benutzen"], *(x for f in ("mantra", "klang") if k[f] for x in k[f].values())]
        fehler += [f"Sprachkarte {k['id']}: Eine Wirkung auf den Körper gehört mit Quelle in aussagen: {t}" for t in texte if _WIRKUNG.search(t)]
    return fehler


def _weg_fehler(katalog, a, w, protokolle):
    geprueft, quellen = a["status"] == "geprueft", {q["id"] for q in a["quellen"]}
    fehler = [f"Auswirkung {i} ist doppelt" for i in doppelte(c["id"] for c in w["auswirkungen"])]
    fehler += [f"Protokoll {i} ist doppelt" for i in doppelte([p["protokoll"] for p in w["protokolle"]] + [c["protokoll"] for c in w["auswirkungen"] if c["protokoll"]])]
    fehler += [f"{c['id']}: {text}" for c in w["auswirkungen"] for text in _auswirkung_fehler(katalog, c, quellen, geprueft)]
    fehler += regeln.mittel_fehler(w.get("mittel", []))
    fehler += sprache_fehler(w.get("sprache", []))
    ziele = {f"protokoll:{p['protokoll']}" for p in w["protokolle"]} | {c["id"] for c in w["auswirkungen"] if c["was"] != "pruefen"}
    fehler += [f"Gewohnheit {i} ist doppelt" for i in doppelte(g["id"] for g in w.get("gewohnheiten", []))]
    fehler += [f"Gewohnheit {g['id']} gehört zu nichts in diesem Weg: {g['gehoert_zu']}" for g in w.get("gewohnheiten", []) if g["gehoert_zu"] not in ziele]
    alle, nicht = {x["key"] for x in katalog["areas"]}, set(w["nicht_betroffen"])
    fehler += [f"unbekannte Area {x}" for x in sorted(nicht - alle)]
    betroffen = betroffene_areas(w, protokolle)
    fehler += [f"{x} steht unter nicht_betroffen, ist aber betroffen" for x in sorted(nicht & betroffen)]
    if geprueft and (offen := alle - nicht - betroffen - set(bedarf(w, protokolle, katalog))):
        fehler.append(f"Freigabe braucht eine Antwort für jede Area, es fehlt: {', '.join(sorted(offen))}")
    return fehler


def ist_heikel(katalog, a, protokolle):
    orte = [a] + [c for w in a["wege"] for c in w["auswirkungen"]] + [protokolle[p] for p in genannte_protokolle(a) if protokolle.get(p)]
    return a["heilkunde_bezug"] or any(regeln.ist_heikel(katalog, o) or o.get("heilkunde_bezug") for o in orte)


def anliegen_fehler(katalog, a, protokolle):
    """Alle Regeln für einen Eintrag, der schon zum Schema passt."""
    fehler = [f"{f}: Nur ein Mensch gibt frei, nicht {a[f]!r}" for f in ("geprueft_von", "fachfreigabe_von") if regeln.ist_ki_name(a[f])]
    if a["status"] == "zurueckgezogen":
        return fehler  # Ein Rückzug muss immer gehen.
    fehler += ort_fehler(katalog, a["area"], a["modul"])
    if a["status"] == "geprueft":  # Ein Entwurf darf auf ein Protokoll warten, das es noch nicht gibt.
        fehler += [f"unbekanntes Protokoll {p}" for p in genannte_protokolle(a) if p not in protokolle]
    if fehler:
        return fehler
    fehler += [f"Stichwort {s!r} hat zu wenig Buchstaben" for s in a["stichworte"] if len(normal(s)) < 3]
    fehler += [f"Weg {i} ist doppelt" for i in doppelte(w["id"] for w in a["wege"])]
    for q in a["quellen"]:
        fehler += regeln.quellen_fehler(q)
    fehler += regeln.aussagen_fehler(a, False)
    fehler += [f"Weg {w['id']}: {text}" for w in a["wege"] for text in _weg_fehler(katalog, a, w, protokolle)]
    heikel, hinweis = ist_heikel(katalog, a, protokolle), a["hinweis"] or ""
    areas = {a["area"]} | {c["area"] for w in a["wege"] for c in w["auswirkungen"]}
    if "BODY" in areas and regeln.BODY_HINWEIS not in hinweis:
        fehler.append(f"Area BODY braucht im hinweis: {regeln.BODY_HINWEIS}")
    if heikel and regeln.BERATUNGSSATZ not in hinweis:
        fehler.append(f"heikler Bereich braucht im hinweis: {regeln.BERATUNGSSATZ}")
    if a["status"] == "geprueft":
        fehler += [f"Status geprueft braucht {f}" for f in ("geprueft_von", "geprueft_am") if regeln.leer(a[f])]
        fehler += [f"Status geprueft braucht mindestens einen Eintrag in {f}" for f in ("quellen", "aussagen") if not a[f]]
        fehler += regeln.fachfreigabe_fehler(a) if heikel else []
    return fehler


def protokolle_von(bestand):
    return {pid: bestand.gueltig(pid) or bestand.entwurf(pid) for pid in bestand.ids()}


def pruefe_anliegen(katalog, daten, protokolle, wo="anliegen.json"):
    """Gibt alle Fehler zurück. Leere Liste heißt grün."""
    fehler = schema_fehler(SCHEMA_ANLIEGEN, daten, wo)
    if fehler:
        return fehler
    fehler = [f"{wo}: id {i} ist doppelt" for i in doppelte(a["id"] for a in daten["anliegen"])]
    return fehler + [f"{wo}: {a['id']}: {text}" for a in daten["anliegen"] for text in anliegen_fehler(katalog, a, protokolle)]


def export_datei(daten, protokolle, mit_entwuerfen=False):
    """Nur Freigegebenes mit freigegebenen Protokollen. Vom Rest gehen nur Titel und Stichworte hinaus."""
    dabei, offen = [], []
    for a in sorted(daten["anliegen"], key=lambda a: a["id"]):
        ruht = [p for p in genannte_protokolle(a) if (protokolle.get(p) or {}).get("status") != "geprueft"]
        if mit_entwuerfen or a["status"] == "zurueckgezogen" or a["status"] == "geprueft" and not ruht:
            dabei.append(a)
        else:
            offen.append({**{f: a[f] for f in ("id", "titel", "stichworte", "tradition")},
                          "grund": "noch nicht freigegeben" if a["status"] == "entwurf" else f"wartet auf Protokolle: {', '.join(ruht)}"})
    return {**daten, "anliegen": dabei, "ungeprueft": offen}


def main(argv=None):
    parser = argparse.ArgumentParser(description="Zeigt, was die KDB zu einer Anfrage in eigenen Worten findet.")
    parser.add_argument("anfrage")
    parser.add_argument("--mit-entwuerfen", action="store_true")
    parser.add_argument("--quelle", type=Path, default=BASIS / "quelle")
    args = parser.parse_args(argv)
    try:
        bestand = Bestand(args.quelle)
        daten, protokolle = lies(args.quelle / "anliegen.json"), protokolle_von(bestand)
        fehler = bestand.pruefe() or pruefe_anliegen(bestand.katalog, daten, protokolle)
        if fehler:
            raise Pruefung("\n".join(fehler))
    except Pruefung as f:
        print(f"FEHLER:\n{f}", file=sys.stderr)
        return 1
    daten = export_datei(daten, protokolle, args.mit_entwuerfen)
    r = suche(daten, args.anfrage, [p for p in protokolle.values() if p["status"] == "geprueft" or args.mit_entwuerfen])
    titel = {a["id"]: a["titel"] for a in daten["anliegen"] + daten["ungeprueft"]} | {f"protokoll:{i}": p["titel"] for i, p in protokolle.items()}
    for n in daten["notfall"]:
        if n["id"] in r["notfall"]:
            print(n["text"])
    if r["vorsicht"]:
        print(daten["vorsicht"]["text"])
    if len(r["treffer"]) > 1:
        print("Was davon meinst du?")
    for i in r["treffer"]:
        print(f"  {titel[i]}")
    for i in r["gesperrt"]:
        print(f"  {titel[i]}: gibt es, ist aber noch nicht freigegeben")
    if not any(r.values()):
        print("Dazu gibt es in der KDB noch nichts.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
