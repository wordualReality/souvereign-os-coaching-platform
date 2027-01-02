import assert from "node:assert/strict";
import test from "node:test";
import { bestwert, bestwerte, leseBezug, leseTag, leseWert, richtungFuer, type Messwert } from "../lib/messwerte.ts";
import { mond, ortFuer, sonne } from "../lib/himmel.ts";
import { liesBrightSky } from "../lib/wetter.ts";
import { freieZeit, lageFuer, waehle, wetterErlaubt, type Lage } from "../lib/draussen.ts";
import { erreichteMeilensteine, rueckblick, rueckblickFuer, zeitraeume, type RueckblickDaten } from "../lib/rueckblick.ts";
import { JE_KLIENT, sichtFuer } from "../lib/sicht.ts";
import type { Step, Store } from "../lib/store.ts";

const zone = "Europe/Berlin", zeit = (iso: string) => ({ jetzt: new Date(iso), zone });
const w = (wert: number, am: string, x = {}): Messwert => ({ id: am + wert, client_id: "lena", groesse_id: "g", wert, am, eingetragen_am: am, ...x });

test("Bestwert mit dem davor, in beide Richtungen, erster Wert und gleicher Wert zählen nicht", () => {
  const liste = [w(5, "2026-12-01"), w(8, "2026-12-08"), w(7, "2026-12-15"), w(8, "2026-12-20"), w(11, "2026-12-22")];
  assert.deepEqual(bestwert({ id: "g", richtung: "mehr" }, liste), { wert: 11, am: "2026-12-22", vorher: { wert: 8, am: "2026-12-08" } });
  assert.equal(bestwerte({ id: "g", richtung: "mehr" }, liste).length, 2);
  assert.equal(bestwert({ id: "g", richtung: "weniger" }, liste), null);
  assert.equal(bestwert({ id: "g", richtung: "weniger" }, [w(80, "2026-12-01"), w(78.5, "2026-12-02")])?.wert, 78.5);
  assert.equal(bestwert({ id: "g", richtung: "keine" }, liste), null);
  assert.equal(bestwert({ id: "g", richtung: "mehr" }, liste.slice(0, 1)), null);
});
test("Eine Korrektur und ein nachgetragener Wert stellen den Bestwert richtig", () => {
  const g = { id: "g", richtung: "mehr" as const }, liste = [w(5, "2026-12-01"), w(80, "2026-12-08"), w(9, "2026-12-15")];
  assert.equal(bestwert(g, liste)?.wert, 80);
  liste[1].wert = 8;
  assert.deepEqual([bestwert(g, liste)?.wert, bestwert(g, liste)?.vorher.wert], [9, 8]);
  assert.equal(bestwert(g, [...liste, w(12, "2026-11-20")]), null);
});
test("Luft anhalten bekommt nie eine Wertung", () => {
  for (const n of ["Luft anhalten", "Atem-Haltezeit", "Atem anhalten in Sekunden", "BOLT-Test"]) assert.equal(richtungFuer(n, "mehr"), "keine", n);
  assert.equal(richtungFuer("Plank halten", "mehr"), "mehr");
  assert.equal(richtungFuer("Gewicht", "quatsch"), "keine");
});
test("Eingaben: Komma und Punkt, keine Zukunft, nur eigene Ziele und Journeys", () => {
  assert.deepEqual([leseWert("72,5"), leseWert("72.5"), leseWert("-3"), leseWert("1e9"), leseWert("abc"), leseWert("")], [72.5, 72.5, -3, null, null, null]);
  assert.deepEqual([leseTag("2027-01-02", "2027-01-02"), leseTag("2027-01-03", "2027-01-02"), leseTag("2026-02-30", "2027-01-02")], ["2027-01-02", null, null]);
  assert.deepEqual(leseBezug("ziel:z1", [{ id: "z1" }], []), { art: "ziel", id: "z1" });
  assert.equal(leseBezug("journey:p", [], [{ program_id: "q" }]), null);
});
test("Ort: nur die Stadt, auch mit Stadtteil, und lieber keiner als der falsche", () => {
  assert.equal(ortFuer("Köln-Ehrenfeld")?.name, "Köln");
  assert.equal(ortFuer("50823 koeln")?.name, "Köln");
  assert.equal(ortFuer("St. Gallen")?.name, "St. Gallen");
  for (const x of ["Frankfurt (Oder)", "Hallein", "Kleinkleckersdorf", "", null]) assert.equal(ortFuer(x), null, String(x));
});
test("Sonne und Mond stimmen mit bekannten Zeiten überein", () => {
  const nah = (d: Date, iso: string) => assert.ok(Math.abs(d.getTime() - Date.parse(iso)) < 6 * 60_000, d.toISOString() + " statt " + iso);
  const berlin = { lat: 52.5, lon: 13.4 };
  nah(sonne("2024-06-20", berlin)!.auf, "2024-06-20T02:43:00Z"); nah(sonne("2024-06-20", berlin)!.unter, "2024-06-20T19:33:00Z");
  nah(sonne("2024-12-21", berlin)!.auf, "2024-12-21T07:15:00Z"); nah(sonne("2024-12-21", berlin)!.unter, "2024-12-21T14:54:00Z");
  assert.equal(mond(new Date("2024-04-08T18:20:00Z")), "Neumond");
  assert.equal(mond(new Date("2025-03-14T07:00:00Z")), "Vollmond");
});
test("Wetterdaten: Unbekanntes ist nicht trocken, Unsinn fällt weg", () => {
  const z = (x: object) => liesBrightSky({ weather: [{ timestamp: "2027-01-02T10:00:00+00:00", ...x }] })[0]?.nass;
  assert.deepEqual([z({ condition: "dry", precipitation: 0 }), z({ condition: "rain", precipitation: null }), z({ precipitation: 0.4 }), z({ precipitation: 0, precipitation_probability: 70 }), z({})], [false, true, true, true, null]);
  assert.deepEqual([liesBrightSky(null), liesBrightSky({ weather: [{ timestamp: "x" }] })], [[], []]);
});
test("Ohne Ja, ohne Ort oder nach einem Widerruf gibt es kein Wetter", () => {
  const a = (x: object) => wetterErlaubt({ wetter_erlaubt: true, e0: { einwilligung: true }, e1: { wohnort: "Köln" }, ...x } as never)?.name ?? null;
  assert.deepEqual([a({}), a({ wetter_erlaubt: false }), a({ wetter_erlaubt: null }), a({ e1: { wohnort: "" } }), a({ e0: { einwilligung: true, widerrufen_am: "x" } })], ["Köln", null, null, null, null]);
});

