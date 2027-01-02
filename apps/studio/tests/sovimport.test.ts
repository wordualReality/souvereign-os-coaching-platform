import assert from "node:assert/strict";
import { test } from "node:test";
import { FEHLER, liesSov, sovFuerCoach, uebernimmSov, type SovImport } from "../lib/sovimport.ts";
// @ts-expect-error Testdatei ohne Typen
import { SOV } from "../e2e/sov-testdatei.mjs";

const lies = (mehr: object = {}) => liesSov(JSON.stringify({ ...SOV, ...mehr }));
const stand = (mehr: object = {}) => { const r = lies(mehr); assert.ok("stand" in r); return r.stand; };

test("SOV: nur freigegebene Bereiche kommen an, auch wenn die Datei mehr enthält", () => {
  const s = stand();
  assert.deepEqual(Object.keys(s.bereiche).sort(), ["body", "work"]);
  assert.equal(s.bereiche.body!.probleme[0].schritt, "Jeden Tag zehn Minuten gehen");
  assert.deepEqual([s.bereiche.work!.ziele[0].minuten, s.bereiche.work!.laeuft_gut, s.bereiche.body!.wege[0].erledigt], [30, true, 12]);
  assert.deepEqual(s.bereiche.body!.gesundheit, ["blutdruck"]);
});

test("SOV: Rohdaten bleiben draußen, Gesundheit nur mit Körper", () => {
  assert.ok(!JSON.stringify(stand()).includes("GEHEIM"));
  assert.ok(!JSON.stringify(stand({ geteilte_areas: ["WORK"] })).includes("blutdruck"));
});

test("SOV: Ohne Freigabe, mit anderer Version oder fremder Datei gibt es einen klaren Hinweis", () => {
  assert.deepEqual(lies({ coach_freigabe: false }), { fehler: FEHLER.freigabe });
  assert.deepEqual(lies({ geteilte_areas: [] }), { fehler: FEHLER.leer });
  assert.deepEqual(lies({ format: "sov.einstieg.v4" }), { fehler: FEHLER.version });
  for (const x of ["", "{", "[]", "null", '{"format":1}']) assert.deepEqual(liesSov(x), { fehler: FEHLER.datei });
  assert.ok("stand" in lies({ probleme: "x", ziele: [1, null], belastung: "8", exportiert_am: "gestern" }));
});

test("SOV: Der Coach bekommt nur die Auswahl des Klienten, nach dem Widerruf nichts", () => {
  const x = uebernimmSov([{ client_id: "lena" } as SovImport], "lena", stand(), ["work", "finance"], false, "t");
  assert.equal(x.length, 1);
  assert.deepEqual(x[0].geteilt, ["work"]);
  const sicht = sovFuerCoach(x[0])!;
  assert.deepEqual([Object.keys(sicht.bereiche), sicht.belastung, sicht.absicht], [["work"], null, ""]);
  assert.equal(sovFuerCoach({ ...x[0], geteilt: [] }), null);
});
