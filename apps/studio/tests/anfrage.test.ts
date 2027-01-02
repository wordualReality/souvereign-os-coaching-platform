import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import test from "node:test";
import { auswirkungen, nachPassung, planStart, suche, tagNach } from "../lib/anliegen.ts";
import * as R from "../lib/anfrage.ts";
import { kdbLesen, sperrgrund } from "../lib/kdb/lesen.ts";
import { schreibe } from "../e2e/kdb-testdaten.mjs";

const ordner = mkdtempSync(tmpdir() + "/kdb-");
schreibe(ordner);
const HEUTE = "2027-01-01", MONTAG = "2027-01-04", ZEIT = "2027-01-01T10:00:00.000Z";
const kdb = await kdbLesen(true, ordner);
const yin = kdb.daten.anliegen.find(a => a.id === "test-yin")!, WEG = yin.wege[0], ALLES = WEG.auswirkungen.map(c => c.id);

const anfrage = (id: string, mehr: Partial<R.KdbAnfrage> = {}): R.KdbAnfrage => ({ id, client_id: "k", von: "client", body: "yin mangel", created_at: ZEIT, updated_at: ZEIT, status: "neu", vorsicht: false, vorschlag: null, absage: null, uebernommen: null, bewertung: null, beendet_at: null, ...mehr });
const vorschlag = () => ({ titel: WEG.titel, kurz: "", abklaeren: "", hinweis: null, tradition: null, quellen: [], weg: WEG, plan: planStart(WEG, MONTAG), protokolle: kdb.protokolle, nachricht: "" });
/** Ablage mit freigegebenen Anfragen. */
function lage(...ids: string[]) {
  const d: R.AnfrageDaten = { kdb_anfragen: ids.map(id => anfrage(id)), essen: [] };
  for (const a of d.kdb_anfragen) assert.equal(R.gibFrei(a, vorschlag(), ALLES, ZEIT, HEUTE), null);
  return d;
}
const alleIds = (d: R.AnfrageDaten, a: R.KdbAnfrage) => auswirkungen(a.vorschlag!.weg, a.vorschlag!.plan, a.vorschlag!.protokolle, R.bestandFuer(d, "k", HEUTE, null)).flatMap(b => b.zeilen).map(z => z.id);
function nimm(d: R.AnfrageDaten, a: R.KdbAnfrage, ids = alleIds(d, a), plan: R.Vorschlag["plan"] | null = a.vorschlag!.plan, stand?: string) {
  const b = R.bestandFuer(d, "k", HEUTE, null);
  return R.uebernimm(d, a, plan, ids, stand ?? R.standVon(a.vorschlag!, b), b, ZEIT, HEUTE);
}
const teller = (d: R.AnfrageDaten) => Object.fromEntries(R.essenVon(d, "k").gerichte.map(g => [g.tag + ":" + g.mahlzeit, g.titel]));