const st = (id: string, x = {}) => ({ id, title: id, minutes: 20, ort: "", ...x }) as unknown as Step;
const mittag = zeit("2027-01-02T10:00:00Z"), koeln = ortFuer("Köln")!;
const stunden = (nass: boolean | null, temperatur = 5) => Array.from({ length: 5 }, (_, i) => ({ bis: new Date(Date.UTC(2027, 0, 2, 10 + i)).toISOString(), temperatur, nass }));
const lage = (nass: boolean | null, z = mittag, t = 5): Lage => lageFuer(koeln, stunden(nass, t), z);
const runde = st("Runde", { ort: "draussen" }), dehnen = st("Dehnen", { ort: "drinnen" }), lesen = st("Lesen");
const r = (plan: Step, alle: Step[], x: object = {}) => waehle(plan, alle, { lage: lage(false), frei: null, gesperrt: new Set(), alarm: false, zeit: mittag, ...x });

test("Nass tauscht draußen gegen drinnen aus derselben Journey und sagt warum", () => {
  const x = r(runde, [runde, lesen, dehnen], { lage: lage(true) });
  assert.deepEqual([x.schritt?.id, x.statt], ["Dehnen", "Runde"]);
  assert.match(x.grund!, /nass.*drinnen aus derselben Journey/);
  assert.match(r(runde, [runde, lesen], { lage: lage(true) }).grund!, /Entscheide selbst/);
  assert.deepEqual([r(runde, [runde, dehnen]).schritt?.id, r(runde, [runde, dehnen], { lage: lage(null) }).schritt?.id, r(runde, [runde, dehnen], { lage: null }).schritt?.id], ["Runde", "Runde", "Runde"]);
});
test("Dunkelheit, Kälte und Hitze zählen nach den Angaben des Klienten", () => {
  const abend = zeit("2027-01-02T15:40:00Z");
  assert.match(r(runde, [runde, dehnen], { zeit: abend, lage: lageFuer(koeln, null, abend) }).grund!, /dunkel/);
  assert.equal(r(runde, [runde, dehnen], { lage: lage(false, mittag, -5) }).schritt?.id, "Runde");
  assert.equal(r(runde, [runde, dehnen], { lage: lage(false, mittag, -5), angaben: { e1: { kaelte: "halte ich kaum aus" } } }).schritt?.id, "Dehnen");
});
test("Draußen kommt nur nach vorn, wenn der Klient Zeit angibt. Voll heißt kein Vorschlag", () => {
  assert.equal(r(lesen, [lesen, runde]).schritt?.id, "Lesen");
  assert.equal(r(lesen, [lesen, runde], { frei: 30 }).schritt?.id, "Runde");
  assert.equal(r(lesen, [lesen, runde], { frei: 30, lage: lage(true) }).schritt?.id, "Lesen");
  assert.equal(r(lesen, [lesen, runde], { frei: 0 }).schritt, null);
  assert.equal(r(lesen, [lesen, st("Kurz", { minutes: 5 })], { frei: 15 }).schritt?.id, "Kurz");
  assert.match(r(lesen, [lesen], { frei: 15 }).grund!, /kein Schritt dabei/);
});
test("Gegenanzeigen und Alarm gehen vor", () => {
  assert.equal(r(runde, [runde, dehnen], { lage: lage(true), gesperrt: new Set(["Dehnen"]) }).schritt?.id, "Runde");
  assert.equal(r(lesen, [lesen, runde], { frei: 30, gesperrt: new Set(["Runde"]) }).schritt?.id, "Lesen");
  const x = r(runde, [runde, dehnen], { lage: lage(true), alarm: true });
  assert.deepEqual([x.schritt?.id, x.grund], ["Runde", null]);
});
test("Freie Zeit gilt drei Stunden, „voll“ bis zum Tagesende", () => {
  const f = (minuten: number, seit: string) => freieZeit([{ client_id: "lena", minuten, seit }], "lena", mittag);
  assert.deepEqual([f(30, "2027-01-02T08:00:00Z"), f(30, "2027-01-02T06:00:00Z"), f(0, "2027-01-02T01:00:00Z"), f(0, "2027-01-01T20:00:00Z")], [30, null, 0, null]);
});

