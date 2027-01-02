#!/usr/bin/env python3
"""Stufen je Lebensbereich und Weg, Grundpfeiler und der nächste Schritt (P24, Doc 107).

Eigene Datei stufen.json mit Verweisen. Protokolle, Wege und Skills bleiben dadurch unverändert, auch freigegebene.
Feste Regeln, kein Sprachmodell. Dieselben Regeln stehen in kdb/leser/stufen.ts, beide laufen gegen stufen-faelle.json.
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import anliegen as anl  # noqa: E402
import regeln  # noqa: E402
import skills as koennen  # noqa: E402
from bestand import BASIS, doppelte, lade, pruefsumme, schema_fehler  # noqa: E402

SCHEMA_STUFEN = "stufen.v1"
STUFEN = ["einstieg", "mittel", "fortgeschritten"]
NAMEN = {"einstieg": "Grundlage", "mittel": "Vertiefung", "fortgeschritten": "Fortgeschritten"}
BEREICHE = {"BODY": "Körper", "MIND": "Geist", "SPIRIT": "Sinn", "RELATIONSHIPS": "Beziehungen", "WORK": "Arbeit",
            "HOME": "Zuhause", "FINANCE": "Finanzen", "ADMIN": "Verwaltung", "RHYTHM": "Rhythmus"}


def lies(pfad):
    return lade(pfad) if Path(pfad).exists() else None


def bekannt(protokolle, anliegen, skills):
    """Alles, was eine Stufe trägt: Protokolle, Wege aus Anliegen und Methoden aus Skills."""
    r = {f"protokoll:{i}": {"titel": p["titel"], "area": p["area"], "status": p["status"], "heilkunde_bezug": bool(p.get("heilkunde_bezug")), "protokolle": [i]}
         for i, p in protokolle.items()}

    def heil(eintrag, pids):
        return bool(eintrag["heilkunde_bezug"] or any((protokolle.get(p) or {}).get("heilkunde_bezug") for p in pids))

    def status(eintrag, pids):
        """Ein Weg ist erst frei, wenn auch seine Protokolle frei sind."""
        offen = any((protokolle.get(p) or {}).get("status") != "geprueft" for p in pids)
        return "entwurf" if eintrag["status"] == "geprueft" and offen else eintrag["status"]

    for a in anliegen["anliegen"]:
        for w in a["wege"]:
            pids = sorted({x["protokoll"] for x in [*w["protokolle"], *w["auswirkungen"]] if x["protokoll"]})
            r[f"weg:{w['id']}"] = {"titel": w["titel"], "area": a["area"], "status": status(a, pids), "heilkunde_bezug": heil(a, pids), "protokolle": pids}
    for s in skills["skills"]:
        for m in s["methoden"]:
            pids = sorted(koennen.genannte_protokolle(m))
            r[f"methode:{s['id']}/{m['id']}"] = {"titel": f"{s['titel']}: {m['titel']}", "area": s["area"], "status": status(s, pids), "heilkunde_bezug": heil(s, pids), "protokolle": pids}
    return r


def inhalt(bereich):
    return pruefsumme({"area": bereich["area"], "grundpfeiler": bereich["grundpfeiler"]})


def _kreis(kanten):
    """Der erste Kreis als Liste, sonst None."""
    fertig = set()

    def gehe(x, pfad):
        if x in pfad:
            return [*pfad[pfad.index(x):], x]
        if x in fertig:
            return None
        for y in kanten.get(x, []):
            if k := gehe(y, [*pfad, x]):
                return k
        fertig.add(x)
        return None
    return next((k for x in sorted(kanten) if (k := gehe(x, []))), None)


def pruefe_stufen(daten, alle, wo="stufen.json"):
    """Leere Liste heißt grün. Ein Verweis auf einen noch fehlenden Eintrag ist nur in einem freigegebenen Bereich ein Fehler."""
    if daten is None:
        return []
    fehler = schema_fehler(SCHEMA_STUFEN, daten, wo)
    if fehler:
        return fehler
    eingeordnet = [e["auf"] for e in daten["eintraege"]]
    fehler = [f"{x} ist doppelt" for x in doppelte([*eingeordnet, *(b["area"] for b in daten["bereiche"])])]
    fehler += [f"{x} braucht eine Stufe" for x, e in sorted(alle.items())
               if x not in eingeordnet and (not x.startswith("protokoll:") or e["status"] == "geprueft")]
    for e in daten["eintraege"]:
        fehler += [f"{e['auf']} baut auf {v['auf']} auf, das hat keine Stufe" for v in e["baut_auf"] if v["auf"] not in eingeordnet]
        fehler += [f"{e['auf']}: {x} steht doppelt in baut_auf" for x in doppelte(v["auf"] for v in e["baut_auf"])]
    if kreis := _kreis({e["auf"]: [v["auf"] for v in e["baut_auf"]] for e in daten["eintraege"]}):
        fehler.append("Kreis in baut_auf: " + ", ".join(kreis))
    stufe = {e["auf"]: e["stufe"] for e in daten["eintraege"]}
    fehler += [f"Grundpfeiler {x} ist doppelt" for x in doppelte(g["auf"] for b in daten["bereiche"] for g in b["grundpfeiler"])]
    for b in daten["bereiche"]:
        for g in b["grundpfeiler"]:
            if stufe.get(g["auf"]) != "einstieg":
                fehler.append(f"{b['area']}: Grundpfeiler {g['auf']} muss die Stufe einstieg haben")
            if g["massstab"]["tage"] > g["massstab"]["von"]:
                fehler.append(f"{b['area']}: Grundpfeiler {g['auf']} verlangt mehr Tage, als es gibt")
            if b["status"] == "geprueft" and g["auf"] not in alle:
                fehler.append(f"{b['area']}: Grundpfeiler {g['auf']} gibt es nicht")
        if regeln.ist_ki_name(b["geprueft_von"]):
            fehler.append(f"{b['area']}: Nur ein Mensch gibt frei, nicht {b['geprueft_von']!r}")
        if b["status"] == "geprueft" and (not b["geprueft_von"] or not b["geprueft_am"] or b["summe"] != inhalt(b)):
            fehler.append(f"{b['area']}: Grundpfeiler sind nach der Freigabe geändert oder ohne Namen und Datum freigegeben")
    return [f"{wo}: {f}" for f in fehler]


def export_datei(daten, alle, mit_entwuerfen=False):
    """Nur Freigegebenes, mit allem, was die Auskunft braucht. Ein Verweis auf etwas nicht Freigegebenes bleibt sichtbar."""
    daten = daten or {"schema": SCHEMA_STUFEN, "version": "1.0.0", "bereiche": [], "eintraege": []}
    titel = {x: e["titel"] for x, e in alle.items()}
    eintraege = [{**e, **alle[e["auf"]], "baut_auf": [{**v, "titel": titel.get(v["auf"], v["auf"])} for v in e["baut_auf"]]}
                 for e in sorted(daten["eintraege"], key=lambda e: e["auf"])
                 if e["auf"] in alle and (mit_entwuerfen or alle[e["auf"]]["status"] == "geprueft")]
    return {**daten, "bereiche": [b for b in daten["bereiche"] if mit_entwuerfen or b["status"] == "geprueft"], "eintraege": eintraege}


def uebersicht(daten, alle):
    """Je Bereich und Stufe: welche Wege es gibt, welche frei sind und was fehlt."""
    stufe, r = {e["auf"]: e["stufe"] for e in (daten or {"eintraege": []})["eintraege"]}, []
    for area in BEREICHE:
        for s in STUFEN:
            wege = [{"auf": x, **{f: e[f] for f in ("titel", "status", "heilkunde_bezug")}} for x, e in sorted(alle.items())
                    if e["area"] == area and stufe.get(x) == s and not x.startswith("protokoll:") and e["status"] != "zurueckgezogen"]
            r.append({"area": area, "stufe": s, "wege": wege, "uebungen": sum(stufe.get(x) == s and e["area"] == area and x.startswith("protokoll:") for x, e in alle.items())})
    return r


# Auskunft. Gleiche Regeln wie kdb/leser/stufen.ts.
def traegt(pfeiler, tage):
    """Die Zahl ist ein Startwert zum Ausprobieren. „Das läuft bei mir“ zählt immer und braucht diese Rechnung nicht."""
    return tage >= pfeiler["massstab"]["tage"]


def _pfeiler(daten, area):
    return next((b["grundpfeiler"] for b in daten["bereiche"] if b["area"] == area), [])


def stand(daten, bereich, lage):
    """Erreichtes bleibt: Die gespeicherte Stufe sinkt hier nie."""
    pfeiler, eintrag = _pfeiler(daten, bereich["area"]), {e["auf"]: e for e in daten["eintraege"]}
    r = STUFEN.index(bereich["stand"])
    if r == 0 and pfeiler and all(g["auf"] in lage["traegt"] for g in pfeiler):
        r = 1
    if r == 1 and any(eintrag[x]["area"] == bereich["area"] and eintrag[x]["stufe"] == "mittel" and not x.startswith("protokoll:") for x in lage["geschafft"] if x in eintrag):
        r = 2
    return STUFEN[r]


def _frei(e, lage):
    return (e is not None and e["status"] != "zurueckgezogen" and not e["heilkunde_bezug"] and not set(e["protokolle"]) & set(lage["gesperrt"])
            and not any(e["auf"] in lage[f] for f in ("laufend", "geschafft", "traegt", "abgelehnt")))


def _fehlt(e, lage, art):
    return [v for v in e["baut_auf"] if v["art"] == art and v["auf"] not in lage["geschafft"] and v["auf"] not in lage["traegt"]]


def naechster(daten, lage):
    """Höchstens ein Vorschlag mit Grund. Wie oft die App fragt, regelt die App: höchstens einmal je Woche."""
    nach_id, pfeiler, wege, gesucht = {e["auf"]: e for e in daten["eintraege"]}, [], [], False

    def antwort(e, grund):
        return {"vorschlag": {f: e[f] for f in ("auf", "titel", "area", "stufe")}, "grund": grund}

    for nr, b in enumerate(lage["bereiche"]):
        name, s, alarm = BEREICHE[b["area"]], stand(daten, b, lage), b["phase"] == "stabilisieren"
        offen = [g for g in _pfeiler(daten, b["area"]) if g["auf"] not in lage["traegt"]] if s == "einstieg" else []
        gut = [g for g in offen if _frei(nach_id.get(g["auf"]), lage)]
        pfeiler += [(g["rang"], nr, g["auf"], f"{g['kurz']} trägt im Bereich {name} noch nicht. Darauf baut vieles andere auf.") for g in gut]
        laeuft = any(g["auf"] in lage["laufend"] for g in offen)
        gesucht = gesucht or bool(offen) and not laeuft
        if alarm or gut or laeuft:
            continue
        gesucht = True
        for e in daten["eintraege"]:
            if e["area"] != b["area"] or e["stufe"] != s or e["auf"].startswith("protokoll:") or not _frei(e, lage):
                continue
            satz = f"Das ist ein Anfang im Bereich {name}." if s == "einstieg" else f"Dein Fundament im Bereich {name} trägt. Das ist ein Weg der Stufe {NAMEN[s]}."
            ziel, gesehen = e, set()
            while ziel and (muss := _fehlt(ziel, lage, "muss")):
                gesehen.add(ziel["auf"])
                satz = f"Das kommt vor „{ziel['titel']}“, damit es sicher gelingt."
                v = nach_id.get(muss[0]["auf"])
                ziel = v if v and v["auf"] not in gesehen and _frei(v, lage) else None
            if ziel and not (STUFEN.index(ziel["stufe"]) > STUFEN.index(s)):
                wege.append((len(_fehlt(ziel, lage, "hilft")), nr, ziel["auf"], satz))
    if pfeiler or wege:
        *_, auf, grund = min(pfeiler or wege)
        return antwort(nach_id[auf], grund)
    return {"vorschlag": None, "grund": "Dazu gibt es in der Wissensdatenbank noch nichts Freigegebenes." if gesucht else "Gerade kommt nichts Neues dazu. Bleib bei dem, was läuft."}


def empfohlen_wenn(daten, auf, lage):
    """Was vorher tragen sollte. Leere Liste heißt: passt jetzt. Das ist eine Empfehlung und nie eine Sperre."""
    e = next((e for e in daten["eintraege"] if e["auf"] == auf), None)
    b = next((b for b in lage["bereiche"] if e and b["area"] == e["area"]), None)
    if e is None:
        return []
    r = [v["titel"] for art in ("muss", "hilft") for v in _fehlt(e, lage, art)]
    if b and STUFEN.index(e["stufe"]) > STUFEN.index(s := stand(daten, b, lage)):
        r = ([g["kurz"] for g in _pfeiler(daten, e["area"]) if g["auf"] not in lage["traegt"]] if s == "einstieg" else ["Ein Weg der Stufe Vertiefung"]) + r
    return list(dict.fromkeys(r))


def main(argv=None):
    parser = argparse.ArgumentParser(description="Zeigt je Lebensbereich und Stufe, was da ist und was fehlt.")
    parser.add_argument("--quelle", type=Path, default=BASIS / "quelle")
    args = parser.parse_args(argv)
    import export
    bestand, *_ = export.pruefe_quelle(args.quelle)
    alle = export.alles_mit_stufe(args.quelle, bestand)
    print("| Bereich | Stufe | Wege | Davon frei | Übungen |\n|---|---|---|---|---|")
    for z in uebersicht(lies(args.quelle / "stufen.json"), alle):
        wege = ", ".join(w["titel"] + (" (Heilkunde, gesperrt)" if w["heilkunde_bezug"] else "") for w in z["wege"]) or "**fehlt**"
        print(f"| {BEREICHE[z['area']]} | {NAMEN[z['stufe']]} | {wege} | {sum(w['status'] == 'geprueft' for w in z['wege'])} | {z['uebungen']} |")
    return 0


if __name__ == "__main__":
    sys.exit(main())