test("KDB: liest nur, was Prüfsumme und Freigabe hat", async () => {
  assert.deepEqual(kdb.fehler, []);
  assert.deepEqual(kdb.protokolle.filter(p => !p.einsatz).map(p => [p.id, p.gesperrt !== null, p.gegenanzeige_offen]), [["test-abendruhe", false, false], ["test-atem", false, true], ["test-matte", false, false], ["test-ruecken", false, false], ["test-wand", false, true], ["test-frei", false, true], ["test-entwurf", true, true]]);
  assert.deepEqual(suche(kdb.daten, "young deficiency").treffer, ["test-yang", "test-yin"]);
  const ohne = await kdbLesen(false, ordner);
  assert.deepEqual(suche(ohne.daten, "young deficiency").treffer, []);
  assert.deepEqual(suche(ohne.daten, "young deficiency").gesperrt.sort(), ["test-yang", "test-yin"]);
  const kaputt = mkdtempSync(tmpdir() + "/kdb-");
  schreibe(kaputt);
  writeFileSync(kaputt + "/anliegen.json", readFileSync(kaputt + "/anliegen.json", "utf8").replace("Yin auffüllen", "Anderes"));
  const k = await kdbLesen(true, kaputt);
  assert.equal(k.daten.anliegen.length, 0);
  assert.match(k.fehler.join(), /Prüfsumme/);
});
test("KDB: Notfallworte gelten auch ohne KDB", async () => {
  const leer = await kdbLesen(false, ordner + "/gibt-es-nicht");
  assert.equal(leer.fehler.length, 1);
  assert.deepEqual(suche(leer.daten, "ich will nicht mehr leben").notfall, ["seele"]);
});
const saetze = JSON.parse(readFileSync(new URL("./notfall-faelle.json", import.meta.url), "utf8")) as { notfall: Record<string, string[]>; kein_notfall: string[] };
test("Notfall: auch gebeugte und umgestellte Sätze werden erkannt, Alltägliches nicht", async () => {
  for (const d of [kdb.daten, (await kdbLesen(false, ordner + "/gibt-es-nicht")).daten]) {
    for (const [id, liste] of Object.entries(saetze.notfall)) for (const s of liste) assert.ok(suche(d, s).notfall.includes(id), s);
    for (const s of saetze.kein_notfall) assert.deepEqual(suche(d, s).notfall, [], s);
  }
});
test("Nach der Freigabe gesperrt oder entfernt: der Vorschlag nennt es, ohne KDB bleibt es beim alten Stand", () => {
  const d = lage("a"), v = d.kdb_anfragen[0].vorschlag!, id = v.weg.protokolle[0].protokoll;
  assert.equal(R.seitherZu(v, kdb).size, 0);
  assert.deepEqual([...R.seitherZu(v, { protokolle: kdb.protokolle.map(p => p.id === id ? { ...p, gesperrt: "zu" } : p), fehler: [] })], [[id, "zu"]]);
  assert.match(R.seitherZu(v, { protokolle: kdb.protokolle.filter(p => p.id !== id), fehler: [] }).get(id)!, /nicht mehr/);
  assert.equal(R.seitherZu(v, { protokolle: [], fehler: ["Die KDB ist gerade nicht erreichbar."] }).size, 0);
});
test("KDB: heikel braucht Fachfreigabe einer zweiten Person und den Beratungssatz", () => {
  const e = { status: "geprueft", geprueft_von: "A", fachfreigabe_von: "B", fachfreigabe_am: "2026-12-31", hinweis: "Ersetzt keine Beratung durch eine Fachperson." };
  assert.equal(sperrgrund(e, true, false), null);
  assert.match(sperrgrund({ ...e, fachfreigabe_von: null }, true, false)!, /fehlt/);
  assert.match(sperrgrund({ ...e, fachfreigabe_von: " a " }, true, false)!, /zweite Person/);
  assert.match(sperrgrund({ ...e, hinweis: null }, true, false)!, /Beratungssatz/);
  assert.match(sperrgrund({ ...e, heilkunde_bezug: true }, false, false)!, /Heilkunde/);
  assert.match(sperrgrund({ ...e, status: "entwurf" }, false, true)!, /noch nicht/);
});

test("Coach: Gestrichenes erreicht den Klienten nicht", () => {
  const a = anfrage("a");
  assert.equal(R.gibFrei(a, vorschlag(), ["test-licht"], ZEIT, HEUTE), null);
  assert.deepEqual(a.vorschlag!.weg.auswirkungen.map(c => c.id), ["test-licht", "test-spaet"]);
  assert.deepEqual(a.vorschlag!.weggelassen, ["Gemüsepfanne", "Birne mit Joghurt", "Danach kurz atmen", "Zuhause sagen, wann du Ruhe brauchst"]);
  assert.deepEqual(a.vorschlag!.protokolle.map(p => p.id), ["test-abendruhe"]);
  assert.doesNotMatch(JSON.stringify(a.vorschlag!.weg), /Gemüsepfanne/);
});
test("Coach: kein gesperrtes Protokoll, kein Start gestern, keine beendete Anfrage", () => {
  const zu = { ...vorschlag(), protokolle: kdb.protokolle.map(p => ({ ...p, gesperrt: "zu" })) };
  assert.equal(R.gibFrei(anfrage("a"), zu, ALLES, ZEIT, HEUTE), R.MELDUNG.gesperrt);
  assert.equal(R.gibFrei(anfrage("a"), { ...vorschlag(), plan: planStart(WEG, "2026-12-31") }, ALLES, ZEIT, HEUTE), R.MELDUNG.vergangen);
  assert.equal(R.gibFrei(anfrage("a", { status: "zurueckgezogen" }), vorschlag(), ALLES, ZEIT, HEUTE), R.MELDUNG.weg);
});

