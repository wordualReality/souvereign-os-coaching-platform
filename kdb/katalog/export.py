#!/usr/bin/env python3
"""Prüft Katalog und Protokolle und schreibt sie mit Prüfsummen nach ausgabe/."""
import argparse
import hashlib
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bestand import (BASIS, SCHEMA_V1, SCHEMA_V1_1, Bestand, Pruefung, als_bytes, hebe_an, lade,  # noqa: E402,F401
                     pruefe_katalog, pruefe_protokolle)


def pruefe(katalog, protokolle):
    """Prüft eine Protokolldatei in v1 oder v1.1. Wirft Pruefung mit allen gefundenen Fehlern."""
    fehler = pruefe_katalog(katalog)
    fehler += pruefe_protokolle(katalog, protokolle) if not fehler else []
    if fehler:
        raise Pruefung("\n".join(fehler))


def _v1_felder():
    schema = lade(BASIS / "schema" / f"{SCHEMA_V1}.schema.json")
    return schema["properties"]["protokolle"]["items"]["required"]


def exportiere(quelle=BASIS / "quelle", ausgabe=BASIS / "ausgabe", mit_entwuerfen=False):
    """Prüft zuerst alles und schreibt danach. Bei einem Fehler bleibt die alte Ausgabe stehen."""
    ausgabe, bestand = Path(ausgabe), Bestand(quelle)
    fehler = bestand.pruefe()
    if fehler:
        raise Pruefung("\n".join(fehler))

    # Zurückgezogene bleiben drin, damit SOV und Arcava sie bei sich ausblenden können.
    auswahl, version = bestand.auswahl(mit_entwuerfen), bestand.version()
    felder = _v1_felder()
    v1_1 = {"schema": SCHEMA_V1_1, "version": version, "protokolle": [hebe_an(p) for p in auswahl]}
    fehler = pruefe_protokolle(bestand.katalog, v1_1, "protokolle.v1_1.json")
    if fehler:
        raise Pruefung("\n".join(fehler))
    dateien = {
        "katalog.json": als_bytes(bestand.katalog),
        # Gleiche Form wie seit v1. Leser von v1 merken von v1.1 nichts.
        "protokolle.json": als_bytes({"schema": SCHEMA_V1, "version": version,
                                      "protokolle": [{f: p[f] for f in felder} for p in auswahl]}),
        "protokolle.v1_1.json": als_bytes(v1_1),
    }
    versionen = {"katalog.json": bestand.katalog["version"]}
    dateien["manifest.json"] = als_bytes({
        "schema": "manifest.v1",
        "mit_entwuerfen": mit_entwuerfen,
        "dateien": {n: {"version": versionen.get(n, version), "sha256": hashlib.sha256(b).hexdigest()}
                    for n, b in dateien.items()},
    })

    ausgabe.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=ausgabe.parent, prefix=".ausgabe-") as zwischen:
        for name, inhalt in dateien.items():
            (Path(zwischen) / name).write_bytes(inhalt)
        for name in dateien:  # Das Manifest kommt zuletzt.
            os.replace(Path(zwischen) / name, ausgabe / name)
    return len(auswahl)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mit-entwuerfen", action="store_true", help="auch Protokolle mit Status entwurf ausgeben")
    parser.add_argument("--nur-pruefen", action="store_true", help="nur prüfen, nichts schreiben")
    parser.add_argument("--quelle", default=BASIS / "quelle", type=Path)
    parser.add_argument("--ausgabe", default=BASIS / "ausgabe", type=Path)
    args = parser.parse_args(argv)
    try:
        if args.nur_pruefen:
            fehler = Bestand(args.quelle).pruefe()
            if fehler:
                raise Pruefung("\n".join(fehler))
            print("OK alle Regeln eingehalten")
            return 0
        anzahl = exportiere(args.quelle, args.ausgabe, args.mit_entwuerfen)
    except Pruefung as fehler:
        print(f"FEHLER, nichts geschrieben:\n{fehler}", file=sys.stderr)
        return 1
    print(f"OK {anzahl} Protokolle nach {args.ausgabe}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
