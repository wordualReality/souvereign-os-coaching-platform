#!/usr/bin/env python3
"""Etwas Passendes statt des Reizes: Bedürfnis, Energie und Zeit hinein, höchstens drei Protokolle heraus (P18, Doc 105).

Feste Regeln, kein Sprachmodell. Dieselben Regeln stehen in kdb/leser/alternativen.ts, beide laufen gegen alternativen-faelle.json.
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import anliegen as anl  # noqa: E402
import export  # noqa: E402
from bestand import BASIS, Pruefung, hebe_an  # noqa: E402

BEDUERFNISSE = ["anregung", "ablenkung", "beruhigung", "belohnung", "verbindung", "ausruhen", "naehrung"]
# Ein Treffer im Körpercheck geht vor. HALT ist ein Selbstcheck, keine belegte Methode.
KOERPERCHECK = {"hungrig": "naehrung", "durstig": "naehrung", "wuetend": "beruhigung", "einsam": "verbindung", "muede": "ausruhen"}
HOECHSTENS = 3
ENERGIE_UNBEKANNT = 2  # Ohne Angabe lieber zu sanft als zu viel.


def sperren_fuer(belege, betroffen):
    """Grund je Protokoll für einen Menschen. Ohne geprüfte Gegenanzeigen ist alles zu, wie in SOV."""
    gruende = {u["protokoll"]: u["grund"] for u in belege["ungeprueft"]}
    for b in belege["belege"]:
        if treffer := sorted(({k for g in b["gegenanzeigen"] for k in g["schluessel"]} | set(b["sperre"])) & set(betroffen)):
            gruende[b["protokoll"]] = "Passt nicht bei: " + ", ".join(treffer)
    return gruende


def _passt(p, anfrage):
    e = p.get("einsatz")
    if not e or not e["beduerfnis"] or not e["wirkung"] or p["status"] == "zurueckgezogen" or p["heilkunde_bezug"]:
        return False
    if p["id"] in anfrage["gesperrt"] or not e["akut_tauglich"] or anfrage["beduerfnis"] not in e["beduerfnis"]:
        return False
    energie = anfrage["energie"] or ENERGIE_UNBEKANNT
    if e["bereitschaft_min"] > energie or energie <= 2 and "aktivierend" in e["wirkung"]:
        return False
    if anfrage["minuten"] is not None and p["dauer_min"] > anfrage["minuten"]:
        return False
    return not e["nur_im_weg"] or anfrage["beduerfnis"] == "anregung" and p["id"] in anfrage["im_weg"] and p["id"] in anfrage["sicher"]


def suche(protokolle, beduerfnis, energie=None, minuten=None, gesperrt=(), im_weg=(), geholfen=None, sicher=()):
    """Kennungen, das Beste zuerst. Eine leere Liste heißt: nichts Passendes, die App sagt das und merkt die Lücke vor.

    im_weg: gehört zum gewählten Weg. geholfen: wie oft es diesem Menschen geholfen hat. sicher: Sicherheitsfragen sind beantwortet.
    """
    anfrage = {"beduerfnis": beduerfnis, "energie": energie, "minuten": minuten, "gesperrt": gesperrt, "im_weg": im_weg, "sicher": sicher}
    geholfen = geholfen or {}
    gefunden = [p for p in protokolle if _passt(p, anfrage)]
    gefunden.sort(key=lambda p: (p["id"] not in im_weg, -geholfen.get(p["id"], 0),
                                 beduerfnis == "anregung" and "aktivierend" not in p["einsatz"]["wirkung"], len(p["einsatz"]["beduerfnis"]), p["dauer_min"], p["id"]))
    return [p["id"] for p in gefunden[:HOECHSTENS]]


def main(argv=None):
    parser = argparse.ArgumentParser(description="Sucht Alternativen zu einem Reiz in der KDB.")
    parser.add_argument("beduerfnis", choices=BEDUERFNISSE)
    parser.add_argument("--energie", type=int, choices=range(1, 6))
    parser.add_argument("--minuten", type=int)
    parser.add_argument("--betroffen", nargs="*", default=[], help="Gegenanzeigen dieses Menschen, zum Beispiel schwindel")
    parser.add_argument("--mit-entwuerfen", action="store_true", help="nur zum Ausprobieren: Entwürfe ohne geprüfte Gegenanzeigen zeigen")
    parser.add_argument("--quelle", type=Path, default=BASIS / "quelle")
    args = parser.parse_args(argv)
    try:
        bestand, _, sperren = export.pruefe_quelle(args.quelle)
    except Pruefung as f:
        print(f"FEHLER:\n{f}", file=sys.stderr)
        return 1
    protokolle = [hebe_an(p) for p in bestand.auswahl(args.mit_entwuerfen)]
    belege = sperren.datei(protokolle)
    gesperrt = sperren_fuer({**belege, "ungeprueft": []} if args.mit_entwuerfen else belege, args.betroffen)
    nach_id = anl.protokolle_von(bestand)
    treffer = suche(protokolle, args.beduerfnis, args.energie, args.minuten, gesperrt)
    if args.mit_entwuerfen:
        print("Testansicht mit Entwürfen. Nichts davon ist freigegeben, Gegenanzeigen sind nicht geprüft.")
    for p in (nach_id[i] for i in treffer):
        e = p["einsatz"]
        print(f"{p['titel']}, {p['dauer_min']} Minuten, ab Energie {e['bereitschaft_min']}, {', '.join(e['wirkung'])}")
        if p["gegenanzeige"]:
            print(f"  Nicht geeignet: {p['gegenanzeige']}")
    if not treffer:
        print("Nichts Passendes in der KDB.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
