// Start: node --experimental-strip-types --test kdb/leser/anliegen.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as A from './anliegen.ts';

const { daten, protokolle, faelle } = JSON.parse(readFileSync(new URL('./faelle.json', import.meta.url), 'utf8'));
for (const f of faelle) test(`Suche: ${f.name}`, () => {
  assert.deepEqual(A.suche(daten, f.anfrage, protokolle), { notfall: f.notfall, vorsicht: f.vorsicht, treffer: f.treffer, gesperrt: f.gesperrt });
});

const P: A.ProtokollInfo[] = [
  { id: 'abend', titel: 'Abend, ruhig', area: 'RHYTHM', dauer_min: 20, gesperrt: null },
  { id: 'atem', titel: 'Atem', area: 'MIND', dauer_min: 5, gesperrt: null },
  { id: 'zu', titel: 'Zu', area: 'MIND', dauer_min: 5, gesperrt: 'Gesperrt zum Test' }];
const c = (id: string, was: A.Auswirkung['was'], rest: Partial<A.Auswirkung> = {}): A.Auswirkung => ({ id, area: 'BODY', modul: null, art: 'hilft', was, titel: id, text: 't', klasse: 'COACH', quelle: null, herkunft: 'Test', fundstelle: null, rezept: null, minuten: null, protokoll: null, tage_pro_woche: null, tageszeit: null, ...rest });
const WEG: A.Weg = { id: 'w', titel: 'W', warum: 'Darum', wochen: 2, protokolle: [{ protokoll: 'abend', tage_pro_woche: 2, tageszeit: 'abends' }], nicht_betroffen: ['ADMIN', 'FINANCE'],
  auswirkungen: [c('suppe', 'mahlzeit', { rezept: { titel: 'Suppe', zutaten: ['Tofu', 'Reis'], mahlzeit: 'abend' }, tage_pro_woche: 2 }), c('platz', 'aufgabe', { area: 'HOME', art: 'muss', minuten: 10 }),
    c('atem', 'protokoll', { area: 'MIND', protokoll: 'atem', tage_pro_woche: 2, tageszeit: 'abends' }), c('arbeit', 'pruefen', { area: 'WORK', art: 'stoert' })] };
const LEER: A.Bestand = { gerichte: [], termine: [], freie_minuten: null };
const plan = A.planStart(WEG, '2027-01-04'); // ein Montag
const zeilen = (b: A.Bereich[]) => b.flatMap((x) => x.zeilen);

