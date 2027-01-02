#!/usr/bin/env python3
"""Pflanzenregister (KDB-C30, KDB-NEU-01): was wann in welcher Region Saison hat, womit es zu verwechseln ist, wie man es zubereitet.

Dazu Lehren aus Ayurveda und TCM, immer als Tradition und mit Grenze. Keine Wirkungen, keine Mengen zum Einnehmen, kein Rat für einen Menschen.
saisonal steht auch in kdb/leser/pflanzen.ts, beide laufen gegen pflanzen-faelle.json.
"""
import argparse
import datetime
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import anliegen as anl  # noqa: E402
import regeln  # noqa: E402
from bestand import BASIS, Bestand, Pruefung, doppelte, lade, ort_fehler, schema_fehler  # noqa: E402

SCHEMA_PFLANZEN = "pflanzen.v1"
LISTEN = ("pflanzen", "lehren")
MONATE = ("Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember")
# Fängt nur das Offensichtliche. Den Rest liest die Fachperson bei der Freigabe.
_VERBOTEN = [
    ("verspricht eine Wirkung", re.compile(r"\bheil(?:t|en|sam\w*|kr[aä]ft\w*|wirk\w*|pflanze\w*)\b|\blinder\w*|\bentgift\w*|\bentschlack\w*|\bbeug\w* vor\b|\bvorbeug\w*|\bhilft\b|\bhelfen\b|\bwirkt (?:gegen|bei)\b|\bgut (?:für|gegen)\b|\bgesund(?:es|e|er)?\b(?! mensch)|immunsystem|abwehrkr", re.I)),
    ("nennt eine Menge zum Einnehmen", re.compile(r"\b\d+(?:[.,]\d+)?\s*(?:mg|milligramm|µg|mikrogramm|tropfen|kapseln?|tabletten?|teelöffel|esslöffel|tl|el|tassen?)\b|\b(?:täglich|am tag|pro tag)\b", re.I)),
    ("rät einem einzelnen Menschen", re.compile(r"\bdu (?:solltest|musst|brauchst|hast|leidest)\b|\bfür dich\b|\bdir fehlt\b|\bdein(?:e|em|en|er|es)?\b", re.I)),
]


def lies(pfad):
    """Ohne Datei gibt es kein Register. So bleiben Ablagen von vorher gültig."""
    return lade(pfad) if Path(pfad).exists() else {"schema": SCHEMA_PFLANZEN, "version": "1.0.0", "pflanzen": [], "lehren": []}


def alle(daten):
    return [e for liste in LISTEN for e in daten[liste]]


def belege(e):
    """Jede Angabe mit Quelle, als Paar aus Ort und Angabe."""
    if "aussagen" in e:
        return [("aussagen", x) for x in e["aussagen"]] + [("grenze", e["grenze"])]
    return [(f, x) for f in ("saison", "verwechslung", "zubereitung", "vorsicht", "tradition") for x in e[f]] + ([("fundort", e["fundort"])] if e["fundort"] else [])


def ist_heikel(katalog, e):
    return e["heilkunde_bezug"] or regeln.ist_heikel(katalog, e)


def _wort_fehler(e):
    # hinweis bleibt außen vor, dort stehen die festen Sätze und der Giftnotruf.
    texte = [e["titel"], *e["stichworte"], e.get("kurz", ""), e.get("offen", ""), *e.get("teile", []), *(x.get("text") or x.get("unterschied") or "" for _, x in belege(e))]
    return [f"{was}: {t.group()!r}" for was, muster in _VERBOTEN for text in texte if (t := muster.search(regeln.sichtbar(text)))]


