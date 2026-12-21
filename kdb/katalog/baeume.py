"""Fähigkeitsbäume und Cross-Referenzen: Aufbau, Regeln und Stand auf der Platte. Kein Netz, kein Schreiben."""
import regeln
from bestand import doppelte, lade, pruefsumme, schema_fehler

SCHEMA_BAEUME = "baeume.v1"
ORDNER = "baeume"
# Felder, die Leser immer finden, auch wenn ein Entwurf sie weglässt.
LEER = {"quellen": [], "hinweis": None, "geprueft_von": None, "geprueft_am": None, "fachfreigabe_von": None, "fachfreigabe_am": None,
        "zurueckgezogen_von": None, "zurueckgezogen_am": None, "rueckzug_grund": None}
VERWALTUNG = set(LEER) - {"quellen", "hinweis"} | {"status", "version"}


def huelle(baum):
    return {"schema": SCHEMA_BAEUME, "version": baum["version"], "baeume": [baum]}


def inhalt(baum):
    """Nur was ein Mensch prüft, ohne Status, Version und Namen."""
    return {k: v for k, v in {**LEER, **baum}.items() if k not in VERWALTUNG}


def genannte_protokolle(baum):
    """Alle Protokolle, ohne die der Weg eine Lücke hätte."""
    ids = {baum["ausgleich"], baum["kleinste"], baum["freude"]} | {b["protokoll"] for b in baum["bausteine"]}
    ids |= {p for f in baum["faehigkeiten"] for p in f["protokolle"]}
    return sorted(ids | {c["protokoll"] for c in baum["cross"] if c["protokoll"]})


def fehlende_protokolle(baum, protokolle):
    return [pid for pid in genannte_protokolle(baum) if (protokolle.get(pid) or {}).get("status") != "geprueft"]


def ist_heikel(katalog, baum, protokolle):
    """Heikel ist ein Baum, sobald einer seiner Bereiche oder eines seiner Protokolle es ist."""
    areas = {baum["area"]} | {e["area"] for e in baum["faehigkeiten"] + baum["cross"]}
    genannt = [protokolle[pid] for pid in genannte_protokolle(baum) if protokolle.get(pid)]
    return any(regeln.ist_heikel(katalog, {"area": a, "modul": None}) for a in areas) \
        or any(regeln.ist_heikel(katalog, p) or p.get("heilkunde_bezug") for p in genannt)


def _aufbau_fehler(katalog, baum):
    fehler, areas = [], {a["key"] for a in katalog["areas"]}
    faehigkeiten = {f["id"]: f for f in baum["faehigkeiten"]}
    fehler += [f"Fähigkeit {i} ist doppelt" for i in doppelte(f["id"] for f in baum["faehigkeiten"])]
    for a in sorted(({baum["area"]} | {e["area"] for e in baum["faehigkeiten"] + baum["cross"]}) - areas):
        fehler.append(f"unbekannte Area {a}")
    genannt = [(f"Fähigkeit {f['id']}", b) for f in baum["faehigkeiten"] for b in f["braucht"]]
    genannt += [(f"Baustein {b['protokoll']}", b["faehigkeit"]) for b in baum["bausteine"] if b["faehigkeit"]]
    genannt.append(("Zwischenziel", baum["zwischenziel"]["faehigkeit"]))
    unbekannt = [f"{wo}: unbekannte Fähigkeit {i}" for wo, i in genannt if i not in faehigkeiten]
    if unbekannt:
        return fehler + unbekannt

    # Vom Ziel rückwärts: Die letzte Fähigkeit ist das Ziel, jede andere muss dorthin führen, nie im Kreis.
    fertig, kreis = set(), set()

    def geh(i, weg):
        if i in weg:
            kreis.add(i)
        elif i not in fertig:
            for vorher in faehigkeiten[i]["braucht"]:
                geh(vorher, weg | {i})
            fertig.add(i)
    geh(baum["faehigkeiten"][-1]["id"], frozenset())
    fehler += [f"Fähigkeit {i} braucht sich über Umwege selbst" for i in sorted(kreis)]
    fehler += [f"Fähigkeit {i} führt nicht zum Ziel" for i in faehigkeiten if i not in fertig]

    reihen = [("Meilensteine", [m["monat"] for m in baum["meilensteine"]])]
    for f in baum["faehigkeiten"]:
        reihen.append((f"Fähigkeit {f['id']}", [s["monat"] for s in f["stufen"]]))
        if f["stufen"][-1]["ziel"] != f["test"]["ziel"]:
            fehler.append(f"Fähigkeit {f['id']}: Die letzte Stufe muss das Ziel des Tests sein")
    for wo, monate in reihen:
        if any(a >= b for a, b in zip(monate, monate[1:])):
            fehler.append(f"{wo}: Monate müssen aufsteigen")
        if monate[-1] > baum["dauer_monate"]:
            fehler.append(f"{wo}: Monat {monate[-1]} liegt nach dem Ende")
    return fehler


