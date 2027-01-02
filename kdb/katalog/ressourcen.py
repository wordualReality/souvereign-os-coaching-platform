#!/usr/bin/env python3
"""Videos, Bücher, Kurse und Seiten: prüfen, für den Export auswählen, nach Zeit oder Protokoll vorschlagen (KDB-C07)."""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import regeln  # noqa: E402
from bestand import BASIS, Pruefung, doppelte, lade, ort_fehler, schema_fehler  # noqa: E402

SCHEMA_RESSOURCEN = "ressourcen.v1"
NIVEAUS = ("einstieg", "mittel", "fortgeschritten")
LEER = {"schema": SCHEMA_RESSOURCEN, "version": "1.0.0", "ressourcen": []}


def lies(pfad):
    return lade(pfad) if Path(pfad).exists() else LEER


def _regel_fehler(katalog, r, protokolle=None):
    fehler = ort_fehler(katalog, r["area"], r["modul"])
    if protokolle is not None:
        fehler += [f"zu: Protokoll {p} gibt es nicht" for p in r.get("zu", []) if p not in protokolle]
    bekannt = {m["key"] for m in katalog["module"]}
    fehler += [f"unbekanntes Modul {m}" for m in r["weitere_module"] if m not in bekannt]
    if r["modul"] in r["weitere_module"]:
        fehler.append("das Hauptmodul steht noch einmal unter weitere_module")
    if fehler:
        return fehler
    if not regeln.kennung_gueltig("url", r["url"]):
        fehler.append(f"Adresse {r['url']!r} ist ungültig")
    # Auch ein weiteres Modul kann heikel sein, zum Beispiel Atem unter Geist bei einem Video unter Rhythmus.
    orte = [r] + [{"area": r["area"], "modul": m} for m in r["weitere_module"]]
    heikel = any(regeln.ist_heikel(katalog, o) for o in orte)
    if not r["vorschlagen"] and regeln.leer(r["vorsicht"]):
        fehler.append("vorschlagen false braucht den Grund in vorsicht")
    for feld in ("geprueft_von", "fachfreigabe_von"):
        if regeln.ist_ki_name(r[feld]):
            fehler.append(f"{feld}: Nur ein Mensch gibt frei, nicht {r[feld]!r}")
    if r["status"] == "zurueckgezogen":
        return fehler  # Ein Rückzug muss immer gehen.
    if heikel and regeln.BERATUNGSSATZ not in (r["vorsicht"] or ""):
        fehler.append(f"heikler Bereich braucht in vorsicht: {regeln.BERATUNGSSATZ}")
    if r["status"] == "geprueft":
        fehler += [f"Status geprueft braucht {f}" for f in ("geprueft_von", "geprueft_am") if regeln.leer(r[f])]
        # Ein Buch hat keine Dauer zum Mitmachen, ein Video braucht sie für den Vorschlag nach Zeit.
        pflicht = ("dauer_min", "niveau", "ausruestung") if r["art"] == "video" else ("kosten", "sprache")
        fehler += [f"Status geprueft braucht {f}" for f in pflicht if r.get(f) is None]
        if heikel:
            fehler += regeln.fachfreigabe_fehler(r)
    return fehler


def pruefe_ressourcen(katalog, daten, wo="ressourcen.json", protokolle=None):
    """Gibt alle Fehler zurück. Leere Liste heißt grün. Mit protokolle werden auch die Verweise in zu geprüft."""
    fehler = schema_fehler(SCHEMA_RESSOURCEN, daten, wo)
    if fehler:
        return fehler
    for feld in ("id", "url"):
        # Dasselbe Video darf an verschiedenen Stellen beginnen.
        werte = [(r["url"], r["start_sekunden"]) if feld == "url" else r["id"] for r in daten["ressourcen"]]
        fehler += [f"{wo}: {feld} {w} ist doppelt" for w in doppelte(werte)]
    return fehler + [f"{wo}: {r['id']}: {text}" for r in daten["ressourcen"] for text in _regel_fehler(katalog, r, protokolle)]


