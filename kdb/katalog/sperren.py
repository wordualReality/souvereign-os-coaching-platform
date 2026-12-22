"""Gegenanzeigen als Sperren, die eine App auswerten kann. Kein Netz, kein Schreiben.

Grundsatz: Nicht geprüft ist nicht dasselbe wie keine Gegenanzeige. Nur ein Eintrag mit gültiger Prüfung
bekommt einen Beleg. Alle anderen fehlen in `belege` und stehen mit Grund in `ungeprueft`.
"""
import re

import regeln
from bestand import hebe_an, inhalt, lade, pruefsumme, schema_fehler

SCHEMA_PRUEFUNG, SCHEMA_BELEGE = "sperren.v1", "belege.v1"
ORDNER = "sperren"
# Genau die Sperren, nach denen SOV fragt. Dazu die Wörter, die im Text des Protokolls dafür stehen.
SPERREN = {
    "knie": ("Knie", r"knie"),
    "handgelenk": ("Handgelenk", r"handgelenk"),
    "schulter": ("Schulter", r"schulter"),
    "huefte": ("Hüfte", r"hüft|hueft"),
    "laufen": ("Laufen", r"\b(?:laufen|joggen|rennen)\b"),
    "ueberkopf": ("Kopf nach unten", r"(?:ü|ue)ber\s*kopf|kopf(?:ü|ue)ber|kopf nach unten|kopfstand|handstand|umkehrhaltung"),
}
KLASSE = {"forschung": "FORSCHUNG", "tradition": "TRADITION", "erfahrung": "COACH"}
TEXTE = ("gegenanzeige", "hinweis", "voraussetzung")  # Eine Warnung kann in jedem dieser Felder stehen.
NIE, GEAENDERT = "Gegenanzeigen noch nicht geprüft", "seit der Prüfung der Gegenanzeigen geändert"


def summe(p):
    return pruefsumme(inhalt(hebe_an(p)))


def pruefung_fehler(katalog, p, d):
    """Warum eine Prüfung für dieses Protokoll nicht zählt. Setzt das Schema sperren.v1 voraus."""
    p, fehler = hebe_an(p), []
    if regeln.ist_ki_name(d["geprueft_von"]):
        fehler.append("Gegenanzeigen: Nur ein Mensch prüft sie")
    if regeln.ist_heikel(katalog, p) or p["heilkunde_bezug"]:
        if regeln.leer(p["fachfreigabe_von"]):
            fehler.append("Gegenanzeigen: Heikler Bereich, erst die Fachfreigabe, dann diese Prüfung")
        elif p["fachfreigabe_von"].strip().casefold() != d["geprueft_von"].strip().casefold():
            fehler.append("Gegenanzeigen: Heikler Bereich, diese Prüfung braucht dieselbe Fachperson wie die Fachfreigabe")
        elif not regeln.leer(p["fachfreigabe_am"]) and d["geprueft_am"] < p["fachfreigabe_am"]:
            fehler.append("Gegenanzeigen: Diese Prüfung darf nicht vor der Fachfreigabe liegen")
    if not d["sperre"] and regeln.leer(d["begruendung"]):
        fehler.append("Gegenanzeigen: Keine Sperre braucht eine Begründung")
    text = regeln.sichtbar(" ".join(p[f] or "" for f in TEXTE))
    for key, (name, muster) in SPERREN.items():
        if key not in d["sperre"] and re.search(muster, text, re.IGNORECASE):
            fehler.append(f"Gegenanzeigen: Der Text nennt {name}, die Sperre dafür fehlt")
    if d["schritt_sekunden"] and len(d["schritt_sekunden"]) != len(p["schritte"]):
        fehler.append("Gegenanzeigen: Sekunden für jeden Schritt oder für keinen")
    if d["alternative"] == p["id"]:
        fehler.append("Gegenanzeigen: Die Alternative muss ein anderes Protokoll sein")
    return fehler


class Sperren:
    """Prüfungen der Gegenanzeigen neben dem Bestand. Jede gilt für genau einen Inhalt des Protokolls."""

    def __init__(self, bestand):
        self.bestand, self.pruefungen = bestand, {}
        for pfad in sorted((bestand.quelle / ORDNER).glob("*/*.json")):
            self.pruefungen.setdefault(pfad.parent.name, []).append((pfad.stem, lade(pfad)))

    def pruefe(self):
        """Nur der Aufbau der Dateien. Ob eine Prüfung noch zählt, entscheidet fuer(), damit ein Rückzug immer hinausgeht."""
        fehler = []
        for pid, liste in self.pruefungen.items():
            for nr, d in liste:
                wo = f"{ORDNER}/{pid}/{nr}.json"
                gefunden = schema_fehler(SCHEMA_PRUEFUNG, d, wo)
                if not gefunden and d["protokoll"] != pid:
                    gefunden = [f"{wo}: protokoll muss heißen wie der Ordner"]
                fehler += gefunden
        return fehler

    def fuer(self, p):
        """Gibt (Prüfung, None) zurück oder (None, Grund)."""
        liste = [d for _, d in self.pruefungen.get(p["id"], [])]
        if not liste:
            return None, NIE
        d = next((d for d in reversed(liste) if d["inhalt"] == summe(p)), None)
        if d is None:
            return None, GEAENDERT
        fehler = pruefung_fehler(self.bestand.katalog, p, d)
        return (None, "; ".join(fehler)) if fehler else (d, None)

    def version(self):
        gross, mittel, klein = self.bestand.version().split(".")
        return f"{gross}.{mittel}.{int(klein) + sum(map(len, self.pruefungen.values()))}"

    def datei(self, auswahl):
        belege, ungeprueft = [], []
        for p in map(hebe_an, auswahl):
            if p["status"] == "zurueckgezogen":
                continue
            d, grund = self.fuer(p)
            if d is None:
                ungeprueft.append({"protokoll": p["id"], "grund": grund})
                continue
            belege.append({"protokoll": p["id"], "klasse": KLASSE[p["evidenz"]["herkunft"]], "note": p["evidenz"]["note"],
                           "ocebm": p["evidenz"]["stufe_cebm"], "aussagen": [],
                           **{k: d[k] for k in ("indirekt", "art", "familie", "sperre", "alternative", "schritt_sekunden",
                                                "begruendung", "geprueft_von", "geprueft_am")}})
        sperre = {b["protokoll"]: set(b["sperre"]) for b in belege}
        for b in belege:  # Eine Alternative hilft nur, wenn sie selbst einen Beleg hat und keine dieser Sperren teilt.
            if b["alternative"] not in sperre or sperre[b["alternative"]] & set(b["sperre"]):
                b["alternative"] = None
        # Aussagen und Quellen stehen einmal, in protokolle.v1_1.json.
        return {"schema": SCHEMA_BELEGE, "version": self.version(), "belege": belege, "quellen": [], "ungeprueft": ungeprueft}