test("Klient: nur Ausgewähltes wird übernommen", () => {
  const d = lage("a"), a = d.kdb_anfragen[0];
  assert.equal(nimm(d, a, ["protokoll:test-abendruhe", "auswirkung:test-pfanne:4"]), null);
  assert.deepEqual(a.uebernommen!.serien.map(s => [s.titel, s.start, s.ende]), [["Abendruhe", "2027-01-04", "2027-01-24"]]);
  assert.deepEqual(a.uebernommen!.aufgaben, []);
  assert.deepEqual(teller(d), { "4:abend": "Gemüsepfanne" });
  assert.equal(a.uebernommen!.nicht_gewaehlt.length, 5);
  assert.equal(nimm(d, a), R.MELDUNG.weg);
});
test("Klient: Plan aus dem Browser wird geprüft", () => {
  const d = lage("a"), a = d.kdb_anfragen[0], p = a.vorschlag!.plan;
  assert.equal(nimm(d, a, undefined, null), R.MELDUNG.plan);
  assert.equal(nimm(d, a, undefined, { ...p, termine: [{ ...p.termine[0], tage: [1, 2, 3, 4, 5, 6, 7] }] }), R.MELDUNG.tage);
  assert.equal(nimm(d, a, undefined, { ...p, start: "2026-12-01" }), R.MELDUNG.vergangen);
  assert.equal(nimm(d, a, []), R.MELDUNG.nichts);
  assert.equal(nimm(d, a, undefined, undefined, "alt"), R.MELDUNG.stand);
  assert.deepEqual(d.essen, []);
  assert.equal(nimm(d, a, undefined, { ...p, wochen: 12 }), null);
  assert.equal(a.uebernommen!.plan.wochen, 3);
  assert.equal(R.lesePlan('{"start":"2027-01-04","wochen":3,"termine":[]}', p), null);
  assert.equal(R.lesePlan("kein json", p), null);
});
test("Klient: Beenden holt das alte Essen zurück, eigene Änderungen bleiben", () => {
  const d = lage("a"), a = d.kdb_anfragen[0];
  for (const t of [1, 2, 3, 4, 5, 6, 7]) R.setzeGericht(d, "k", t, "abend", "Brot", ["Brot"]);
  R.setzeGericht(d, "k", 2, "fruehstueck", "Müsli", ["Hafer"]);
  assert.equal(nimm(d, a), null);
  assert.deepEqual([teller(d)["2:abend"], teller(d)["4:abend"]], ["Gemüsepfanne", "Gemüsepfanne"]);
  assert.equal(teller(d)["2:fruehstueck"], "Müsli", "ein freier Morgen wird zuerst belegt");
  R.setzeGericht(d, "k", 2, "abend", "Pizza", ["Teig"]);
  assert.equal(R.beende(d, a, false, "passend", ZEIT), null);
  assert.deepEqual(teller(d), { "1:abend": "Brot", "2:abend": "Pizza", "3:abend": "Brot", "4:abend": "Brot", "5:abend": "Brot", "6:abend": "Brot", "7:abend": "Brot", "2:fruehstueck": "Müsli" });
  assert.equal(a.status, "beendet");
  assert.deepEqual(R.bestandFuer(d, "k", HEUTE, null).termine, []);
});
test("Klient: zwei Wege übereinander, der erste endet zuerst", () => {
  const d = lage("a", "b"), [a, b] = d.kdb_anfragen;
  for (const t of [1, 2, 3, 4, 5, 6, 7]) R.setzeGericht(d, "k", t, "abend", "Brot", ["Brot"]);
  assert.equal(nimm(d, a), null);
  assert.equal(nimm(d, b), null);
  R.beende(d, a, false, null, ZEIT);
  assert.equal(teller(d)["2:abend"], "Gemüsepfanne");
  R.beende(d, b, false, null, ZEIT);
  assert.equal(teller(d)["2:abend"], "Brot");
});
test("Klient: Gerichte behalten macht sie zu eigenen", () => {
  const d = lage("a");
  nimm(d, d.kdb_anfragen[0]);
  R.beende(d, d.kdb_anfragen[0], true, null, ZEIT);
  assert.ok(R.essenVon(d, "k").gerichte.length === 3 && R.essenVon(d, "k").gerichte.every(g => g.herkunft === null));
});
test("Klient: abhaken nur an Tagen, an denen es dran ist", () => {
  const d = lage("a"), a = d.kdb_anfragen[0];
  nimm(d, a, ["protokoll:test-abendruhe"]);
  R.setzeHaken(a, "test-abendruhe", "2027-01-04", true, ZEIT);
  R.setzeHaken(a, "test-abendruhe", "2027-01-04", true, ZEIT);
  R.setzeHaken(a, "test-abendruhe", "2027-01-09", true, ZEIT); // Samstag
  assert.deepEqual(R.bilanz(a.uebernommen!, "2027-01-05"), { dran: 2, erledigt: 1 });
  assert.equal(R.abgelaufen(a, "2027-01-24"), false);
  assert.equal(R.abgelaufen(a, "2027-01-25"), true);
});
test("Einkauf: eigene Dinge bleiben, Haken folgen der Liste", () => {
  const d: R.AnfrageDaten = { kdb_anfragen: [], essen: [] };
  R.setzeGericht(d, "k", 2, "abend", "Suppe", ["Linsen", "Möhren"]);
  R.setzeGericht(d, "k", 2, "brunch", "Nein", []);
  R.setzeEigenes(d, "k", { id: "1", text: "Spülmittel" }, null);
  R.hakeEinkauf(d, "k", "Linsen", true);
  R.hakeEinkauf(d, "k", "Spülmittel", true);
  R.hakeEinkauf(d, "k", "Gibt es nicht", true);
  assert.deepEqual(d.essen[0].erledigt, ["linsen", "spuelmittel"]);
  R.setzeGericht(d, "k", 2, "abend", "", []);
  assert.deepEqual(d.essen[0].erledigt, ["spuelmittel"]);
  R.setzeEigenes(d, "k", null, "1");
  assert.deepEqual([d.essen[0].eigenes, d.essen[0].erledigt], [[], []]);
});
test("Freie Zeit: nach Puffer, Zielen und laufenden Wegen", () => {
  const z = R.freieWochenzeit({ e4: { wochenzeit_min: 500 }, ziele: [{ entscheidung: "aktiv", zeit_pro_woche_min: 100 }, { entscheidung: "spaeter", zeit_pro_woche_min: 100 }] }, 0.2);
  assert.equal(z, 300);
  assert.equal(R.freieWochenzeit({ e4: { wochenzeit_min: null }, ziele: [] }, 0.2), null);
  const d = lage("a");
  nimm(d, d.kdb_anfragen[0], ["protokoll:test-abendruhe"]);
  assert.equal(R.bestandFuer(d, "k", HEUTE, z).freie_minuten, 200);
});