def _cross_fehler(baum):
    fehler, quellen, geprueft = [], {q["kennung"]["wert"] for q in baum["quellen"]}, baum["status"] == "geprueft"
    fehler += [f"Quelle {i} ist doppelt" for i in doppelte(q["id"] for q in baum["quellen"])]
    for q in baum["quellen"]:
        fehler += regeln.quellen_fehler(q)
    for nr, c in enumerate(baum["cross"], 1):
        gefunden = regeln.claim_fehler(c)
        fundstelle = c.get("fundstelle")
        if c["klasse"] != "FORSCHUNG":
            if c["quelle"] is not None:
                gefunden.append("quelle ist nur bei Klasse FORSCHUNG erlaubt")
            if regeln.leer(c["herkunft"]):
                gefunden.append("herkunft fehlt")
        elif c["quelle"] is None:
            gefunden.append("Klasse FORSCHUNG braucht eine quelle")
        elif geprueft and c["quelle"] not in quellen:
            gefunden.append(f"Quelle {c['quelle']} fehlt in der Quellenliste des Baums")
        if geprueft and c["klasse"] == "FORSCHUNG" and regeln.leer(fundstelle):
            gefunden.append("Fundstelle fehlt")
        if not regeln.leer(fundstelle) and regeln.anzahl_saetze(fundstelle) > 2:
            gefunden.append("Fundstelle hat mehr als zwei Sätze")
        fehler += [f"Cross-Referenz {nr}: {text}" for text in gefunden]
    return fehler


def baum_fehler(katalog, baum, protokolle):
    """Alle Regeln für einen Baum, der schon zum Schema passt. Ob seine Protokolle frei sind, sagt fehlende_protokolle."""
    baum = {**LEER, **baum}
    fehler = [f"{feld}: Nur ein Mensch gibt frei, nicht {baum[feld]!r}"
              for feld in ("geprueft_von", "fachfreigabe_von", "zurueckgezogen_von") if regeln.ist_ki_name(baum[feld])]
    if baum["status"] == "zurueckgezogen":  # Ein Rückzug muss immer gehen, auch wenn eine Regel erst später dazukam.
        return fehler + [f"Status zurueckgezogen braucht {f}" for f in ("zurueckgezogen_von", "zurueckgezogen_am") if regeln.leer(baum[f])]
    fehler += _aufbau_fehler(katalog, baum) + _cross_fehler(baum)
    if baum["status"] == "geprueft":
        fehler += [f"Status geprueft braucht {f}" for f in ("geprueft_von", "geprueft_am") if regeln.leer(baum[f])]
        hinweis = baum["hinweis"] or ""
        if "BODY" in {baum["area"]} | {f["area"] for f in baum["faehigkeiten"]} and regeln.BODY_HINWEIS not in hinweis:
            fehler.append(f"Area BODY braucht im hinweis: {regeln.BODY_HINWEIS}")
        if ist_heikel(katalog, baum, protokolle):
            if regeln.BERATUNGSSATZ not in hinweis:
                fehler.append(f"heikler Bereich braucht im hinweis: {regeln.BERATUNGSSATZ}")
            fehler += regeln.fachfreigabe_fehler(baum)
    return fehler


def pruefe_datei(katalog, daten, protokolle, wo):
    fehler = schema_fehler(SCHEMA_BAEUME, daten, wo)
    if fehler:
        return fehler
    fehler = [f"{wo}: id {i} ist doppelt" for i in doppelte(b["id"] for b in daten["baeume"])]
    return fehler + [f"{wo}: {b['id']}: {text}" for b in daten["baeume"] for text in baum_fehler(katalog, b, protokolle)]


