#!/usr/bin/env python3
"""Programme über Wochen: Etappen aus vorhandenen Protokollen und Wegen, als Vorlage für eine Journey (KDB-C05, KDB-C29).

Ein Programm verweist nur. Schritte, Belege und Gegenanzeigen bleiben am Protokoll, wege.v1 bleibt, wie es ist.
Die Kette Area, Domain, Modul, Subdomain und die Minuten je Woche rechnet der Export.
Gefunden werden Programme über auskunft.py. nach_profil steht auch in kdb/leser/programme.ts, beide laufen gegen programme-faelle.json.
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import anliegen as anl  # noqa: E402
import regeln  # noqa: E402
from bestand import BASIS, Bestand, Pruefung, doppelte, lade, ort_fehler, schema_fehler  # noqa: E402

SCHEMA_PROGRAMME = "programme.v1"
NUR_EXPORT = ("wochen", "kette")


def lies(pfad):
    """Ohne Datei gibt es keine Programme. So bleiben Ablagen von vorher gültig."""
    return lade(pfad) if Path(pfad).exists() else {"schema": SCHEMA_PROGRAMME, "version": "1.0.0", "programme": []}


def wege_von(anliegen):
    return {w["id"]: (w, a) for a in anliegen["anliegen"] for w in a["wege"]}


def _aufgeloest(etappe, wege):
    """Die Protokolle einer Etappe. Ein Weg bringt seine eigenen Tage mit."""
    r = []
    for s in etappe["schritte"]:
        art, i = s["auf"].split(":")
        if art == "protokoll":
            r.append({"protokoll": i, "mal_pro_woche": s["mal_pro_woche"], "tageszeit": s["tageszeit"], "einmal": s.get("einmal", False)})
        elif i in wege:
            r += [{"protokoll": p["protokoll"], "mal_pro_woche": p["tage_pro_woche"], "tageszeit": p["tageszeit"], "einmal": False} for p in wege[i][0]["protokolle"]]
    return r


def _anliegen_von(p, wege):
    ids = [s["auf"].split(":")[1] for e in p["etappen"] for s in e["schritte"] if s["auf"].startswith("weg:")]
    return [wege[i][1] for i in ids if i in wege]


def genannte_protokolle(p, wege):
    return list(dict.fromkeys([x["protokoll"] for e in p["etappen"] for x in _aufgeloest(e, wege)] + [p["an_schweren_tagen"]["protokoll"]]))


def offene(p, protokolle, wege):
    """Was noch freigegeben werden muss, bevor die Apps das Programm zeigen."""
    return [f"protokoll:{i}" for i in genannte_protokolle(p, wege) if (protokolle.get(i) or {}).get("status") != "geprueft"] \
        + [f"anliegen:{a['id']}" for a in _anliegen_von(p, wege) if a["status"] != "geprueft"]


def _heilkunde(p, protokolle, wege):
    return any(a["heilkunde_bezug"] for a in _anliegen_von(p, wege)) or any(protokolle[i].get("heilkunde_bezug") for i in genannte_protokolle(p, wege) if protokolle.get(i))


def ist_heikel(katalog, p, protokolle, wege):
    genannt = [protokolle[i] for i in genannte_protokolle(p, wege) if protokolle.get(i)]
    return p["heilkunde_bezug"] or _heilkunde(p, protokolle, wege) or any(regeln.ist_heikel(katalog, x) for x in [p, *genannt]) \
        or any(anl.ist_heikel(katalog, a, protokolle) for a in _anliegen_von(p, wege))


def programm_fehler(katalog, p, protokolle, wege):
    """Alle Regeln für ein Programm, das schon zum Schema passt."""
    fehler = [f"{f}: Nur ein Mensch gibt frei, nicht {p[f]!r}" for f in ("geprueft_von", "fachfreigabe_von") if regeln.ist_ki_name(p[f])]
    if p["status"] == "zurueckgezogen":
        return fehler  # Ein Rückzug muss immer gehen.
    fehler += ort_fehler(katalog, p["area"], p["modul"])
    if fehler:
        return fehler
    if any(f in p for f in NUR_EXPORT) or any(f in e for e in p["etappen"] for f in ("protokolle", "minuten_pro_woche")):
        fehler.append("wochen, kette, protokolle und minuten_pro_woche schreibt nur der Export")
    fehler += [f"Stichwort {x!r} hat zu wenig Buchstaben" for x in p["stichworte"] if len(anl.normal(x)) < 3]
    if p["subdomain"] and p["area"] != {s["key"]: s["area"] for s in katalog.get("subdomains", [])}.get(p["subdomain"]):
        fehler.append(f"Subdomain {p['subdomain']} gibt es in dieser Area nicht")
    if p["typ"] == "problem" and len(p["profil"]) < 2:
        fehler.append("Ein Programm zu einem Problem braucht mindestens zwei Sätze im profil")
    fertig = p["status"] == "geprueft"  # Wie bei den Skills: Ein Entwurf darf auf etwas warten, das es noch nicht gibt.
    fehler += [f"etappen: {i} ist doppelt" for i in doppelte(e["id"] for e in p["etappen"])]
    for e in p["etappen"]:
        wo = f"Etappe {e['id']}"
        for s in e["schritte"]:
            art, i = s["auf"].split(":")
            if fertig and art == "weg" and i not in wege:
                fehler.append(f"{wo}: unbekannter Weg {i}")
            if {s["mal_pro_woche"] is None, s["tageszeit"] is None} != {art == "weg"}:
                fehler.append(f"{wo}: {s['auf']}: mal_pro_woche und tageszeit stehen genau bei einem Protokoll")
            if s.get("einmal") and s["mal_pro_woche"] != 1:
                fehler.append(f"{wo}: {s['auf']}: einmal braucht mal_pro_woche 1")
        fehler += [f"{wo}: Protokoll {i} kommt doppelt vor" for i in doppelte(x["protokoll"] for x in _aufgeloest(e, wege))]
    # Ein zurückgezogenes Protokoll ist kein Fehler, sonst hielte sein Rückzug den ganzen Export auf. Das Programm wartet dann, siehe offene().
    fehler += [f"unbekanntes Protokoll {i}" for i in genannte_protokolle(p, wege) if fertig and not protokolle.get(i)]
    if _heilkunde(p, protokolle, wege) and not p["heilkunde_bezug"]:
        fehler.append("Ein Protokoll oder Weg berührt Heilkunde, dann braucht das Programm heilkunde_bezug")
    hinweis, heikel = p["hinweis"] or "", ist_heikel(katalog, p, protokolle, wege)
    if p["area"] == "BODY" and regeln.BODY_HINWEIS not in hinweis:
        fehler.append(f"Area BODY braucht im hinweis: {regeln.BODY_HINWEIS}")
    if heikel and regeln.BERATUNGSSATZ not in hinweis:
        fehler.append(f"heikler Bereich braucht im hinweis: {regeln.BERATUNGSSATZ}")
    if fertig:
        fehler += [f"Status geprueft braucht {f}" for f in ("geprueft_von", "geprueft_am") if regeln.leer(p[f])]
        fehler += regeln.fachfreigabe_fehler(p) if heikel else []
    return fehler


def pruefe_programme(katalog, daten, protokolle, anliegen, wo="programme.json"):
    """Gibt alle Fehler zurück. Leere Liste heißt grün."""
    if fehler := schema_fehler(SCHEMA_PROGRAMME, daten, wo):
        return fehler
    fehler = [f"{wo}: ungeprueft schreibt nur der Export"] if "ungeprueft" in daten else []
    fehler += [f"{wo}: id {i} ist doppelt" for i in doppelte(p["id"] for p in daten["programme"])]
    return fehler + [f"{wo}: {p['id']}: {text}" for p in daten["programme"] for text in programm_fehler(katalog, p, protokolle, wege_von(anliegen))]


def _fuer_apps(p, protokolle, katalog, wege, mit_vorschlaegen):
    bestaetigt = {s["key"] for s in katalog.get("subdomains", []) if mit_vorschlaegen or s["status"] == "bestaetigt"}
    subdomain = p["subdomain"] if p["subdomain"] in bestaetigt else None
    etappen = []
    for e in p["etappen"]:
        liste = _aufgeloest(e, wege)
        etappen.append({**e, "protokolle": liste, "minuten_pro_woche": sum((protokolle.get(x["protokoll"]) or {}).get("dauer_min", 0) * x["mal_pro_woche"] for x in liste)})
    return {**p, "subdomain": subdomain, "etappen": etappen, "wochen": sum(e["wochen"] for e in etappen),
            "kette": {"area": p["area"], "domain": regeln.domain_von(katalog, p), "modul": p["modul"], "subdomain": subdomain}}


def export_datei(daten, protokolle, katalog, anliegen, mit_entwuerfen=False):
    """Ein freigegebenes Programm wartet, bis alles darin freigegeben ist. Vom Rest gehen nur Name, Stichworte und Lebensbereich hinaus."""
    dabei, offen, wege = [], [], wege_von(anliegen)
    for p in sorted(daten["programme"], key=lambda p: p["id"]):
        if mit_entwuerfen or p["status"] == "zurueckgezogen" or p["status"] == "geprueft" and not offene(p, protokolle, wege):
            dabei.append(_fuer_apps(p, protokolle, katalog, wege, mit_entwuerfen))
        else:
            offen.append({**{f: p[f] for f in ("id", "titel", "stichworte", "area")}, "grund": "noch nicht freigegeben" if p["status"] == "entwurf" else "wartet auf seine Protokolle"})
    return {**daten, "programme": dabei, "ungeprueft": offen}


def nach_profil(programme, angetippt):
    """Einstieg über Sätze, in denen sich jemand wiedererkennt. Mehr Sätze zuerst, sonst die Kennung. Keine Punktzahl, keine Diagnose."""
    gefunden = [(p["id"], [s for s in p["profil"] if s in angetippt]) for p in programme if p["status"] != "zurueckgezogen"]
    return [{"programm": i, "saetze": s} for i, s in sorted(gefunden, key=lambda x: (-len(x[1]), x[0])) if s]


def zeige(p, protokolle):
    zeilen = [f"{p['titel']} ({p['kette']['area']}, {p['wochen']} Wochen)", f"  {p['kurz']}", f"  Ziel: {p['endzustand']}"]
    for e in p["etappen"]:
        zeilen += [f"  {e['titel']}, {e['wochen']} {'Woche' if e['wochen'] == 1 else 'Wochen'}, {e['minuten_pro_woche']} Minuten je Woche"]
        zeilen += [f"    {(protokolle.get(x['protokoll']) or {}).get('titel', x['protokoll'])}, {'einmal' if x['einmal'] else str(x['mal_pro_woche']) + ' mal je Woche'}" for x in e["protokolle"]] + [f"    Weiter, wenn: {e['weiter_wenn']}"]
    return "\n".join(zeilen + ([f"  {p['hinweis']}"] if p["hinweis"] else []))


def main(argv=None):
    parser = argparse.ArgumentParser(description="Zeigt Programme mit ihren Etappen. Ohne Kennung alle.")
    parser.add_argument("programm", nargs="?")
    parser.add_argument("--mit-entwuerfen", action="store_true")
    parser.add_argument("--quelle", type=Path, default=BASIS / "quelle")
    args = parser.parse_args(argv)
    bestand = Bestand(args.quelle)
    daten, protokolle, anliegen = lies(args.quelle / "programme.json"), anl.protokolle_von(bestand), anl.lies(args.quelle / "anliegen.json")
    try:
        if fehler := bestand.pruefe() or pruefe_programme(bestand.katalog, daten, protokolle, anliegen):
            raise Pruefung("\n".join(fehler))
    except Pruefung as f:
        print(f"FEHLER:\n{f}", file=sys.stderr)
        return 1
    r = export_datei(daten, protokolle, bestand.katalog, anliegen, args.mit_entwuerfen)
    print("\n\n".join(zeige(p, protokolle) for p in r["programme"] if args.programm in (None, p["id"])) or "Dazu gibt es kein freigegebenes Programm.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
