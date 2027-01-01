"""Wege für Notion: jeder Tag einzeln, je Weg neun Antworten. Nur lesen, Richtung KDB nach Notion (KDB-C29, H1 bis H5).

Dieselbe Rechnung wie kdb/leser/anliegen.ts, der Test vergleicht beide Tag für Tag.
"""
import anliegen as anl
from sperren import SPERREN

SCHEMA_WEGE = "wege.v1"
ART = {"muss": "braucht", "hilft": "hilft", "stoert": "stoert"}
RANG = ("braucht", "stoert", "hilft")
# Wochentag ab Montag: 1 ist Montag. Ein Weg beginnt hier immer an einem Montag.
VERTEILT = {1: [2], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6], 7: [1, 2, 3, 4, 5, 6, 7]}
# Was ruhen soll, lesbar für Menschen. Die Kennungen prüfen die Apps, in Notion liest sie niemand.
SCHONEN = {"knie": "Übungen, die das Knie belasten, ruhen in dieser Zeit.",
           "handgelenk": "Übungen, bei denen du dich auf die Hände stützt, ruhen in dieser Zeit.",
           "schulter": "Übungen, die die Schulter belasten, ruhen in dieser Zeit.",
           "huefte": "Übungen, die die Hüfte belasten, ruhen in dieser Zeit.",
           "laufen": "Laufen ruht in dieser Zeit.",
           "ueberkopf": "Übungen mit dem Kopf nach unten, zum Beispiel Kopfstand oder Handstand, ruhen in dieser Zeit."}
UHRZEIT = {"morgens": "08:00", "mittags": "12:30", "abends": "20:00", "egal": "10:00"}


def _minuten(zeit):
    return int(zeit[:2]) * 60 + int(zeit[3:])


def _uhrzeit(tageszeit, haupt, dauer):
    """Ein begleitendes Protokoll zur selben Tageszeit beginnt direkt nach dem Hauptprotokoll."""
    zeit = UHRZEIT[tageszeit]
    if not haupt:
        return zeit
    beginn, a = _minuten(UHRZEIT[haupt["tageszeit"]]), _minuten(zeit)
    ende = beginn + dauer
    return zeit if ende > 23 * 60 + 30 or a >= ende or a + 60 <= beginn else f"{ende // 60:02d}:{ende % 60:02d}"


def _eintraege(weg, tage, **felder):
    return [{"tag": w * 7 + t, **felder} for w in range(weg["wochen"]) for t in tage]


def _gewohnheiten(w, protokolle):
    """Was der Weg selbst nennt. Ein Protokoll ohne eigene Gewohnheit zählt, wenn sein Ablauf einmal gemacht ist."""
    eigene = w.get("gewohnheiten", [])
    dazu = [{"id": p["protokoll"], "gehoert_zu": f"protokoll:{p['protokoll']}", "titel": protokolle[p["protokoll"]]["titel"], "mal_pro_woche": p["tage_pro_woche"],
             "zaehlt_wenn": "Der Ablauf ist an diesem Tag einmal gemacht."} for p in w["protokolle"] if f"protokoll:{p['protokoll']}" not in {g["gehoert_zu"] for g in eigene}]
    return [{"id": g["id"], "aenderung": g["gehoert_zu"], "titel": g["titel"], "rhythmus": {1: "wöchentlich", 7: "täglich"}.get(g["mal_pro_woche"], "mehrmals pro Woche"),
             "mal_pro_woche": g["mal_pro_woche"], "zaehlt_wenn": g["zaehlt_wenn"]} for g in dazu + eigene]


def _anleitungen(w, protokolle):
    """Jedes Protokoll des Wegs einmal, Hauptprotokolle zuerst. Die Vorsicht steht immer bei den Schritten."""
    wofuer = {}
    for kennung, pid in [(f"protokoll:{x['protokoll']}", x["protokoll"]) for x in w["protokolle"]] + [(c["id"], c["protokoll"]) for c in w["auswirkungen"] if c["was"] == "protokoll"]:
        wofuer.setdefault(pid, []).append(kennung)
    return [{"id": pid, "aenderungen": kennungen, "schritte": [{"nr": nr, "text": text} for nr, text in enumerate(protokolle[pid]["schritte"], 1)],
             **{k: protokolle[pid][k] for k in ("titel", "version", "dauer_min", "voraussetzung", "gegenanzeige", "hinweis")}} for pid, kennungen in wofuer.items()]


