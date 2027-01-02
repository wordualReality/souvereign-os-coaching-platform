import test from "node:test";
import assert from "node:assert/strict";
import { coachSicht, istGeteilt, nurGeteilte, setzeTeilen, teilenZeilen, type NichtGeteilt } from "../lib/teilen.ts";
import { hatOffeneSchritte } from "../lib/risiko.ts";
import { punkteFuer } from "../lib/auffaellig.ts";
import type { Program, StepCompletion, StepReflection } from "../lib/store";

const t = "2026-12-20T08:00:00Z";
const abschluss = (client_id: string, step_id: string, rating: StepCompletion["rating"] = null): StepCompletion => ({ client_id, program_id: "p", step_id, completed_at: t, note: "", rating });
const reflexion = (id: string, step_id: string, visibility: StepReflection["visibility"]): StepReflection =>
  ({ id, client_id: "k1", program_id: "p", step_id, step_title: step_id, body: id, visibility, created_at: t, updated_at: t });
const programm = { id: "p", title: "P", steps: [{ id: "a", title: "A", cadence: "einmalig" }, { id: "b", title: "B", cadence: "einmalig" }] } as unknown as Program;
const ablage = () => ({ steps_nicht_geteilt: [] as NichtGeteilt[], step_completions: [abschluss("k1", "a", "zu_viel"), abschluss("k1", "b"), abschluss("k2", "a")],
  step_reflections: [reflexion("r1", "a", "coach"), reflexion("r2", "b", "coach")] });

test("Ohne Widerruf ist alles geteilt", () => {
  const s = ablage();
  assert.ok(istGeteilt(s.steps_nicht_geteilt, "k1", "p", "a"));
  assert.equal(coachSicht(s).step_completions.length, 3);
});

test("Widerruf nimmt dem Coach Abschluss, Bewertung und geteilte Reflexion, nur bei diesem Klienten und Schritt", () => {
  const s = ablage();
  setzeTeilen(s, "k1", "p", "a", false, t);
  assert.deepEqual(coachSicht(s).step_completions.map(c => c.client_id + c.step_id), ["k1b", "k2a"]);
  assert.deepEqual(s.step_reflections.map(r => r.visibility), ["privat", "coach"]);
  assert.equal(s.step_completions.length, 3, "Der Klient behält seinen Verlauf");
  assert.deepEqual(nurGeteilte(s.steps_nicht_geteilt, "k1", programm).steps.map(x => x.id), ["b"]);
});

test("Zweimal widerrufen legt nichts doppelt an, wieder teilen öffnet den Fortschritt, aber keine Reflexion", () => {
  const s = ablage();
  setzeTeilen(s, "k1", "p", "a", false, t); setzeTeilen(s, "k1", "p", "a", false, t);
  assert.equal(s.steps_nicht_geteilt.length, 1);
  setzeTeilen(s, "k1", "p", "a", true, t);
  assert.equal(coachSicht(s).step_completions.length, 3);
  assert.equal(s.step_reflections[0].visibility, "privat");
});

test("Was nach dem Widerruf dazukommt, bleibt auch verborgen", () => {
  const s = ablage();
  setzeTeilen(s, "k1", "p", "b", false, t);
  s.step_completions.push(abschluss("k1", "b", "leicht"));
  assert.equal(coachSicht(s).step_completions.filter(c => c.client_id === "k1" && c.step_id === "b").length, 0);
});

test("Ein nicht geteilter Schritt löst beim Coach keinen Hinweis auf Stillstand aus", () => {
  const daten = { clients: [], programs: [programm], assignments: [{ client_id: "k1", program_id: "p", assigned_at: t }], messages: [], acute_uses: [], assessments: [],
    step_completions: [abschluss("k1", "a")], steps_nicht_geteilt: [] as NichtGeteilt[] };
  const jetzt = new Date("2026-12-31T08:00:00Z");
  assert.equal(punkteFuer(daten, "k1", [], { jetzt, zone: "Europe/Berlin" }).length, 1);
  daten.steps_nicht_geteilt = [{ client_id: "k1", program_id: "p", step_id: "b", seit: t }];
  assert.equal(hatOffeneSchritte(daten, "k1", jetzt), false);
  assert.deepEqual(punkteFuer(daten, "k1", [], { jetzt, zone: "Europe/Berlin" }), []);
});

test("Die Übersicht nennt auch gemachte Schritte, die nicht mehr in der Journey stehen", () => {
  const s = ablage();
  s.step_completions.push(abschluss("k1", "alt"), abschluss("k1", "alt"));
  const z = teilenZeilen(s, "k1", [programm], () => ({ programTitle: "P", title: "Alt" }));
  assert.deepEqual(z.map(x => [x.stepId, x.gemacht, x.frueher]), [["a", true, false], ["b", true, false], ["alt", true, true]]);
});