def export_datei(daten, mit_entwuerfen=False):
    """Entwürfe bleiben draußen. Zurückgezogene bleiben drin, damit die Apps sie ausblenden."""
    auswahl = [r for r in daten["ressourcen"] if mit_entwuerfen or r["status"] != "entwurf"]
    return {**daten, "ressourcen": sorted(auswahl, key=lambda r: r["id"])}


def vorschlaege(ressourcen, minuten, area=None, modul=None, niveau=None, vorhanden=None, mit_entwuerfen=False):
    """Was passt in die verfügbare Zeit? Das längste passende Video steht oben.

    Unbekanntes wird nie geraten: Ohne Dauer kein Vorschlag. Wer ein Niveau oder seine Ausrüstung nennt,
    bekommt nur Videos, bei denen die Angabe da ist. vorhanden=[] heißt: ohne Geräte.
    """
    erlaubt = {"geprueft", "entwurf"} if mit_entwuerfen else {"geprueft"}
    hat = None if vorhanden is None else {a.strip().casefold() for a in vorhanden}

    def passt(r):
        return (r["art"] == "video" and r["status"] in erlaubt and r["vorschlagen"]
                and r["dauer_min"] is not None and r["dauer_min"] <= minuten
                and (area is None or r["area"] == area)
                and (modul is None or modul == r["modul"] or modul in r["weitere_module"])
                and (niveau is None or r["niveau"] is not None and NIVEAUS.index(r["niveau"]) <= NIVEAUS.index(niveau))
                and (hat is None or r["ausruestung"] is not None and {a.strip().casefold() for a in r["ausruestung"]} <= hat))

    return sorted(filter(passt, ressourcen), key=lambda r: (-r["dauer_min"], r["id"]))


def mehr_dazu(ressourcen, protokoll=None, area=None, mit_entwuerfen=False):
    """Zum Vertiefen: alles zu einem Protokoll oder Bücher, Kurse und Seiten eines Bereichs. Kostenloses steht oben."""
    erlaubt = {"geprueft", "entwurf"} if mit_entwuerfen else {"geprueft"}
    treffer = [r for r in ressourcen if r["status"] in erlaubt and r["vorschlagen"]
               and (protokoll in r.get("zu", []) if protokoll else r["art"] != "video" and (area is None or r["area"] == area))]
    return sorted(treffer, key=lambda r: (r.get("kosten") != "kostenlos", r["titel"]))


def main(argv=None):
    parser = argparse.ArgumentParser(description="Zeigt Videos, die in die verfügbare Zeit passen.")
    parser.add_argument("minuten", type=int)
    parser.add_argument("--area")
    parser.add_argument("--modul")
    parser.add_argument("--niveau", choices=NIVEAUS)
    parser.add_argument("--ohne-geraete", action="store_true")
    parser.add_argument("--mit-entwuerfen", action="store_true")
    parser.add_argument("--datei", type=Path, default=BASIS / "quelle/ressourcen.json")
    args = parser.parse_args(argv)
    try:
        daten = lade(args.datei)
        fehler = pruefe_ressourcen(lade(BASIS / "quelle/katalog.json"), daten, args.datei.name)
        if fehler:
            raise Pruefung("\n".join(fehler))
    except Pruefung as f:
        print(f"FEHLER:\n{f}", file=sys.stderr)
        return 1
    treffer = vorschlaege(daten["ressourcen"], args.minuten, args.area, args.modul, args.niveau,
                          [] if args.ohne_geraete else None, args.mit_entwuerfen)
    for r in treffer:
        print(f"{r['dauer_min']:>3} Min  {r['titel']} ({r['anbieter']})  {r['url']}")
    if not treffer:
        print("Nichts Passendes dabei.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