const phase = [{ id: "a", title: "A", goal: "" }];
const schritt = (id: string, cadence: string) => ({ id, title: id, body: "", video_url: null, minutes: 5, phase_id: "a", cadence });
const program = { id: "p", title: "Abende", phases: phase, steps: [schritt("eins", "einmalig"), schritt("gehen", "taeglich"), schritt("drei", "einmalig"), schritt("vier", "einmalig")], version: 1 };
const c = (step_id: string, tag: string, rating: string | null = null) => ({ client_id: "lena", program_id: "p", step_id, completed_at: tag + "T09:00:00Z", note: "", rating });
const daten = (completions: object[], x = {}): RueckblickDaten => ({
  clientId: "lena", completions: completions as never, groessen: [{ id: "g", client_id: "lena", name: "Klimmzüge", einheit: "", richtung: "mehr", bezug: null, geteilt: true, created_at: "" }],
  werte: [w(5, "2026-12-10"), w(6, "2026-12-22"), w(7, "2026-12-23")], akut: [{ id: "u", client_id: "lena", protocol_id: "atem", started_at: "2026-12-22T09:00:00Z", before: 8, after: 4, note: "", seen_by_coach: true }],
  protokolle: [{ id: "atem", title: "Ruhig atmen" }], titel: (_p, s) => s, zeit: zeit("2026-12-31T12:00:00Z"),
  journeys: [{ assignment: { id: "z", client_id: "lena", program_id: "p", version: 1, assigned_at: "2026-12-07T08:00:00Z", wechsel: [{ version: 1, am: "2026-12-07T08:00:00Z" }] }, program: program as never, versionen: [{ ...program, journey_id: "p", published_at: "" }] as never }], ...x });

