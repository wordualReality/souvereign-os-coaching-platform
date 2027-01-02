import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { saisonal } from './pflanzen.ts';

const { pflanzen, faelle } = JSON.parse(readFileSync(new URL('./pflanzen-faelle.json', import.meta.url), 'utf8'));
for (const f of faelle) test(`Pflanzen: ${f.name}`, () => assert.deepEqual(saisonal(pflanzen, f.monat, f.region, f.gesperrt), f.ergebnis));
