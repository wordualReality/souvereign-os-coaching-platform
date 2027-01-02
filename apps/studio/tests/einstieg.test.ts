import { test } from "node:test";
import assert from "node:assert/strict";
import { ersterTag, schritteFuer } from "../lib/einstieg.ts";
import type { Assessment } from "../lib/store.ts";

type Teil = Pick<Assessment, "ausgangslage" | "vollversion" | "zweig_alarm" | "zweig_ziel" | "zweig_baseline" | "zweig_halten">;
const a = (x: Partial<Teil>): Teil => ({
  ausgangslage: "", vollversion: false, zweig_alarm: { probleme: [], top: [], erleichterung: {} },
  zweig_ziel: { text: "", area: "", einheit: "", wochen: null, start: "", ziel: "", tage: null },
  zweig_baseline: { besser: [], wann: "", getragen: [], notiz: "" }, zweig_halten: { gut: [], non_negotiables: "", fruehwarn: [] }, ...x,
});

test("ohne Ausgangslage gibt es keinen ersten Tag, der Ablauf endet trotzdem beim Abschluss", () => {
  assert.equal(ersterTag(a({})), null);
  assert.equal(schritteFuer(a({})).at(-1), "fertig");
});

test("Alarm: der Schritt von Platz 1 ist heute dran, fehlende Schritte bleiben offen", () => {
  const t = ersterTag(a({ ausgangslage: "alarm", zweig_alarm: { probleme: ["geld_knapp", "kopf_voll"], top: ["geld_knapp", "kopf_voll"], erleichterung: { geld_knapp: "Beratungstermin machen" } } }))!;
  assert.equal(t.heute, "Beratungstermin machen");
  assert.deepEqual(t.punkte.map(p => p.text), ["Beratungstermin machen", null]);
});

test("Alarm: Übersprungenes zieht keine leeren Folgeseiten nach sich und erfindet keinen Schritt", () => {
  const leer = a({ ausgangslage: "alarm" });
  assert.ok(!schritteFuer(leer).includes("top3") && !schritteFuer(leer).includes("erleichterung"));
  const ohneRang = a({ ausgangslage: "alarm", zweig_alarm: { probleme: ["kopf_voll"], top: [], erleichterung: {} } });
  assert.ok(schritteFuer(ohneRang).includes("top3") && !schritteFuer(ohneRang).includes("erleichterung"));
  assert.equal(ersterTag(ohneRang)!.heute, null);
});

test("Ziel, Baseline und Halten zeigen nur eigene Angaben", () => {
  const z = ersterTag(a({ ausgangslage: "ziel", zweig_ziel: { text: "Laufen", area: "body", einheit: "km", wochen: 8, start: "", ziel: "10", tage: 3 } }))!;
  assert.equal(z.heute, "Laufen");
  assert.deepEqual(z.punkte.map(p => p.text), [null, "10 km", "8 Wochen"]);
  assert.equal(ersterTag(a({ ausgangslage: "baseline", zweig_baseline: { besser: ["schlaf"], wann: "", getragen: ["Natur"], notiz: "" } }))!.heute, "Natur");
  assert.equal(ersterTag(a({ ausgangslage: "halten" }))!.heute, null);
});
