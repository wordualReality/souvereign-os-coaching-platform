#!/usr/bin/env python3
"""Abläufe für Ideen: gestalten, bauen, Geschäftsidee prüfen, Inhalt veröffentlichen (P33, Doc 110).

Ein Skill wird geübt, ein Ablauf führt einmal von der Idee bis zu etwas Fertigem. Deshalb hat er Etappen statt Stufen und Methoden.
Er liegt trotzdem in skills.json, mit denselben Mitteln und Quellen, damit es keinen zweiten Katalog gibt.
Eine Stufe aus stufen.json bekommt er nicht: Sonst würde die App ihn von sich aus als nächsten Schritt vorschlagen.
Die Suche steht auch in kdb/leser/skills.ts, beide laufen gegen skills-faelle.json.
"""
import argparse
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import anliegen as anl  # noqa: E402
import regeln  # noqa: E402
from bestand import BASIS, Bestand, Pruefung, doppelte, lade, ort_fehler  # noqa: E402

ZUR_WAHL = ("gestalten", "bauen")  # Was die App anbietet, wenn sie eine Idee nicht einordnen kann.
# Ein Netz für grobe Fälle, kein Ersatz für das Lesen vor der Freigabe.
_VERSPRECHEN = re.compile(r"garantier\w*|passives einkommen|reich werden|schnelles geld|verdienst du|\bheil(?:t|en|ung|sam)\b|macht gesund", re.IGNORECASE)


def _rang(text, liste):
    gefunden = [(anl._treffer(text, e["stichworte"]), e["id"]) for e in liste]
    return [i for _, _, i in sorted((-len(w), -max(map(len, w)), i) for w, i in gefunden if w)]


def suche_idee(daten, anfrage):
    """Ein Satz führt zum Ablauf, zum Skill oder zu beidem. Passt nichts, wird nichts erfunden: Dann stehen nur freie Abläufe zur Wahl."""
    text, ablaeufe = anl.normal(anfrage), daten.get("ablaeufe", [])
    frei = [a for a in ablaeufe if a["status"] != "zurueckgezogen"]
    r = {"ablaeufe": _rang(text, frei), "skills": _rang(text, [s for s in daten["skills"] if s["status"] != "zurueckgezogen"]),
         "gesperrt": _rang(text, [*daten.get("ablaeufe_ungeprueft", []), *daten.get("ungeprueft", [])])}
    return {**r, "zur_wahl": [] if r["ablaeufe"] or r["skills"] or r["gesperrt"] else [i for i in ZUR_WAHL if i in {a["id"] for a in frei}]}


def _texte(wert):
    if isinstance(wert, str):
        return [wert]
    return [t for w in (wert.values() if isinstance(wert, dict) else wert if isinstance(wert, list) else []) for t in _texte(w)]


def ablauf_fehler(katalog, a, skills):
    fehler = [f"Nur ein Mensch gibt frei, nicht {a['geprueft_von']!r}"] if regeln.ist_ki_name(a["geprueft_von"]) else []
    if a["status"] == "zurueckgezogen":
        return fehler  # Ein Rückzug muss immer gehen.
    fehler += ort_fehler(katalog, a["area"], a["modul"])
    if fehler:
        return fehler
    if regeln.ist_heikel(katalog, a):
        fehler.append("Ein Ablauf in einem heiklen Bereich geht nicht, dafür gibt es Anliegen mit Fachfreigabe")
    fehler += [f"Stichwort {x!r} hat zu wenig Buchstaben" for x in a["stichworte"] if len(anl.normal(x)) < 3]
    for feld in ("etappen", "quellen"):
        fehler += [f"{feld}: {i} ist doppelt" for i in doppelte(x["id"] for x in a[feld])]
    fehler += regeln.mittel_fehler(a["mittel"]) + [f for q in a["quellen"] for f in regeln.quellen_fehler(q)]
    fehler += [f"Versuch: unbekanntes Mittel {m}" for m in a["versuch"]["mittel"] if m not in {x["id"] for x in a["mittel"]}]
    # Wie bei den Skills: Ein Entwurf darf auf etwas warten, das es noch nicht gibt. Freigegebenes nicht.
    fehler += [f"unbekannter Skill {s}" for s in a["passende_skills"] if s not in skills and a["status"] == "geprueft"]
    for nr, b in enumerate(a["belege"], 1):
        if b["quelle"] not in {q["id"] for q in a["quellen"]}:
            fehler.append(f"Beleg {nr}: unbekannte Quelle {b['quelle']}")
        if regeln.anzahl_saetze(b["fundstelle"]) > 2:
            fehler.append(f"Beleg {nr}: Fundstelle hat mehr als zwei Sätze")
    # Titel einer Quelle sind fremde Worte, alles andere ist unser Text.
    fehler += [f"Versprechen von Einnahmen oder Heilung: {t.group()!r}" for x in _texte({k: w for k, w in a.items() if k != "quellen"}) if (t := _VERSPRECHEN.search(regeln.sichtbar(x)))]
    if a["status"] == "geprueft":
        fehler += [f"Status geprueft braucht {f}" for f in ("geprueft_von", "geprueft_am") if regeln.leer(a[f])]
    return fehler


