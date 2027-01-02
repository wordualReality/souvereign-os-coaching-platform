"""Alle Schreibvorgänge der Werkstatt. Jeder prüft zuerst mit den Regeln der KDB und schreibt danach."""
import copy
import datetime
import os
import random
import re
import secrets
import sys
import tempfile
import threading
import unicodedata
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "kdb" / "katalog"))
import anliegen as anl  # noqa: E402
import baeume as wege  # noqa: E402
import bestand as kdb  # noqa: E402
import export  # noqa: E402
import artikel  # noqa: E402
import pflanzen  # noqa: E402
import programme  # noqa: E402
import regeln  # noqa: E402
import ressourcen  # noqa: E402
import sperren as gegenanzeigen  # noqa: E402
import stufen  # noqa: E402

ANLEITUNG = REPO / "docs" / "kdb" / "RECHERCHE.md"
LEER = {"status": "entwurf", "geprueft_von": None, "geprueft_am": None, "fachfreigabe_von": None, "fachfreigabe_am": None,
        "freigabe_art": None, "stichprobe": None, "zurueckgezogen_von": None, "zurueckgezogen_am": None, "rueckzug_grund": None}


class Abgelehnt(Exception):
    """Die Eingabe verletzt eine Regel. Es wurde nichts geschrieben."""

    def __init__(self, *fehler, konflikt=False):
        super().__init__("\n".join(fehler))
        self.fehler, self.konflikt = list(fehler), konflikt


def _schluessel(text):
    text = text.lower().translate(str.maketrans({"ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss"}))
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return "-".join(re.findall(r"[a-z0-9]+", text))[:60].strip("-") or "eintrag"


def _frei(basis, belegt):
    kandidat, nr = basis, 2
    while kandidat in belegt:
        kandidat, nr = f"{basis}-{nr}", nr + 1
    return kandidat


def _name_und_datum(name, datum):
    fehler = []
    if not isinstance(name, str) or regeln.leer(name):
        fehler.append("Name fehlt")
    elif regeln.ist_ki_name(name):
        fehler.append("Nur ein Mensch gibt frei. Bitte den eigenen Namen eintragen")
    try:
        if datetime.date.fromisoformat(datum) > datetime.date.today():
            fehler.append("Datum liegt in der Zukunft")
    except (TypeError, ValueError):
        fehler.append("Datum fehlt oder ist ungültig")
    if fehler:
        raise Abgelehnt(*fehler)
    return name.strip(), datum


def _kurz(fehler):
    """Entfernt den Dateipfad vorn, der Mensch sieht das Protokoll ja vor sich."""
    return [re.sub(r"^protokoll: (?:[a-z0-9-]+: )?", "", f).replace("$.protokolle[0].", "") for f in fehler]