test('jeder der neun Bereiche bekommt eine Antwort', () => {
  const b = A.auswirkungen(WEG, plan, P, LEER);
  assert.equal(b.length, 9);
  assert.deepEqual(Object.fromEntries(b.map((x) => [x.area, x.stand])), { BODY: 'betroffen', MIND: 'betroffen', RHYTHM: 'betroffen', RELATIONSHIPS: 'ungeprueft', HOME: 'betroffen', WORK: 'betroffen', FINANCE: 'nicht_betroffen', ADMIN: 'nicht_betroffen', SPIRIT: 'ungeprueft' });
  assert.deepEqual(zeilen(b).filter((z) => z.vorgewaehlt).map((z) => z.id), ['protokoll:abend', 'auswirkung:platz']);
});
test('ein Frühstück ersetzt nie ein Abendessen', () => {
  const b = { ...LEER, gerichte: [1, 2, 3, 4, 5, 6, 7].map((tag) => ({ tag, mahlzeit: 'fruehstueck' as const, titel: 'Brot' })) };
  assert.deepEqual(zeilen(A.auswirkungen(WEG, plan, P, b)).filter((z) => z.was === 'mahlzeit').map((z) => z.vorher), [null, null]);
});
test('Mahlzeiten nehmen zuerst freie Tage und zeigen, was ersetzt wird', () => {
  const voll = { ...LEER, gerichte: [2, 3, 4, 5, 6, 7].map((tag) => ({ tag, mahlzeit: 'abend' as const, titel: `Alt ${tag}` })) };
  const m = zeilen(A.auswirkungen(WEG, plan, P, voll)).filter((z) => z.was === 'mahlzeit');
  assert.deepEqual(m.map((z) => [z.tag, z.vorher, z.nachher]), [[2, 'Alt 2', 'Suppe'], [1, null, 'Suppe']]);
});
test('Zeitkonflikt, knappe Zeit und Sperre werden genannt', () => {
  const b = A.auswirkungen(WEG, plan, P, { ...LEER, freie_minuten: 30, termine: [{ titel: 'Chor', tage: [5], uhrzeit: '19:30', minuten: 60 }] });
  assert.equal(zeilen(b)[0].id, 'auswirkung:suppe:2');
  assert.match(zeilen(b).find((z) => z.id === 'protokoll:abend')!.warnung!, /Chor/);
  assert.match(b.find((x) => x.area === 'RHYTHM')!.folgen.join(' '), /40 Minuten.*passt nicht ganz/);
  const gesperrt = { ...WEG, protokolle: [{ protokoll: 'zu', tage_pro_woche: 1, tageszeit: 'egal' as const }, { protokoll: 'weg', tage_pro_woche: 1, tageszeit: 'egal' as const }] };
  const z = zeilen(A.auswirkungen(gesperrt, A.planStart(gesperrt, '2027-01-04'), P, LEER)).filter((x) => x.id.startsWith('protokoll:'));
  assert.deepEqual(z.map((x) => [x.waehlbar, x.vorgewaehlt]), [[false, false], [false, false]]);
});
test('übernommen wird nur Angehaktes und Erlaubtes', () => {
  const u = A.uebernahme(WEG, plan, P, LEER, ['protokoll:abend', 'auswirkung:suppe:4', 'auswirkung:arbeit', 'auswirkung:atem', 'erfunden']);
  assert.deepEqual(u.serien.map((s) => [s.protokoll, s.tage, s.uhrzeit, s.start, s.ende]), [['abend', [2, 5], '20:00', '2027-01-04', '2027-01-17'], ['atem', [2, 5], '20:20', '2027-01-04', '2027-01-17']]);
  assert.deepEqual(u.mahlzeiten, [{ tag: 4, rezept: { titel: 'Suppe', zutaten: ['Tofu', 'Reis'], mahlzeit: 'abend' }, vorher: null }]);
  assert.deepEqual(u.aufgaben, []);
  assert.deepEqual(A.fehlendeTeile(A.auswirkungen(WEG, plan, P, LEER), ['protokoll:abend']), ['platz']);
});
test('Einkauf folgt dem Essensplan, jede Zutat einmal', () => {
  const alt = [{ titel: 'a', zutaten: ['Reis', 'Eier'] }], neu = [{ titel: 'b', zutaten: ['reis ', 'Tofu', 'Tofu'] }];
  assert.deepEqual(A.einkauf([...alt, ...neu]), ['Reis', 'Eier', 'Tofu']);
  assert.deepEqual(A.einkaufAenderung(alt, neu), { neu: ['Tofu'], weg: ['Eier'] });
});
test('Plan wird geprüft', () => {
  assert.equal(A.planFehler(plan), null);
  for (const x of [{ start: '2027-02-30' }, { start: '' }, { wochen: 13 }, { wochen: NaN }, { termine: [{ protokoll: 'abend', tage: [], uhrzeit: '20:00' }] }, { termine: [{ protokoll: 'abend', tage: [8], uhrzeit: '20:00' }] }, { termine: [{ protokoll: 'abend', tage: [2], uhrzeit: '24:00' }] }])
    assert.ok(A.planFehler({ ...plan, ...x }), JSON.stringify(x));
});
test('Serien eines Tages, auch am letzten Tag', () => {
  const { serien } = A.uebernahme(WEG, plan, P, LEER, ['protokoll:abend', 'auswirkung:atem']);
  assert.deepEqual(A.serienAm(serien, '2027-01-14').map((s) => s.protokoll), ['abend', 'atem']);
  for (const tag of ['2027-01-05', '2026-12-31', '2027-01-18']) assert.deepEqual(A.serienAm(serien, tag), []);
});
test('Kalenderdatei', () => {
  const { serien } = A.uebernahme(WEG, { ...plan, start: '2027-01-05' }, P, LEER, ['protokoll:abend']);
  const ics = A.kalenderdatei(serien, 'w1', new Date('2027-01-01T10:00:00Z'));
  for (const teil of ['DTSTART:20270107T200000', 'DURATION:PT20M', 'RRULE:FREQ=WEEKLY;BYDAY=MO,TH;UNTIL=20270118T235900', 'SUMMARY:Abend\\, ruhig', 'DTSTAMP:20270101T100000Z']) assert.ok(ics.includes(`${teil}\r\n`), teil);
  const lang = A.kalenderdatei([{ ...serien[0], titel: 'Ü'.repeat(90) }], 'w1', new Date());
  assert.ok(lang.split('\r\n').every((z) => new TextEncoder().encode(z).length <= 75));
  assert.ok(lang.replaceAll('\r\n ', '').includes('Ü'.repeat(90)));
});

