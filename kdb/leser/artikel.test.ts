import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { artikelZu } from './artikel.ts';

const { artikel, faelle } = JSON.parse(readFileSync(new URL('./artikel-faelle.json', import.meta.url), 'utf8'));
for (const f of faelle) test(`Artikel: ${f.name}`, () => assert.deepEqual(artikelZu(artikel, f.auf, f.modul), f.ergebnis));
