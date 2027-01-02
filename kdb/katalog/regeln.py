"""Inhaltliche Regeln für Protokolle. Reine Funktionen: kein Netz, kein Schreiben."""
import calendar
import datetime
import re
import unicodedata
from urllib.parse import urlsplit

BODY_HINWEIS = "Kein Ersatz für ärztlichen Rat"
BERATUNGSSATZ = "Ersetzt keine Beratung durch eine Fachperson."
ERNAEHRUNG_DOMAIN = "NUTRITION_METABOLISM"

_ZUSAMMENFASSEN, _VOLLTEXT = {"zusammenfassen"}, {"zusammenfassen", "volltext"}
# NC und ND stehen vorsichtshalber ohne Volltext da: Die Apps sollen Geld verdienen und kürzen Texte.
LIZENZ_ERLAUBT = {
    "cc0": _VOLLTEXT, "gemeinfrei": _VOLLTEXT, "cc-by": _VOLLTEXT, "cc-by-sa": _VOLLTEXT,
    "cc-by-nc": _ZUSAMMENFASSEN, "cc-by-nc-sa": _ZUSAMMENFASSEN,
    "cc-by-nd": _ZUSAMMENFASSEN, "cc-by-nc-nd": _ZUSAMMENFASSEN,
    "alle-rechte-vorbehalten": _ZUSAMMENFASSEN, "unbekannt": set(),
}
_DOI = re.compile(r"10\.\d{4,9}/\S+")
_PMID = re.compile(r"[1-9]\d{0,7}")
_CLAIM = re.compile(r"\d{1,5}|EFSA-Q-\d{4}-\d{3,5}")
_KI_SICHER = {"gpt", "chatgpt", "codex", "copilot", "llm", "ki", "bot"}
# Claude, Cursor und Ai können auch Menschen heißen, wenn ein Nachname folgt.
_KI_ALLEIN = _KI_SICHER | {"claude", "code", "opus", "sonnet", "haiku", "fable", "cursor", "gemini", "ai", "agent", "assistent"}
_ABKUERZUNG = re.compile(r"\b(?:\w|al|vs|ca|bzw|usw|Dr|Prof|Nr|Abs|Abb|Tab|Fig|No|approx)\.")
_SATZENDE = re.compile(r"[.!?…]+[\"'”“»)\]]*(?=\s|$)")


def sichtbar(text):
    """Einheitliche Schreibweise ohne unsichtbare Zeichen. Der Mac zerlegt zum Beispiel das ü in zwei Zeichen."""
    return "".join(z for z in unicodedata.normalize("NFKC", text or "") if unicodedata.category(z) != "Cf")


def leer(wert):
    return not sichtbar(wert).strip()


def ist_ki_name(name):
    worte = set(re.findall(r"[^\W\d_]+", sichtbar(name).casefold()))
    return bool(worte & _KI_SICHER) or bool(worte) and worte <= _KI_ALLEIN


def kennung_gueltig(art, wert):
    if art == "doi":
        return bool(_DOI.fullmatch(wert))
    if art == "pmid":
        return bool(_PMID.fullmatch(wert))
    try:
        url = urlsplit(wert)
        return url.scheme in ("http", "https") and "." in (url.hostname or "") and not re.search(r"\s", wert)
    except ValueError:
        return False


def ohne_abkuerzungspunkte(text):
    return _ABKUERZUNG.sub(lambda treffer: treffer.group()[:-1], text)


def anzahl_saetze(text):
    text = ohne_abkuerzungspunkte(text.strip())
    enden = list(_SATZENDE.finditer(text))
    rest = text[enden[-1].end():] if enden else text
    return len(enden) + bool(rest.strip())


def domain_von(katalog, p):
    return next((m["domain"] for m in katalog["module"] if m["key"] == p["modul"]), None)


def ist_heikel(katalog, p):
    """Ohne Modul ist die Domain offen. Dann reicht eine heikle Domain in der Area."""
    domain = domain_von(katalog, p)
    if domain:
        treffer = [d for d in katalog["domains"] if d["key"] == domain]
    else:
        treffer = [d for d in katalog["domains"] if d["area"] == p["area"]]
    return not treffer or any(d.get("heikel", True) for d in treffer)


def quellen_fehler(q):
    fehler = []
    art, wert = q["kennung"]["art"], q["kennung"]["wert"]
    if not kennung_gueltig(art, wert):
        fehler.append(f"Quelle {q['id']}: Kennung {wert!r} hat nicht das Format {art}")
    if q["nutzung"] not in LIZENZ_ERLAUBT[q["lizenz"]]:
        fehler.append(f"Quelle {q['id']}: Lizenz {q['lizenz']} erlaubt die Nutzung {q['nutzung']} nicht")
    return fehler


