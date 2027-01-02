import assert from "node:assert/strict";
import { test } from "node:test";
import { MELDUNG, ERINNERUNG, standardWahl, type FensterAntwort } from "../lib/fenster.ts";
import { fensterDer, meldungenJetzt, meldungJetzt, TOENE, vorgabe, type Anlass, type MeldungWahl } from "../lib/meldung.ts";

const zone = "Europe/Berlin", um = (iso: string) => ({ jetzt: new Date(iso + "+01:00"), zone });
const w = (x: Partial<MeldungWahl> = {}): MeldungWahl => ({ an: true, um: "18:00", ton: "sanft", ...x });
const a = (x: Partial<Anlass> = {}): Anlass => ({ offen: 2, begonnen: false, vomCoach: null, letzterEintrag: "2027-01-04T08:00:00Z", ...x });
const FEHLT = /fehl|vergess|verpass|versäum|nicht gemacht|noch nicht|ausgelassen|nur \d|überfällig|schon wieder|seit \d+ tag/i;
const abend = um("2027-01-04T18:30");

test("Abschaltbar, erst ab der gewählten Zeit, nachts nie, nicht nach erledigtem Fenster", () => {
  const m = (x: Partial<MeldungWahl>, y: Partial<Anlass> = {}, z = abend) => meldungJetzt(w(x), a(y), z, []);
  assert.ok(m({}));
  assert.deepEqual([m({ an: false }), m({}, {}, um("2027-01-04T17:59")), m({}, {}, um("2027-01-04T22:00")), m({ um: "07:00" }, {}, um("2027-01-04T06:59")), m({}, { begonnen: true, vomCoach: "2027-01-04T15:00:00Z" }), m({}, { offen: 0 })], [null, null, null, null, null, null]);
});
test("Der Einstieg bestimmt den Ton, nicht die Menge", () => {
  assert.deepEqual([vorgabe("klar", "morgens"), vorgabe(undefined, undefined)], [{ an: true, um: "08:00", ton: "klar" }, { an: true, um: "18:00", ton: "sanft" }]);
  const [sanft, klar, selbst] = TOENE.map(t => meldungJetzt(w({ ton: t.v }), a(), abend, []));
  assert.match(sanft!, /wenn du magst/); assert.match(klar!, /^Zeit für/); assert.equal(selbst, null);
  assert.equal(meldungJetzt(w({ ton: "selbst" }), a({ vomCoach: "2027-01-04T15:00:00Z" }), abend, []), "Dein Coach hat dir geschrieben.");
  assert.equal(fensterDer(w({ um: "08:00" })), "morgens");
});
test("Nach einer Pause heißt es „Weiter ab heute“, eine Nachricht vom Coach steht nur einmal dabei", () => {
  const alt = { letzterEintrag: "2026-12-20T08:00:00Z", vomCoach: "2027-01-03T08:00:00Z" };
  assert.equal(meldungJetzt(w({ ton: "klar" }), a(alt), abend, []), "Weiter ab heute. Dein Coach hat dir geschrieben.");
  assert.equal(meldungJetzt(w({ ton: "klar" }), a(alt), abend, [{ tag: "2027-01-03", frage: MELDUNG, am: "2027-01-03T17:00:00Z" }]), "Weiter ab heute.");
});
test("30 Tage, volle und leere Daten: nie mehr als zwei Meldungen am Tag, nachts keine, keine erwähnt Fehlendes", () => {
  let gesamt = 0;
  for (const voll of [true, false]) for (const ton of TOENE) for (const zeit of ["07:00", "08:00", "12:30", "18:00", "21:30"]) for (const eigene of ["07:30", "18:00", "21:30", "23:00"]) {
    const antworten: FensterAntwort[] = [], wahl = w({ ton: ton.v, um: zeit }), fw = { ...standardWahl("k"), erinnerung: { was: "Brauche ich eine Pause", um: eigene } };
    let letzter: string | null = voll ? "2027-01-01T08:00:00Z" : null, coach: string | null = null;
    for (let tag = 0; tag < 30; tag++) {
      const d = new Date(Date.UTC(2027, 0, 2 + tag)).toISOString().slice(0, 10);
      let n = 0, art: string[] = [];
      if (tag % 4 === 0) coach = d + "T09:00:00Z";
      for (let h = 0; h < 24; h++) for (const min of ["00", "30"]) {
        const z = um(d + "T" + String(h).padStart(2, "0") + ":" + min), am = z.jetzt.toISOString();
        const offen = h >= 4 && h < 12 || h >= 17 ? 3 : null, begonnen = voll && tag % 2 === 1 && h >= 7;
        for (const m of meldungenJetzt(fw, wahl, { offen, begonnen, vomCoach: coach && coach <= am ? coach : null, letzterEintrag: letzter }, z, antworten)) {
          assert.ok(h >= 7 && h < 22, "nachts: " + m.text); assert.ok(!FEHLT.test(m.text), m.text);
          antworten.push({ id: am, client_id: "k", tag: d, fenster: "abends", frage: m.art === "meldung" ? MELDUNG : ERINNERUNG, text: "", wert: "", am });
          n++; gesamt++; art.push(m.art);
        }
        if (begonnen) letzter = am;
      }
      assert.ok(n <= 2 && new Set(art).size === art.length, d + ": " + art);
    }
  }
  assert.ok(gesamt > 1000);
});
