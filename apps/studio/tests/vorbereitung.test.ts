import assert from "node:assert/strict";
import { test } from "node:test";
import { fragenJetzt, type Lage } from "../lib/fenster.ts";
import { musterFuer, musterSatz, offeneMuster, type MusterAntwort } from "../lib/muster.ts";
import { sichtFuer } from "../lib/sicht.ts";
import { coachSicht } from "../lib/teilen.ts";
import { fuerSchritt, istVorbereitet, leseVorbereitung, leseWennDann, offenePunkte, punktText, satz, type Vorbereitung } from "../lib/vorbereitung.ts";
import type { Assignment, JourneyVersion, Program, Step, StepCompletion, Store } from "../lib/store";

const zone = "Europe/Berlin", am = (tag: string, h = "19") => ({ jetzt: new Date(tag + "T" + h + ":00:00+01:00"), zone });
const v: Vorbereitung = { schritte: ["Tasche am Vorabend packen"], dauer_min: 2, vorlauf: "vorabend", tage: null };
const st = (id: string, x: Partial<Step> = {}): Step => ({ id, title: id, body: "", video_url: null, minutes: 5, phase_id: "a", cadence: "taeglich", ...x });
const c = (step_id: string, tag: string, h = "10"): StepCompletion => ({ client_id: "lena", program_id: "p", step_id, completed_at: tag + "T" + h + ":00:00Z", note: "" }) as StepCompletion;
const haken = (tag: string) => ({ id: "h", client_id: "lena", program_id: "p", step_id: "kraft", am: tag + "T18:30:00Z" });

test("Eingaben: höchstens drei Zeilen, ein halber Satz ist keiner", () => {
  assert.deepEqual(leseVorbereitung({ zeilen: " a \n\nb\nc\nd", vorlauf: "quatsch", minuten: "0" }), { schritte: ["a", "b", "c"], dauer_min: null, vorlauf: "vorabend", tage: null });
  assert.equal(leseVorbereitung({ zeilen: " \n", vorlauf: "vorabend", minuten: "2" }), null);
  assert.equal(leseVorbereitung({ zeilen: "a", vorlauf: "tage_vorher", minuten: "" }, { ...v, tage: 3 })!.tage, 3);
  assert.equal(leseWennDann("es regnet", " "), null);
  assert.equal(satz(leseWennDann("Wenn es regnet,", "dann gehe ich rein.")!), "Wenn es regnet, dann gehe ich rein.");
});
test("Die Fassung des Klienten geht vor, eine leere heißt ohne Vorbereitung", () => {
  const vom = { vorbereitung: v, wenn_dann: { wenn: "a", dann: "b" } }, eigen = { client_id: "lena", program_id: "p", step_id: "kraft", am: "" };
  assert.deepEqual(fuerSchritt(vom, undefined), { vorbereitung: v, wennDann: vom.wenn_dann });
  assert.deepEqual(fuerSchritt(vom, { ...eigen, vorbereitung: ["Schuhe"], wenn_dann: null }).vorbereitung, { ...v, schritte: ["Schuhe"] });
  assert.equal(fuerSchritt(vom, { ...eigen, vorbereitung: [], wenn_dann: null }).vorbereitung, null);
});
test("Vorbereitet gilt, bis der Schritt an einem späteren Tag gemacht ist", () => {
  assert.ok(istVorbereitet(v, [haken("2027-01-04")], [c("kraft", "2027-01-04")], am("2027-01-05")));
  assert.ok(!istVorbereitet(v, [haken("2027-01-04")], [c("kraft", "2027-01-05")], am("2027-01-05")));
  assert.ok(!istVorbereitet({ vorlauf: "gleicher_tag" }, [haken("2027-01-04")], [], am("2027-01-05")));
});
test("Am Vorabend steht eine Karte mit höchstens drei Punkten, ohne Vorhaben keine", () => {
  const program = { id: "p", title: "P", description: "", phases: [], created_at: "", version: 1, steps: [] } as unknown as Program, x = { clientId: "lena", anpassungen: [], vorbereitet: [], completions: [], zeit: am("2027-01-04") };
  const punkte = offenePunkte([{ program, faellig: ["kraft", "a", "b", "c"].map(i => st(i, { vorbereitung: v })) }, { program, faellig: [st("ohne"), st("morgens", { vorbereitung: { ...v, vorlauf: "gleicher_tag" } })] }], "vorher", x);
  assert.equal(punkte.length, 4);
  assert.equal(punktText(punkte[0]), "Tasche am Vorabend packen. Für „kraft“, 2 Min");
  const lage = { fenster: "abends", tag: "2027-01-04", zeit: x.zeit, alarm: false, journeys: [], completions: [], anfragen: [], ziele: [], coachfragen: [], antworten: [], reize: [] } as Lage;
  const f = fragenJetzt({ ...lage, vorzubereiten: punkte });
  assert.deepEqual([f[0].frage, f[0].optionen.length, f.length], ["vorbereitung", 3, 2]);
  assert.ok(!fragenJetzt({ ...lage, vorzubereiten: [] }).some(k => k.frage === "vorbereitung"));
  assert.equal(offenePunkte([{ program, faellig: [st("kraft", { vorbereitung: v })] }], "vorher", { ...x, vorbereitet: [haken("2027-01-04")] }).length, 0);
});