class Baeume:
    """Bäume neben dem Bestand der Protokolle: je Baum ein Entwurf und feste Revisionen."""

    def __init__(self, bestand):
        self.bestand, wurzel = bestand, bestand.quelle / ORDNER
        self.entwuerfe = {p.stem: lade(p) for p in sorted((wurzel / "entwuerfe").glob("*.json"))}
        self.revisionen = {}
        for pfad in sorted((wurzel / "revisionen").glob("*/*.json")):
            self.revisionen.setdefault(pfad.parent.name, []).append((pfad.stem, lade(pfad)))
        # Eine Fachfreigabe gilt für genau einen Inhalt. Ändert jemand die Entwurfsdatei, zählt sie nicht mehr.
        self.fachfreigaben = {p.stem: lade(p) for p in sorted((wurzel / "fachfreigaben").glob("*.json"))}

    def ids(self):
        return sorted(set(self.entwuerfe) | set(self.revisionen))

    def protokolle(self):
        return {pid: self.bestand.gueltig(pid) or self.bestand.entwurf(pid) for pid in self.bestand.ids()}

    def verlauf(self, bid):
        return [(nr, d["baeume"][0]) for nr, d in self.revisionen.get(bid, [])]

    def gueltig(self, bid):
        return next((b for _, b in reversed(self.verlauf(bid)) if b["status"] != "entwurf"), None)

    def entwurf(self, bid):
        """Der offene Entwurf, mit Fachfreigabe, wenn sie zu genau diesem Inhalt gehört."""
        if bid not in self.entwuerfe:
            return None
        baum = {**LEER, **self.entwuerfe[bid]["baeume"][0]}
        fach = self.fachfreigaben.get(bid)
        if fach and fach["inhalt"] == pruefsumme(inhalt(baum)):
            baum.update(fachfreigabe_von=fach["von"], fachfreigabe_am=fach["am"])
        return baum

    def entwurf_fehler(self, bid):
        daten, wo = self.entwuerfe[bid], f"{ORDNER}/entwuerfe/{bid}.json"
        fehler = pruefe_datei(self.bestand.katalog, daten, self.protokolle(), wo)
        if fehler:
            return fehler
        if [b["id"] for b in daten["baeume"]] != [bid]:
            return [f"{wo}: genau ein Baum, id wie der Dateiname"]
        if any({**LEER, **daten["baeume"][0]}[f] for f in VERWALTUNG - {"status", "version"}) or daten["baeume"][0]["status"] != "entwurf":
            return [f"{wo}: hier ist nur ein Entwurf ohne Freigaben erlaubt. Freigeben geht nur in der Werkstatt"]
        return []

    def auswahl(self, mit_entwuerfen=False):
        """Gibt (Bäume, ruhende) zurück. Ein Baum ruht, solange eines seiner Protokolle nicht freigegeben ist."""
        protokolle, dabei, ruhend = self.protokolle(), [], []
        for bid in self.ids():
            entwurf, baum = self.entwurf(bid) if mit_entwuerfen else None, self.gueltig(bid)
            if entwurf:
                dabei.append(entwurf)
            elif baum and baum["status"] == "geprueft" and not mit_entwuerfen and fehlende_protokolle(baum, protokolle):
                ruhend.append(bid)
            elif baum:
                dabei.append(baum)
        return dabei, ruhend

    def version(self):
        """Steigt auch mit jedem Protokoll, weil dessen Freigabe oder Rückzug einen Baum weckt oder ruhen lässt."""
        gross, mittel, klein = self.bestand.version().split(".")
        feste = sum(d["baeume"][0]["status"] != "entwurf" for liste in self.revisionen.values() for _, d in liste)
        return f"{gross}.{mittel}.{int(klein) + feste}"

    def pruefe(self):
        """Gibt alle Fehler zurück. Setzt einen Bestand ohne Fehler voraus."""
        fehler, protokolle = [], self.protokolle()
        for bid in self.entwuerfe:
            fehler += self.entwurf_fehler(bid)
        for bid, liste in self.revisionen.items():
            for nr, daten in liste:  # Alte Stände müssen nur lesbar bleiben.
                wo = f"{ORDNER}/revisionen/{bid}/{nr}.json"
                gefunden = schema_fehler(SCHEMA_BAEUME, daten, wo)
                if not gefunden and [b["id"] for b in daten["baeume"]] != [bid]:
                    gefunden = [f"{wo}: genau ein Baum, id wie der Ordner"]
                fehler += gefunden
        if fehler:
            return fehler
        for bid in self.revisionen:
            baum = self.gueltig(bid)
            if baum:
                fehler += pruefe_datei(self.bestand.katalog, huelle(baum), protokolle, "freigegebener Baum")
        return fehler
