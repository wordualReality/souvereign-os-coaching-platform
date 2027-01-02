import assert from "node:assert/strict";
import test from "node:test";
import * as F from "../lib/fenster.ts";
import { sichtFuer } from "../lib/sicht.ts";
import type { Program, Step, StepCompletion, Store } from "../lib/store";

const zone = "Europe/Berlin", um = (uhr: string, tag = "2027-01-04") => ({ jetzt: new Date(tag + "T" + uhr + ":00+01:00"), zone });
const schritt = (id: string): Step => ({ id, title: "Schritt " + id, body: "", video_url: null, minutes: 5, phase_id: "a", cadence: "taeglich", area: "body" });
const journey = (id: string) => ({ program: { id, steps: [schritt(id + "1"), schritt(id + "2")], phases: [] } as unknown as Program, faellig: [schritt(id + "1"), schritt(id + "2")] });
const haken = (p: string, st: string, tag: string, mehr = {}): StepCompletion => ({ client_id: "k", program_id: p, step_id: st, completed_at: tag + "T12:00:00Z", note: "", ...mehr });
const frage = (id: string, fenster: F.Fenster = "abends"): F.CoachFrage => ({ id, client_id: "k", text: "Frage " + id, fenster, art: "janein", created_at: "", beendet_am: null });
const antwort = (f: string, mehr: Partial<F.FensterAntwort> = {}): F.FensterAntwort => ({ id: f, client_id: "k", tag: "2027-01-04", fenster: "abends", frage: f, text: "", wert: "x", am: "", ...mehr });
const ziel = (id: string) => ({ id, area: "body" as const, ziel: "Ziel " + id, warum: "", zeit_pro_woche_min: 0 });
const lage = (mehr: Partial<F.Lage> = {}): F.Lage => ({ fenster: "abends", tag: "2027-01-04", zeit: um("20:00"), alarm: false, journeys: [], completions: [], anfragen: [], ziele: [], coachfragen: [], antworten: [], reize: [], ...mehr });
/** Alles eingeschaltet: drei Journeys, drei Coachfragen, ein unbewerteter Schritt, zwei Ziele. */
const voll = (mehr: Partial<F.Lage> = {}) => lage({ journeys: [journey("a"), journey("b"), journey("c")], completions: [haken("a", "a2", "2027-01-04")], coachfragen: [frage("1"), frage("2"), frage("3"), frage("4", "morgens")], ziele: [ziel("x"), ziel("y")], ...mehr });
const ids = (l: F.Lage, stumm?: string[]) => F.fragenJetzt(l, stumm).map(k => k.frage);

