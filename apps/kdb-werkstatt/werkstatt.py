#!/usr/bin/env python3
"""KDB-Werkstatt: kleiner Server nur für diesen Rechner. Kein Netzzugriff nach außen."""
import argparse
import inspect
import json
import sys
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

HIER = Path(__file__).resolve().parent
try:
    from ablage import REPO, Abgelehnt, Ablage, kdb
except ModuleNotFoundError as fehlt:
    sys.exit(f"Es fehlt das Paket {fehlt.name}. Bitte zuerst Befehl 1 und 2 aus apps/kdb-werkstatt/README.md ausführen.")

STATISCH = {"/": ("index.html", "text/html"), "/app.js": ("app.js", "text/javascript"), "/stil.css": ("stil.css", "text/css"),
            "/symbole.svg": ("symbole.svg", "image/svg+xml"), "/bezeichnungen.json": ("bezeichnungen.json", "application/json")}
SCHREIBEN = {"speichern", "fachfreigabe", "freigabe", "rueckzug", "stichprobe_ziehen", "stichprobe_gelesen", "stichprobe_verwerfen", "sammelfreigabe",
             "thema", "neue_quelle", "exportiere", "baum_fachfreigabe", "baum_freigabe", "baum_rueckzug",
             "sperren_pruefen", "videos", "anfrage", "anliegen_freigabe", "anliegen_rueckzug", "programme", "programm_freigabe", "programm_rueckzug", "artikel", "artikel_freigabe", "artikel_rueckzug", "pflanzen", "pflanze_freigabe", "pflanze_rueckzug", "stufe", "grundpfeiler_freigabe"}
GRENZE = 1_000_000


class Anfrage(BaseHTTPRequestHandler):
    ablage = None

    def log_message(self, *_):
        pass

    def _antwort(self, code, daten, art="application/json"):
        inhalt = daten if isinstance(daten, bytes) else json.dumps(daten, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", f"{art}; charset=utf-8")
        self.send_header("Content-Length", str(len(inhalt)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(inhalt)

    def _eigene_seite(self):
        """Fremde Webseiten im selben Browser dürfen hier weder lesen noch freigeben."""
        port = self.server.server_address[1]
        erlaubt = {f"127.0.0.1:{port}", f"localhost:{port}"}
        herkunft = self.headers.get("Origin")
        return self.headers.get("Host") in erlaubt and (herkunft is None or herkunft.removeprefix("http://") in erlaubt)

    def _fuehre_aus(self, aktion):
        try:
            self._antwort(200, aktion())
        except Abgelehnt as fehler:
            self._antwort(409 if fehler.konflikt else 422, {"fehler": fehler.fehler})
        except kdb.Pruefung as fehler:
            self._antwort(422, {"fehler": str(fehler).splitlines()})
        except (AttributeError, KeyError, TypeError):
            self._antwort(400, {"fehler": ["Die Eingabe hat nicht die erwartete Form"]})
        except OSError as fehler:
            self._antwort(500, {"fehler": [f"Datei konnte nicht geschrieben oder gelesen werden: {fehler.strerror}"]})

    def do_GET(self):
        if not self._eigene_seite():
            return self._antwort(403, {"fehler": ["Nur von diesem Rechner"]})
        pfad = unquote(urlsplit(self.path).path)
        if pfad in STATISCH:
            name, art = STATISCH[pfad]
            return self._antwort(200, (HIER / "statisch" / name).read_bytes(), art)
        teile = pfad.strip("/").split("/")
        if teile == ["api", "stand"]:
            return self._fuehre_aus(self.ablage.stand)
        if len(teile) == 3 and teile[0] == "api" and teile[1] in ("protokoll", "recherche", "baum"):
            return self._fuehre_aus(lambda: getattr(self.ablage, teile[1])(teile[2]))
        return self._antwort(404, {"fehler": ["Seite nicht gefunden"]})

    def do_POST(self):
        if not self._eigene_seite() or self.headers.get_content_type() != "application/json":
            return self._antwort(403, {"fehler": ["Nur aus der Werkstatt"]})
        name = urlsplit(self.path).path.removeprefix("/api/")
        if name not in SCHREIBEN:
            return self._antwort(404, {"fehler": ["Aktion nicht gefunden"]})
        try:
            laenge = int(self.headers.get("Content-Length", ""))
            if not 0 <= laenge <= GRENZE:
                raise ValueError
            daten = json.loads(self.rfile.read(laenge))
            aktion = getattr(self.ablage, name)
            inspect.signature(aktion).bind(**daten)
        except (ValueError, TypeError):
            return self._antwort(400, {"fehler": ["Anfrage ist unvollständig oder zu groß"]})
        return self._fuehre_aus(lambda: aktion(**daten))


def baue_server(ablage, port=0):
    klasse = type("AnfrageMitAblage", (Anfrage,), {"ablage": ablage})
    return ThreadingHTTPServer(("127.0.0.1", port), klasse)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8787)
    parser.add_argument("--ohne-browser", action="store_true")
    parser.add_argument("--quelle", type=Path, default=REPO / "kdb/katalog/quelle")
    parser.add_argument("--ausgabe", type=Path, default=REPO / "kdb/katalog/ausgabe")
    parser.add_argument("--testausgabe", type=Path, default=HIER / "testausgabe")
    parser.add_argument("--arcava", type=Path, help="Datei store.json von Arcava auf diesem Rechner, zeigt deren Fragen ohne Antwort unter Themen")
    args = parser.parse_args(argv)
    try:
        server = baue_server(Ablage(args.quelle, args.ausgabe, args.testausgabe, args.arcava), args.port)
    except OSError:
        sys.exit(f"Anschluss {args.port} ist belegt. Läuft die Werkstatt schon? Sonst: --port {args.port + 1}")
    adresse = f"http://127.0.0.1:{server.server_address[1]}/"
    print(f"Werkstatt läuft: {adresse}  Beenden mit Strg+C", flush=True)
    if not args.ohne_browser:
        threading.Timer(0.5, webbrowser.open, [adresse]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("Beendet")


if __name__ == "__main__":
    main()
