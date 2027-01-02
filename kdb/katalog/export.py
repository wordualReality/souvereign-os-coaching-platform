#!/usr/bin/env python3
"""Prüft Katalog, Protokolle, Fähigkeitsbäume, Anliegen und Skills und schreibt sie mit Prüfsummen nach ausgabe/."""
import argparse
import hashlib
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bestand import (BASIS, SCHEMA_V1, SCHEMA_V1_1, Bestand, Pruefung, als_bytes, hebe_an, katalog_fuer_export, lade,  # noqa: E402,F401
                     pruefe_katalog, pruefe_protokolle, schema_fehler)
from baeume import LEER, SCHEMA_BAEUME, Baeume, pruefe_datei  # noqa: E402
from regeln import nur_belegte_stufen  # noqa: E402
import anliegen as anl  # noqa: E402
import artikel  # noqa: E402
import pflanzen  # noqa: E402
import programme  # noqa: E402
import skills  # noqa: E402
import stufen  # noqa: E402
import tagesplan  # noqa: E402
from ressourcen import export_datei, lies, pruefe_ressourcen  # noqa: E402
from sperren import SCHEMA_BELEGE, Sperren  # noqa: E402


def pruefe(katalog, protokolle):
    """Prüft eine Protokolldatei in v1 oder v1.1. Wirft Pruefung mit allen gefundenen Fehlern."""
    fehler = pruefe_katalog(katalog)
    fehler += pruefe_protokolle(katalog, protokolle) if not fehler else []
    if fehler:
        raise Pruefung("\n".join(fehler))


def _v1_felder():
    schema = lade(BASIS / "schema" / f"{SCHEMA_V1}.schema.json")
    return schema["properties"]["protokolle"]["items"]["required"]


def alles_mit_stufe(quelle, bestand):
    return stufen.bekannt(anl.protokolle_von(bestand), anl.lies(Path(quelle) / "anliegen.json"), skills.lies(Path(quelle) / "skills.json"))


def pruefe_quelle(quelle):
    """Liest und prüft alles aus quelle/. Bäume und Sperren erst danach, sie hängen an den Protokollen."""
    bestand = Bestand(quelle)
    baeume, sperren = Baeume(bestand), Sperren(bestand)
    fehler = bestand.pruefe() or (baeume.pruefe() + sperren.pruefe()
                                  + pruefe_ressourcen(bestand.katalog, lies(Path(quelle) / "ressourcen.json"), protokolle=baeume.protokolle())
                                  + anl.pruefe_anliegen(bestand.katalog, anl.lies(Path(quelle) / "anliegen.json"), baeume.protokolle())
                                  + skills.pruefe_skills(bestand.katalog, skills.lies(Path(quelle) / "skills.json"), baeume.protokolle(), baeume.ids())
                                  + programme.pruefe_programme(bestand.katalog, programme.lies(Path(quelle) / "programme.json"), baeume.protokolle(), anl.lies(Path(quelle) / "anliegen.json")))
    ziele = artikel.ziele_von(baeume.protokolle(), anl.lies(Path(quelle) / "anliegen.json"), programme.lies(Path(quelle) / "programme.json")) if not fehler else {}
    fehler = fehler or artikel.pruefe_artikel(bestand.katalog, artikel.lies(Path(quelle) / "artikel.json"), ziele)
    fehler = fehler or pflanzen.pruefe_pflanzen(bestand.katalog, pflanzen.lies(Path(quelle) / "pflanzen.json"))
    fehler = fehler or stufen.pruefe_stufen(stufen.lies(Path(quelle) / "stufen.json"), alles_mit_stufe(quelle, bestand))
    if fehler:
        raise Pruefung("\n".join(fehler))
    return bestand, baeume, sperren


