import assert from "node:assert/strict";
import { test } from "node:test";
import { angeboteFuer, gesperrteFuer, grenzeVon, neuerReiz, reizFuerCoach, rueckfrage, type Reiz, type ReizProtokoll } from "../lib/reize.ts";
import { auswerten, betreuungFuer, tageszeit, type Entscheidung } from "../lib/reizbild.ts";
import { JE_KLIENT, sichtFuer } from "../lib/sicht.ts";
import type { Store } from "../lib/store.ts";

const zeit = { jetzt: new Date("2027-01-22T19:00:00Z"), zone: "Europe/Berlin" };
let nr = 0;
const r = (x: Partial<Reiz> = {}): Reiz => neuerReiz({ id: "r" + ++nr, client_id: "lena", am: "2027-01-20T19:00:00Z", beduerfnis: "ausruhen", name: "Handy", ...x });
const p = (id: string, x: object = {}, einsatz: object = {}): ReizProtokoll => ({ id, titel: id, dauer_min: 5, schritte: ["Still sitzen."], gesperrt: null, gegenanzeige_offen: false, status: "geprueft", heilkunde_bezug: false,
  einsatz: { beduerfnis: ["ausruhen"], bereitschaft_min: 1, wirkung: ["beruhigend"], akut_tauglich: true, sozial: ["allein"], ort: "ueberall", nur_im_weg: false, betreuung: null, ...einsatz }, ...x }) as ReizProtokoll;
const alle = [p("liegen"), p("tee", {}, { beduerfnis: ["ausruhen", "naehrung"] }), p("sprint", {}, { beduerfnis: ["anregung", "ausruhen"], wirkung: ["aktivierend"] }), p("zu", { gesperrt: "nein" }), p("offen", { gegenanzeige_offen: true }), p("luft", { schritte: ["Atme ein und halte 4 Sekunden die Luft an."] }), p("trifft")];
const gesperrt = gesperrteFuer(alle, id => id === "trifft"), ids = (x: Reiz, minuten: number | null = null) => angeboteFuer(alle, x, { minuten, gesperrt, im_weg: [], bisher: [] }).map(a => a.id);

