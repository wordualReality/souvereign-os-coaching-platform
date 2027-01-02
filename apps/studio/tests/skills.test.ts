// Dieselben Fälle wie im Original unter kdb/leser. lib/skills.ts ist eine bytegleiche Kopie, geändert wird nur dort.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as S from '../lib/skills.ts';

const { daten, suche, wahl, ideen } = JSON.parse(readFileSync(new URL('./skills-faelle.json', import.meta.url), 'utf8'));
for (const f of suche) test(`Suche: ${f.anfrage || 'leer'}`, () => assert.deepEqual(S.sucheSkill(daten, f.anfrage), { treffer: f.treffer, gesperrt: f.gesperrt }));
for (const f of wahl) test(`Weg: ${f.methode}, ${f.stufe}, ${f.minuten}`, () => {
  const r = S.waehleWeg(daten, 'test-stand', f.methode, f.stufe, f.minuten);
  assert.deepEqual(r && { einheiten: r.einheiten_pro_woche, passt: r.passt }, f.ergebnis);
});
test('Klienten sehen nur das Angebot ihres Coaches, Eigenes ist gekennzeichnet', () => {
  const skill = { methoden: [{ id: 'wand', von: 'kdb' }, { id: 'frei', von: 'kdb' }] } as unknown as S.Skill;
  const eigen = (id: string) => ({ id, von: 'kdb' }) as unknown as Omit<S.Methode, 'von'>;
  assert.deepEqual(S.angebot(skill, ['wand']).map((m) => m.id), ['wand']);
  assert.deepEqual(S.angebot(skill, ['wand'], [eigen('meine'), eigen('frei')]).map((m) => [m.id, m.von]), [['wand', 'kdb'], ['meine', 'coach']]);
  assert.deepEqual(S.angebot(skill, []), []);
});
for (const f of ideen) test(`Idee: ${f.anfrage || 'leer'}`, () => assert.deepEqual(S.sucheIdee(daten, f.anfrage), f.ergebnis));
test('Eine ältere Datei ohne Abläufe lädt weiter und bietet nichts Erfundenes an', () => {
  const { ablaeufe, ablaeufe_ungeprueft, ...alt } = daten;
  assert.deepEqual(S.sucheIdee(alt, 'Ich möchte malen'), { ablaeufe: [], skills: [], gesperrt: [], zur_wahl: [] });
  assert.deepEqual(S.sucheSkill(alt, 'Handstand').treffer, ['test-stand']);
});