def _evidenz_fehler(p):
    evidenz, fehler = p["evidenz"], []
    if p["evidenzklasse"] != evidenz["herkunft"]:
        fehler.append("evidenzklasse muss gleich evidenz.herkunft sein")
    for feld in ("stufe_cebm", "note"):
        if evidenz["herkunft"] != "forschung" and evidenz[feld] is not None:
            fehler.append(f"{feld} ist nur bei Herkunft forschung erlaubt")
        elif evidenz["herkunft"] == "forschung" and evidenz[feld] is None and p["status"] == "geprueft":
            fehler.append(f"Status geprueft braucht {feld} bei Herkunft forschung")
    return fehler


def claim_fehler(a, pflicht=False):
    claim = a.get("claim_kennung")
    if claim is not None and not _CLAIM.fullmatch(claim):
        return [f"Claim-Kennung {claim!r} hat ein falsches Format"]
    if claim is None and (pflicht or a.get("ernaehrung")):
        return ["Ernährungsaussage braucht eine Claim-Kennung aus dem EU-Register"]
    return []


def aussagen_fehler(p, ernaehrung_pflicht):
    fehler, bekannt = [], [q["id"] for q in p["quellen"]]
    for qid in sorted({q for q in bekannt if bekannt.count(q) > 1}):
        fehler.append(f"Quelle {qid} ist doppelt")
    for nr, a in enumerate(p["aussagen"], 1):
        if a["quelle_id"] not in bekannt:
            fehler.append(f"Aussage {nr}: keine gültige Quelle")
        if leer(a["fundstelle"]):
            fehler.append(f"Aussage {nr}: Fundstelle fehlt")
        elif anzahl_saetze(a["fundstelle"]) > 2:
            fehler.append(f"Aussage {nr}: Fundstelle hat mehr als zwei Sätze")
        fehler += [f"Aussage {nr}: {text}" for text in claim_fehler(a, ernaehrung_pflicht)]
    return fehler


def stufe_belegt(stufe):
    return not leer(stufe["quelle_id"]) and not leer(stufe["fundstelle"])


def mittel_fehler(liste):
    """Jede Sache einmal, und ein Ersatz nur, wo etwas wirklich nötig ist."""
    ids = [m["id"] for m in liste]
    return ([f"Mittel {i} ist doppelt" for i in sorted({i for i in ids if ids.count(i) > 1})]
            + [f"Mittel {m['id']}: ersatz gibt es nur bei pflicht" for m in liste if m["ersatz"] and not m["pflicht"]])


def stufen_fehler(p):
    """Leichtere Stufen (KDB-C22): Teil desselben Ablaufs, Pflichtschritte fallen nie weg. Ohne Beleg bleibt eine Stufe offen."""
    stufen, fehler, bekannt = p.get("leichtere_stufen", []), [], {q["id"] for q in p["quellen"]}
    pflicht = {nr for s in stufen for nr in s["pflicht"]}
    if [s["stufe"] for s in stufen] not in ([], ["leichter"], ["kleinste"], ["leichter", "kleinste"]):
        fehler.append("leichtere_stufen: jede Stufe nur einmal, erst leichter, dann kleinste")
    schritte, dauer = list(range(1, len(p["schritte"]) + 1)), p["dauer_min"]
    for s in stufen:
        wo = f"Stufe {s['stufe']}"
        if s["schritte"] != sorted(s["schritte"]) or not set(s["schritte"]) <= set(schritte):
            fehler.append(f"{wo}: Schritte müssen aus der größeren Stufe kommen und in derselben Reihenfolge stehen")
        if fehlend := sorted(pflicht - set(s["schritte"])):
            fehler.append(f"{wo}: Pflichtschritt fehlt: {', '.join(map(str, fehlend))}")
        if s["dauer_min"] >= dauer:
            fehler.append(f"{wo}: muss kürzer sein als {dauer} Minuten")
        if s["quelle_id"] is not None and s["quelle_id"] not in bekannt:
            fehler.append(f"{wo}: keine gültige Quelle")
        if anzahl_saetze(s["fundstelle"] or "") > 2:
            fehler.append(f"{wo}: Fundstelle hat mehr als zwei Sätze")
        schritte, dauer = s["schritte"], s["dauer_min"]
    return fehler