def eintrag_fehler(katalog, e, lehren):
    """Alle Regeln für eine Pflanze oder Lehre, die schon zum Schema passt. lehren: Kennung und Status."""
    fehler = [f"{f}: Nur ein Mensch gibt frei, nicht {e[f]!r}" for f in ("geprueft_von", "fachfreigabe_von") if regeln.ist_ki_name(e[f])]
    if e["status"] == "zurueckgezogen":
        return fehler  # Ein Rückzug muss immer gehen.
    if orte := ort_fehler(katalog, e["area"], e["modul"]):
        return fehler + orte
    fehler += [f"Stichwort {x!r} hat zu wenig Buchstaben" for x in e["stichworte"] if len(anl.normal(x)) < 3]
    for q in e["quellen"]:
        fehler += regeln.quellen_fehler(q)
    bekannt, angaben = [q["id"] for q in e["quellen"]], belege(e)
    fehler += [f"Quelle {i} ist doppelt" for i in doppelte(bekannt)]
    for wo, x in angaben:
        if x["quelle_id"] not in bekannt:
            fehler.append(f"{wo}: keine gültige Quelle")
        if regeln.anzahl_saetze(x["fundstelle"]) > 2:
            fehler.append(f"{wo}: Fundstelle hat mehr als zwei Sätze")
    fehler += [f"Quelle {i} wird nirgends genannt" for i in bekannt if i not in {x["quelle_id"] for _, x in angaben}]
    fehler += _wort_fehler(e)
    for satz in (regeln.BODY_HINWEIS if e["area"] == "BODY" else None, regeln.BERATUNGSSATZ if ist_heikel(katalog, e) else None):
        if satz and satz not in e["hinweis"]:
            fehler.append(f"braucht im hinweis: {satz}")
    if "saison" in e:
        fehler += [f"saison: {r} {a} {t or ''}".rstrip() + " ist doppelt" for r, a, t in doppelte((s["region"], s["art"], s["teil"]) for s in e["saison"])]
        fehler += [f"saison: Monate in Reihenfolge nennen: {s['monate']}" for s in e["saison"] if s["monate"] != sorted(s["monate"])]
        fehler += [f"verwechslung: {m} ist doppelt" for m in doppelte(v["mit"] for v in e["verwechslung"])]
        if e["art"] == "wildpflanze":
            fehler += [f"Eine Wildpflanze braucht {f}" for f in ("verwechslung", "fundort", "vorsicht") if not e[f]]
            if any(s["art"] == "lager" for s in e["saison"]):
                fehler.append("Eine Wildpflanze hat keine Lagerware")
            if "Giftnotruf" not in e["hinweis"]:
                fehler.append("Eine Wildpflanze braucht im hinweis den Giftnotruf")
        for x in e["tradition"]:
            if x["lehre"] not in lehren:
                fehler.append(f"tradition: Lehre {x['lehre']} gibt es nicht")
    if e["status"] == "geprueft":
        fehler += [f"Status geprueft braucht {f}" for f in ("geprueft_von", "geprueft_am") if regeln.leer(e[f])]
        fehler += regeln.fachfreigabe_fehler(e) if ist_heikel(katalog, e) else []
    return fehler


def pruefe_pflanzen(katalog, daten, wo="pflanzen.json"):
    """Gibt alle Fehler zurück. Leere Liste heißt grün."""
    if fehler := schema_fehler(SCHEMA_PFLANZEN, daten, wo):
        return fehler
    fehler = [f"{wo}: ungeprueft schreibt nur der Export"] if "ungeprueft" in daten else []
    fehler += [f"{wo}: id {i} ist doppelt" for i in doppelte(e["id"] for e in alle(daten))]
    lehren = {x["id"]: x["status"] for x in daten["lehren"]}
    return fehler + [f"{wo}: {e['id']}: {text}" for e in alle(daten) for text in eintrag_fehler(katalog, e, lehren)]


def export_datei(daten, mit_entwuerfen=False):
    """Eine Pflanze wartet nicht auf die Lehre. Ist die Lehre nicht dabei, fehlt ihre Zeile, denn ohne Grenze steht keine Tradition da."""
    dabei = {name: [e for e in sorted(daten[name], key=lambda e: e["id"]) if mit_entwuerfen or e["status"] != "entwurf"] for name in LISTEN}
    lehren = {x["id"] for x in dabei["lehren"] if x["status"] != "zurueckgezogen" and not x["heilkunde_bezug"]}
    pflanzen = [{**p, "tradition": [x for x in p["tradition"] if x["lehre"] in lehren]} for p in dabei["pflanzen"]]
    offen = [{**{f: e[f] for f in ("id", "titel", "stichworte", "area")}, "grund": "noch nicht freigegeben"} for e in alle(daten) if not mit_entwuerfen and e["status"] == "entwurf"]
    return {**daten, "pflanzen": pflanzen, "lehren": dabei["lehren"], "ungeprueft": offen}