test("Gesperrtes, Unbelegtes, Gegenanzeigen und Luftanhalten erscheinen nie", () => {
  assert.deepEqual(gesperrt, ["zu", "offen", "luft", "trifft"]);
  assert.deepEqual(ids(r()), ["liegen", "tee"]);
  assert.deepEqual(gesperrteFuer(alle, () => false, true), ["zu", "luft"]);
});
test("Der Körpercheck geht vor, müde heißt erschöpft", () => {
  assert.deepEqual(ids(r({ koerper: "hungrig", beduerfnis: "anregung" })), ["tee"]);
  assert.ok(ids(r({ energie: 5 })).includes("sprint"));
  assert.ok(!ids(r({ energie: 5, koerper: "muede" })).includes("sprint"));
});
test("Bei Alkohol, Medikamenten und Drogen kommt kein Vorschlag, Alltagswörter lösen nichts aus", () => {
  for (const t of ["Bier", "ein Glas Rotwein", "Schlaftabletten", "Kiffen", "Alkohol"]) { assert.equal(grenzeVon({ name: t, notiz: "" }), "sucht", t); assert.deepEqual(ids(r({ name: t })), []); }
  assert.equal(grenzeVon({ name: "Zigarette", notiz: "" }), "rauchen");
  for (const t of ["Handygebrauch", "Ich brauche Ruhe", "Ich weine", "nur rumsitzen", "Tablet", "Kokosnuss", "Beginn", "Weintrauben"]) assert.equal(grenzeVon({ name: t, notiz: "" }), null, t);
});
test("Abends höchstens eine Rückfrage, zum letzten offenen Eintrag von heute", () => {
  const tag = (x: Reiz) => x.am.slice(0, 10), l = [r({ am: "2027-01-22T08:00:00Z" }), r({ am: "2027-01-22T12:00:00Z", id: "neu" }), r({ am: "2027-01-22T13:00:00Z", erfuellt: "ja" }), r({ am: "2027-01-21T13:00:00Z" })];
  assert.equal(rueckfrage(l, tag, "2027-01-22")?.frage, "reiz:neu");
  assert.equal(rueckfrage(l, tag, "2027-01-20"), null);
  assert.equal(rueckfrage([r({ art: "gedanke", beduerfnis: null, am: "2027-01-22T12:00:00Z" })], tag, "2027-01-22"), null);
});
test("Der Coach bekommt nur Geteiltes, Notizen getrennt, nach einem Widerruf nichts", () => {
  const s = { ...Object.fromEntries([...JE_KLIENT, "programs", "journey_versions", "journey_drafts", "betreuung"].map(k => [k, []])), clients: [{ id: "lena" }], journey_besitzer: {}, coach_profile: null, coach_profile_weitere: {},
    reize: [r({ id: "a", geteilt: true, notiz: "geheim" }), r({ id: "b" })], reiz_wahl: [{ client_id: "lena" }], betreuung_entscheidungen: [{ client_id: "lena" }] } as unknown as Store;
  const coach = (x: Store) => sichtFuer(x, { wer: { art: "coach", id: "A" }, erstes: "A", tag: "2027-01-22" }).daten, lena = sichtFuer(s, { wer: { art: "klient", id: "lena" }, erstes: "A", tag: "2027-01-22" }).daten;
  assert.deepEqual(coach(s).reize.map(x => x.id), ["a"]);
  assert.equal(reizFuerCoach(coach(s).reize[0]).notiz, "");
  assert.equal(coach(s).reiz_wahl.length, 0);
  assert.deepEqual([lena.reize.length, lena.betreuung_entscheidungen.length], [2, 0]);
  assert.equal(coach({ ...s, assessments: [{ client_id: "lena", e0: { widerrufen_am: "x" } }] } as unknown as Store).reize.length, 0);
});
test("Ein Muster gilt ab drei Fällen und nennt die Anzahl", () => {
  assert.match(auswerten([r(), r()], zeit).satz, /Noch zu wenig/);
  const l = [...Array.from({ length: 7 }, () => r({ erfuellt: "nein" })), ...Array.from({ length: 3 }, () => r({ erfuellt: "ja" }))];
  assert.equal(auswerten(l, zeit).satz, "Abends wird meist Ausruhen gesucht, in 7 von 10 Fällen hat es nicht geholfen.");
  assert.equal(auswerten(l, zeit).fluss, null);
  const f = auswerten([...l, ...l], zeit).fluss!;
  assert.deepEqual([f.von.reduce((n, x) => n + x[2], 0), f.nach.reduce((n, x) => n + x[2], 0)], [20, 20]);
  assert.equal(auswerten([r({ am: "2026-12-20T10:00:00Z" })], zeit).n, 0);
});
test("Tageszeit in der Zone des Klienten, Verlauf erst ab zwei Wochen mit genug Einträgen", () => {
  assert.deepEqual(["03:30", "06:00", "12:00", "19:00", "23:30"].map(t => tageszeit("2027-01-20T" + t + ":00Z", "Europe/Berlin")), ["morgens", "morgens", "tagsueber", "abends", "nachts"]);
  const w = (am: string, nein: number, ja: number) => [...Array.from({ length: nein }, () => r({ am, erfuellt: "nein" })), ...Array.from({ length: ja }, () => r({ am, erfuellt: "ja" }))];
  assert.match(auswerten(w("2027-01-06T19:00:00Z", 4, 1), zeit).verlauf, /Noch nicht/);
  assert.equal(auswerten([...w("2027-01-06T19:00:00Z", 4, 1), ...w("2027-01-20T19:00:00Z", 1, 3)], zeit).verlauf, "Es wird besser. Das Gesuchte blieb zuerst bei 4 von 5 ganz oder teils aus, zuletzt bei 1 von 4.");
});
test("Betreuung: höchstens drei, mit Muster, Kennzeichen und ohne Verworfenes, Heilkunde nur als Abgabe", () => {
  const l = Array.from({ length: 4 }, () => r({ erfuellt: "nein", energie: 2 })), pool = [...alle, p("a"), p("b"), p("heil", { heilkunde_bezug: true }, { betreuung: { abgeben: "An die Praxis." } })];
  const x = (mehr: object = {}) => betreuungFuer(l, zeit, { protokolle: pool, gesperrt, imAngebot: id => id === "a", imPlan: ["liegen"], entschieden: [], stufe: null, ...mehr });
  assert.deepEqual(x().vorschlaege.map(v => [v.auf, v.ausserhalb]), [["protokoll:a", false], ["protokoll:b", true], ["protokoll:tee", true]]);
  assert.match(x().vorschlaege[0].muster, /in 4 von 4 Fällen/);
  assert.deepEqual(x().abgeben.map(a => a.text), ["An die Praxis."]);
  const e = (auf: string, entscheidung: Entscheidung["entscheidung"], mehr: object = {}) => ({ id: auf, client_id: "lena", auf, titel: "", entscheidung, am: "2027-01-20T10:00:00Z", stufe: false, ...mehr });
  assert.ok(!x({ entschieden: [e("protokoll:a", "verworfen")] }).vorschlaege.some(v => v.auf === "protokoll:a"));
  assert.equal(betreuungFuer(l.slice(0, 2), zeit, { protokolle: pool, gesperrt, imAngebot: () => true, imPlan: [], entschieden: [], stufe: null }).vorschlaege.length, 0);
  const stufe = { auf: "protokoll:gehen", titel: "Gehen", grund: "Trägt noch nicht." };
  assert.deepEqual(x({ stufe }).vorschlaege.map(v => v.auf), ["protokoll:a", "protokoll:b", "protokoll:gehen"]);
  assert.ok(!x({ stufe, entschieden: [e("protokoll:anders", "verworfen", { stufe: true })] }).vorschlaege.some(v => v.stufe), "nur einer je Woche");
});
test("Einträge zu Alkohol führen nie zu einem Vorschlag, sondern zur Abgabe", () => {
  const h = betreuungFuer(Array.from({ length: 5 }, () => r({ name: "Bier", erfuellt: "nein" })), zeit, { protokolle: alle, gesperrt, imAngebot: () => true, imPlan: [], entschieden: [], stufe: null });
  assert.equal(h.vorschlaege.length, 0); assert.match(h.abgeben[0].text, /Suchtberatung/);
});
