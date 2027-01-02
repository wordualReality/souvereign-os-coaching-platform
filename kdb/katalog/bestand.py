"""Liest alles aus quelle/ und ordnet je Protokoll den Verlauf: v1-Eintrag, Revisionen, offener Entwurf."""
import hashlib
import json
import re
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

import regeln

BASIS = Path(__file__).resolve().parent
SCHEMA = BASIS / "schema"
SCHEMA_V1, SCHEMA_V1_1 = "protokolle.v1", "protokolle.v1_1"
ID_MUSTER = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")
STICHPROBE_ANTEIL = 5  # mindestens jeder fünfte Eintrag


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


def als_bytes(daten):
    return (json.dumps(daten, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode("utf-8")


def pruefsumme(daten):
    return hashlib.sha256(als_bytes(daten)).hexdigest()


def _satz(fehler):
    """Die häufigen Meldungen auf Deutsch, der Rest wie von jsonschema."""
    art, soll = fehler.validator, fehler.validator_value
    if art == "required":
        return "Feld fehlt: " + ", ".join(sorted(set(soll) - set(fehler.instance)))
    if art in ("minLength", "minItems") or (art, soll) == ("pattern", r"\S"):
        return "darf nicht leer sein"
    if art == "maxItems":
        return f"höchstens {soll} Einträge"
    if art == "minimum":
        return f"muss mindestens {soll} sein"
    if art == "maximum":
        return f"darf höchstens {soll} sein"
    if art == "maxLength":
        return f"höchstens {soll} Zeichen"
    if art == "format":
        return f"{fehler.instance!r} ist kein gültiges Datum"
    if art == "enum":
        return f"{fehler.instance!r} ist nicht erlaubt"
    return fehler.message


def _quellen_schema():
    """Die Quellensammlung nutzt genau die Quelle aus dem Schema v1.1."""
    return {"type": "object", "additionalProperties": False, "required": ["schema", "quellen"],
            "properties": {"schema": {"const": "quellen.v1"}, "quellen": {"type": "array", "items": {"$ref": "#/$defs/quelle"}}},
            "$defs": lade(SCHEMA / f"{SCHEMA_V1_1}.schema.json")["$defs"]}


def schema_fehler(datei, daten, wo):
    schema = _quellen_schema() if datei == "quellen.v1" else lade(SCHEMA / f"{datei}.schema.json")
    pruefer = Draft202012Validator(schema, format_checker=FormatChecker())
    return [f"{wo}: {fehler.json_path}: {_satz(fehler)}" for fehler in pruefer.iter_errors(daten)]


def doppelte(werte):
    gesehen, doppelt = set(), []
    for wert in werte:
        if wert in gesehen and wert not in doppelt:
            doppelt.append(wert)
        gesehen.add(wert)
    return doppelt


def pruefe_katalog(katalog):
    fehler = schema_fehler("katalog.v1", katalog, "katalog")
    if fehler:  # Die Regeln unten setzen die richtige Form voraus.
        return fehler
    for liste in ("areas", "phasen", "domains", "module"):
        for key in doppelte(e["key"] for e in katalog[liste]):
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
    return fehler + _subdomain_fehler(katalog)


def _subdomain_fehler(katalog):
    liste = katalog.get("subdomains", [])
    alle, fehler = {s["key"]: s for s in liste}, []
    vergeben = {e["key"] for name in ("domains", "module") for e in katalog[name]}
    for key in doppelte(s["key"] for s in liste) + sorted(set(alle) & vergeben):
        fehler.append(f"katalog: subdomains: Schlüssel {key} ist doppelt")
    for s in liste:
        wo = f"katalog: Subdomain {s['key']}"
        fehler += [f"{wo}: {text}" for text in ort_fehler(katalog, s["area"], s["modul"])]
        weg, eltern = {s["key"]}, s["eltern"]
        while eltern is not None:
            if eltern not in alle:
                fehler.append(f"{wo}: unbekannte Subdomain {eltern} darüber")
            elif eltern in weg:
                fehler.append(f"{wo}: die Ebenen laufen im Kreis")
            elif alle[eltern]["area"] != s["area"]:
                fehler.append(f"{wo}: {eltern} gehört zu einer anderen Area")
            else:
                weg.add(eltern)
                eltern = alle[eltern]["eltern"]
                continue
            break
    return fehler


def katalog_fuer_export(katalog, mit_vorschlaegen=False):
    """Vorgeschlagene Subdomains sieht nur der Testexport. Ohne bestätigte fehlt das Feld ganz, wie früher."""
    liste = [s for s in katalog.get("subdomains", []) if mit_vorschlaegen or s["status"] == "bestaetigt"]
    sichtbar = {s["key"] for s in liste}
    liste = [{**s, "eltern": s["eltern"] if s["eltern"] in sichtbar else None} for s in liste]
    rest = {k: w for k, w in katalog.items() if k != "subdomains"}
    return {**rest, "subdomains": liste} if liste else rest


def ort_fehler(katalog, area, modul):
    module = {e["key"]: e["area"] for e in katalog["module"]}
    if area not in {e["key"] for e in katalog["areas"]}:
        return [f"unbekannte Area {area}"]
    if modul is not None and modul not in module:
        return [f"unbekanntes Modul {modul}"]
    if modul is not None and module[modul] != area:
        return [f"Modul {modul} gehört nicht zur Area {area}"]
    return []


def pruefe_protokolle(katalog, daten, wo="protokolle"):
    """Prüft eine Datei im Schema v1 oder v1.1 gegen einen gültigen Katalog."""
    v1_1 = isinstance(daten, dict) and daten.get("schema") == SCHEMA_V1_1
    fehler = schema_fehler(SCHEMA_V1_1 if v1_1 else SCHEMA_V1, daten, wo)
    if fehler:
        return fehler
    for pid in doppelte(p["id"] for p in daten["protokolle"]):
        fehler.append(f"{wo}: id {pid} ist doppelt")
    for p in daten["protokolle"]:
        gefunden = ort_fehler(katalog, p["area"], p["modul"]) + regeln.protokoll_fehler(katalog, p, v1_1)
        fehler += [f"{wo}: {p['id']}: {text}" for text in gefunden]
    return fehler


def hebe_an(p):
    """Macht aus einem v1-Protokoll eines in v1.1, ohne etwas zu erfinden."""
    if "evidenz" in p:
        return p
    return {
        **p, "evidenz": {"herkunft": p["evidenzklasse"], "stufe_cebm": None, "note": None},
        "quellen": [], "aussagen": [], "heilkunde_bezug": p["area"] == "BODY",
        "fachfreigabe_von": None, "fachfreigabe_am": None,
        "freigabe_art": "einzeln" if p["status"] == "geprueft" else None, "stichprobe": None,
        "zurueckgezogen_von": None, "zurueckgezogen_am": None, "rueckzug_grund": None,
    }


def huelle(p):
    """Ein einzelnes Protokoll als Datei im Schema v1.1."""
    return {"schema": SCHEMA_V1_1, "version": p["version"], "protokolle": [p]}


def inhalt(p):
    """Nur was ein Mensch prüft, ohne Status, Version und Namen."""
    verwaltung = {"status", "version", "geprueft_von", "geprueft_am", "fachfreigabe_von", "fachfreigabe_am", "freigabe_art",
                  "stichprobe", "zurueckgezogen_von", "zurueckgezogen_am", "rueckzug_grund"}
    return {k: v for k, v in p.items() if k not in verwaltung}


class Bestand:
    """Der Stand auf der Platte. Lesen wirft nur bei kaputten Dateien, pruefe() sammelt Regelfehler."""

    def __init__(self, quelle):
        self.quelle = Path(quelle)
        self.katalog = lade(self.quelle / "katalog.json")
        self.v1 = lade(self.quelle / "protokolle.json")
        self.entwuerfe = {p.stem: lade(p) for p in sorted((self.quelle / "entwuerfe").glob("*.json"))}
        self.revisionen = {}
        for pfad in sorted((self.quelle / "revisionen").glob("*/*.json")):
            self.revisionen.setdefault(pfad.parent.name, []).append((pfad.stem, lade(pfad)))
        self.themen = self._liste("themen")
        self.quellen = self._liste("quellen")
        self.stichproben = {p.stem: lade(p) for p in sorted((self.quelle / "stichproben").glob("*.json"))}

    def _liste(self, name):
        pfad = self.quelle / f"{name}.json"
        return lade(pfad) if pfad.exists() else {"schema": f"{name}.v1", name: []}

    def ids(self):
        return sorted({p["id"] for p in self.v1["protokolle"]} | set(self.revisionen) | set(self.entwuerfe))

    def verlauf(self, pid):
        """Alle festen Stände, ältester zuerst: Liste aus (Kennung, Protokoll)."""
        alt = [("v1", p) for p in self.v1["protokolle"] if p["id"] == pid]
        return alt + [(nr, d["protokolle"][0]) for nr, d in self.revisionen.get(pid, [])]

    def entwurf(self, pid):
        if pid in self.entwuerfe:
            return self.entwuerfe[pid]["protokolle"][0]
        verlauf = self.verlauf(pid)
        # Ein v1-Entwurf ohne neuere Revision ist selbst der offene Entwurf.
        return verlauf[-1][1] if len(verlauf) == 1 and verlauf[0][0] == "v1" and verlauf[0][1]["status"] == "entwurf" else None

    def gueltig(self, pid):
        """Der letzte freigegebene oder zurückgezogene Stand. Nur den dürfen die Apps sehen."""
        return next((p for _, p in reversed(self.verlauf(pid)) if p["status"] != "entwurf"), None)

    def auswahl(self, mit_entwuerfen=False):
        ergebnis = []
        for pid in self.ids():
            p = (self.entwurf(pid) if mit_entwuerfen else None) or self.gueltig(pid)
            if p:
                ergebnis.append(p)
        return ergebnis

    def version(self):
        """Letzte Stelle steigt mit jeder Freigabe und jedem Rückzug, damit neuer Inhalt nie die alte Version trägt."""
        gross, mittel, klein = self.v1["version"].split(".")
        feste = sum(d["protokolle"][0]["status"] != "entwurf" for liste in self.revisionen.values() for _, d in liste)
        return f"{gross}.{mittel}.{int(klein) + feste}"

    def _stichprobe_fehler(self, p):
        if p.get("freigabe_art") != "stichprobe":
            return []
        s = self.stichproben.get(p["stichprobe"])
        if s is None:
            return [f"Stichprobe {p['stichprobe']} ist nicht gespeichert"]
        if s["eintraege"].get(p["id"]) != pruefsumme(inhalt(p)):
            return [f"Stichprobe {p['stichprobe']} gehört nicht zu diesem Inhalt"]
        if len(s["gezogen"]) * STICHPROBE_ANTEIL < len(s["eintraege"]) or not s["gezogen"]:
            return [f"Stichprobe {p['stichprobe']} ist zu klein"]
        if not set(s["gezogen"]) <= set(s["eintraege"]) or set(s["gezogen"]) - set(s["gelesen"]):
            return [f"Stichprobe {p['stichprobe']} ist nicht vollständig gelesen"]
        return []

    def _listen_fehler(self):
        fehler = schema_fehler("themen.v1", self.themen, "themen") + schema_fehler("quellen.v1", self.quellen, "quellen")
        if fehler:
            return fehler
        for name, eintraege in (("themen", self.themen["themen"]), ("quellen", self.quellen["quellen"])):
            fehler += [f"{name}: id {i} ist doppelt" for i in doppelte(e["id"] for e in eintraege)]
        for t in self.themen["themen"]:
            fehler += [f"themen: {t['id']}: {text}" for text in ort_fehler(self.katalog, t["area"], t["modul"])]
        for q in self.quellen["quellen"]:
            fehler += [f"quellen: {text}" for text in regeln.quellen_fehler(q)]
        return fehler

    def pruefe(self):
        """Gibt alle Fehler zurück. Leere Liste heißt grün."""
        fehler = pruefe_katalog(self.katalog)
        if fehler:
            return fehler + schema_fehler(SCHEMA_V1, self.v1, "protokolle")
        fehler = pruefe_protokolle(self.katalog, self.v1)
        for pid, daten in self.entwuerfe.items():
            wo = f"entwuerfe/{pid}.json"
            gefunden = pruefe_protokolle(self.katalog, daten, wo)
            if not gefunden and (len(daten["protokolle"]) != 1 or daten["protokolle"][0]["id"] != pid):
                gefunden = [f"{wo}: genau ein Protokoll, id wie der Dateiname"]
            elif not gefunden and daten["protokolle"][0]["status"] != "entwurf":
                gefunden = [f"{wo}: hier ist nur Status entwurf erlaubt. Freigeben geht nur in der Werkstatt"]
            fehler += gefunden
        for pid, liste in self.revisionen.items():
            for nr, daten in liste:
                # Alte Stände müssen nur lesbar bleiben. Regeln gelten für das, was ausgegeben wird.
                wo = f"revisionen/{pid}/{nr}.json"
                gefunden = schema_fehler(SCHEMA_V1_1, daten, wo)
                if not gefunden and [p["id"] for p in daten["protokolle"]] != [pid]:
                    gefunden = [f"{wo}: genau ein Protokoll, id wie der Ordner"]
                fehler += gefunden
        fehler += self._listen_fehler()
        if fehler:
            return fehler
        for pid in self.ids():
            p = self.gueltig(pid)
            if p:  # Auch v1-Einträge gehen als v1.1 hinaus und brauchen dann Quellen und Aussagen.
                fehler += pruefe_protokolle(self.katalog, huelle(hebe_an(p)), "freigegeben")
                fehler += [f"freigegeben: {pid}: {text}" for text in self._stichprobe_fehler(p)]
        return fehler