# Schnelles Atmen mit Luftanhalten, etwa Wim Hof, darf keine App von sich aus vorschlagen (Doc 105, Abschnitt 5).
# Ein Wortmuster bleibt lückenhaft. Deshalb fragt die Werkstatt bei jeder Freigabe zusätzlich danach.
_HALT = r"\bh[aä]lt(?:e|en|st|et)?\b"
_OFT = r"\b(?:[2-9]\d|1\d\d|zwanzig|drei(?:ß|ss)ig|vierzig|fünfzig|hundert)[\s-]*(?:mal|x)\b"
_ATEM_RISKANT = re.compile("|".join([
    r"wim[\s-]*hof", r"hyperventil", r"\btummo", r"kapalabhati", r"bhastrika", r"feueratem", r"holotrop", r"kumbhaka", r"box[\s-]*(?:atm|breath)", r"\b4[\s-]+7[\s-]+8\b",
    r"(?:luft|atem)\s*an(?:zu)?(?:ge)?h[aä]lt", r"atempause", r"apnoe",
    _HALT + r"[^.!?]{0,30}\b(?<!frische )(?:luft|atem)\b", r"\b(?<!frische )(?:luft|atem)\b[^.!?]{0,30}" + _HALT,  # Halte danach die Luft an. Den Atem kurz halten.
    _HALT + r"[^.!?]{0,100}\b(?:(?:die|deine) luft|(?:den|deinen) atem an)\b",  # Halt nach dem Ausatmen 60 Sekunden lang still die Luft an.
    r"(?:\b(?:ein|aus)?atme?n?\b|\b(?:ein|aus)(?=\s*(?:[.,!?]|und\b|dann\b)))[^.!?]{0,40}[.!?]?\s*(?:(?:und|dann|danach|jetzt)\s+)*" + _HALT + r"(?!\s+(?:die|den|das|deine?n?|beide)\b)[^.!?]{0,20}\b(?:sekunden?|takte?|atemz\w+|\d+)\b",  # Atme ein und halte vier Sekunden.
    r"atm\w*\b[^.!?]{0,15}\b(?:sekunden?|takte?|\d+) " + _HALT, r"\bohne zu atmen\b",  # Einatmen, vier Takte halten.
    r"\b(?:ohne|keine) luft\b", r"\bpausen?\b[^.!?]{0,20}\b(?:nach|zwischen|vor)\b[^.!?]{0,15}(?:ein|aus)atm", r"\bnicht (?:mehr )?(?:ein|aus)?atmen\b",
    r"(?:schnell|zügig|hastig)\w*(?: und (?:tief|kräftig)\w*)? (?:(?!und\b)\w+ )?(?:ein|aus)?ate?m", r"\batm\w*(?: (?!und\b)\w+){0,2}(?: (?:tief|kräftig)\w* und)? (?:schnell|zügig|hastig)", r"\b(?:[2-9]\d|zwanzig|drei(?:ß|ss)ig|vierzig|fünfzig)(?: \w+)? (?:tiefe|kräftige)\w* atemz",
    r"\batm\w*\b[^.!?]{0,30}" + _OFT, _OFT + r"[^.!?]{0,40}(?:ein|aus)?atm",  # Atme 30 mal tief und kräftig.
]), re.IGNORECASE)
# Wer ausdrücklich weiteratmen soll, hält die Luft nicht an.
_ATEM_ERLAUBT = re.compile(r"ohne (?:dabei )?(?:die luft|den atem) anzuhalten|(?:die luft|den atem) (?:dabei )?nicht an(?:halten)?\b", re.IGNORECASE)


def riskantes_atmen(p):
    text = sichtbar(". ".join([p["titel"], *p["schritte"], *(p.get("vorbereitung") or {}).get("schritte", [])]))
    return bool(_ATEM_RISKANT.search(_ATEM_ERLAUBT.sub(" ", text)))


def einsatz_fehler(p):
    """Wann ein Protokoll als Alternative zu einem Reiz passt (P18). Entwürfe dürfen unvollständig sein, dann schlägt sie niemand vor."""
    e, fehler = p.get("einsatz"), []
    if riskantes_atmen(p) and not (e and e["nur_im_weg"]):
        fehler.append("einsatz: Schnelles Atmen und Luftanhalten brauchen nur_im_weg")
    if e is None:
        return fehler
    if "aktivierend" in e["wirkung"] and e["bereitschaft_min"] < 3:
        fehler.append("einsatz: Aktivierendes braucht mindestens Energie 3")
    if e["nur_im_weg"] and e.get("stichworte"):
        fehler.append("einsatz: nur_im_weg und stichworte schließen sich aus")
    if b := e["betreuung"]:
        if b["quelle_id"] not in {q["id"] for q in p["quellen"]}:
            fehler.append("einsatz: Betreuungshinweis ohne gültige Quelle")
        if anzahl_saetze(b["fundstelle"]) > 2:
            fehler.append("einsatz: Fundstelle hat mehr als zwei Sätze")
    if p["status"] == "geprueft":
        fehler += [f"einsatz: Status geprueft braucht {f}" for f in ("beduerfnis", "wirkung", "betreuung") if not e[f]]
    return fehler