def _weg(a, w, protokolle, katalog):
    area_von = {d["key"]: d["area"] for d in katalog["domains"]}
    aenderungen, eintraege = [], []
    haupt = w["protokolle"][0] if w["protokolle"] else None
    dauer = protokolle[haupt["protokoll"]]["dauer_min"] if haupt else 0

    def dazu(kennung, area, modul, art, titel, grund, c=None):
        aenderungen.append({"id": kennung, "area": area, "modul": modul, "art": ART[art], "titel": titel, "grund": grund,
                            "klasse": c and c["klasse"], "quelle": c and c["quelle"], "fundstelle": c and c["fundstelle"], "herkunft": c and c["herkunft"],
                            "vorbelegt": art == "muss", "aendert": not c or c["was"] != "pruefen" and art != "stoert"})

    def termine(kennung, p, tage, uhrzeit):
        eintraege.extend(_eintraege(w, tage, aenderung=kennung, was="termin", mahlzeit=None, titel=p["titel"], uhrzeit=uhrzeit, minuten=p["dauer_min"], zutaten=None, protokoll=p["id"]))

    for x in w["protokolle"]:
        p, kennung = protokolle[x["protokoll"]], f"protokoll:{x['protokoll']}"
        dazu(kennung, p["area"], p["modul"], "muss", p["titel"], w["warum"])
        termine(kennung, p, VERTEILT[x["tage_pro_woche"]], UHRZEIT[x["tageszeit"]])
    essen = set()
    for c in w["auswirkungen"]:
        dazu(c["id"], c["area"], c["modul"], c["art"], c["titel"], c["text"], c)
        if c["was"] == "protokoll":
            termine(c["id"], protokolle[c["protokoll"]], VERTEILT[c["tage_pro_woche"]], _uhrzeit(c["tageszeit"], haupt, dauer))
        elif c["was"] == "mahlzeit":
            r = c["rezept"]
            tage = sorted([t for t in (1, 3, 5, 2, 4, 6, 7) if (t, r["mahlzeit"]) not in essen][:c["tage_pro_woche"]])
            essen |= {(t, r["mahlzeit"]) for t in tage}
            eintraege.extend(_eintraege(w, tage, aenderung=c["id"], was="mahlzeit", mahlzeit=r["mahlzeit"], titel=r["titel"], uhrzeit=None, minuten=None, zutaten=r["zutaten"], protokoll=None))
        elif c["was"] == "aufgabe" and c["art"] != "stoert":
            eintraege.append({"tag": 1, "aenderung": c["id"], "was": "aufgabe", "mahlzeit": None, "titel": c["titel"], "uhrzeit": None, "minuten": c["minuten"], "zutaten": None, "protokoll": None})
    zeit = sum(x["tage_pro_woche"] * protokolle[x["protokoll"]]["dauer_min"] for x in w["protokolle"])
    mittel = [{**m, "areas": [x for x in anl.AREAS if x in {area_von[d] for d in m["domains"]}]} for m in anl.mittel_von(w, protokolle)]
    folgen = {"RHYTHM": [f"Der Weg braucht {zeit} Minuten pro Woche."], **({"HOME": ["Die Einkaufsliste folgt dem Essensplan."]} if essen else {})}
    for area, noetig in anl.bedarf(w, protokolle, katalog).items():
        folgen.setdefault(area, []).append(f"Dafür brauchst du: {', '.join(noetig)}.")
    bereiche = []
    for area in anl.AREAS:
        hier = sorted((c for c in aenderungen if c["area"] == area), key=lambda c: RANG.index(c["art"]))
        bereiche.append({"area": area, "art": hier[0]["art"] if hier else None, "folge": " ".join(folgen[area]) if area in folgen else None, "aenderungen": [c["id"] for c in hier],
                         "antwort": "betroffen" if hier or area in folgen else "nicht_betroffen" if area in w["nicht_betroffen"] else "ungeprueft"})
    eintraege.sort(key=lambda e: (e["tag"], e["uhrzeit"] or "", e["aenderung"]))
    return {"id": w["id"], "anliegen": a["id"], "titel": w["titel"], "warum": w["warum"], "wochen": w["wochen"],
            "anlass": a["titel"], "kurz": a["kurz"], "abklaeren": a["abklaeren"], "hinweis": a["hinweis"], "tradition": a["tradition"],
            "heilkunde_bezug": a["heilkunde_bezug"], "version": a["version"], "quellen": a["quellen"],
            "minuten_pro_woche": zeit, "minuten_einmalig": sum(c["minuten"] for c in w["auswirkungen"] if c["was"] == "aufgabe" and c["art"] == "muss"),
            "mittel": mittel, "schonen": [{"id": k, "titel": SPERREN[k][0], "satz": SCHONEN[k]} for k in w.get("schonen", [])], "gewohnheiten": _gewohnheiten(w, protokolle),
            "sprache": w.get("sprache", []), "protokolle": _anleitungen(w, protokolle),
            "bereiche": bereiche, "aenderungen": aenderungen, "eintraege": eintraege}


def datei(export, protokolle, katalog):
    """Nimmt den fertigen Export der Anliegen. Was dort fehlt, fehlt auch hier. Ohne seine Protokolle hat ein Entwurf keine Tage."""
    return {"schema": SCHEMA_WEGE, "version": export["version"],
            "wege": [_weg(a, w, protokolle, katalog) for a in export["anliegen"] if a["status"] != "zurueckgezogen" for w in a["wege"]
                     if all(x["protokoll"] in protokolle for x in w["protokolle"] + w["auswirkungen"] if x["protokoll"])]}
