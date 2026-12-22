"""Gegenanzeigen als Sperren, die eine App auswerten kann. Kein Netz, kein Schreiben.

Grundsatz: Nicht geprüft ist nicht dasselbe wie keine Gegenanzeige. Nur ein Eintrag mit gültiger Prüfung
bekommt einen Beleg. Alle anderen fehlen in `belege` und stehen mit Grund in `ungeprueft`.
Dasselbe gilt, solange ein Teil der Gegenanzeige keinen Schlüssel hat, nach dem die App fragen kann.
"""
import re

import regeln
from bestand import BASIS, hebe_an, inhalt, lade, pruefsumme, schema_fehler

SCHEMA_PRUEFUNG, SCHEMA_BELEGE = "sperren.v1", "belege.v1"
ORDNER = "sperren"
# Genau die Sperren, nach denen SOV fragt. Dazu die Wörter, die im Text des Protokolls dafür stehen.
SPERREN = {
    "knie": ("Knie", r"knie"),
    "handgelenk": ("Handgelenk", r"handgelenk"),
    "schulter": ("Schulter", r"schulter"),
    "huefte": ("Hüfte", r"hüft|hueft"),
    "laufen": ("Laufen", r"(?<![^\W\d_])(?:laufen|joggen|rennen)(?![^\W\d_])"),  # Wie SOV: Nur ein Buchstabe setzt das Wort fort, „Laufen¹“ zählt.
    "ueberkopf": ("Kopf nach unten", r"(?:ü|ue)ber[\s\-‐–—−]*kopf|kopf(?:ü|ue)ber|kopf nach unten|(?:kopf|hand)st(?:a|ä|ae)nd|umkehrhaltung"),
}
# Kopie von shared/gesundheitsfragen.json aus SOV-kern, Byte für Byte. Geändert wird sie nur dort.
TABELLE = lade(BASIS / "gesundheitsfragen.json")
FRAGEN = {f["key"]: f for f in TABELLE["fragen"]}
SCHLUESSEL = {**{k: {"name": n, "frage": None} for k, (n, _) in SPERREN.items()},
              **{k: {"name": f["label"], "frage": f["frage"]} for k, f in FRAGEN.items()}}
# SOV sucht seit 2026-12-22 enger, zum Beispiel nicht mehr nach „Herzschwäche“. Die Werkstatt sucht weiter breit, sonst fiele eine solche
# Warnung im Hinweis still weg und der Eintrag ginge ohne Frage auf.
BREITER = {"herz": ("herz",), "operation": ("operation", "vorgeschichte"), "akut": ("akut",)}
# Zweites Netz von SOV: breite Wörter, die nur sperren. Wortgrenzen zählen wie in JavaScript, ein Umlaut gilt dort nicht als Buchstabe.
NETZ = [re.compile(w, re.IGNORECASE | re.ASCII) for w in TABELLE["netz"]]
# SPERR_MUSTER aus SOV (lib/kdb.ts). Beim Kopf nach unten kennt SOV weniger Schreibweisen, zum Beispiel nicht „Handstände“.
SOV_ORTE = {**{k: m for k, (_, m) in SPERREN.items()},
            "ueberkopf": r"(?:ü|ue)ber\s*kopf|kopf(?:ü|ue)ber|kopf nach unten|kopfstand|handstand|umkehrhaltung"}
KLASSE = {"forschung": "FORSCHUNG", "tradition": "TRADITION", "erfahrung": "COACH"}
TEXTE = ("gegenanzeige", "hinweis", "voraussetzung")  # Eine Warnung kann in jedem dieser Felder stehen.
HEILKUNDE = "Der Eintrag berührt Heilkunde. SOV zeigt ihn erst nach einer Rechtsprüfung"
NIE, GEAENDERT = "Gegenanzeigen noch nicht geprüft", "seit der Prüfung der Gegenanzeigen geändert"
UNBEKANNT = "Gegenanzeige ohne passenden Schlüssel: "


def summe(p):
    return pruefsumme(inhalt(hebe_an(p)))


def vorschlag(text):
    """Schlüssel, deren Wörter im Text stehen. Nur ein Vorschlag, gesetzt werden sie von der prüfenden Person."""
    text = regeln.sichtbar(text)
    return [k for k, (_, muster) in SPERREN.items() if re.search(muster, text, re.IGNORECASE)] \
        + [k for k, f in FRAGEN.items() if any(m in text.lower() for m in f["muster"]) or _breiter(text.lower(), BREITER.get(k, ()))]


