import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import test from "node:test";
import { schreibe } from "../e2e/kdb-testdaten.mjs";
import { kdbLesen } from "../lib/kdb/lesen.ts";
import { entwurfAus, kartenFuer, leseEigene, offeneWahl, skillFuer, sucheLernen, waehle, type Lernangebot, type Lernwahl } from "../lib/lernen.ts";

const ordner = mkdtempSync(tmpdir() + "/kdb-"); schreibe(ordner);
const kdb = await kdbLesen(false, ordner), skills = kdb.skills, S = "test-handstand";
const eigen = (mehr: Record<string, string> = {}) => leseEigene(k => ({ titel: "Vom Kasten", schritte: "Füße auf den Kasten.\n\n Gewicht nach vorn.", minuten: "10", einheiten: "4", wochen: "3", ...mehr })[k] ?? "", "e1", S)!;
const l = (an: string[], eigene = [] as ReturnType<typeof eigen>[]): Lernangebot => ({ an: { [S]: an }, eigene, themen: [] });
const wahl = (a: Lernangebot, mehr: Partial<Lernwahl> = {}): Lernwahl => ({ id: "w", client_id: "tom", skill: S, titel: "Handstand", area: "body", kurz: "", abklaeren: "", hinweis: null, stufe: { id: "neu", titel: "Ganz neu" }, minuten: null,
  karten: kartenFuer(skills, a, S, "neu", null), gewaehlt: null, gewaehlt_von: null, gewaehlt_am: null, journey_id: null, created_at: "2027-01-01", beendet_am: null, ...mehr });

test("Nur Angebotenes erscheint, ein Entwurf nie", () => {
  assert.deepEqual(kartenFuer(skills, l(["wand"]), S, "neu", null).map(k => k.id), ["wand"]);
  assert.deepEqual(kartenFuer(skills, l(["wand", "frei", "entwurf"]), S, "neu", null).map(k => k.id), ["wand", "frei"]);
  assert.deepEqual(kartenFuer(skills, l([]), S, "neu", null), []);
  assert.deepEqual(skills!.skills[0].methoden_offen, ["Methode mit Entwurf"]);
});
test("Eine eigene Methode heißt auch so und gibt sich nicht als KDB aus", () => {
  const k = kartenFuer(skills, l([], [eigen()]), S, "neu", 30)[0];
  assert.deepEqual([k.von, k.minuten, k.passt, k.belege], ["coach", 40, false, []]);
  assert.match(entwurfAus(skills, l([], [eigen()]), wahl(l([], [eigen()]), { gewaehlt: "e1" }))!.beschreibung, /Eigene Methode/);
});
test("Atem anhalten in einer eigenen Methode bekommt einen Hinweis", () =>
  assert.match(kartenFuer(skills, l([], [eigen({ schritte: "Dann die Luft anhalten." })]), S, null, null)[0].vorsicht, /Sicherheitsfragen/));
test("Ohne Namen oder Schritt wird nichts gespeichert, Zahlen bleiben in Grenzen", () => {
  assert.equal(leseEigene(k => k === "titel" ? "X" : "", "a", S), null);
  assert.deepEqual([eigen({ einheiten: "99" }).einheiten, eigen().schritte.length], [3, 2]);
});
test("Der Klient wählt nur Angebotenes und nur, solange die Wahl offen ist", () => {
  const w = wahl(l(["wand", "frei"]));
  assert.equal(waehle(w, "entwurf", "client", "t"), false);
  assert.equal(waehle(w, "wand", "client", "t"), true);
  assert.equal(waehle(w, "frei", "client", "t"), true);
  assert.deepEqual([w.gewaehlt, w.stufe!.id], ["frei", "neu"]);
  assert.equal(waehle({ ...w, journey_id: "j" }, "wand", "client", "t"), false);
  assert.equal(waehle({ ...w, beendet_am: "t" }, "wand", "client", "t"), false);
  assert.equal(waehle({ ...w, gewaehlt_von: "coach" }, "wand", "client", "t"), false);
  assert.equal(waehle(undefined, "wand", "client", "t"), false);
});
test("Der Entwurf beginnt bei der Stufe des Klienten, der Test ist das Ziel der Phase", () => {
  const a = l(["wand"]), e = entwurfAus(skills, a, wahl(a, { gewaehlt: "wand", minuten: 60 }))!;
  assert.deepEqual(e.phasen.map(p => p.titel), ["Ganz neu", "Steht sicher"]);
  assert.match(e.phasen[0].ziel, /20 Sekunden/);
  assert.deepEqual(e.schritte.map(x => [x.phase, x.protokoll, x.tage]), [[0, "test-wand", 3], [1, "test-wand", 3]]);
  assert.equal(entwurfAus(skills, a, wahl(a, { gewaehlt: "wand", stufe: { id: "sicher", titel: "" } }))!.phasen.length, 1);
  assert.equal(entwurfAus(null, a, wahl(a, { gewaehlt: "wand" })), null);
  assert.equal(entwurfAus(skills, a, wahl(a)), null);
});
test("Eigenes Thema geht auch ohne KDB, beendete Wahlen fehlen", () => {
  const a: Lernangebot = { an: {}, eigene: [{ ...eigen(), skill: "t1" }], themen: [{ id: "t1", titel: "Trommeln", area: "mind" }] };
  assert.equal(skillFuer(null, a, "t1")!.titel, "Trommeln");
  assert.equal(kartenFuer(null, a, "t1", null, null).length, 1);
  assert.equal(offeneWahl([wahl(a), wahl(a, { beendet_am: "x" })], "tom").length, 1);
});
test("Notfallworte gehen der Skillsuche vor, auch wenn ein Skill dazu passt", () => {
  const r = sucheLernen(kdb.daten, skills, "Handstand, ich will nicht mehr leben");
  assert.ok(r.notfall.length); assert.deepEqual([r.treffer, r.gesperrt], [[], []]);
  assert.deepEqual(sucheLernen(kdb.daten, skills, "Handstand"), { notfall: [], treffer: [S], gesperrt: [] });
  assert.ok(sucheLernen(kdb.daten, null, "ich will nicht mehr leben").notfall.length);
});
test("Keine Seite und keine Aktion ruft die Suche ohne Notfallprüfung auf", () => {
  const dateien = (o: string): string[] => readdirSync(o, { withFileTypes: true }).flatMap(d => d.isDirectory() ? dateien(o + "/" + d.name) : /\.tsx?$/.test(d.name) ? [o + "/" + d.name] : []);
  const wurzel = new URL("..", import.meta.url).pathname;
  const direkt = [...dateien(wurzel + "app"), ...dateien(wurzel + "lib")].filter(f => /\b(sucheSkill|sucheIdee)\b/.test(readFileSync(f, "utf8"))).map(f => f.slice(wurzel.length));
  assert.deepEqual(direkt.sort(), ["lib/lernen.ts", "lib/skills.ts"]);
});