test("Der Wochenrückblick nennt Getanes, Meilenstein, Bestwert, was half und höchstens eine Anpassung", () => {
  const d = daten([c("eins", "2026-12-08"), c("gehen", "2026-12-21", "passend"), c("gehen", "2026-12-22", "leicht")]), { art, r: x } = rueckblickFuer(d, undefined);
  assert.deepEqual([art, x.von, x.bis], ["letzte", "2026-12-21", "2026-12-27"]);
  assert.deepEqual(x.getan, [{ titel: "gehen", tage: 2 }]);
  assert.deepEqual(x.meilensteine.map(m => [m.percent, m.am]), [[50, "2026-12-21"]]);
  assert.deepEqual(x.bestwerte.map(b => [b.wert, b.vorher.wert]), [[7, 6]]);
  assert.deepEqual(x.half, ["„Ruhig atmen“: danach 4 statt 8", "„gehen“: 2-mal als passend oder leicht bewertet"]);
  assert.match(x.anpassung!, /„gehen“ ging 2 von 7-mal/);
  assert.match(rueckblick(daten([c("gehen", "2026-12-21", "zu_viel")]), "2026-12-21", "2026-12-27").anpassung!, /einmal zu viel/);
});
test("Der Rückblick am Meilenstein beginnt nach dem vorigen, und mehrere an einem Tag sind einer", () => {
  const d = daten([c("eins", "2026-12-08"), c("gehen", "2026-12-10"), c("gehen", "2026-12-21"), c("drei", "2026-12-21"), c("vier", "2026-12-21")]);
  assert.deepEqual(erreichteMeilensteine(d.journeys[0], d.completions, zone).map(m => [m.percent, m.am]), [[25, "2026-12-08"], [50, "2026-12-10"], [100, "2026-12-21"]]);
  assert.deepEqual(zeitraeume(d).meilenstein, { von: "2026-12-11", bis: "2026-12-21", anlass: "100 % in „Abende“" });
  assert.equal(zeitraeume(daten([])).meilenstein, null);
  assert.equal(rueckblickFuer(daten([]), "meilenstein").art !== "meilenstein", true);
});
test("Der Coach bekommt nur freigegebene Messgrößen samt Werten und nie die freie Zeit", () => {
  const leer = Object.fromEntries([...JE_KLIENT, "programs", "journey_versions", "journey_drafts"].map(k => [k, []]));
  const g = (id: string, geteilt: boolean) => ({ id, client_id: "lena", geteilt });
  const s = { ...leer, clients: [{ id: "lena" }], betreuung: [], journey_besitzer: {}, coach_profile: null, coach_profile_weitere: {}, messgroessen: [g("g", true), g("h", false)], messwerte: [w(1, "2027-01-01"), w(2, "2027-01-01", { groesse_id: "h" })], freie_zeit: [{ client_id: "lena", minuten: 0, seit: "" }] } as unknown as Store;
  const sieht = (x: Store, wer: object) => { const d = sichtFuer(x, { wer: wer as never, erstes: "mara", tag: "2027-01-02" }).daten; return [d.messgroessen.length, d.messwerte.length, d.freie_zeit.length]; };
  assert.deepEqual(sieht(s, { art: "coach", id: "mara" }), [1, 1, 0]);
  assert.deepEqual(sieht(s, { art: "klient", id: "lena" }), [2, 2, 1]);
  assert.deepEqual(sieht({ ...s, assessments: [{ client_id: "lena", e0: { widerrufen_am: "2027-01-01" } }] } as unknown as Store, { art: "coach", id: "mara" }), [0, 0, 0]);
});