const M = (id: string, rest: Partial<A.Mittel> = {}): A.Mittel => ({ id, titel: id, art: 'geraet', domains: ['MOVEMENT_PHYSICAL_CAPACITY'], pflicht: true, ersatz: null, ...rest });
test('Zeit und Mittel: zwei Menschen, zwei Reihenfolgen', () => {
  const info: A.ProtokollInfo[] = [{ ...P[0], mittel: [M('matte', { pflicht: false }), M('tuch', { ersatz: 'Ein Schal' })] }, P[1]];
  const lang: A.Weg = { ...WEG, id: 'lang', mittel: [M('matte')] }, kurz: A.Weg = { ...WEG, id: 'kurz', protokolle: [{ protokoll: 'atem', tage_pro_woche: 5, tageszeit: 'morgens' }] };
  assert.deepEqual(A.mittelVon(lang, info).map((m) => [m.id, m.pflicht]), [['matte', true], ['tuch', true]]);
  const fuer = (v: A.Vorrat) => A.nachPassung([lang, kurz], info, v).map((x) => [x.weg.id, x.abgleich.stand]);
  assert.deepEqual(fuer({ hat: { matte: true, tuch: true }, freie_minuten: 60 }), [['lang', 'passt'], ['kurz', 'passt']]);
  assert.deepEqual(fuer({ hat: { matte: false }, freie_minuten: 30 }), [['kurz', 'passt'], ['lang', 'passt_nicht']]);
  assert.deepEqual(fuer({ hat: {}, freie_minuten: null }), [['lang', 'offen'], ['kurz', 'offen']]);
  const a = A.abgleich(lang, info, { hat: { matte: true, tuch: false }, freie_minuten: 39 });
  assert.deepEqual([a.minuten, a.zeit, a.fehlt.length, a.ersetzt.map((m) => m.id), a.stand], [40, 'zu_wenig', 0, ['tuch'], 'passt_nicht']);
});
test('Braucht ein Weg irgendwo etwas Nötiges, ist der Bereich betroffen', () => {
  const nicht = A.AREAS.filter((a) => a !== 'BODY' && a !== 'RHYTHM'), weg: A.Weg = { ...WEG, auswirkungen: [], nicht_betroffen: nicht, mittel: [M('Platz', { domains: ['LIVING_SPACES_HABITABILITY_FIXED_INFRASTRUCTURE'] }), M('Kissen', { domains: ['WORLDVIEW_TRANSCENDENCE'], pflicht: false })] };
  const b = A.auswirkungen(weg, A.planStart(weg, '2027-01-04'), P, { gerichte: [], termine: [], freie_minuten: null }), von = (a: string) => b.find((x) => x.area === a)!;
  assert.deepEqual([von('HOME').stand, von('HOME').folgen], ['betroffen', ['Dafür brauchst du: Platz.']]);
  assert.equal(von('SPIRIT').stand, 'nicht_betroffen');
});
test('das Wort des Tages wechselt täglich und kommt nach fünf Tagen wieder', () => {
  const karte = { benutzen: ['a', 'b', 'c', 'd', 'e'] }, tage = [0, 1, 2, 3, 4, 5].map((n) => A.wortAm(karte, A.tagNach('2026-12-30', n)));
  assert.equal(new Set(tage.slice(0, 5)).size, 5);
  assert.equal(tage[5], tage[0]);
});

test('die 27 Domains stimmen mit dem Katalog überein', () => {
  const k = JSON.parse(readFileSync(new URL('../katalog/quelle/katalog.json', import.meta.url), 'utf8')) as { domains: { key: string; area: string }[] };
  assert.deepEqual(Object.entries(A.DOMAINS).map(([key, d]) => [key, d.area]), k.domains.map((d) => [d.key, d.area]));
  assert.deepEqual(A.areasVon(['FRIENDSHIP_COMMUNITY', 'MOVEMENT_PHYSICAL_CAPACITY', 'NUTRITION_METABOLISM']), ['BODY', 'RELATIONSHIPS']);
});

const notfaelle = JSON.parse(readFileSync(new URL('./notfall-faelle.json', import.meta.url), 'utf8')) as { notfall: Record<string, string[]>; kein_notfall: string[] };
const echt = JSON.parse(readFileSync(new URL('../katalog/quelle/anliegen.json', import.meta.url), 'utf8')) as A.AnliegenDatei;
for (const [id, saetze] of Object.entries(notfaelle.notfall)) for (const s of saetze) test(`Notfall ${id}: ${s}`, () => assert.ok(A.suche(echt, s).notfall.includes(id)));
for (const s of notfaelle.kein_notfall) test(`Kein Notfall: ${s}`, () => assert.deepEqual(A.suche(echt, s).notfall, []));
test('Notfallworte der App bleiben, der Export ergänzt', () => {
  const r = A.mitNotfall([{ id: 'a', stichworte: ['x'], muster: [['eins', 'zwei']], text: 'App' }], [{ id: 'a', stichworte: ['y'], text: 'Export' }, { id: 'b', stichworte: [], text: 'B' }]);
  assert.deepEqual(r, [{ id: 'a', stichworte: ['x', 'y'], muster: [['eins', 'zwei']], text: 'Export' }, { id: 'b', stichworte: [], text: 'B' }]);
});
test('Spanne, Reihenfolge und Ausnahme der Wortgruppen, Ausnahmen zählen nur aus der App', () => {
  const n = { id: 'a', stichworte: [], muster: [['eins', 'zwei', '~2>']], ausnahmen: ['eins zwei drei'], text: 'App' };
  for (const [s, soll] of [['eins zwei', true], ['zwei eins', false], ['eins und zwei', false], ['eins zwei drei', false], ['eins zwei drei eins zwei', true]] as const) assert.equal(A.istNotfall(s, n), soll, s);
  assert.deepEqual(A.mitNotfall([{ ...n, ausnahmen: undefined }], [n]), [{ id: 'a', stichworte: [], muster: n.muster, text: 'App' }]);
  assert.deepEqual(A.mitNotfall([n], [{ ...n, ausnahmen: ['anders'] }])[0].ausnahmen, n.ausnahmen);
});