def _stellen(text, woerter):
    return [(i, i + len(w)) for w in woerter for i in range(len(text)) if text.startswith(w, i)]


def _ausnahmen(text):
    """Wie in SOV nur am Wortanfang, denn auch „Risikooperation“ enthält „kooperation“."""
    return [(a, b) for a, b in _stellen(text, TABELLE["netz_ausnahmen"]) if not text[:a][-1:].isalpha()]


def _breiter(text, woerter):
    """Trifft ein breites Wort außerhalb der Ausnahmen? „Kooperation“ nennt keine Operation, „Kooperation nach Operation“ schon."""
    frei = _ausnahmen(text)
    return any(not any(a < ende and start < b for a, b in frei) for start, ende in _stellen(text, woerter))


def ist_warnung(satz):
    """Warnwörter wie Krise oder Sucht und das zweite Netz haben keine Frage und damit nicht immer einen Vorschlag."""
    return bool(vorschlag(satz) or _warnwoerter(satz) or netz_offen(satz, ()))


def _warnwoerter(text):
    return [w for w in TABELLE["warnwoerter"] if w in regeln.sichtbar(text).lower()]


def netz_offen(text, schluessel):
    """Treffer des zweiten Netzes, die kein Muster einer Frage mit gesetztem Schlüssel an derselben Stelle abdeckt. Wie netzOffen in SOV."""
    text = regeln.sichtbar(text).lower()
    # Ausnahmen wie Kooperation zählen in SOV immer als abgedeckt.
    deckt = _stellen(text, [m for k in schluessel if k in FRAGEN for m in FRAGEN[k]["muster"]]) + _ausnahmen(text)
    treffer = [t for w in NETZ for t in w.finditer(text) if not any(a < t.end() and t.start() < b for a, b in deckt)]
    return list(dict.fromkeys(t.group() for t in treffer))


def sov_sperrt(teil, schluessel=tuple(SCHLUESSEL)):
    """Warum SOV diesen Teil trotz gesetzter Schlüssel zuhält, sonst None. Ohne Angabe gelten alle Schlüssel als gesetzt."""
    text = teil["text"]
    if warnung := _warnwoerter(text):
        return f"„{text}“: SOV sperrt das Wort {', '.join(warnung)} immer"
    klein = regeln.sichtbar(text).lower()
    bekannt = any(re.search(muster, klein) for muster in SOV_ORTE.values()) or klein in TABELLE["anweisungen"] \
        or any(m in klein for f in FRAGEN.values() for m in f["muster"])
    if teil["feld"] == "gegenanzeige" and not bekannt:
        return f"„{text}“: SOV hat dafür keine eigene Frage"
    if netz := netz_offen(text, schluessel):
        return f"„{text}“: Das Wort {', '.join(netz)} ist für SOV zu allgemein, bitte die Beschwerde genauer nennen"
    return None


def sov_gruende(p, d):
    """Was SOV weiter zuhält. Ohne Prüfung nur, was keine Prüfung ändern kann. Teile ohne Schlüssel nennt schon offene_punkte."""
    gruende = [HEILKUNDE] if p["heilkunde_bezug"] else []
    if not d:
        return gruende
    liste = zuordnung(p, d)
    gesetzt = {k for g in liste for k in g["schluessel"]}
    gruende += [grund for g in liste if g["schluessel"] and (grund := sov_sperrt(g, gesetzt))]
    # SOV liest die drei Felder am Stück. Ein Wortpaar kann deshalb erst über die Feldgrenze hinweg entstehen.
    ganz = " ".join(regeln.sichtbar(p[f]) for f in TEXTE).lower()
    einzeln = {k for g in liste for k in vorschlag(g["text"])}
    return gruende + [f"Die Felder nennen zusammen {f['label']}, der Schlüssel dafür fehlt" for k, f in FRAGEN.items()
                      if k not in gesetzt | einzeln and any(m in ganz for m in f["muster"])]


