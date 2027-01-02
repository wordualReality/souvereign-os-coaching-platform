#!/usr/bin/env python3
"""Wissensartikel je Modul (KDB-C06): kurz erklärt, mit Quelle je Aussage, Gegenbeleg und dem, was offen ist.

Ein Artikel erklärt. Was man tun kann, steht am Protokoll, darauf verweist er nur.
Alles hier ist neu geschrieben und öffentlich. Inhalte aus dem privaten Wiki gehören nicht in dieses Repository.
artikel_zu steht auch in kdb/leser/artikel.ts, beide laufen gegen artikel-faelle.json. Nach einem Satz sucht auskunft.py.
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import anliegen as anl  # noqa: E402
import regeln  # noqa: E402
from bestand import BASIS, Bestand, Pruefung, doppelte, lade, ort_fehler, schema_fehler  # noqa: E402

SCHEMA_ARTIKEL = "artikel.v1"
WORTE_JE_MINUTE = 180


def lies(pfad):
    """Ohne Datei gibt es keine Artikel. So bleiben Ablagen von vorher gültig."""
    return lade(pfad) if Path(pfad).exists() else {"schema": SCHEMA_ARTIKEL, "version": "1.0.0", "artikel": []}


def aussagen(a):
    return [x for abschnitt in a["abschnitte"] for x in abschnitt["aussagen"]]


def ist_heikel(katalog, a):
    return a["heilkunde_bezug"] or regeln.ist_heikel(katalog, a)


def artikel_fehler(katalog, a, ziele):
    """Alle Regeln für einen Artikel, der schon zum Schema passt. ziele: alles, worauf er verweisen darf, mit Status."""
    fehler = [f"{f}: Nur ein Mensch gibt frei, nicht {a[f]!r}" for f in ("geprueft_von", "fachfreigabe_von") if regeln.ist_ki_name(a[f])]
    if a["status"] == "zurueckgezogen":
        return fehler  # Ein Rückzug muss immer gehen.
    fehler += ort_fehler(katalog, a["area"], a["modul"])
    if fehler:
        return fehler
    if "lesedauer_min" in a:
        fehler.append("lesedauer_min schreibt nur der Export")
    fehler += [f"Stichwort {x!r} hat zu wenig Buchstaben" for x in a["stichworte"] if len(anl.normal(x)) < 3]
    if a["subdomain"] and a["area"] != {s["key"]: s["area"] for s in katalog.get("subdomains", [])}.get(a["subdomain"]):
        fehler.append(f"Subdomain {a['subdomain']} gibt es in dieser Area nicht")
    for q in a["quellen"]:
        fehler += regeln.quellen_fehler(q)
    alle = aussagen(a)
    fehler += regeln.aussagen_fehler({"quellen": a["quellen"], "aussagen": alle}, regeln.domain_von(katalog, a) == regeln.ERNAEHRUNG_DOMAIN)
    fehler += [f"Quelle {q['id']} wird nirgends genannt" for q in a["quellen"] if q["id"] not in {x["quelle_id"] for x in alle}]
    fehler += [f"ausprobieren: {auf} ist doppelt" for auf in doppelte(x["auf"] for x in a["ausprobieren"])]
    fertig, hinweis, heikel = a["status"] == "geprueft", a["hinweis"] or "", ist_heikel(katalog, a)
    # Ein Entwurf darf auf etwas warten, das es noch nicht gibt. Zurückgezogenes lässt der Export weg, es hält ihn nicht auf.
    fehler += [f"ausprobieren: {x['auf']} gibt es nicht" for x in a["ausprobieren"] if fertig and x["auf"] not in ziele]
    if a["area"] == "BODY" and regeln.BODY_HINWEIS not in hinweis:
        fehler.append(f"Area BODY braucht im hinweis: {regeln.BODY_HINWEIS}")
    if heikel and regeln.BERATUNGSSATZ not in hinweis:
        fehler.append(f"heikler Bereich braucht im hinweis: {regeln.BERATUNGSSATZ}")
    if fertig:
        fehler += [f"Status geprueft braucht {f}" for f in ("geprueft_von", "geprueft_am") if regeln.leer(a[f])]
        fehler += regeln.fachfreigabe_fehler(a) if heikel else []
    return fehler


def ziele_von(protokolle, anliegen, programme):
    """Worauf ein Artikel verweisen darf: Protokolle, Wege und Programme, je mit Status."""
    return {**{f"protokoll:{i}": p["status"] for i, p in protokolle.items()},
            **{f"weg:{w['id']}": a["status"] for a in anliegen["anliegen"] for w in a["wege"]},
            **{f"programm:{p['id']}": p["status"] for p in programme["programme"]}}


def pruefe_artikel(katalog, daten, ziele, wo="artikel.json"):
    """Gibt alle Fehler zurück. Leere Liste heißt grün."""
    if fehler := schema_fehler(SCHEMA_ARTIKEL, daten, wo):
        return fehler
    fehler = [f"{wo}: ungeprueft schreibt nur der Export"] if "ungeprueft" in daten else []
    fehler += [f"{wo}: id {i} ist doppelt" for i in doppelte(a["id"] for a in daten["artikel"])]
    return fehler + [f"{wo}: {a['id']}: {text}" for a in daten["artikel"] for text in artikel_fehler(katalog, a, ziele)]


def lesedauer(a):
    texte = [a["kurz"], a["offen"], *(s["titel"] for s in a["abschnitte"]), *(x["text"] for x in aussagen(a))]
    return -(-sum(len(t.split()) for t in texte) // WORTE_JE_MINUTE)


def export_datei(daten, katalog, ausgegeben, mit_entwuerfen=False):
    """ausgegeben: die Verweise, die in dieser Ausgabe wirklich stehen. Ein Artikel wartet nicht auf seine Protokolle, der Verweis fehlt dann nur."""
    bestaetigt = {s["key"] for s in katalog.get("subdomains", []) if mit_entwuerfen or s["status"] == "bestaetigt"}
    dabei, offen = [], []
    for a in sorted(daten["artikel"], key=lambda a: a["id"]):
        if mit_entwuerfen or a["status"] != "entwurf":
            dabei.append({**a, "subdomain": a["subdomain"] if a["subdomain"] in bestaetigt else None, "lesedauer_min": lesedauer(a),
                          "ausprobieren": [x for x in a["ausprobieren"] if x["auf"] in ausgegeben]})
        else:
            offen.append({**{f: a[f] for f in ("id", "titel", "stichworte", "area")}, "grund": "noch nicht freigegeben"})
    return {**daten, "artikel": dabei, "ungeprueft": offen}


def module_ohne_artikel(katalog, daten):
    da = {a["modul"] for a in daten["artikel"] if a["status"] != "zurueckgezogen"}
    return [m["key"] for m in katalog["module"] if m["key"] not in da]


def artikel_zu(artikel, auf=(), modul=None):
    """Zum Nachlesen an einem Protokoll, Weg oder Programm: erst Artikel, die darauf verweisen, dann die aus dem Modul. Heilkunde bleibt zu."""
    frei = sorted((a for a in artikel if a["status"] != "zurueckgezogen" and not a["heilkunde_bezug"]), key=lambda a: a["id"])
    direkt = [a["id"] for a in frei if any(x["auf"] in auf for x in a["ausprobieren"])]
    return direkt + [a["id"] for a in frei if a["modul"] == modul and a["id"] not in direkt]


def zeige(a):
    quellen = {q["id"]: q for q in a["quellen"]}
    zeilen = [f"{a['titel']} ({a['area']}, {a['modul']}, etwa {a['lesedauer_min']} Min. zu lesen)", f"  {a['kurz']}"]
    for s in a["abschnitte"]:
        zeilen += [f"  {s['titel']}"] + [f"    {'Dagegen: ' if x.get('gegenbeleg') else ''}{x['text']} [{quellen[x['quelle_id']]['titel']}]" for x in s["aussagen"]]
    zeilen += [f"  Was offen ist: {a['offen']}"] + [f"  Ausprobieren: {x['auf']}. {x['warum']}" for x in a["ausprobieren"]]
    return "\n".join(zeilen + ([f"  {a['hinweis']}"] if a["hinweis"] else []))


def main(argv=None):
    parser = argparse.ArgumentParser(description="Zeigt Wissensartikel mit Quellen. Ohne Kennung alle.")
    parser.add_argument("artikel", nargs="?")
    parser.add_argument("--mit-entwuerfen", action="store_true")
    parser.add_argument("--luecken", action="store_true", help="nur Module ohne Artikel nennen")
    parser.add_argument("--quelle", type=Path, default=BASIS / "quelle")
    args = parser.parse_args(argv)
    import programme  # noqa: PLC0415
    bestand, daten = Bestand(args.quelle), lies(args.quelle / "artikel.json")
    ziele = ziele_von(anl.protokolle_von(bestand), anl.lies(args.quelle / "anliegen.json"), programme.lies(args.quelle / "programme.json"))
    try:
        if fehler := bestand.pruefe() or pruefe_artikel(bestand.katalog, daten, ziele):
            raise Pruefung("\n".join(fehler))
    except Pruefung as f:
        print(f"FEHLER:\n{f}", file=sys.stderr)
        return 1
    if args.luecken:
        print("\n".join(module_ohne_artikel(bestand.katalog, daten)))
        return 0
    r = export_datei(daten, bestand.katalog, {auf for auf, s in ziele.items() if args.mit_entwuerfen or s == "geprueft"}, args.mit_entwuerfen)
    print("\n\n".join(zeige(a) for a in r["artikel"] if args.artikel in (None, a["id"])) or "Dazu gibt es keinen freigegebenen Artikel.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
