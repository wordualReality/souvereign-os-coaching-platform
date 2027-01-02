#!/usr/bin/env python3
"""Skills: was jemand können will, mehrere Methoden zur Wahl und je Wahl ein fertiger Weg (P15, Doc 104).

Warum kein Fähigkeitsbaum: Ein Baum beschreibt genau einen Weg zu einem Ziel, mit festen Monaten, Bausteinen und Meilensteinen.
Zwei Methoden wären dort zwei Bäume mit doppelten Tests, und beim Wechsel ginge der Stand verloren.
Deshalb gehören die Stufen mit Test hier zum Skill und nur die Techniken zur Methode. Eine Technik ist ein Protokoll.
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ablaeufe  # noqa: E402
import anliegen as anl  # noqa: E402
import regeln  # noqa: E402
import tagesplan  # noqa: E402
from bestand import BASIS, Bestand, Pruefung, doppelte, lade, ort_fehler, schema_fehler  # noqa: E402

SCHEMA_SKILLS = "skills.v1"
TAG_ENDE = 24 * 60


def lies(pfad):
    return lade(pfad) if Path(pfad).exists() else {"schema": SCHEMA_SKILLS, "version": "1.0.0", "skills": []}


def genannte_protokolle(methode):
    return [t["protokoll"] for t in methode["techniken"]]


def offene_protokolle(methode, protokolle):
    return [p for p in genannte_protokolle(methode) if (protokolle.get(p) or {}).get("status") != "geprueft"]


# Vom Skill zum Weg

def _als_auswirkung(q):
    """Querbezüge eines Skills ändern nichts von selbst, sie sagen nur, was mitzudenken ist."""
    return {**q, "was": "pruefen", "rezept": None, "minuten": None, "protokoll": None, "tage_pro_woche": None, "tageszeit": None}


def _nacheinander(eintraege):
    """Die Techniken einer Einheit beginnen nacheinander, nicht alle zur selben Uhrzeit."""
    ende = {}
    for e in eintraege:
        beginn = ende.get(e["tag"], int(e["uhrzeit"][:2]) * 60 + int(e["uhrzeit"][3:]))
        e["uhrzeit"], ende[e["tag"]] = f"{beginn // 60:02d}:{beginn % 60:02d}", beginn + e["minuten"]
    return eintraege


def techniken_fuer(methode, stufe):
    return [t["protokoll"] for t in methode["techniken"] if stufe in t["stufen"]]


def baue_weg(s, m, stufe, einheiten, protokolle, katalog):
    """Skill, Methode, Startniveau und Einheiten pro Woche ergeben einen Weg in der Form wege.v1."""
    techniken = techniken_fuer(m, stufe)
    w = {"id": f"{s['id']}-{m['id']}-{stufe}-{einheiten}", "titel": f"{s['titel']}: {m['titel']}", "warum": m["unterschied"], "wochen": m["wochen"],
         "protokolle": [{"protokoll": p, "tage_pro_woche": einheiten, "tageszeit": m["tageszeit"]} for p in techniken],
         "auswirkungen": [_als_auswirkung(q) for q in s["querbezuege"]], "nicht_betroffen": s["nicht_betroffen"], "mittel": m["mittel"]}
    kopf = {**s, "abklaeren": f"{s['abklaeren']} {m['vorsicht']}", "tradition": None}
    weg = tagesplan._weg(kopf, w, protokolle, katalog)
    reihe = {f"protokoll:{p}": nr for nr, p in enumerate(techniken)}
    weg["eintraege"] = _nacheinander(sorted(weg["eintraege"], key=lambda e: (e["tag"], reihe[e["aenderung"]])))
    return weg


def alle_wege(skills, protokolle, katalog):
    """Je Methode, Startniveau und Zahl der Einheiten ein Weg. So muss keine App selbst rechnen."""
    r = []
    for s in skills:
        for m in s["methoden"] if s["status"] != "zurueckgezogen" else []:
            if any(p not in protokolle for p in genannte_protokolle(m)):
                continue
            for stufe in (x["id"] for x in s["stufen"]):
                for n in m["einheiten_pro_woche"] if techniken_fuer(m, stufe) else []:
                    weg = baue_weg(s, m, stufe, n, protokolle, katalog)
                    r.append({"skill": s["id"], "methode": m["id"], "stufe": stufe, "einheiten_pro_woche": n, "minuten_pro_woche": weg["minuten_pro_woche"], "weg": weg})
    return r


def waehle(daten, skill, methode, stufe, minuten=None):
    """Der größte Weg, der in die Zeit passt. Passt keiner, der kleinste mit passt: False. Ohne Zeitangabe der kleinste."""
    wege = sorted((w for w in daten["wege"] if (w["skill"], w["methode"], w["stufe"]) == (skill, methode, stufe)), key=lambda w: w["minuten_pro_woche"])
    if not wege:
        return None
    passend = [w for w in wege if minuten is not None and w["minuten_pro_woche"] <= minuten]
    return {**(passend[-1] if passend else wege[0]), "passt": minuten is None or bool(passend)}


def suche(daten, anfrage):
    """Dieselbe Wortsuche wie bei den Anliegen. Kennt die KDB den Skill nicht, bleiben beide Listen leer."""
    text = anl.normal(anfrage)

    def rang(liste):
        gefunden = [(anl._treffer(text, e["stichworte"]), e["id"]) for e in liste]
        return [i for _, _, i in sorted((-len(w), -max(map(len, w)), i) for w, i in gefunden if w)]
    return {"treffer": rang(s for s in daten["skills"] if s["status"] != "zurueckgezogen"), "gesperrt": rang(daten.get("ungeprueft", []))}


# Regeln

def _methode_fehler(s, m, protokolle):
    quellen, stufen = {q["id"] for q in s["quellen"]}, [x["id"] for x in s["stufen"]]
    # Wie bei den Anliegen: Ein Entwurf darf auf ein Protokoll warten, das es noch nicht gibt. Freigegebenes nicht.
    fehler = [f"unbekanntes Protokoll {p}" for p in genannte_protokolle(m) if p not in protokolle and s["status"] == "geprueft"]
    fehler += [f"Technik {p} ist doppelt" for p in doppelte(genannte_protokolle(m))]
    fehler += [f"Technik {t['protokoll']}: unbekannte Stufe {x}" for t in m["techniken"] for x in t["stufen"] if x not in stufen]
    fehler += [f"Für Stufe {x} gibt es keine Technik" for x in stufen if not techniken_fuer(m, x)]
    if m["von"] != "kdb":
        fehler.append("Methoden eines Coaches liegen in Arcava, nicht in der KDB")
    if m["einheiten_pro_woche"] != sorted(m["einheiten_pro_woche"]):
        fehler.append("einheiten_pro_woche muss aufsteigen")
    if regeln.anzahl_saetze(m["unterschied"]) > 1:
        fehler.append("unterschied ist genau ein Satz")
    for nr, b in enumerate(m["belege"], 1):
        if b["quelle"] not in quellen:
            fehler.append(f"Beleg {nr}: unbekannte Quelle {b['quelle']}")
        if regeln.anzahl_saetze(b["fundstelle"]) > 2:
            fehler.append(f"Beleg {nr}: Fundstelle hat mehr als zwei Sätze")
    fehler += regeln.mittel_fehler(m["mittel"])
    bekannt = [protokolle[p] for p in genannte_protokolle(m) if p in protokolle]
    dauer = max((sum(protokolle[p]["dauer_min"] for p in techniken_fuer(m, x)) for x in stufen), default=0) if len(bekannt) == len(m["techniken"]) else 0
    beginn = tagesplan._minuten(tagesplan.UHRZEIT[m["tageszeit"]])
    if beginn + dauer > TAG_ENDE:
        fehler.append("Eine Einheit endet erst nach Mitternacht")
    return fehler


def ist_heikel(katalog, s, protokolle):
    genannt = [protokolle[p] for m in s["methoden"] for p in genannte_protokolle(m) if protokolle.get(p)]
    return s["heilkunde_bezug"] or any(regeln.ist_heikel(katalog, x) or x.get("heilkunde_bezug") for x in [s, *s["querbezuege"], *genannt])


def skill_fehler(katalog, s, protokolle, baeume=None):
    """Alle Regeln für einen Skill, der schon zum Schema passt."""
    fehler = [f"{f}: Nur ein Mensch gibt frei, nicht {s[f]!r}" for f in ("geprueft_von", "fachfreigabe_von") if regeln.ist_ki_name(s[f])]
    if s["status"] == "zurueckgezogen":
        return fehler  # Ein Rückzug muss immer gehen.
    for o in [s, *s["querbezuege"]]:
        fehler += ort_fehler(katalog, o["area"], o["modul"])
    if fehler:
        return fehler
    if s["baum"] and baeume is not None and s["baum"] not in baeume:
        fehler.append(f"unbekannter Baum {s['baum']}")
    if "domain" in s or "methoden_offen" in s:
        fehler.append("domain und methoden_offen schreibt nur der Export")
    fehler += [f"Stichwort {x!r} hat zu wenig Buchstaben" for x in s["stichworte"] if len(anl.normal(x)) < 3]
    for feld in ("stufen", "methoden", "quellen", "querbezuege"):
        fehler += [f"{feld}: {i} ist doppelt" for i in doppelte(x["id"] for x in s[feld])]
    for q in s["quellen"]:
        fehler += regeln.quellen_fehler(q)
    if (len(s["methoden"]) < 2) != (s["keine_zweite"] is not None):
        fehler.append("Unter zwei Methoden braucht keine_zweite einen Satz, sonst bleibt das Feld leer")
    fehler += [f"Methode {m['id']}: {text}" for m in s["methoden"] for text in _methode_fehler(s, m, protokolle)]
    for c in s["querbezuege"]:
        fehler += [f"Querbezug {c['id']}: {text}" for text in anl._auswirkung_fehler(katalog, _als_auswirkung(c), {q["id"] for q in s["quellen"]}, True)]
    alle, nicht = set(anl.AREAS), set(s["nicht_betroffen"])
    fehler += [f"unbekannte Area {x}" for x in sorted(nicht - alle)]
    betroffen = {s["area"], "RHYTHM"} | {c["area"] for c in s["querbezuege"]}
    fehler += [f"{x} steht unter nicht_betroffen, ist aber betroffen" for x in sorted(nicht & betroffen)]
    hinweis, heikel = s["hinweis"] or "", ist_heikel(katalog, s, protokolle)
    if s["area"] == "BODY" and regeln.BODY_HINWEIS not in hinweis:
        fehler.append(f"Area BODY braucht im hinweis: {regeln.BODY_HINWEIS}")
    if heikel and regeln.BERATUNGSSATZ not in hinweis:
        fehler.append(f"heikler Bereich braucht im hinweis: {regeln.BERATUNGSSATZ}")
    if s["status"] == "geprueft":
        fehler += [f"Status geprueft braucht {f}" for f in ("geprueft_von", "geprueft_am") if regeln.leer(s[f])]
        if offen := alle - nicht - betroffen:
            fehler.append(f"Freigabe braucht eine Antwort für jede Area, es fehlt: {', '.join(sorted(offen))}")
        fehler += regeln.fachfreigabe_fehler(s) if heikel else []
    return fehler


def pruefe_skills(katalog, daten, protokolle, baeume=None, wo="skills.json"):
    """Gibt alle Fehler zurück. Leere Liste heißt grün."""
    fehler = schema_fehler(SCHEMA_SKILLS, daten, wo)
    if fehler:
        return fehler
    fehler = [f"{wo}: {f} schreibt nur der Export" for f in ("wege", "ungeprueft") if f in daten]
    fehler += [f"{wo}: id {i} ist doppelt" for i in doppelte(s["id"] for s in daten["skills"])]
    return fehler + [f"{wo}: {s['id']}: {text}" for s in daten["skills"] for text in skill_fehler(katalog, s, protokolle, baeume)] + ablaeufe.pruefe_ablaeufe(katalog, daten, wo)


def export_datei(daten, protokolle, katalog, mit_entwuerfen=False):
    """Nur freigegebene Skills mit freigegebenen Techniken. Vom Rest gehen nur Name, Stichworte und Lebensbereich hinaus."""
    dabei, offen = [], []
    for s in sorted(daten["skills"], key=lambda s: s["id"]):
        frei = [m for m in s["methoden"] if mit_entwuerfen or s["status"] == "zurueckgezogen" or not offene_protokolle(m, protokolle)]
        if mit_entwuerfen or s["status"] == "zurueckgezogen" or s["status"] == "geprueft" and frei:
            dabei.append({**s, "methoden": frei, "domain": regeln.domain_von(katalog, s), "methoden_offen": [m["titel"] for m in s["methoden"] if m not in frei]})
        else:
            offen.append({**{f: s[f] for f in ("id", "titel", "stichworte", "art", "area")},
                          "grund": "noch nicht freigegeben" if s["status"] == "entwurf" else "wartet auf seine Protokolle"})
    return {**daten, **ablaeufe.export_felder(daten, mit_entwuerfen), "skills": dabei, "wege": alle_wege(dabei, protokolle, katalog), "ungeprueft": offen}


def main(argv=None):
    parser = argparse.ArgumentParser(description="Zeigt Skills, ihre Methoden zum Vergleichen und auf Wunsch den Weg daraus.")
    parser.add_argument("anfrage")
    parser.add_argument("--methode", help="Kennung einer Methode, dann kommt der Weg dazu")
    parser.add_argument("--stufe", help="Startniveau, ohne Angabe das erste")
    parser.add_argument("--minuten", type=int, help="freie Minuten pro Woche")
    parser.add_argument("--mit-entwuerfen", action="store_true")
    parser.add_argument("--quelle", type=Path, default=BASIS / "quelle")
    args = parser.parse_args(argv)
    try:
        bestand = Bestand(args.quelle)
        daten, protokolle = lies(args.quelle / "skills.json"), anl.protokolle_von(bestand)
        fehler = bestand.pruefe() or pruefe_skills(bestand.katalog, daten, protokolle)
        if fehler:
            raise Pruefung("\n".join(fehler))
    except Pruefung as f:
        print(f"FEHLER:\n{f}", file=sys.stderr)
        return 1
    daten = export_datei(daten, protokolle, bestand.katalog, args.mit_entwuerfen)
    r, skills = suche(daten, args.anfrage), {s["id"]: s for s in daten["skills"]}
    for s in (skills[i] for i in r["treffer"]):
        print(f"{s['titel']} ({s['area']}, {s['domain']})")
        quellen = {q["id"]: q["titel"] for q in s["quellen"]}
        for m in s["methoden"]:
            print(f"  {m['id']}: {m['unterschied']}\n    Nicht für: {m['nicht_fuer']}")
            for b in m["belege"]:
                print(f"    {b['klasse']}: {b['text']} ({quellen[b['quelle']]})")
            if m["id"] == args.methode and (w := waehle(daten, s["id"], m["id"], args.stufe or s["stufen"][0]["id"], args.minuten)):
                print(f"    Weg: {w['einheiten_pro_woche']} Einheiten, {w['minuten_pro_woche']} Minuten pro Woche, {w['weg']['wochen']} Wochen" + ("" if w["passt"] else ". Das ist mehr, als du frei hast."))
                print("\n".join(f"      Tag {e['tag']}, {e['uhrzeit']}: {e['titel']}, {e['minuten']} Minuten" for e in w["weg"]["eintraege"] if e["tag"] <= 7))
        if s["keine_zweite"]:
            print(f"  {s['keine_zweite']}")
    for i in r["gesperrt"]:
        print(f"{next(u['titel'] for u in daten['ungeprueft'] if u['id'] == i)}: gibt es, ist aber noch nicht freigegeben")
    if not r["treffer"] and not r["gesperrt"]:
        print("Diesen Skill kennt die KDB noch nicht.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