def teile(p):
    """Zerlegt die Warnungen wie der Leser in SOV. Aus hinweis und voraussetzung zählt jeder Satz, der nach einer Warnung klingt, ganz."""
    gefunden = []
    for feld in TEXTE:
        text = regeln.sichtbar(p[feld])
        if feld != "gegenanzeige":
            saetze = re.split(r"[.!?\n]", regeln.ohne_abkuerzungspunkte(text))
            text = ". ".join(satz for satz in saetze if ist_warnung(satz))
        gefunden += [{"feld": feld, "text": t.strip()} for t in re.split(r"[.;,:]| oder | und ", text, flags=re.IGNORECASE) if t.strip()]
    return gefunden


def zuordnung(p, d=None):
    """Jeder Teil mit seinen Schlüsseln. Ohne Prüfung oder ohne Häkchen bleibt die Liste leer, der Teil ist dann unbekannt."""
    return (d or {}).get("gegenanzeigen") or [{**t, "schluessel": []} for t in teile(p)]


def _fragen(liste):
    return sorted({k for g in liste for k in g["schluessel"] if k in FRAGEN})


def fragen_summe(liste):
    """Bindet die Prüfung an den Wortlaut der benutzten Fragen. Fragt SOV später anders, zählt sie nicht mehr."""
    return pruefsumme({k: FRAGEN[k]["frage"] for k in _fragen(liste)})


def offene_punkte(p, d):
    """Warum ein geprüfter Eintrag trotzdem gesperrt bleibt. SOV fragt nach jedem gesetzten Schlüssel, egal in welchem Feld die Warnung steht."""
    unbekannt = [g["text"] for g in zuordnung(p, d) if not g["schluessel"]]
    return [UNBEKANNT + ", ".join(unbekannt)] if unbekannt else []


def _zuordnung_fehler(p, d):
    liste, fehler = zuordnung(p, d), []
    if [{"feld": g["feld"], "text": g["text"]} for g in liste] != teile(p):
        return ["Gegenanzeigen: Die Zuordnung passt nicht zum Text, bitte neu prüfen"]
    for g in liste:
        fehler += [f"Gegenanzeigen: Unbekannter Schlüssel {k}" for k in g["schluessel"] if k not in SCHLUESSEL]
        # Wer einen Teil zuordnet, muss ihn ganz zuordnen. Sonst öffnet die Antwort auf eine Frage auch den Rest.
        fehlt = [SCHLUESSEL[k]["name"] for k in vorschlag(g["text"]) if k not in g["schluessel"]] if g["schluessel"] else []
        fehler += [f"Gegenanzeigen: „{g['text']}“ nennt auch {name}" for name in fehlt]
        fehler += [f"Gegenanzeigen: „{g['text']}“ braucht die Sperre {SPERREN[k][0]}" for k in g["schluessel"]
                   if k in SPERREN and k not in d["sperre"]]
    if not fehler and _fragen(liste) and d.get("fragen_summe") != fragen_summe(liste):
        fehler.append("Gegenanzeigen: Die Gesundheitsfragen haben sich geändert, bitte neu prüfen")
    return fehler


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
    fehler += _zuordnung_fehler(p, d)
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
            gegenanzeigen, offen = zuordnung(p, d), offene_punkte(p, d)
            if d is None or offen:
                ungeprueft.append({"protokoll": p["id"], "grund": grund or "; ".join(offen), "gegenanzeigen": gegenanzeigen})
                continue
            belege.append({"protokoll": p["id"], "klasse": KLASSE[p["evidenz"]["herkunft"]], "note": p["evidenz"]["note"],
                           "ocebm": p["evidenz"]["stufe_cebm"], "aussagen": [], "gegenanzeigen": gegenanzeigen,
                           **{k: d[k] for k in ("indirekt", "art", "familie", "sperre", "alternative", "schritt_sekunden",
                                                "begruendung", "geprueft_von", "geprueft_am")}})
        sperre = {b["protokoll"]: set(b["sperre"]) for b in belege}
        for b in belege:  # Eine Alternative hilft nur, wenn sie selbst einen Beleg hat und keine dieser Sperren teilt.
            if b["alternative"] not in sperre or sperre[b["alternative"]] & set(b["sperre"]):
                b["alternative"] = None
        # Aussagen und Quellen stehen einmal, in protokolle.v1_1.json.
        return {"schema": SCHEMA_BELEGE, "version": self.version(), "fragen_version": TABELLE["version"], "belege": belege,
                "quellen": [], "ungeprueft": ungeprueft}
