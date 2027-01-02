// Dieselben Fälle wie in der KDB (kdb/leser/faelle.json). Die ausführlichen Tests der Regeln liegen dort beim Original.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { suche } from "../lib/anliegen.ts";

const { daten, protokolle, faelle } = JSON.parse(readFileSync(new URL("./anliegen-faelle.json", import.meta.url), "utf8"));
for (const f of faelle) test("Suche: " + f.name, () => {
  assert.deepEqual(suche(daten, f.anfrage, protokolle), { notfall: f.notfall, vorsicht: f.vorsicht, treffer: f.treffer, gesperrt: f.gesperrt });
});
