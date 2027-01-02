import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nachProfil } from './programme.ts';

const { programme, faelle } = JSON.parse(readFileSync(new URL('./programme-faelle.json', import.meta.url), 'utf8'));
for (const f of faelle) test(`Sätze: ${f.angetippt.join(' + ') || 'keine'}`, () => assert.deepEqual(nachProfil(programme, f.angetippt), f.ergebnis));