def saisonal(pflanzen, monat, region="DE", gesperrt=()):
    """Was in diesem Monat in der Region Saison hat und was aus dem Lager kommt. Fehlt der Landesteil, gilt das Land.

    gesperrt: Kennungen, die die App für diesen Menschen ausschließt. Wildpflanzen stehen getrennt, damit keine App sie als Einkauf zeigt.
    """
    r = {"saison": [], "lager": [], "sammeln": []}
    for p in sorted(pflanzen, key=lambda p: p["id"]):
        if p["status"] == "zurueckgezogen" or p["heilkunde_bezug"] or p["id"] in gesperrt:
            continue
        eigene = [s for s in p["saison"] if s["region"] == region] or [s for s in p["saison"] if s["region"] == region.split("-")[0]]
        jetzt = [s for s in eigene if monat in s["monate"]]
        for art in ("saison", "lager"):
            treffer = [s for s in jetzt if s["art"] == art]
            # Was gerade geerntet wird, steht nicht noch einmal unter Lager.
            if treffer and not (art == "lager" and any(s["art"] == "saison" for s in jetzt)):
                ganz = any(s["teil"] is None for s in treffer)
                r["sammeln" if p["art"] == "wildpflanze" else art].append({"id": p["id"], "teile": [] if ganz else [s["teil"] for s in treffer]})
    return r


def _monate(liste):
    return ", ".join(MONATE[m - 1] for m in liste) if len(liste) < 12 else "das ganze Jahr"


def zeige(e):
    quellen = {q["id"]: q["titel"] for q in e["quellen"]}
    zeile = lambda x, text: f"    {text} [{x['herkunft']}: {quellen[x['quelle_id']]}]"  # noqa: E731
    if "aussagen" in e:
        zeilen = [f"{e['titel']} (Lehre, Tradition)", f"  {e['kurz']}", *(zeile(x, x["text"]) for x in e["aussagen"]), "  Grenze", zeile(e["grenze"], e["grenze"]["text"])]
        return "\n".join([*zeilen, f"  {e['hinweis']}"])
    zeilen = [f"{e['titel']} ({e['botanisch']})", f"  Gegessen wird: {', '.join(e['teile'])}"]
    zeilen += [zeile(s, f"{s['region']}, {'Saison' if s['art'] == 'saison' else 'Lager'}{', ' + s['teil'] if s['teil'] else ''}: {_monate(s['monate'])}") for s in e["saison"]]
    zeilen += [zeile(v, f"{'GIFTIG, nicht verwechseln mit' if v['giftig'] else 'Ähnlich'}: {v['mit']}. {v['unterschied']}") for v in e["verwechslung"]]
    for titel, liste in (("Vorsicht", e["vorsicht"]), ("Fundort", [e["fundort"]] if e["fundort"] else []), ("Zubereitung", e["zubereitung"]), ("Tradition", e["tradition"])):
        zeilen += [f"  {titel}", *(zeile(x, x["text"]) for x in liste)] if liste else []
    return "\n".join([*zeilen, f"  Was offen ist: {e['offen']}", f"  {e['hinweis']}"])


def main(argv=None):
    parser = argparse.ArgumentParser(description="Zeigt, was Saison hat, oder mit Kennung eine Pflanze oder Lehre.")
    parser.add_argument("eintrag", nargs="?")
    parser.add_argument("--monat", type=int, choices=range(1, 13), default=datetime.date.today().month)
    parser.add_argument("--region", default="DE")
    parser.add_argument("--mit-entwuerfen", action="store_true")
    parser.add_argument("--quelle", type=Path, default=BASIS / "quelle")
    args = parser.parse_args(argv)
    bestand, daten = Bestand(args.quelle), lies(args.quelle / "pflanzen.json")
    try:
        if fehler := bestand.pruefe() or pruefe_pflanzen(bestand.katalog, daten):
            raise Pruefung("\n".join(fehler))
    except Pruefung as f:
        print(f"FEHLER:\n{f}", file=sys.stderr)
        return 1
    r = export_datei(daten, args.mit_entwuerfen)
    if args.eintrag:
        print("\n\n".join(zeige(e) for e in alle(r) if e["id"] == args.eintrag) or "Dazu gibt es keinen freigegebenen Eintrag.")
        return 0
    namen, jetzt = {p["id"]: p["titel"] for p in r["pflanzen"]}, saisonal(r["pflanzen"], args.monat, args.region)
    print(f"{MONATE[args.monat - 1]}, {args.region}")
    for art, titel in (("saison", "Saison"), ("lager", "Aus dem Lager"), ("sammeln", "Wild, nur wer sie sicher erkennt")):
        print(f"  {titel}: " + (", ".join(namen[x["id"]] + (f" ({', '.join(x['teile'])})" if x["teile"] else "") for x in jetzt[art]) or "nichts eingetragen"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