def exportiere(quelle=BASIS / "quelle", ausgabe=BASIS / "ausgabe", mit_entwuerfen=False):
    """Prüft zuerst alles und schreibt danach. Bei einem Fehler bleibt die alte Ausgabe stehen."""
    ausgabe, bestand, baeume, sperren = Path(ausgabe), *pruefe_quelle(quelle)
    wege, ruhend = baeume.auswahl(mit_entwuerfen)

    # Zurückgezogene bleiben drin, damit SOV und Arcava sie bei sich ausblenden können.
    auswahl, version = bestand.auswahl(mit_entwuerfen), bestand.version()
    felder = _v1_felder()
    v1_1 = {"schema": SCHEMA_V1_1, "version": version, "protokolle": [nur_belegte_stufen(hebe_an(p)) for p in auswahl]}
    fehler = pruefe_protokolle(bestand.katalog, v1_1, "protokolle.v1_1.json")
    baum_datei = {"schema": SCHEMA_BAEUME, "version": baeume.version(),
                  "baeume": [{**LEER, **b} for b in wege]}
    fehler += pruefe_datei(bestand.katalog, baum_datei, baeume.protokolle(), "baeume.json")
    belege = sperren.datei(auswahl)
    fehler += schema_fehler(SCHEMA_BELEGE, belege, "belege.json")
    if fehler:
        raise Pruefung("\n".join(fehler))
    videos = export_datei(lies(Path(quelle) / "ressourcen.json"), mit_entwuerfen)
    anliegen = anl.export_datei(anl.lies(Path(quelle) / "anliegen.json"), baeume.protokolle(), mit_entwuerfen)
    if fehler := anl.schonen_fehler(anliegen, belege["belege"]):
        raise Pruefung("\n".join(fehler))
    wege_notion = tagesplan.datei(anliegen, baeume.protokolle(), bestand.katalog)
    if fehler := schema_fehler(tagesplan.SCHEMA_WEGE, wege_notion, "wege.json"):
        raise Pruefung("\n".join(fehler))
    koennen = skills.export_datei(skills.lies(Path(quelle) / "skills.json"), baeume.protokolle(), bestand.katalog, mit_entwuerfen)
    if fehler := schema_fehler(skills.SCHEMA_SKILLS, koennen, "skills.json"):
        raise Pruefung("\n".join(fehler))
    plaene = programme.export_datei(programme.lies(Path(quelle) / "programme.json"), baeume.protokolle(), bestand.katalog, anl.lies(Path(quelle) / "anliegen.json"), mit_entwuerfen)
    if fehler := schema_fehler(programme.SCHEMA_PROGRAMME, plaene, "programme.json"):
        raise Pruefung("\n".join(fehler))
    raus = artikel.ziele_von({p["id"]: p for p in auswahl}, anliegen, plaene)
    wissen = artikel.export_datei(artikel.lies(Path(quelle) / "artikel.json"), bestand.katalog, {auf for auf, status in raus.items() if status != "zurueckgezogen"}, mit_entwuerfen)
    if fehler := schema_fehler(artikel.SCHEMA_ARTIKEL, wissen, "artikel.json"):
        raise Pruefung("\n".join(fehler))
    gewaechse = pflanzen.export_datei(pflanzen.lies(Path(quelle) / "pflanzen.json"), mit_entwuerfen)
    if fehler := schema_fehler(pflanzen.SCHEMA_PFLANZEN, gewaechse, "pflanzen.json"):
        raise Pruefung("\n".join(fehler))
    einordnung = stufen.export_datei(stufen.lies(Path(quelle) / "stufen.json"), alles_mit_stufe(quelle, bestand), mit_entwuerfen)
    if fehler := schema_fehler(stufen.SCHEMA_STUFEN, einordnung, "stufen.json"):
        raise Pruefung("\n".join(fehler))
    dateien = {
        "katalog.json": als_bytes(katalog_fuer_export(bestand.katalog, mit_entwuerfen)),
        # Gleiche Form wie seit v1. Leser von v1 merken von v1.1 nichts.
        "protokolle.json": als_bytes({"schema": SCHEMA_V1, "version": version,
                                      "protokolle": [{f: p[f] for f in felder} for p in auswahl]}),
        "protokolle.v1_1.json": als_bytes(v1_1),
        "baeume.json": als_bytes(baum_datei),
        "belege.json": als_bytes(belege),
        "ressourcen.json": als_bytes(videos),
        "anliegen.json": als_bytes(anliegen),
        "wege.json": als_bytes(wege_notion),
        "skills.json": als_bytes(koennen),
        "stufen.json": als_bytes(einordnung),
        "programme.json": als_bytes(plaene),
        "artikel.json": als_bytes(wissen),
        "pflanzen.json": als_bytes(gewaechse),
    }
    versionen = {"katalog.json": bestand.katalog["version"], "baeume.json": baum_datei["version"],
                 "belege.json": belege["version"],
                 "ressourcen.json": videos["version"], "anliegen.json": anliegen["version"],
                 "wege.json": wege_notion["version"],
                 "skills.json": koennen["version"], "stufen.json": einordnung["version"], "programme.json": plaene["version"],
                 "artikel.json": wissen["version"], "pflanzen.json": gewaechse["version"]}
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
    return {"anzahl": len(auswahl), "baeume": len(wege), "ruhend": ruhend,
            "ungeprueft": [u["protokoll"] for u in belege["ungeprueft"]]}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mit-entwuerfen", action="store_true", help="auch Protokolle mit Status entwurf ausgeben")
    parser.add_argument("--nur-pruefen", action="store_true", help="nur prüfen, nichts schreiben")
    parser.add_argument("--quelle", default=BASIS / "quelle", type=Path)
    parser.add_argument("--ausgabe", default=BASIS / "ausgabe", type=Path)
    args = parser.parse_args(argv)
    try:
        if args.nur_pruefen:
            pruefe_quelle(args.quelle)
            print("OK alle Regeln eingehalten")
            return 0
        r = exportiere(args.quelle, args.ausgabe, args.mit_entwuerfen)
    except Pruefung as fehler:
        print(f"FEHLER, nichts geschrieben:\n{fehler}", file=sys.stderr)
        return 1
    print(f"OK {r['anzahl']} Protokolle und {r['baeume']} Fähigkeitsbäume nach {args.ausgabe}")
    if r["ruhend"]:
        print("Ruhen, weil ein Protokoll nicht freigegeben ist: " + ", ".join(r["ruhend"]))
    if r["ungeprueft"]:
        print("Ohne geprüfte Gegenanzeigen, in SOV gesperrt: " + ", ".join(r["ungeprueft"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
