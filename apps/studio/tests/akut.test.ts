import assert from "node:assert/strict";
import { test } from "node:test";
import { AKUT_ATEM, akutAuswahl, ersetzeAltenAtemschritt, haeltAtemAn } from "../lib/akut.ts";

test("Atemanhalten wird erkannt, Verneinung und andere Übungen nicht", () => {
  for (const t of ["Atme 4 Sekunden ein, halte 4, atme 6 Sekunden aus.", "Halte die Luft 10 Sekunden an.", "Box-Atmung", "Atme ein. Halte für sieben Sekunden.", "Luft anhalten, dann langsam aus", "4-7-8 Atmung"]) assert.ok(haeltAtemAn(t), t);
  for (const t of [AKUT_ATEM, "Atme ruhig, ohne die Luft anzuhalten.", "Halte nicht die Luft an.", "Halte 10 Sekunden ein Eis in der Hand.", "Leg eine Hand auf den Bauch und atme aus.", "Geh an die frische Luft und halte Ausschau nach fünf grünen Dingen."]) assert.ok(!haeltAtemAn(t), t);
});

test("Klienten sehen nur Protokolle ohne Atemanhalten", () => {
  assert.deepEqual(akutAuswahl([{ title: "Box-Atmung", steps: [] }, { title: "Erden", steps: ["Füße auf den Boden"] }]).map(p => p.title), ["Erden"]);
});

test("Der alte Satz aus der Vorlage wird ersetzt, eigene Sätze bleiben", () => {
  const liste = [{ title: "a", steps: ["Atme 4 Sekunden ein, halte 4, atme 6 Sekunden aus. Fünfmal.", "Eigener Schritt"] }];
  ersetzeAltenAtemschritt(liste);
  assert.deepEqual(liste[0].steps, [AKUT_ATEM, "Eigener Schritt"]);
});
