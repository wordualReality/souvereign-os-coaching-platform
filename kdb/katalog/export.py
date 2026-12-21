#!/usr/bin/env python3
"""Prüft Katalog und Protokolle und schreibt sie mit Prüfsummen nach ausgabe/."""
import argparse
import hashlib
import json
import os
import sys
import tempfile
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

BASIS = Path(__file__).resolve().parent
SCHEMA = BASIS / "schema"
BODY_HINWEIS = "Kein Ersatz für ärztlichen Rat"


class Pruefung(Exception):
    """Mindestens eine Regel ist verletzt. Es wurde nichts geschrieben."""


def _objekt_ohne_doppelte(paare):
    objekt = dict(paare)
    if len(objekt) != len(paare):
        raise ValueError("ein Feldname kommt doppelt vor")
    return objekt


def lade(pfad):
    try:
        return json.loads(Path(pfad).read_text(encoding="utf-8"), object_pairs_hook=_objekt_ohne_doppelte)
    except (OSError, ValueError) as fehler:
        raise Pruefung(f"{pfad}: nicht lesbar: {fehler}") from fehler


def _schema_fehler(name, daten):
    pruefer = Draft202012Validator(lade(SCHEMA / f"{name}.v1.schema.json"), format_checker=FormatChecker())
    return [f"{name}: {fehler.json_path}: {fehler.message}" for fehler in pruefer.iter_errors(daten)]


def _doppelte(werte):
    gesehen, doppelt = set(), []
    for wert in werte:
        if wert in gesehen and wert not in doppelt:
            doppelt.append(wert)
        gesehen.add(wert)
    return doppelt


def pruefe(katalog, protokolle):
    """Wirft Pruefung mit allen gefundenen Fehlern."""
    fehler = _schema_fehler("katalog", katalog) + _schema_fehler("protokolle", protokolle)
    if fehler:  # Die Regeln unten setzen die richtige Form voraus.
        raise Pruefung("\n".join(fehler))

    for liste in ("areas", "phasen", "domains", "module"):
        for key in _doppelte(e["key"] for e in katalog[liste]):
            fehler.append(f"katalog: {liste}: Schlüssel {key} ist doppelt")
    if katalog["vollstaendig"]:
        for liste, soll in katalog["soll"].items():
            if len(katalog[liste]) != soll:
                fehler.append(f"katalog: vollstaendig, aber {len(katalog[liste])} statt {soll} {liste}")

    domains = {e["key"]: e["area"] for e in katalog["domains"]}
    for m in katalog["module"]:
        if m["domain"] not in domains:
            fehler.append(f"katalog: Modul {m['key']}: unbekannte Domain {m['domain']}")
        elif domains[m["domain"]] != m["area"]:
            fehler.append(f"katalog: Modul {m['key']}: Domain {m['domain']} gehört nicht zur Area {m['area']}")

    areas = {e["key"] for e in katalog["areas"]}
    module = {e["key"]: e["area"] for e in katalog["module"]}
    for pid in _doppelte(p["id"] for p in protokolle["protokolle"]):
        fehler.append(f"protokolle: id {pid} ist doppelt")
    for p in protokolle["protokolle"]:
        wo = f"protokolle: {p['id']}"
        if p["area"] not in areas:
            fehler.append(f"{wo}: unbekannte Area {p['area']}")
        if p["modul"] is not None:
            if p["modul"] not in module:
                fehler.append(f"{wo}: unbekanntes Modul {p['modul']}")
            elif module[p["modul"]] != p["area"]:
                fehler.append(f"{wo}: Modul {p['modul']} gehört nicht zur Area {p['area']}")
        if p["status"] == "geprueft":
            for feld in ("geprueft_von", "geprueft_am", "quelle"):
                if not (p[feld] or "").strip():
                    fehler.append(f"{wo}: Status geprueft braucht {feld}")
        if p["area"] == "BODY" and BODY_HINWEIS not in (p["hinweis"] or ""):
            fehler.append(f"{wo}: Area BODY braucht im hinweis: {BODY_HINWEIS}")
    if fehler:
        raise Pruefung("\n".join(fehler))


def _bytes(daten):
    return (json.dumps(daten, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode("utf-8")


def exportiere(quelle=BASIS / "quelle", ausgabe=BASIS / "ausgabe", mit_entwuerfen=False):
    """Prüft zuerst alles und schreibt danach. Bei einem Fehler bleibt die alte Ausgabe stehen."""
    quelle, ausgabe = Path(quelle), Path(ausgabe)
    katalog, protokolle = lade(quelle / "katalog.json"), lade(quelle / "protokolle.json")
    pruefe(katalog, protokolle)

    # Zurückgezogene bleiben drin, damit SOV und Arcava sie bei sich ausblenden können.
    auswahl = [p for p in protokolle["protokolle"] if mit_entwuerfen or p["status"] != "entwurf"]
    dateien = {
        "katalog.json": _bytes(katalog),
        "protokolle.json": _bytes({**protokolle, "protokolle": sorted(auswahl, key=lambda p: p["id"])}),
    }
    versionen = {"katalog.json": katalog["version"], "protokolle.json": protokolle["version"]}
    dateien["manifest.json"] = _bytes({
        "schema": "manifest.v1",
        "mit_entwuerfen": mit_entwuerfen,
        "dateien": {n: {"version": versionen[n], "sha256": hashlib.sha256(b).hexdigest()} for n, b in dateien.items()},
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
    parser.add_argument("--quelle", default=BASIS / "quelle", type=Path)
    parser.add_argument("--ausgabe", default=BASIS / "ausgabe", type=Path)
    args = parser.parse_args(argv)
    try:
        anzahl = exportiere(args.quelle, args.ausgabe, args.mit_entwuerfen)
    except Pruefung as fehler:
        print(f"FEHLER, nichts geschrieben:\n{fehler}", file=sys.stderr)
        return 1
    print(f"OK {anzahl} Protokolle nach {args.ausgabe}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