def pruefe_ablaeufe(katalog, daten, wo="skills.json"):
    """Für Dateien, die schon zum Schema passen. Ohne das Feld ist nichts zu prüfen, so bleiben alte Dateien gültig."""
    liste, skills = daten.get("ablaeufe", []), {s["id"] for s in daten["skills"]}
    fehler = [f"{wo}: ablaeufe_ungeprueft schreibt nur der Export"] if "ablaeufe_ungeprueft" in daten else []
    fehler += [f"{wo}: Ablauf {i} ist doppelt" for i in doppelte(a["id"] for a in liste)]
    return fehler + [f"{wo}: Ablauf {a['id']}: {text}" for a in liste for text in ablauf_fehler(katalog, a, skills)]


def export_felder(daten, mit_entwuerfen=False):
    """Vom nicht Freigegebenen gehen nur Name und Stichworte hinaus, wie bei den Skills."""
    liste = sorted(daten.get("ablaeufe", []), key=lambda a: a["id"])
    dabei = [a for a in liste if mit_entwuerfen or a["status"] != "entwurf"]
    return {"ablaeufe": dabei, "ablaeufe_ungeprueft": [{f: a[f] for f in ("id", "titel", "stichworte")} for a in liste if a not in dabei]}


def zeige(a):
    v = a["versuch"]
    zeilen = [f"{a['titel']} ({a['area']})", f"  {a['kurz']}", "  Was du brauchst:"]
    zeilen += [f"    {m['titel']}" + ("" if m["pflicht"] else " (hilft, muss nicht sein)") + (f". Ersatz: {m['ersatz']}" if m["ersatz"] else "") for m in a["mittel"]]
    zeilen += [f"  Kleinster Versuch, {v['minuten']} Minuten: {v['titel']}", *(f"    {s}" for s in v["schritte"])]
    zeilen += [f"  Trägt: {a['fruehzeichen']['traegt']}", f"  Trägt nicht: {a['fruehzeichen']['traegt_nicht']}", "  Falls es weitergeht:"]
    return "\n".join(zeilen + [f"    {e['titel']}: {e['tun']}" for e in a["etappen"]])


def main(argv=None):
    parser = argparse.ArgumentParser(description="Findet zu einer Idee den Ablauf mit Mitteln und kleinstem Versuch.")
    parser.add_argument("idee")
    parser.add_argument("--mit-entwuerfen", action="store_true")
    parser.add_argument("--quelle", type=Path, default=BASIS / "quelle")
    args = parser.parse_args(argv)
    try:
        katalog, daten = Bestand(args.quelle).katalog, lade(args.quelle / "skills.json")
        if fehler := pruefe_ablaeufe(katalog, daten):
            raise Pruefung("\n".join(fehler))
    except Pruefung as f:
        print(f"FEHLER:\n{f}", file=sys.stderr)
        return 1
    skills = {s["id"]: s for s in daten["skills"]}
    offen = [] if args.mit_entwuerfen else [s for s in skills.values() if s["status"] == "entwurf"]
    daten = {**daten, **export_felder(daten, args.mit_entwuerfen), "skills": [s for s in skills.values() if s not in offen], "ungeprueft": offen}
    r, nach_id = suche_idee(daten, args.idee), {a["id"]: a for a in daten["ablaeufe"]}
    for zeile in [*(zeige(nach_id[i]) for i in r["ablaeufe"]), *(f"Dazu passt der Skill: {skills[i]['titel']}" for i in r["skills"])]:
        print(zeile)
    if r["gesperrt"]:
        print("Dazu gibt es etwas, es ist aber noch nicht freigegeben.")
    elif not r["ablaeufe"] and not r["skills"]:
        print("Diese Idee kenne ich nicht." + "".join(f"\n  Zur Wahl: {nach_id[i]['titel']}" for i in r["zur_wahl"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
