import assert from "node:assert/strict";
import { test } from "node:test";
import { ersterStand, journeyWochen } from "../lib/wochen.ts";
import { rhythmusFuer } from "../lib/rhythmus.ts";
import type { Assignment, Kadenz, Step, StepCompletion } from "../lib/store.ts";

const ph = (id: string) => ({ id, title: "Phase " + id, goal: "" });
const st = (id: string, cadence: Kadenz, phase_id = "a", pro_woche?: number): Step => ({ id, title: id, body: "", video_url: null, minutes: 5, phase_id, cadence, pro_woche });
const plan = (version: number, steps: Step[], phases = [ph("a")]) => ({ journey_id: "j", version, phases, steps });
// 2026-12-07 ist ein Montag. Zugewiesen am Sonntag davor.
const zu = (wechsel: [number, string][] = [[1, "2026-12-06"]]): Assignment => ({ id: "z", client_id: "k", program_id: "j", version: wechsel.at(-1)![0], assigned_at: "2026-12-06T09:00:00Z", wechsel: wechsel.map(([version, t]) => ({ version, am: t + "T09:00:00Z" })) });
const mal = (step_id: string, ...tage: string[]): StepCompletion[] => tage.map(t => ({ client_id: "k", program_id: "j", step_id, completed_at: "2026-12-" + t + "T09:00:00Z", note: "" }));
const am = (t: string) => ({ jetzt: new Date("2026-12-" + t + "T12:00:00Z"), zone: "Europe/Berlin" });
const kurz = (w: { geplant: number | null; gemacht: number }[]) => w.map(x => [x.gemacht, x.geplant]);

test("Täglich: 5 von 7 in dieser Woche und 3 von 7 in der Vorwoche", () => {
  const w = journeyWochen(zu(), [plan(1, [st("s", "taeglich")])], mal("s", "07", "09", "11", "14", "15", "16", "17", "18"), am("19"));
  assert.deepEqual(kurz(w), [[3, 7], [5, 7]]);
  assert.deepEqual([w[0].laufend, w[1].laufend], [false, true]);
});

test("Ein einmaliger Schritt steht an, bis er gemacht ist, und zählt danach nicht mehr als geplant", () => {
  const w = journeyWochen(zu(), [plan(1, [st("e", "einmalig")])], mal("e", "15"), am("22"));
  assert.deepEqual(kurz(w), [[0, 1], [1, 1], [0, 0]]);
});

test("Mehrmals: Zahl des Coaches gilt, sonst zwei, und Mehrarbeit füllt keine fremde Lücke", () => {
  const steps = [st("m", "mehrmals_woche", "a", 4), st("o", "mehrmals_woche"), st("t", "woechentlich")];
  const [w] = journeyWochen(zu(), [plan(1, steps)], [...mal("m", "07", "08"), ...mal("o", "07", "08", "09", "10")], am("13"));
  assert.deepEqual([w.geplant, w.gemacht, w.mehr], [7, 4, 2]);
  assert.equal(rhythmusFuer("mehrmals_woche", mal("m", "07", "08"), am("09")).faellig, false);
  assert.equal(rhythmusFuer("mehrmals_woche", mal("m", "07", "08"), am("09"), 4).faellig, true);
});

test("Spätere Phasen zählen erst, wenn sie erreicht sind", () => {
  const p = plan(1, [st("e", "einmalig"), st("t", "taeglich", "b")], [ph("a"), ph("b")]);
  const w = journeyWochen(zu(), [p], mal("e", "16"), am("23"));
  assert.deepEqual(kurz(w), [[0, 1], [1, 5], [0, 7]]);
  assert.deepEqual(w.map(x => x.phase), ["Phase a", "Phase b", "Phase b"]);
});

test("Neue Version mitten in der Woche: Die alte gilt für die Tage davor, entfernte Schritte bleiben lesbar", () => {
  const w = journeyWochen(zu([[1, "2026-12-06"], [2, "2026-12-17"]]), [plan(1, [st("alt", "taeglich")]), plan(2, [st("neu", "taeglich")])],
    [...mal("alt", "07", "14", "15"), ...mal("neu", "17", "18")], am("22"));
  assert.deepEqual(kurz(w), [[1, 7], [4, 7], [0, 7]]);
  assert.deepEqual(w[1].wechsel, [{ tag: "2026-12-17", version: 2 }]);
  assert.deepEqual(w[1].schritte.map(x => [x.stepId, x.geplant]), [["alt", 3], ["neu", 4]]);
});

test("Ältere Ablage: bekannter Beginn wird übernommen, unbekannter nicht geschätzt", () => {
  const ab = (version: number, published_at: string) => ersterStand({ program_id: "j", version, assigned_at: "2026-12-06" }, [{ journey_id: "j", version, published_at }], "heute").am;
  assert.deepEqual([ab(1, "2026-12-08"), ab(2, "2026-12-05"), ab(2, "2026-12-10")], ["2026-12-06", "2026-12-06", "heute"]);
  const w = journeyWochen(zu([[2, "2026-12-16"]]), [plan(2, [st("s", "taeglich")])], mal("s", "07", "08", "14", "17"), am("18"));
  assert.deepEqual(w.map(x => [x.geplant, x.gemacht, x.ohnePlan]), [[null, 0, 2], [4, 1, 1]]);
});
