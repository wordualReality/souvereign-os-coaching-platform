// Dieselben Fälle wie im Original unter kdb/leser. lib/stufen.ts ist eine bytegleiche Kopie, geändert wird nur dort.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as S from '../lib/stufen.ts';

const { daten, naechster, empfohlen } = JSON.parse(readFileSync(new URL('./stufen-faelle.json', import.meta.url), 'utf8'));
for (const f of naechster) test(f.name, () => {
  const r = S.naechster(daten, f.lage);
  assert.deepEqual([r.vorschlag?.auf ?? null, r.grund], [f.auf, f.grund]);
});
for (const f of empfohlen) test(`Empfohlen, wenn: ${f.auf}`, () => assert.deepEqual(S.empfohlenWenn(daten, f.auf, f.lage), f.ergebnis));
test('Zehn von vierzehn Tagen tragen, neun noch nicht', () => assert.deepEqual([10, 9].map((n) => S.traegt(daten.bereiche[0].grundpfeiler[0], n)), [true, false]));