def vorbereitung_fehler(p):
    """Was vorher zu tun ist (P27). Wer Tage Vorlauf braucht, ist im Moment nicht nutzbar."""
    v = p.get("vorbereitung")
    if v is None:
        return []
    fehler = [] if (v["vorlauf"] == "tage_vorher") == (v["tage"] is not None) else ["vorbereitung: tage gibt es genau bei tage_vorher"]
    if v["vorlauf"] != "gleicher_tag" and (p.get("einsatz") or {}).get("akut_tauglich"):
        fehler.append("vorbereitung: Was Vorlauf braucht, ist nicht akut_tauglich")
    return fehler


def angaben_fehler(katalog, p):
    """Freiwillige Angaben (Etappe 2 aus PB-KDB-20270101-03). Geprüft wird nur, was dasteht."""
    a = p.get("angaben")
    if a is None:
        return []
    fehler, bekannt = [], {q["id"] for q in p["quellen"]}
    abstaende = a.get("zeitpunkt", {}).get("abstand", [])
    for x in abstaende:
        if (x["quelle_id"] is None) != (x["fundstelle"] is None):
            fehler.append("angaben: Abstand braucht Quelle und Fundstelle zusammen oder keine von beiden")
    for x in abstaende + a.get("gruppen", []):
        if x["quelle_id"] is not None and x["quelle_id"] not in bekannt:
            fehler.append(f"angaben: Quelle {x['quelle_id']} steht nicht im Protokoll")
        if anzahl_saetze(x["fundstelle"] or "") > 2:
            fehler.append("angaben: Fundstelle hat mehr als zwei Sätze")
    gruppen = [g["gruppe"] for g in a.get("gruppen", [])]
    fehler += [f"angaben: Gruppe {g} ist doppelt" for g in sorted({g for g in gruppen if gruppen.count(g) > 1})]
    subdomains = {s["key"]: s["area"] for s in katalog.get("subdomains", [])}
    fehler += [f"angaben: unbekannte Subdomain {s}" for s in a.get("subdomains", []) + a.get("berufe", []) if s not in subdomains]
    fehler += [f"angaben: Subdomain {s} gehört nicht zur Area {p['area']}" for s in a.get("subdomains", []) if subdomains.get(s, p["area"]) != p["area"]]
    module = {m["key"] for m in katalog["module"]}
    for z in a.get("zusammenhang", []):
        art, ziel = z["auf"].split(":")
        if art == "modul" and ziel not in module:
            fehler.append(f"angaben: unbekanntes Modul {ziel}")
        if ziel == p["id"]:
            fehler.append("angaben: Ein Eintrag hängt nicht mit sich selbst zusammen")
    if a.get("punkte") and not p["heilkunde_bezug"]:
        fehler.append("angaben: Akupressurpunkte brauchen heilkunde_bezug")
    fehler += [f"angaben: Punkt {x['kennung']}: Schritt {x['schritt']} gibt es nicht" for x in a.get("punkte", []) if x["schritt"] > len(p["schritte"])]
    if p["status"] == "geprueft" and a.get("strittig"):
        fehler.append("angaben: Strittig. Erst die offene Frage klären, dann freigeben")
    return fehler


def pruefen_bis(p):
    """Wann ein freigegebener Eintrag neu zu lesen ist (KDB-NEU-03), oder None."""
    monate = (p.get("angaben") or {}).get("pruefen_nach_monaten")
    if p["status"] != "geprueft" or not monate or leer(p["geprueft_am"]):
        return None
    tag = datetime.date.fromisoformat(p["geprueft_am"])
    jahr, monat = divmod(tag.year * 12 + tag.month - 1 + monate, 12)
    return tag.replace(year=jahr, month=monat + 1, day=min(tag.day, calendar.monthrange(jahr, monat + 1)[1])).isoformat()


def nur_belegte_stufen(p):
    """Für den Export: Stufen ohne Quelle und Fundstelle bleiben in der Werkstatt."""
    if "leichtere_stufen" not in p:
        return p
    belegt = [s for s in p["leichtere_stufen"] if stufe_belegt(s)]
    rest = {k: w for k, w in p.items() if k != "leichtere_stufen"}
    return {**rest, "leichtere_stufen": belegt} if belegt else rest