// Zehn Tage ab dem 04.01.: an vier Tagen Training, Kochen fällt dort dreimal aus, sonst einmal von sechs. gehen belegt die übrigen Tage.
const steps = [st("kochen"), st("gehen"), st("training", { cadence: "mehrmals_woche" })], tage = Array.from({ length: 10 }, (_, i) => "2027-01-" + String(i + 5).padStart(2, "0"));
const plan = (fehl: number) => [...tage.map(t => c("gehen", t)), ...tage.slice(0, 4).map(t => c("training", t)), ...tage.filter((_, i) => i >= fehl && i !== 9).map(t => c("kochen", t))];
const daten = (completions: StepCompletion[]) => ({ clientId: "lena", assignments: [{ id: "x", client_id: "lena", program_id: "p", version: 1, assigned_at: "2027-01-04T08:00:00Z", wechsel: [{ version: 1, am: "2027-01-04T08:00:00Z" }] }] as Assignment[],
  versionen: [{ journey_id: "p", version: 1, published_at: "", title: "P", description: "", phases: [{ id: "a", title: "A", goal: "" }], steps }] as unknown as JourneyVersion[], completions, anfragen: [], antworten: [], zeit: am("2027-01-15") });
test("Muster 3 von 4 gegen 1 von 6 mit beiden Zahlen, mit zwei Fällen keines", () => {
  const m = musterFuer(daten(plan(3)));
  assert.equal(m.length, 1);
  assert.equal(musterSatz(m[0]), "An Tagen mit „training“ fiel „kochen“ 3 von 4 Mal aus, sonst 1 von 6 Mal.");
  assert.deepEqual(musterFuer(daten(plan(2))), []);
});
test("Kein Muster, wenn die anderen Tage durch nichts belegt sind", () => assert.deepEqual(musterFuer(daten(plan(3).filter(x => x.step_id !== "gehen"))), []));
test("„Stimmt nicht“ bleibt weg, bis drei Fälle dazukommen. Geteiltes behält seine Zahlen", () => {
  const [m] = musterFuer(daten(plan(3))), a = (x: Partial<MusterAntwort>): MusterAntwort => ({ ...m, id: "m", client_id: "lena", antwort: "nein", geteilt: false, am: "", ...x });
  assert.deepEqual(offeneMuster([m], [a({})]), []);
  assert.equal(offeneMuster([{ ...m, fehl: 6 }], [a({})])[0].antwort, null);
  assert.equal(offeneMuster([{ ...m, fehl: 5 }], [a({ antwort: "stimmt", geteilt: true })])[0].m.fehl, 3);
  assert.equal(offeneMuster([], [a({ antwort: "stimmt", geteilt: true })]).length, 1);
});
test("Der Coach sieht nur Geteiltes, nach jedem Widerruf nichts mehr", () => {
  const leer = Object.fromEntries(["assignments", "step_completions", "steps_nicht_geteilt", "step_reflections", "session_preps", "messages", "onboarding_sessions", "acute_uses", "coach_notes", "kdb_anfragen", "essen", "sov_importe", "einstufungen", "woche_erledigt", "stand_einwaende", "messgroessen", "messwerte", "freie_zeit", "lernwahlen", "fenster_wahl", "fenster_antworten", "fenster_fragen", "reize", "reiz_wahl", "betreuung_entscheidungen", "programs", "journey_versions", "journey_drafts", "betreuung"].map(k => [k, []]));
  const s = (geteilt: boolean, e0: object, x: object = {}) => ({ ...leer, clients: [{ id: "lena" }], journey_besitzer: {}, coach_profile_weitere: {}, coach_profile: null, assessments: [{ client_id: "lena", e0 }], schritt_anpassungen: [{ client_id: "lena" }], vorbereitet: [haken("2027-01-04")], muster: [{ client_id: "lena", x: "s:p:training", y: "s:p:kochen", geteilt }], ...x }) as unknown as Store;
  const coach = (x: Store) => coachSicht(sichtFuer(x, { wer: { art: "coach", id: "mara" }, erstes: "mara", tag: "2027-01-05" }).daten), an = { einwilligung: true };
  assert.deepEqual([coach(s(true, an)).muster.length, coach(s(false, an)).muster.length, coach(s(true, { einwilligung: false, widerrufen_am: "x" })).muster.length], [1, 0, 0]);
  assert.equal(coach(s(true, an, { steps_nicht_geteilt: [{ client_id: "lena", program_id: "p", step_id: "kochen", seit: "" }] })).muster.length, 0);
  assert.deepEqual([coach(s(true, an)).schritt_anpassungen.length, coach(s(true, an)).vorbereitet.length], [0, 0]);
});
