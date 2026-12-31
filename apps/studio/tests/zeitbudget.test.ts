import { test } from "node:test";
import assert from "node:assert/strict";
import { leseBudget, zeitbedarf } from "../lib/zeitbudget.ts";
import type { Kadenz, Step } from "../lib/store.ts";

const st = (phase_id: string, cadence: Kadenz, minutes: number | null): Step => ({ id: phase_id + cadence, title: "S", body: "", video_url: null, minutes, phase_id, cadence });
const phases = [{ id: "a", title: "Ankommen", goal: "" }, { id: "b", title: "", goal: "" }];

test("rechnet je Phase mit der Kadenz und addiert Phasen nicht", () => {
  const z = zeitbedarf({ phases, steps: [st("a", "taeglich", 10), st("a", "einmalig", 15), st("b", "mehrmals_woche", 20), st("b", "woechentlich", 30)] });
  assert.deepEqual(z.phasen.map(p => p.minuten), [85, 90]);
  assert.equal(z.phasen[1].title, "Phase 2");
  assert.equal(z.hoechste, 90);
  assert.equal(z.budget, null);
  assert.equal(z.ueberschritten, false);
});

test("genau im Budget ist keine Überschreitung, eine Minute darüber schon", () => {
  const steps = [st("a", "taeglich", 10)];
  assert.equal(zeitbedarf({ phases, steps, budget_min_woche: 70 }).ueberschritten, false);
  const z = zeitbedarf({ phases, steps, budget_min_woche: 69 });
  assert.deepEqual([z.ueberschritten, z.phasen[0].ueber, z.phasen[1].ueber], [true, true, false]);
});

test("Schritte ohne Dauer werden gezählt, eine leere Journey braucht nichts", () => {
  assert.equal(zeitbedarf({ phases, steps: [st("a", "taeglich", null)] }).ohneDauer, 1);
  assert.equal(zeitbedarf({ phases: [], steps: [] }).hoechste, 0);
});

test("leseBudget: leer, null, negativ und Text heißen kein Budget", () => {
  for (const x of ["", " ", "0", "-5", "viel"]) assert.equal(leseBudget(x), null);
  assert.equal(leseBudget("120"), 120);
  assert.equal(leseBudget("99999"), 10080);
});