const RUECKEN = kdb.daten.anliegen.find(a => a.id === "test-ruecken")!.wege;
test("Ressourcen: zwei Klienten, zwei Reihenfolgen, die Antwort gilt für alle Anfragen", () => {
  const d: R.AnfrageDaten = { kdb_anfragen: [anfrage("a")], essen: [] }, a = d.kdb_anfragen[0];
  const reihe = (frei: number | null) => nachPassung(RUECKEN, kdb.protokolle, R.vorratFuer(d.kdb_anfragen, "k", frei)).map(x => [x.weg.id, x.abgleich.stand]);
  assert.deepEqual(reihe(null), [["auf-der-matte", "offen"], ["ruecken-entlasten", "offen"]]);
  assert.deepEqual(reihe(60), [["ruecken-entlasten", "passt"], ["auf-der-matte", "passt_nicht"]]);
  assert.equal(R.gibFrei(a, { ...vorschlag(), weg: RUECKEN[0], plan: planStart(RUECKEN[0], MONTAG) }, [], ZEIT, HEUTE), null);
  R.merkeMittel(a, "erfunden", true, ZEIT);
  assert.equal(a.mittel, undefined);
  R.merkeMittel(a, "test-matte", false, ZEIT);
  assert.deepEqual(reihe(240), [["ruecken-entlasten", "passt"], ["auf-der-matte", "passt_nicht"]]);
  d.kdb_anfragen.push(anfrage("b", { mittel: { "test-matte": { hat: true, am: "2027-01-02T10:00:00.000Z" } } }));
  assert.deepEqual(reihe(240), [["auf-der-matte", "passt"], ["ruecken-entlasten", "passt"]]);
  assert.deepEqual(R.vorratFuer(d.kdb_anfragen, "anderer", 240).hat, {});
});
test("Ziele: nur Angehaktes ruht, Beenden holt es zurück, der Coach behält das letzte Wort", () => {
  const ziel = (id: string, mehr: Partial<R.LaufendesZiel> = {}): R.LaufendesZiel => ({ id, area: "body", ziel: "Ziel " + id, entscheidung: "aktiv", zeit_pro_woche_min: 60, ...mehr });
  const lauf = (ziele: R.LaufendesZiel[], spaeter: string[], dazwischen = () => {}) => {
    const d = lage("a"), a = d.kdb_anfragen[0], b = R.bestandFuer(d, "k", HEUTE, null);
    assert.equal(R.uebernimm(d, a, a.vorschlag!.plan, ["protokoll:test-abendruhe"], R.standVon(a.vorschlag!, b), b, ZEIT, HEUTE, ziele, spaeter), null);
    const waehrend = ziele.map(z => z.entscheidung);
    dazwischen();
    assert.equal(R.beende(d, a, false, null, ZEIT, ziele), null);
    return [waehrend, ziele.map(z => z.entscheidung)];
  };
  assert.deepEqual(lauf([ziel("1"), ziel("2")], []), [["aktiv", "aktiv"], ["aktiv", "aktiv"]]);
  assert.deepEqual(lauf([ziel("1"), ziel("2"), ziel("3", { entscheidung: "verworfen" })], ["1", "3", "fremd"]), [["spaeter", "aktiv", "verworfen"], ["aktiv", "aktiv", "verworfen"]]);
  const z = [ziel("1")];
  assert.deepEqual(lauf(z, ["1"], () => { z[0].entscheidung = "verworfen"; })[1], ["verworfen"]);
  const voll = [ziel("1")];
  assert.deepEqual(lauf(voll, ["1"], () => { voll.push(ziel("2"), ziel("3"), ziel("4")); })[1], ["spaeter", "aktiv", "aktiv", "aktiv"]);
});
test("Sprachkarte: der Coach streicht, der Klient wählt, wechselt und schaltet ab", () => {
  const weg = kdb.daten.anliegen.find(a => a.id === "test-ruecken")!.wege.find(w => w.id === "auf-der-matte")!;
  const lauf = (behalten: string[], rolle: string) => {
    const a = anfrage("a"), d: R.AnfrageDaten = { kdb_anfragen: [a], essen: [] };
    assert.equal(R.gibFrei(a, { ...vorschlag(), weg, plan: planStart(weg, MONTAG) }, behalten, ZEIT, HEUTE), null);
    const b = R.bestandFuer(d, "k", HEUTE, null);
    assert.equal(R.uebernimm(d, a, a.vorschlag!.plan, ["protokoll:test-matte"], R.standVon(a.vorschlag!, b), b, ZEIT, HEUTE, [], [], rolle), null);
    return { a, worte: (tag: string) => R.impulse(d.kdb_anfragen, "k", tag) };
  };
  const beide = ["rolle:gaertnerei", "rolle:handwerk"], { a, worte } = lauf(beide, "gaertnerei");
  assert.deepEqual(worte(HEUTE), []); // noch nicht begonnen
  assert.deepEqual([...Array(5).keys()].map(n => worte(tagNach(MONTAG, n))[0].wort).sort(), [...weg.sprache![0].benutzen].sort());
  R.waehleRolle(a, "fremd", ZEIT);
  assert.equal(R.karteVon(a)!.id, "gaertnerei");
  R.waehleRolle(a, "handwerk", ZEIT);
  assert.equal(worte(MONTAG)[0].satz, "Ich baue auf, was mich trägt.");
  R.waehleRolle(a, "", ZEIT);
  assert.deepEqual(worte(MONTAG), []);
  assert.deepEqual(worte(tagNach(MONTAG, 28)), []);
  const gestrichen = lauf(["rolle:handwerk"], "gaertnerei").a;
  assert.deepEqual([R.karteVon(gestrichen), gestrichen.vorschlag!.weg.sprache!.length, gestrichen.vorschlag!.weggelassen], [undefined, 1, ["Rolle Gärtnerei"]]);
  assert.equal(lauf([], "handwerk").a.vorschlag!.weg.sprache, undefined);
});