def fachfreigabe_fehler(p):
    """Heikles braucht zwei verschiedene Menschen, die Fachperson zuerst."""
    fehler = []
    for feld in ("fachfreigabe_von", "fachfreigabe_am"):
        if leer(p[feld]):
            fehler.append(f"heikler Bereich: Status geprueft braucht {feld}")
    if not leer(p["fachfreigabe_von"]) and not leer(p["geprueft_von"]) \
            and sichtbar(p["fachfreigabe_von"]).strip().casefold() == sichtbar(p["geprueft_von"]).strip().casefold():
        fehler.append("heikler Bereich: Fachfreigabe und Freigabe brauchen zwei verschiedene Personen")
    if not leer(p["fachfreigabe_am"]) and not leer(p["geprueft_am"]) and p["geprueft_am"] < p["fachfreigabe_am"]:
        fehler.append("heikler Bereich: Die Freigabe darf nicht vor der Fachfreigabe liegen")
    return fehler


def _freigabe_fehler(p, heikel):
    """Was nur für den Status geprueft gilt."""
    fehler = []
    if not p["quellen"]:
        fehler.append("Status geprueft braucht mindestens eine Quelle")
    if not p["aussagen"]:
        fehler.append("Status geprueft braucht mindestens eine Aussage mit Fundstelle")
    if p["freigabe_art"] is None:
        fehler.append("Status geprueft braucht freigabe_art")
    if (p["freigabe_art"] == "stichprobe") != (p["stichprobe"] is not None):
        fehler.append("freigabe_art stichprobe und das Feld stichprobe gehören zusammen")
    if heikel or p["heilkunde_bezug"]:
        fehler += fachfreigabe_fehler(p)
        if p["freigabe_art"] == "stichprobe":
            fehler.append("heikler Bereich: keine Sammelfreigabe")
    return fehler


def protokoll_fehler(katalog, p, v1_1):
    """Alle Regeln für ein Protokoll, das schon zum Schema und zum Katalog passt."""
    fehler, heikel = [], ist_heikel(katalog, p)
    geprueft, zurueckgezogen = p["status"] == "geprueft", p["status"] == "zurueckgezogen"
    if geprueft:
        for feld in ("geprueft_von", "geprueft_am", "quelle"):
            if feld == "quelle" and v1_1 and not p["quellen"]:
                continue  # Die leere Quellenliste wird unten gemeldet, einmal reicht.
            if leer(p[feld]):
                fehler.append(f"Status geprueft braucht {feld}")
    for feld in ("geprueft_von", "fachfreigabe_von", "zurueckgezogen_von"):
        if ist_ki_name(p.get(feld)):
            fehler.append(f"{feld}: Nur ein Mensch gibt frei, nicht {p[feld]!r}")

    # Ein Rückzug muss immer gehen, auch wenn eine Regel erst nach der Freigabe dazukam.
    if not (v1_1 and zurueckgezogen):
        hinweis = p["hinweis"] or ""
        if p["area"] == "BODY" and BODY_HINWEIS not in hinweis:
            fehler.append(f"Area BODY braucht im hinweis: {BODY_HINWEIS}")
        if (heikel or (v1_1 and p["heilkunde_bezug"])) and BERATUNGSSATZ not in hinweis:
            fehler.append(f"heikler Bereich braucht im hinweis: {BERATUNGSSATZ}")
        if v1_1 and p["area"] == "BODY" and leer(p["gegenanzeige"]):
            fehler.append("Area BODY braucht eine gegenanzeige")
    if not v1_1:
        if geprueft and heikel:
            fehler.append("heikler Bereich: Schema v1 kennt keine Fachfreigabe, bitte v1.1 nutzen")
        return fehler

    if zurueckgezogen:
        for feld in ("zurueckgezogen_von", "zurueckgezogen_am"):
            if leer(p[feld]):
                fehler.append(f"Status zurueckgezogen braucht {feld}")
        return fehler
    fehler += _evidenz_fehler(p)
    for q in p["quellen"]:
        fehler += quellen_fehler(q)
    fehler += aussagen_fehler(p, domain_von(katalog, p) == ERNAEHRUNG_DOMAIN)
    fehler += stufen_fehler(p) + mittel_fehler(p.get("mittel", [])) + einsatz_fehler(p) + vorbereitung_fehler(p) + angaben_fehler(katalog, p)
    if geprueft:
        fehler += _freigabe_fehler(p, heikel)
    return fehler