test("Mit allem eingeschaltet bleiben es drei Fragen je Fenster, nach Rang", () => {
  assert.deepEqual(ids(voll()), ["getan", "zustand", "coach:1"]);
  const morgens = ids(voll({ fenster: "morgens", zeit: um("08:00") }));
  assert.deepEqual(morgens.slice(0, 2), ["zustand", "coach:4"]);
  assert.match(morgens.slice(2).join(), /^ziel:[xy]$/);
});
test("Nie rückt eine vierte Frage nach, auch nicht nach Übergangenem", () => {
  let antworten: F.FensterAntwort[] = [], gefragt = 0;
  for (let k = F.fragenJetzt(voll())[0]; k; k = F.fragenJetzt(voll({ antworten }))[0]) { gefragt++; antworten = [...antworten, antwort(k.frage, { wert: gefragt % 2 ? "" : "ja" })]; }
  assert.equal(gefragt, 3);
});
test("Eine neu angemeldete Funktion muss sich den Platz verdienen und kann die Grenze nicht heben", () => {
  const neu = (rang: number) => () => [1, 2, 3, 4].map(n => ({ frage: "neu" + n, rang, fenster: ["abends" as const], text: "", art: "satz" as const, optionen: [], sicht: "privat" as const }));
  assert.deepEqual(F.fragenJetzt(voll(), [], [...F.QUELLEN, neu(9)]).map(k => k.frage), ["getan", "zustand", "coach:1"]);
  assert.deepEqual(F.fragenJetzt(voll(), [], [...F.QUELLEN, neu(F.RANG.vorbereitung)]).map(k => k.frage), ["neu1", "neu2", "neu3"]);
});
test("„Reicht für heute“ schließt nur dieses Fenster", () => {
  assert.deepEqual(ids(voll({ antworten: [antwort(F.GENUG)] })), []);
  assert.equal(ids(voll({ fenster: "morgens", antworten: [antwort(F.GENUG)] })).length, 3);
  assert.equal(ids(voll({ antworten: [antwort(F.GENUG, { tag: "2027-01-03" })] })).length, 3);
});
test("Abgestelltes und Beendetes kommt nicht, im Alarm keine Frage zu Zielen", () => {
  assert.deepEqual(ids(voll(), ["zustand", "coach:1"]), ["getan", "coach:2", "coach:3"]);
  assert.deepEqual(ids(lage({ coachfragen: [{ ...frage("1"), beendet_am: "x" }] })), ["zustand"]);
  assert.ok(!ids(lage({ fenster: "morgens", alarm: true, ziele: [ziel("x")] })).some(x => x.startsWith("ziel")));
});
test("Was an zehn von vierzehn Tagen läuft, wird nicht mehr abgefragt", () => {
  const tage = (n: number) => Array.from({ length: n }, (_, i) => haken("a", "a1", new Date(Date.parse("2027-01-03") - i * 864e5).toISOString().slice(0, 10)));
  const offen = (n: number) => F.fragenJetzt(lage({ journeys: [journey("a")], completions: tage(n) })).find(k => k.frage === "getan")!.optionen.map(o => o.v);
  assert.deepEqual(offen(9), ["s:a:a1", "s:a:a2"]);
  assert.deepEqual(offen(10), ["s:a:a2"]);
});
test("Nach einer Lücke gibt es keinen Satz über Fehlendes", () => {
  for (let i = 0; i < 30; i++) {
    const tag = new Date(Date.parse("2027-01-04") + i * 864e5).toISOString().slice(0, 10);
    for (const fenster of ["morgens", "abends"] as const) {
      const fragen = F.fragenJetzt(voll({ fenster, tag, zeit: um("20:00", tag), completions: [] }));
      assert.ok(fragen.length <= 3);
      assert.ok(!/vergessen|verpasst|fehlt|nicht gemacht|seit \d/i.test(JSON.stringify(fragen)));
    }
  }
});
test("Fenster folgen der Uhr und der Wahl des Klienten", () => {
  const f = (uhr: string, w: F.Wahl = "beide") => F.fensterJetzt(um(uhr), w);
  assert.deepEqual(["03:59", "04:00", "11:59", "12:00", "16:59", "17:00", "23:59"].map(u => f(u)), [null, "morgens", "morgens", null, null, "abends", "abends"]);
  assert.deepEqual([f("08:00", "abends"), f("20:00", "abends"), f("20:00", "keins")], [null, "abends", null]);
});
test("Angenommen wird nur, was angeboten wurde", () => {
  const k = F.fragenJetzt(voll());
  assert.equal(F.leseAntwort(k[0], ["s:a:a1", "s:fremd:1"]), "s:a:a1");
  assert.equal(F.leseAntwort(k[0], []), "nichts");
  assert.equal(F.leseAntwort(k[1], ["9"]), null);
  assert.equal(F.leseAntwort({ ...k[1], art: "satz" }, ["  "]), null);
});
test("Die eigene Erinnerung kommt zwei Stunden lang, einmal am Tag und nur auf Wunsch", () => {
  const w = { ...F.standardWahl("k"), erinnerung: { was: "Pause", um: "12:30" } }, e = (uhr: string, a: F.FensterAntwort[] = []) => F.erinnerungJetzt(w, um(uhr), a);
  assert.deepEqual([e("12:29"), e("12:30"), e("14:29"), e("14:30"), e("13:00", [antwort(F.ERINNERUNG)])], [null, "Pause", "Pause", null, null]);
  assert.equal(F.erinnerungJetzt(F.standardWahl("k"), um("12:30"), []), null);
  assert.equal(ids(voll({ antworten: [antwort(F.ERINNERUNG)] })).length, 3);
  assert.deepEqual(["12:30", "24:00", "7:5", ""].map(F.leseUhr), ["12:30", null, null, null]);
});
test("Der Coach sieht nur Antworten auf seine Fragen, nie Übergangenes oder die Einstellung", () => {
  const leer = new Proxy({}, { get: () => [] }) as Record<string, unknown[]>;
  const st = { ...Object.fromEntries(["assignments", "step_completions", "steps_nicht_geteilt", "step_reflections", "session_preps", "messages", "onboarding_sessions", "acute_uses", "assessments", "coach_notes", "kdb_anfragen", "essen", "reize", "reiz_wahl", "betreuung_entscheidungen", "schritt_anpassungen", "vorbereitet", "muster", "woche_erledigt", "stand_einwaende", "sov_importe", "einstufungen", "messgroessen", "messwerte", "freie_zeit", "lernwahlen", "fenster_fragen", "programs", "journey_versions", "journey_drafts"].map(k => [k, leer[k]])),
    clients: [{ id: "k" }], betreuung: [], journey_besitzer: {}, coach_profile: null, coach_profile_weitere: {}, fenster_wahl: [F.standardWahl("k")],
    fenster_antworten: [antwort("zustand"), antwort("coach:1"), antwort("coach:2", { wert: "" }), antwort(F.GENUG, { wert: "" })] } as unknown as Store;
  const sieht = (wer: object) => { const d = sichtFuer(st, { wer: wer as never, erstes: "mara", tag: "2027-01-04" }).daten; return [d.fenster_antworten.map(a => a.frage), d.fenster_wahl.length]; };
  assert.deepEqual(sieht({ art: "coach", id: "mara" }), [["coach:1"], 0]);
  assert.deepEqual(sieht({ art: "klient", id: "k" }), [["zustand", "coach:1", "coach:2", F.GENUG], 1]);
});