class Ablage:
    def __init__(self, quelle, ausgabe, testausgabe, arcava=None):
        self.quelle, self.ausgabe, self.testausgabe = Path(quelle), Path(ausgabe), Path(testausgabe)
        self.arcava = arcava and Path(arcava)
        self.sperre = threading.RLock()

    # Dateien
    def _schreibe(self, name, daten, neu=False):
        ziel = self.quelle / name
        ziel.parent.mkdir(parents=True, exist_ok=True)
        if neu and ziel.exists():
            raise Abgelehnt(f"{name} gibt es schon", konflikt=True)
        griff, zwischen = tempfile.mkstemp(dir=ziel.parent, prefix=".neu-")
        with os.fdopen(griff, "wb") as datei:
            datei.write(kdb.als_bytes(daten))
        os.chmod(zwischen, 0o644)
        os.replace(zwischen, ziel)

    def _bestand(self):
        return kdb.Bestand(self.quelle)

    def _revision(self, bestand, p):
        """Hängt einen festen Stand an. Bestehende Stände werden nie geändert."""
        liste = bestand.revisionen.setdefault(p["id"], [])
        nr = f"{int(liste[-1][0]) + 1 if liste else 1:04d}"
        daten = kdb.huelle(copy.deepcopy(p))
        self._schreibe(f"revisionen/{p['id']}/{nr}.json", daten, neu=True)
        liste.append((nr, daten))

    def _sichere_entwurf(self, bestand, pid):
        if pid not in bestand.entwuerfe:
            return
        entwurf, verlauf = bestand.entwurf(pid), bestand.verlauf(pid)
        if not verlauf or kdb.hebe_an(verlauf[-1][1]) != entwurf:
            self._revision(bestand, entwurf)

    # Hilfen
    def _aktuell(self, bestand, pid):
        p = bestand.entwurf(pid) or bestand.gueltig(pid)
        if p is None:
            raise Abgelehnt("Diesen Eintrag gibt es nicht")
        return kdb.hebe_an(p)

    def _offener_entwurf(self, bestand, pid, stand):
        if bestand.entwurf(pid) is None:
            raise Abgelehnt("Es gibt keinen offenen Entwurf")
        p = self._aktuell(bestand, pid)
        if kdb.pruefsumme(p) != stand:
            raise Abgelehnt("Der Entwurf wurde inzwischen geändert. Bitte neu laden und noch einmal prüfen", konflikt=True)
        return p

    def _pruefe(self, bestand, p):
        fehler = kdb.pruefe_protokolle(bestand.katalog, kdb.huelle(p), "protokoll")
        if p.get("status") == "geprueft" and self._stufe(p["id"]) is None:
            fehler.append("Stufe fehlt. Bitte oben beim Eintrag wählen: Grundlage, Vertiefung oder Fortgeschritten")
        if fehler:
            raise Abgelehnt(*_kurz(fehler))

    @staticmethod
    def _naechste_version(bestand, pid):
        letzter = bestand.gueltig(pid)
        if letzter is None:
            return "1.0.0"
        gross, mittel, _ = letzter["version"].split(".")
        return f"{gross}.{int(mittel) + 1}.0"

    def _als_geprueft(self, bestand, p, name, datum, art="einzeln", stichprobe=None):
        return {**p, "status": "geprueft", "version": self._naechste_version(bestand, p["id"]), "geprueft_von": name,
                "geprueft_am": datum, "freigabe_art": art, "stichprobe": stichprobe}

    def _freigabe_fehler(self, bestand, p, **optionen):
        """Was einer Freigabe heute im Weg steht."""
        try:
            self._pruefe(bestand, self._als_geprueft(bestand, p, "Probelauf", datetime.date.today().isoformat(), **optionen))
        except Abgelehnt as fehler:
            return fehler.fehler
        return []

    # Lesen
    def stand(self):
        with self.sperre:
            bestand = self._bestand()
            eintraege, defekt, sperren = [], [], gegenanzeigen.Sperren(bestand)
            for pid in bestand.ids():
                daten = bestand.entwuerfe.get(pid)
                fehler = kdb.pruefe_protokolle(bestand.katalog, daten, "protokoll") if daten else []
                try:
                    p, gueltig = self._aktuell(bestand, pid), bestand.gueltig(pid)
                    offen, geprueft = bestand.entwurf(pid) is not None, sperren.fuer(p)[0]
                    eintraege.append({
                        "gegenanzeigen_geprueft": bool(geprueft) and not gegenanzeigen.offene_punkte(p, geprueft),
                        "suchtext": " ".join(filter(None, [*p["schritte"], p["voraussetzung"], p["gegenanzeige"], p["hinweis"],
                                                           *(a["text"] for a in p["aussagen"]), *(q["titel"] for q in p["quellen"])])),
                        "id": pid, "titel": p["titel"], "area": p["area"], "modul": p["modul"],
                        "heikel": regeln.ist_heikel(bestand.katalog, p) or p["heilkunde_bezug"], "herkunft": p["evidenz"]["herkunft"],
                        "entwurf": offen, "gueltig": gueltig and gueltig["status"], "version": gueltig and gueltig["version"],
                        "pruefen_bis": gueltig and regeln.pruefen_bis(gueltig),
                        "fachfreigabe": p["fachfreigabe_von"], "fehler": _kurz(fehler),
                        "freigabe_fehler": self._freigabe_fehler(bestand, p) if offen else []})
                except (KeyError, IndexError, TypeError, AttributeError):
                    defekt.append({"id": pid, "fehler": _kurz(fehler) or ["Datei ist nicht lesbar"]})
            fertig = set(bestand.ids())
            quellen = {q["id"]: q for q in bestand.quellen["quellen"]}
            luecken, luecken_fehler = self._luecken(bestand)
            return {"luecken": luecken, "luecken_fehler": luecken_fehler, "stufen": self._stufenliste(bestand), "katalog": bestand.katalog, "eintraege": eintraege, "defekt": defekt, "quellen": list(quellen.values()),
                    "themen": [{**t, "offen": t["id"] not in fertig} for t in bestand.themen["themen"]],
                    "stichproben": [{**s, "veraltet": self._geaendert(bestand, s)} for s in bestand.stichproben.values()
                                    if s["freigegeben_am"] is None and not s.get("verworfen_am")],
                    "baeume": self._baumliste(bestand),
                    "saetze": {"body": regeln.BODY_HINWEIS + ".", "beratung": regeln.BERATUNGSSATZ},
                    "sperren": {k: name for k, (name, _) in gegenanzeigen.SPERREN.items()},
                    "schluessel": gegenanzeigen.SCHLUESSEL,
                    "ausgabe": str(self.ausgabe), "testausgabe": str(self.testausgabe)}

    # Stufen und Grundpfeiler je Lebensbereich
    def _stufen(self):
        return stufen.lies(self.quelle / "stufen.json") or {"schema": stufen.SCHEMA_STUFEN, "version": "0.1.0", "bereiche": [], "eintraege": []}

    def _stufe(self, pid):
        return next((e["stufe"] for e in self._stufen()["eintraege"] if e["auf"] == f"protokoll:{pid}"), None)

    def _schreibe_stufen(self, daten, fehler):
        if fehler:
            raise Abgelehnt(*(f.removeprefix("stufen.json: ") for f in fehler))
        gross, mittel, klein = daten["version"].split(".")
        self._schreibe("stufen.json", {**daten, "version": f"{gross}.{mittel}.{int(klein) + 1}"})

    def _stufenliste(self, bestand):
        """Je Bereich und Stufe, was da ist und was fehlt, dazu die Grundpfeiler."""
        try:
            daten, alle = self._stufen(), export.alles_mit_stufe(self.quelle, bestand)
            return {"tabelle": stufen.uebersicht(daten, alle), "fehler": [],
                    "bereiche": [{**b, "stand": kdb.pruefsumme(b), "grundpfeiler": [{**g, "titel": alle.get(g["auf"], {}).get("titel", g["auf"])} for g in b["grundpfeiler"]]}
                                 for b in daten["bereiche"]]}
        except (kdb.Pruefung, KeyError, IndexError, TypeError, AttributeError):
            return {"tabelle": [], "bereiche": [], "fehler": ["Stufen sind erst sichtbar, wenn alle Einträge lesbar sind"]}

    def stufe(self, pid, stufe):
        with self.sperre:
            if pid not in self._bestand().ids():
                raise Abgelehnt("Diesen Eintrag gibt es nicht")
            if stufe not in stufen.STUFEN:
                raise Abgelehnt("Bitte eine der drei Stufen wählen")
            daten, auf = self._stufen(), f"protokoll:{pid}"
            alt = next((e for e in daten["eintraege"] if e["auf"] == auf), None)
            if alt:
                alt["stufe"] = stufe
            else:
                daten["eintraege"].append({"auf": auf, "stufe": stufe, "baut_auf": []})
            self._schreibe_stufen(daten, stufen.pruefe_stufen(daten, {}))
            return {"id": pid}

    def grundpfeiler_freigabe(self, area, stand, name, datum):
        with self.sperre:
            bestand, daten = self._bestand(), self._stufen()
            b = next((b for b in daten["bereiche"] if b["area"] == area), None)
            if b is None or b["status"] != "entwurf":
                raise Abgelehnt("Hier ist nichts freizugeben")
            if kdb.pruefsumme(b) != stand:
                raise Abgelehnt("Die Grundpfeiler wurden inzwischen geändert. Bitte neu laden und noch einmal lesen", konflikt=True)
            name, datum = _name_und_datum(name, datum)
            b.update(status="geprueft", geprueft_von=name, geprueft_am=datum, summe=stufen.inhalt(b))
            self._schreibe_stufen(daten, stufen.pruefe_stufen(daten, export.alles_mit_stufe(self.quelle, bestand)))
            return {"area": area}

    def _luecken(self, bestand):
        """Fragen ohne Antwort aus Arcava, nur lesend. In der Datei stehen auch Klienten, deshalb geht nur Text und Tag dieser Liste weiter."""
        if not self.arcava:
            return [], None
        try:
            daten = kdb.lade(self.arcava).get("kdb_luecken", [])
            offen = [{"text": " ".join(x["text"].split()), "am": x["created_at"][:10]} for x in daten]
        except (kdb.Pruefung, KeyError, TypeError, AttributeError):
            return [], "Die Datei von Arcava ist nicht lesbar"
        bekannt = {t[f].strip().lower() for t in bestand.themen["themen"] for f in ("titel", "frage")}
        return [x for x in offen if x["text"] and x["text"].lower() not in bekannt], None

    def _videoliste(self, bestand):
        """Öffentliche Liste und die private Datei dieses Rechners. Die private geht nie in den Export."""
        videos, fehler = [], []
        for name, privat in (("ressourcen.json", False), ("ressourcen.privat.json", True)):
            try:
                daten = ressourcen.lies(self.quelle / name)
                gefunden = ressourcen.pruefe_ressourcen(bestand.katalog, daten, name)
            except kdb.Pruefung as f:
                gefunden = str(f).splitlines()
            fehler += gefunden
            if not gefunden:
                videos += [{**r, "privat": privat} for r in daten["ressourcen"]]
        return videos, fehler

    def videos(self, minuten, area=None, niveau=None, ohne_geraete=False):
        """Vorschläge für die Werkstatt, auch Entwürfe. Die Apps sehen nur Freigegebenes aus dem Export."""
        if isinstance(minuten, bool) or not isinstance(minuten, int) or not 1 <= minuten <= 600:
            raise Abgelehnt("Bitte eine Zeit zwischen 1 und 600 Minuten eingeben")
        if niveau is not None and niveau not in ressourcen.NIVEAUS:
            raise Abgelehnt("Dieses Niveau gibt es nicht")
        with self.sperre:
            liste, fehler = self._videoliste(self._bestand())
        treffer = ressourcen.vorschlaege(liste, minuten, area, None, niveau, [] if ohne_geraete else None, mit_entwuerfen=True)
        filme = [r for r in liste if r["art"] == "video"]
        ohne_dauer = sum(r["dauer_min"] is None and r["vorschlagen"] for r in filme)
        return {"treffer": treffer, "weitere": ressourcen.mehr_dazu(liste, area=area, mit_entwuerfen=True), "gesamt": len(filme), "ohne_dauer": ohne_dauer, "defekt": fehler}

    # Anliegen. Entwürfe stehen in quelle/anliegen.json, hier wird gesucht, geprüft und freigegeben.
    def _anliegen(self, aid=None, stand=None):
        bestand = self._bestand()
        daten, protokolle = anl.lies(self.quelle / "anliegen.json"), anl.protokolle_von(bestand)
        fehler = anl.pruefe_anliegen(bestand.katalog, daten, protokolle)
        if fehler:
            raise Abgelehnt(*fehler)
        a = next((a for a in daten["anliegen"] if a["id"] == aid), None)
        if aid is not None and a is None:
            raise Abgelehnt("Dieses Anliegen gibt es nicht")
        if aid is not None and stand != kdb.pruefsumme(a):
            raise Abgelehnt("Der Eintrag wurde inzwischen geändert. Bitte neu laden und noch einmal lesen", konflikt=True)
        return bestand.katalog, daten, protokolle, a

    def anfrage(self, text):
        """Was die Apps zu einer Anfrage zeigen würden, hier auch mit Entwürfen. Leerer Text zeigt alle."""
        if not isinstance(text, str) or len(text) > 500:
            raise Abgelehnt("Bitte höchstens 500 Zeichen eingeben")
        with self.sperre:
            katalog, daten, protokolle, _ = self._anliegen()
        fund = anl.suche(daten, text, protokolle.values())
        alle = {a["id"]: {"eintrag": a, "stand": kdb.pruefsumme(a), "heikel": anl.ist_heikel(katalog, a, protokolle),
                          "betroffen": {w["id"]: sorted(anl.betroffene_areas(w, protokolle) | set(anl.bedarf(w, protokolle, katalog))) for w in a["wege"]},
                          "bedarf": {w["id"]: anl.bedarf(w, protokolle, katalog) for w in a["wege"]},
                          "mittel": {w["id"]: anl.mittel_von(w, protokolle) for w in a["wege"]},
                          "schonen": {w["id"]: [gegenanzeigen.SPERREN[k][0] for k in w.get("schonen", [])] for w in a["wege"]},
                          "wartet": [p for p in anl.genannte_protokolle(a) if (protokolle.get(p) or {}).get("status") != "geprueft"]}
                for a in daten["anliegen"]}
        ids = fund["treffer"] if text.strip() else list(alle)
        return {"notfall": [n["text"] for n in daten["notfall"] if n["id"] in fund["notfall"]],
                "vorsicht": daten["vorsicht"]["text"] if fund["vorsicht"] else None,
                "anliegen": [alle[i] for i in ids if i in alle], "protokolle": [i.removeprefix("protokoll:") for i in ids if i not in alle]}

    def _schreibe_anliegen(self, katalog, daten, protokolle, neu):
        gross, mittel, klein = daten["version"].split(".")
        daten = {**daten, "version": f"{gross}.{mittel}.{int(klein) + 1}", "anliegen": [neu if a["id"] == neu["id"] else a for a in daten["anliegen"]]}
        fehler = anl.pruefe_anliegen(katalog, daten, protokolle)
        if fehler:
            raise Abgelehnt(*(f.removeprefix(f"anliegen.json: {neu['id']}: ") for f in fehler))
        self._schreibe("anliegen.json", daten)
        return {"id": neu["id"], "version": neu["version"]}

    def anliegen_freigabe(self, aid, stand, name, datum, fach_name=None, fach_datum=None):
        """Beide Namen in einem Schritt: So gilt die Fachfreigabe immer für genau den gelesenen Inhalt."""
        with self.sperre:
            katalog, daten, protokolle, a = self._anliegen(aid, stand)
            if a["status"] != "entwurf":
                raise Abgelehnt("Nur ein Entwurf lässt sich freigeben")
            name, datum = _name_und_datum(name, datum)
            fach = _name_und_datum(fach_name, fach_datum) if anl.ist_heikel(katalog, a, protokolle) else (None, None)
            return self._schreibe_anliegen(katalog, daten, protokolle, {
                **a, "status": "geprueft", "version": f"{int(a['version'].split('.')[0]) + 1}.0.0", "geprueft_von": name, "geprueft_am": datum,
                "fachfreigabe_von": fach[0], "fachfreigabe_am": fach[1]})

    def anliegen_rueckzug(self, aid, stand):
        with self.sperre:
            katalog, daten, protokolle, a = self._anliegen(aid, stand)
            if a["status"] != "geprueft":
                raise Abgelehnt("Nur ein freigegebenes Anliegen lässt sich zurückziehen")
            return self._schreibe_anliegen(katalog, daten, protokolle, {**a, "status": "zurueckgezogen"})

    def _programme(self, pid=None, stand=None):
        bestand = self._bestand()
        protokolle, daten, anliegen = anl.protokolle_von(bestand), programme.lies(self.quelle / "programme.json"), anl.lies(self.quelle / "anliegen.json")
        p = next((p for p in daten["programme"] if p["id"] == pid), None)
        if pid is not None and p is None:
            raise Abgelehnt("Dieses Programm gibt es nicht")
        if pid is not None and stand != kdb.pruefsumme(p):
            raise Abgelehnt("Der Eintrag wurde inzwischen geändert. Bitte neu laden und noch einmal lesen", konflikt=True)
        return bestand.katalog, daten, protokolle, anliegen, p

    def programme(self):
        """Alle Programme so, wie die Apps sie nach der Freigabe lesen, hier auch Entwürfe."""
        with self.sperre:
            katalog, daten, protokolle, anliegen, _ = self._programme()
        wege, fertig = programme.wege_von(anliegen), {p["id"]: p for p in programme.export_datei(daten, protokolle, katalog, anliegen, True)["programme"]}
        return {"programme": [{"eintrag": fertig[p["id"]], "stand": kdb.pruefsumme(p), "heikel": programme.ist_heikel(katalog, p, protokolle, wege),
                               "wartet": programme.offene(p, protokolle, wege)} for p in daten["programme"]]}

    def _schreibe_programm(self, katalog, daten, protokolle, anliegen, neu):
        gross, mittel, klein = daten["version"].split(".")
        daten = {**daten, "version": f"{gross}.{mittel}.{int(klein) + 1}", "programme": [neu if p["id"] == neu["id"] else p for p in daten["programme"]]}
        fehler = programme.pruefe_programme(katalog, daten, protokolle, anliegen)
        if fehler:
            raise Abgelehnt(*(f.removeprefix(f"programme.json: {neu['id']}: ") for f in fehler))
        self._schreibe("programme.json", daten)
        return {"id": neu["id"], "version": neu["version"]}

    def programm_freigabe(self, pid, stand, name, datum, fach_name=None, fach_datum=None):
        with self.sperre:
            *rest, p = self._programme(pid, stand)
            katalog, _, protokolle, anliegen = rest
            if p["status"] != "entwurf":
                raise Abgelehnt("Nur ein Entwurf lässt sich freigeben")
            if weg := [i for i in programme.genannte_protokolle(p, programme.wege_von(anliegen)) if (protokolle.get(i) or {}).get("status") == "zurueckgezogen"]:
                raise Abgelehnt(f"Zurückgezogen und noch im Programm: {', '.join(weg)}")
            name, datum = _name_und_datum(name, datum)
            fach = _name_und_datum(fach_name, fach_datum) if programme.ist_heikel(katalog, p, protokolle, programme.wege_von(anliegen)) else (None, None)
            return self._schreibe_programm(*rest, {**p, "status": "geprueft", "version": f"{int(p['version'].split('.')[0]) + 1}.0.0", "geprueft_von": name, "geprueft_am": datum,
                                                   "fachfreigabe_von": fach[0], "fachfreigabe_am": fach[1]})

    def programm_rueckzug(self, pid, stand):
        with self.sperre:
            *rest, p = self._programme(pid, stand)
            if p["status"] != "geprueft":
                raise Abgelehnt("Nur ein freigegebenes Programm lässt sich zurückziehen")
            return self._schreibe_programm(*rest, {**p, "status": "zurueckgezogen"})

    def _artikel(self, aid=None, stand=None):
        bestand = self._bestand()
        ziele = artikel.ziele_von(anl.protokolle_von(bestand), anl.lies(self.quelle / "anliegen.json"), programme.lies(self.quelle / "programme.json"))
        daten = artikel.lies(self.quelle / "artikel.json")
        a = next((a for a in daten["artikel"] if a["id"] == aid), None)
        if aid is not None and a is None:
            raise Abgelehnt("Diesen Artikel gibt es nicht")
        if aid is not None and stand != kdb.pruefsumme(a):
            raise Abgelehnt("Der Eintrag wurde inzwischen geändert. Bitte neu laden und noch einmal lesen", konflikt=True)
        return bestand.katalog, daten, ziele, a

    def artikel(self):
        """Alle Artikel so, wie die Apps sie nach der Freigabe lesen, hier auch Entwürfe. Dazu die Module ohne Artikel."""
        with self.sperre:
            katalog, daten, ziele, _ = self._artikel()
        fertig = {a["id"]: a for a in artikel.export_datei(daten, katalog, set(ziele), True)["artikel"]}
        return {"artikel": [{"eintrag": fertig[a["id"]], "stand": kdb.pruefsumme(a), "heikel": artikel.ist_heikel(katalog, a)} for a in daten["artikel"]],
                "ohne": artikel.module_ohne_artikel(katalog, daten)}

    def _schreibe_artikel(self, katalog, daten, ziele, neu):
        gross, mittel, klein = daten["version"].split(".")
        daten = {**daten, "version": f"{gross}.{mittel}.{int(klein) + 1}", "artikel": [neu if a["id"] == neu["id"] else a for a in daten["artikel"]]}
        fehler = artikel.pruefe_artikel(katalog, daten, ziele)
        if fehler:
            raise Abgelehnt(*(f.removeprefix(f"artikel.json: {neu['id']}: ") for f in fehler))
        self._schreibe("artikel.json", daten)
        return {"version": neu["version"]}

    def artikel_freigabe(self, aid, stand, name, datum, fach_name=None, fach_datum=None):
        with self.sperre:
            katalog, daten, ziele, a = self._artikel(aid, stand)
            if a["status"] != "entwurf":
                raise Abgelehnt("Nur ein Entwurf lässt sich freigeben")
            name, datum = _name_und_datum(name, datum)
            fach = _name_und_datum(fach_name, fach_datum) if artikel.ist_heikel(katalog, a) else (None, None)
            return self._schreibe_artikel(katalog, daten, ziele, {**a, "status": "geprueft", "version": f"{int(a['version'].split('.')[0]) + 1}.0.0", "geprueft_von": name, "geprueft_am": datum,
                                                                  "fachfreigabe_von": fach[0], "fachfreigabe_am": fach[1]})

    def artikel_rueckzug(self, aid, stand):
        with self.sperre:
            katalog, daten, ziele, a = self._artikel(aid, stand)
            if a["status"] != "geprueft":
                raise Abgelehnt("Nur ein freigegebener Artikel lässt sich zurückziehen")
            return self._schreibe_artikel(katalog, daten, ziele, {**a, "status": "zurueckgezogen"})

    def _pflanzen(self, eid=None, stand=None):
        katalog, daten = self._bestand().katalog, pflanzen.lies(self.quelle / "pflanzen.json")
        e = next((e for e in pflanzen.alle(daten) if e["id"] == eid), None)
        if eid is not None and e is None:
            raise Abgelehnt("Diesen Eintrag gibt es nicht")
        if eid is not None and stand != kdb.pruefsumme(e):
            raise Abgelehnt("Der Eintrag wurde inzwischen geändert. Bitte neu laden und noch einmal lesen", konflikt=True)
        return katalog, daten, e

    def pflanzen(self, monat, region="DE"):
        """Was im Monat Saison hat, gerechnet wie in den Apps, hier auch mit Entwürfen. Dazu alle Pflanzen und Lehren."""
        if monat not in range(1, 13):
            raise Abgelehnt("Monat bitte als Zahl von 1 bis 12")
        with self.sperre:
            katalog, daten, _ = self._pflanzen()
        karte = lambda e: {"eintrag": e, "stand": kdb.pruefsumme(e), "heikel": pflanzen.ist_heikel(katalog, e)}  # noqa: E731
        return {"jetzt": pflanzen.saisonal(daten["pflanzen"], monat, region), "regionen": sorted({s["region"] for p in daten["pflanzen"] for s in p["saison"]}),
                **{liste: [karte(e) for e in daten[liste]] for liste in pflanzen.LISTEN}}

    def _schreibe_pflanzen(self, katalog, daten, neu):
        gross, mittel, klein = daten["version"].split(".")
        daten = {**daten, "version": f"{gross}.{mittel}.{int(klein) + 1}", **{liste: [neu if e["id"] == neu["id"] else e for e in daten[liste]] for liste in pflanzen.LISTEN}}
        if fehler := pflanzen.pruefe_pflanzen(katalog, daten):
            raise Abgelehnt(*(f.removeprefix(f"pflanzen.json: {neu['id']}: ") for f in fehler))
        self._schreibe("pflanzen.json", daten)
        return {"version": neu["version"]}

    def pflanze_freigabe(self, eid, stand, name, datum, fach_name=None, fach_datum=None):
        with self.sperre:
            katalog, daten, e = self._pflanzen(eid, stand)
            if e["status"] != "entwurf":
                raise Abgelehnt("Nur ein Entwurf lässt sich freigeben")
            name, datum = _name_und_datum(name, datum)
            fach = _name_und_datum(fach_name, fach_datum) if pflanzen.ist_heikel(katalog, e) else (None, None)
            return self._schreibe_pflanzen(katalog, daten, {**e, "status": "geprueft", "version": f"{int(e['version'].split('.')[0]) + 1}.0.0", "geprueft_von": name, "geprueft_am": datum,
                                                            "fachfreigabe_von": fach[0], "fachfreigabe_am": fach[1]})

    def pflanze_rueckzug(self, eid, stand):
        with self.sperre:
            katalog, daten, e = self._pflanzen(eid, stand)
            if e["status"] != "geprueft":
                raise Abgelehnt("Nur ein freigegebener Eintrag lässt sich zurückziehen")
            return self._schreibe_pflanzen(katalog, daten, {**e, "status": "zurueckgezogen"})

    def protokoll(self, pid):
        with self.sperre:
            bestand = self._bestand()
            p, entwurf = self._aktuell(bestand, pid), bestand.entwurf(pid) is not None
            gueltig, (sperren, grund) = bestand.gueltig(pid), gegenanzeigen.Sperren(bestand).fuer(p)
            verlauf = [{"nr": nr, "protokoll": kdb.hebe_an(alt)} for nr, alt in bestand.verlauf(pid)]
            if pid in bestand.entwuerfe:
                verlauf.append({"nr": "offen", "protokoll": p})
            return {"protokoll": p, "stand": kdb.pruefsumme(p), "entwurf": entwurf, "verlauf": verlauf,
                    "stufe": self._stufe(pid), "sperren": sperren, "sperren_grund": grund, "gegenanzeigen": [
                        {**g, "vorschlag": gegenanzeigen.vorschlag(g["text"]), "sov_sperrt": gegenanzeigen.sov_sperrt(g)} for g in gegenanzeigen.zuordnung(p, sperren)],
                    "sperren_offen": gegenanzeigen.offene_punkte(p, sperren) if sperren else [],
                    "sov_gruende": gegenanzeigen.sov_gruende(p, sperren),
                    "gueltig": gueltig and kdb.hebe_an(gueltig),
                    "heikel": regeln.ist_heikel(bestand.katalog, p), "fachpruefung": regeln.ist_heikel(bestand.katalog, p) or p["heilkunde_bezug"],
                    "freigabe_fehler": self._freigabe_fehler(bestand, p) if entwurf else []}

    def recherche(self, thema_id):
        thema = next((t for t in self._bestand().themen["themen"] if t["id"] == thema_id), None)
        if thema is None:
            raise Abgelehnt("Dieses Thema gibt es nicht")
        text = ANLEITUNG.read_text(encoding="utf-8")
        auftrag = text.split("<!-- PROMPT ANFANG -->")[1].split("<!-- PROMPT ENDE -->")[0].strip()
        auftrag = auftrag.removeprefix("```text").removesuffix("```").strip()
        for feld in ("id", "titel", "frage", "area", "modul"):
            auftrag = auftrag.replace("{{" + feld + "}}", thema[feld] or "offen")
        return {"text": auftrag}

    # Schreiben
    def speichern(self, protokoll, stand=None):
        with self.sperre:
            bestand = self._bestand()
            if not isinstance(protokoll, dict):
                raise Abgelehnt("Protokoll fehlt")
            if stand is None:
                titel = protokoll.get("titel")
                if not isinstance(titel, str) or regeln.leer(titel):
                    raise Abgelehnt("titel: darf nicht leer sein")
                pid = protokoll.get("id") or _frei(_schluessel(titel), bestand.ids())
                if not isinstance(pid, str) or not kdb.ID_MUSTER.fullmatch(pid):
                    raise Abgelehnt("id: nur kleine Buchstaben, Ziffern und Bindestrich")
                if pid in bestand.ids():
                    raise Abgelehnt("Diesen Eintrag gibt es schon", konflikt=True)
            else:
                pid = protokoll.get("id")
                if pid not in bestand.ids() or kdb.pruefsumme(self._aktuell(bestand, pid)) != stand:
                    raise Abgelehnt("Der Eintrag wurde inzwischen geändert. Bitte neu laden", konflikt=True)
            erste = bestand.gueltig(pid) is None
            p = {**protokoll, **LEER, "id": pid, "version": "0.1.0" if erste else self._naechste_version(bestand, pid)}
            if isinstance(p.get("evidenz"), dict):
                p["evidenzklasse"] = p["evidenz"].get("herkunft")
            if p.get("quellen"):  # Kurzfassung für Leser von v1
                try:
                    p["quelle"] = "; ".join(f"{q['titel']} ({q['jahr'] or 'ohne Jahr'}, {q['kennung']['art']} {q['kennung']['wert']})"
                                            for q in p["quellen"])
                except (KeyError, TypeError):
                    raise Abgelehnt("quellen: unvollständig") from None
            self._pruefe(bestand, p)
            self._sichere_entwurf(bestand, pid)
            self._schreibe(f"entwuerfe/{pid}.json", kdb.huelle(p))
            return {"id": pid}

    def fachfreigabe(self, pid, stand, name, datum):
        with self.sperre:
            bestand = self._bestand()
            p = self._offener_entwurf(bestand, pid, stand)
            name, datum = _name_und_datum(name, datum)
            if not (regeln.ist_heikel(bestand.katalog, p) or p["heilkunde_bezug"]):
                raise Abgelehnt("Dieser Bereich braucht keine Fachfreigabe")
            p = {**p, "fachfreigabe_von": name, "fachfreigabe_am": datum}
            self._pruefe(bestand, p)
            self._schreibe(f"entwuerfe/{pid}.json", kdb.huelle(p))
            return {"id": pid}

    def _gib_frei(self, bestand, p):
        """Erst der feste Stand, dann der Entwurf weg. Der Entwurf bleibt als Revision erhalten."""
        self._sichere_entwurf(bestand, p["id"])
        self._revision(bestand, p)
        (self.quelle / "entwuerfe" / f"{p['id']}.json").unlink(missing_ok=True)

    @staticmethod
    def _atemfrage(luftanhalten, protokolle):
        """Ein Wortmuster findet nicht jeden Satz. Deshalb antwortet bei jeder Freigabe ein Mensch (Doc 105, Abschnitt 5)."""
        if not isinstance(luftanhalten, bool):
            raise Abgelehnt("Beantworte zuerst die Frage nach Luftanhalten und schnellem Atmen")
        offen = [p["titel"] for p in protokolle if not (p.get("einsatz") or {}).get("nur_im_weg")]
        if luftanhalten and offen:
            raise Abgelehnt("Luftanhalten und schnelles Atmen brauchen im Feld einsatz die Angabe nur_im_weg: " + ", ".join(offen))

    def freigabe(self, pid, stand, name, datum, luftanhalten=None):
        with self.sperre:
            bestand = self._bestand()
            p = self._offener_entwurf(bestand, pid, stand)
            p = self._als_geprueft(bestand, p, *_name_und_datum(name, datum))
            self._pruefe(bestand, p)
            self._atemfrage(luftanhalten, [p])
            self._gib_frei(bestand, p)
            return {"id": pid, "version": p["version"]}

    def rueckzug(self, pid, name, datum, grund):
        with self.sperre:
            bestand = self._bestand()
            p = bestand.gueltig(pid)
            if p is None or p["status"] != "geprueft":
                raise Abgelehnt("Nur ein freigegebener Eintrag kann zurückgezogen werden")
            name, datum = _name_und_datum(name, datum)
            if not isinstance(grund, str) or regeln.leer(grund):
                raise Abgelehnt("Grund fehlt")
            p = {**kdb.hebe_an(p), "status": "zurueckgezogen", "zurueckgezogen_von": name, "zurueckgezogen_am": datum,
                 "rueckzug_grund": grund.strip()}
            self._pruefe(bestand, p)
            self._revision(bestand, p)
            return {"id": pid}

    def sperren_pruefen(self, pid, stand, name, datum, sperre, begruendung, art, familie, alternative, schritt_sekunden, indirekt,
                        zuordnung=None):
        """Hält fest, dass ein Mensch die Gegenanzeigen genau dieses Inhalts geprüft hat. Ändert das Protokoll nicht."""
        with self.sperre:
            bestand = self._bestand()
            p = self._aktuell(bestand, pid)
            if kdb.pruefsumme(p) != stand:
                raise Abgelehnt("Der Eintrag wurde inzwischen geändert. Bitte neu laden und noch einmal prüfen", konflikt=True)
            if p["status"] == "zurueckgezogen":
                raise Abgelehnt("Dieser Eintrag ist zurückgezogen")
            name, datum = _name_und_datum(name, datum)
            if alternative and alternative not in bestand.ids():
                raise Abgelehnt("Diese Alternative gibt es nicht")
            d = {"schema": gegenanzeigen.SCHEMA_PRUEFUNG, "protokoll": pid, "inhalt": gegenanzeigen.summe(p), "sperre": sperre,
                 "begruendung": (begruendung or "").strip() or None, "art": art, "familie": familie, "alternative": alternative or None,
                 "schritt_sekunden": schritt_sekunden, "indirekt": indirekt,
                 "gegenanzeigen": gegenanzeigen.zuordnung(p) if zuordnung is None else zuordnung, "geprueft_von": name, "geprueft_am": datum}
            fehler = kdb.schema_fehler(gegenanzeigen.SCHEMA_PRUEFUNG, d, "sperren")
            if not fehler:
                d["fragen_summe"] = gegenanzeigen.fragen_summe(d["gegenanzeigen"])
                fehler = gegenanzeigen.pruefung_fehler(bestand.katalog, p, d)
            if fehler:
                raise Abgelehnt(*fehler)
            liste = gegenanzeigen.Sperren(bestand).pruefungen.get(pid, [])
            nr = f"{int(liste[-1][0]) + 1 if liste else 1:04d}"
            self._schreibe(f"{gegenanzeigen.ORDNER}/{pid}/{nr}.json", d, neu=True)
            return {"id": pid}

    # Stichprobe
    def stichprobe_ziehen(self, ids):
        with self.sperre:
            bestand = self._bestand()
            if not isinstance(ids, list) or not ids or not all(isinstance(i, str) for i in ids):
                raise Abgelehnt("Bitte mindestens einen Entwurf auswählen")
            eintraege, fehler = {}, []
            for pid in sorted(set(ids)):
                if bestand.entwurf(pid) is None:
                    fehler.append(f"{pid}: kein offener Entwurf")
                    continue
                p = self._aktuell(bestand, pid)
                fehler += [f"{pid}: {f}" for f in self._freigabe_fehler(bestand, p, art="stichprobe", stichprobe="20260101-00000000")]
                eintraege[pid] = kdb.pruefsumme(kdb.inhalt(p))
            if fehler:
                raise Abgelehnt(*fehler)
            for s in bestand.stichproben.values():  # Wer neu zieht, bekommt keine bequemere Auswahl.
                if s["eintraege"] == eintraege and s["freigegeben_am"] is None and not s.get("verworfen_am"):
                    return s
            anzahl = -(-len(eintraege) // kdb.STICHPROBE_ANTEIL)
            heute = datetime.date.today()
            s = {"id": f"{heute:%Y%m%d}-{secrets.token_hex(4)}", "erstellt_am": heute.isoformat(), "eintraege": eintraege,
                 "gezogen": sorted(random.SystemRandom().sample(sorted(eintraege), anzahl)), "gelesen": {},
                 "freigegeben_von": None, "freigegeben_am": None}
            self._schreibe(f"stichproben/{s['id']}.json", s, neu=True)
            return s

    @staticmethod
    def _stichprobe(bestand, sid):
        s = bestand.stichproben.get(sid)
        if s is None:
            raise Abgelehnt("Diese Stichprobe gibt es nicht")
        if s["freigegeben_am"]:
            raise Abgelehnt("Diese Stichprobe ist schon abgeschlossen")
        if s.get("verworfen_am"):
            raise Abgelehnt("Diese Stichprobe wurde verworfen")
        return s

    def _geaendert(self, bestand, s):
        """Einträge, die seit dem Ziehen bearbeitet oder einzeln freigegeben wurden."""
        def gleich(pid, summe):
            try:
                return bestand.entwurf(pid) is not None and kdb.pruefsumme(kdb.inhalt(self._aktuell(bestand, pid))) == summe
            except (KeyError, IndexError, TypeError, AttributeError):  # Der Entwurf ist inzwischen kaputt.
                return False
        return [pid for pid, summe in s["eintraege"].items() if not gleich(pid, summe)]

    def _unveraendert(self, bestand, s, pid):
        if pid in self._geaendert(bestand, s):
            raise Abgelehnt(f"{pid} wurde nach dem Ziehen geändert. Bitte die Stichprobe verwerfen und neu ziehen", konflikt=True)

    def stichprobe_verwerfen(self, sid):
        """Die Datei bleibt als Beleg liegen. Nur möglich, wenn die Freigabe nicht mehr gehen kann."""
        with self.sperre:
            bestand = self._bestand()
            s = self._stichprobe(bestand, sid)
            if not self._geaendert(bestand, s):
                raise Abgelehnt("Diese Stichprobe gilt noch. Bitte lesen statt neu ziehen")
            self._schreibe(f"stichproben/{sid}.json", {**s, "verworfen_am": datetime.date.today().isoformat()})
            return {"id": sid}

    def stichprobe_gelesen(self, sid, pid):
        with self.sperre:
            bestand = self._bestand()
            s = self._stichprobe(bestand, sid)
            if pid not in s["gezogen"]:
                raise Abgelehnt("Dieser Eintrag gehört nicht zur Stichprobe")
            self._unveraendert(bestand, s, pid)
            s["gelesen"][pid] = datetime.datetime.now().astimezone().isoformat(timespec="seconds")
            self._schreibe(f"stichproben/{sid}.json", s)
            return s

    def sammelfreigabe(self, sid, name, datum, luftanhalten=None):
        with self.sperre:
            bestand = self._bestand()
            s = self._stichprobe(bestand, sid)
            name, datum = _name_und_datum(name, datum)
            offen = [pid for pid in s["gezogen"] if pid not in s["gelesen"]]
            if offen:
                raise Abgelehnt("Erst die Stichprobe vollständig öffnen: " + ", ".join(offen))
            fertig = []
            for pid in s["eintraege"]:
                self._unveraendert(bestand, s, pid)
                p = self._als_geprueft(bestand, self._aktuell(bestand, pid), name, datum, art="stichprobe", stichprobe=sid)
                self._pruefe(bestand, p)
                fertig.append(p)
            if luftanhalten is True:
                raise Abgelehnt("Einträge mit Luftanhalten oder schnellem Atmen gibst du einzeln frei")
            self._atemfrage(luftanhalten, [])
            for p in fertig:
                self._gib_frei(bestand, p)
            self._schreibe(f"stichproben/{sid}.json", {**s, "freigegeben_von": name, "freigegeben_am": datum})
            return {"anzahl": len(fertig)}

    # Fähigkeitsbäume. Entwürfe kommen als Datei, hier wird geprüft und freigegeben.
    @staticmethod
    def _baum(alle, bid):
        fehler = alle.entwurf_fehler(bid) if bid in alle.entwuerfe else []
        if fehler:
            raise Abgelehnt(*fehler)
        baum = alle.entwurf(bid) or alle.gueltig(bid)
        if baum is None:
            raise Abgelehnt("Diesen Fähigkeitsbaum gibt es nicht")
        return {**wege.LEER, **baum}

    def _offener_baum(self, alle, bid, stand):
        baum = self._baum(alle, bid)
        if bid not in alle.entwuerfe:
            raise Abgelehnt("Es gibt keinen offenen Entwurf")
        if kdb.pruefsumme(baum) != stand:
            raise Abgelehnt("Der Entwurf wurde inzwischen geändert. Bitte neu laden und noch einmal prüfen", konflikt=True)
        return baum

    @staticmethod
    def _freier_baum(alle, baum, name, datum):
        letzter = alle.gueltig(baum["id"])
        gross, mittel, _ = letzter["version"].split(".") if letzter else (1, -1, 0)
        return {**baum, "status": "geprueft", "version": f"{gross}.{int(mittel) + 1}.0", "geprueft_von": name, "geprueft_am": datum}

    @staticmethod
    def _baum_fehler(alle, baum):
        protokolle = alle.protokolle()
        fehler = wege.baum_fehler(alle.bestand.katalog, baum, protokolle)
        if baum["status"] == "geprueft":
            fehler += [f"Protokoll {pid} ist noch nicht freigegeben" for pid in wege.fehlende_protokolle(baum, protokolle)]
        return fehler

    def _baum_revision(self, alle, baum):
        liste = alle.revisionen.setdefault(baum["id"], [])
        nr, daten = f"{int(liste[-1][0]) + 1 if liste else 1:04d}", wege.huelle(copy.deepcopy(baum))
        self._schreibe(f"{wege.ORDNER}/revisionen/{baum['id']}/{nr}.json", daten, neu=True)
        liste.append((nr, daten))

    def _baumliste(self, bestand):
        alle, liste = wege.Baeume(bestand), []
        for bid in alle.ids():
            try:
                baum = self._baum(alle, bid)
                gueltig = alle.gueltig(bid)
                liste.append({"id": bid, "titel": baum["titel"], "area": baum["area"], "entwurf": bid in alle.entwuerfe, "fehler": [],
                              "gueltig": gueltig and gueltig["status"], "version": gueltig and gueltig["version"],
                              "ruht": bool(gueltig and gueltig["status"] == "geprueft" and wege.fehlende_protokolle(gueltig, alle.protokolle()))})
            except Abgelehnt as fehler:
                liste.append({"id": bid, "titel": bid, "area": None, "entwurf": True, "fehler": fehler.fehler, "gueltig": None, "version": None, "ruht": False})
            except (KeyError, IndexError, TypeError, AttributeError):
                liste.append({"id": bid, "titel": bid, "area": None, "entwurf": True, "fehler": ["Datei ist nicht lesbar"], "gueltig": None, "version": None, "ruht": False})
        return liste

    def baum(self, bid):
        with self.sperre:
            alle = wege.Baeume(self._bestand())
            baum, protokolle, offen = self._baum(alle, bid), alle.protokolle(), bid in alle.entwuerfe
            probe = self._freier_baum(alle, baum, "Probelauf", datetime.date.today().isoformat())
            return {"baum": baum, "stand": kdb.pruefsumme(baum), "entwurf": offen, "gueltig": alle.gueltig(bid),
                    "heikel": wege.ist_heikel(alle.bestand.katalog, baum, protokolle),
                    "protokolle": {pid: protokolle[pid] and {"titel": protokolle[pid]["titel"], "status": protokolle[pid]["status"]}
                                   if pid in protokolle else None for pid in wege.genannte_protokolle(baum)},
                    "freigabe_fehler": self._baum_fehler(alle, probe) if offen else []}

    def baum_fachfreigabe(self, bid, stand, name, datum):
        with self.sperre:
            alle = wege.Baeume(self._bestand())
            baum = self._offener_baum(alle, bid, stand)
            name, datum = _name_und_datum(name, datum)
            if not wege.ist_heikel(alle.bestand.katalog, baum, alle.protokolle()):
                raise Abgelehnt("Dieser Baum braucht keine Fachfreigabe")
            self._schreibe(f"{wege.ORDNER}/fachfreigaben/{bid}.json", {"inhalt": kdb.pruefsumme(wege.inhalt(baum)), "von": name, "am": datum})
            return {"id": bid}

    def baum_freigabe(self, bid, stand, name, datum):
        with self.sperre:
            alle = wege.Baeume(self._bestand())
            entwurf = self._offener_baum(alle, bid, stand)
            baum = self._freier_baum(alle, entwurf, *_name_und_datum(name, datum))
            fehler = self._baum_fehler(alle, baum)
            if fehler:
                raise Abgelehnt(*fehler)
            self._baum_revision(alle, entwurf)
            self._baum_revision(alle, baum)
            for ordner in ("entwuerfe", "fachfreigaben"):
                (self.quelle / wege.ORDNER / ordner / f"{bid}.json").unlink(missing_ok=True)
            return {"id": bid, "version": baum["version"]}

    def baum_rueckzug(self, bid, name, datum, grund):
        with self.sperre:
            alle = wege.Baeume(self._bestand())
            baum = alle.gueltig(bid)
            if baum is None or baum["status"] != "geprueft":
                raise Abgelehnt("Nur ein freigegebener Baum kann zurückgezogen werden")
            name, datum = _name_und_datum(name, datum)
            if not isinstance(grund, str) or regeln.leer(grund):
                raise Abgelehnt("Grund fehlt")
            self._baum_revision(alle, {**baum, "status": "zurueckgezogen", "zurueckgezogen_von": name, "zurueckgezogen_am": datum,
                                       "rueckzug_grund": grund.strip()})
            return {"id": bid}

    # Listen
    def _ergaenze(self, liste, eintrag):
        bestand = self._bestand()
        daten = getattr(bestand, liste)
        daten[liste].append(eintrag)
        fehler = bestand._listen_fehler()
        if fehler:
            raise Abgelehnt(*(re.sub(rf"^{liste}: (\$\.{liste}\[\d+\]\.?)?", "", f) for f in fehler))
        self._schreibe(f"{liste}.json", daten)
        return eintrag

    def thema(self, titel, frage, area, modul, reihe):
        with self.sperre:
            bestand = self._bestand()
            belegt = {t["id"] for t in bestand.themen["themen"]} | set(bestand.ids())
            return self._ergaenze("themen", {
                "id": _frei(_schluessel(str(titel or "")), belegt), "titel": (titel or "").strip(), "frage": (frage or "").strip(),
                "area": area, "modul": modul or None, "reihe": reihe, "angelegt_am": datetime.date.today().isoformat()})

    def neue_quelle(self, quelle):
        with self.sperre:
            if not isinstance(quelle, dict) or regeln.leer(str(quelle.get("titel") or "")):
                raise Abgelehnt("titel: darf nicht leer sein")
            belegt = {q["id"] for q in self._bestand().quellen["quellen"]}
            basis = "-".join(_schluessel(quelle["titel"]).split("-")[:4]) + (f"-{quelle['jahr']}" if quelle.get("jahr") else "")
            return self._ergaenze("quellen", {**quelle, "id": _frei(basis, belegt)})

    def exportiere(self, mit_entwuerfen=False):
        with self.sperre:
            ziel = self.testausgabe if mit_entwuerfen else self.ausgabe
            try:
                ergebnis = export.exportiere(self.quelle, ziel, bool(mit_entwuerfen))
            except kdb.Pruefung as fehler:
                raise Abgelehnt(*str(fehler).splitlines()) from fehler
            return {**ergebnis, "ordner": str(ziel), "manifest": kdb.lade(ziel / "manifest.json")}
