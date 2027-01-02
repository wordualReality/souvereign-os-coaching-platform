// Start: node --experimental-strip-types --test kdb/leser/auskunft.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { auskunft, type Daten } from './auskunft.ts';

const { daten, faelle } = JSON.parse(readFileSync(new URL('./auskunft-faelle.json', import.meta.url), 'utf8'));
for (const f of faelle) test(`Auskunft: ${f.name}`, () => assert.deepEqual(auskunft(daten, f.satz, f.lage), f.ergebnis));
test('Ältere Dateien ohne Abläufe und ohne Stufen laden weiter', () => {
  const { ablaeufe, ablaeufe_ungeprueft, ...skills } = daten.skills;
  const r = auskunft({ ...daten, skills, stufen: [] } as Daten, 'Ich möchte malen', { gesperrt: {} });
  assert.deepEqual(r.vorschlaege.map((v) => [v.art, v.auf, v.stufe]), [['skill', 'methode:malen/farbe', null]]);
  assert.deepEqual(auskunft({ ...daten, skills, stufen: [] } as Daten, 'xyz', { gesperrt: {} }).zur_wahl, []);
});
