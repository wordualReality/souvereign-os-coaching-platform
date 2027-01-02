// Start: node --experimental-strip-types --test kdb/leser/alternativen.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { alternativen, KOERPERCHECK, type Kandidat } from '../lib/alternativen.ts';

const datei = JSON.parse(readFileSync(new URL('./alternativen-faelle.json', import.meta.url), 'utf8'));
const protokolle: Kandidat[] = datei.protokolle.map((p: any) => ({
  id: p.id, dauer_min: p.min ?? 1, status: p.status ?? 'geprueft', heilkunde_bezug: p.heilkunde ?? false,
  ...(p.bed && { einsatz: { beduerfnis: p.bed, bereitschaft_min: p.energie, wirkung: p.wirkung, akut_tauglich: p.akut ?? true, sozial: ['allein'], ort: 'ueberall', nur_im_weg: p.nur_im_weg ?? false, betreuung: null } }),
}));
for (const { name, ergebnis, ...lage } of datei.faelle) test(name, () => assert.deepEqual(alternativen(protokolle, { gesperrt: [], ...lage }), ergebnis));
test('Körpercheck geht vor und kennt nur Bedürfnisse der KDB', () => assert.deepEqual([...new Set(Object.values(KOERPERCHECK))].sort(), ['ausruhen', 'beruhigung', 'naehrung', 'verbindung']));
