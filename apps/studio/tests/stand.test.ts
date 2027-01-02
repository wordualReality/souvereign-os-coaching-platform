import assert from "node:assert/strict";
import test from "node:test";
import { antwortAus, gefragteBereiche, hinweisFuer, offenePfeiler, offenerEinwand, standFuer, verlaufFuer } from "../lib/stand.ts";
import { assessmentFuerCoach, sichtFuer } from "../lib/sicht.ts";
import type { Grundpfeiler, StufenDatei } from "../lib/stufen.ts";
import type { Program, Store } from "../lib/store.ts";

const pf = (auf: string, kurz: string): Grundpfeiler => ({ auf: "protokoll:" + auf, kurz, test: "", rang: 1, massstab: { tage: 10, von: 14 } });
const daten: StufenDatei = { bereiche: [{ area: "BODY", grundpfeiler: [pf("schlaf", "Dein Schlaf"), pf("gehen", "Bewegung")] }], eintraege: [] };
const e = (am: string, stufe: string, x = {}) => ({ id: am, client_id: "lena", area: "body", stufe, am, von: "Mara", grund: "", ...x });
const s = (einstufungen: object[], stand: object = {}) => ({ einstufungen, assessments: [{ client_id: "lena", stand, completed_at: "2027-01-01T10:00:00Z", updated_at: "" }] }) as unknown as Store;
const zeit = { jetzt: new Date("2027-01-15T12:00:00Z"), zone: "Europe/Berlin" };
const journey = (stufe: string | null, area = "body") => ({ id: "p", stufe, steps: [{ id: "x", area, kdb: { id: "gehen" } }] }) as unknown as Program;

test("Der Startwert kommt aus dem Assessment, der Coach geht vor, der Verlauf bleibt", () => {
  const start = { body: { stufe: "einstieg", laeuft: [] } };
  assert.equal(standFuer(s([], start), "lena", "body")?.herkunft, "assessment");
  const mit = s([e("2027-01-02T10:00:00Z", "fortgeschritten"), e("2027-01-03T10:00:00Z", "mittel", { grund: "Pause" })], start);
  assert.deepEqual([standFuer(mit, "lena", "body")?.stufe, standFuer(mit, "lena", "body")?.von], ["mittel", "Mara"]);
  assert.deepEqual(verlaufFuer(mit, "lena").map(x => x.stufe), ["mittel", "fortgeschritten"]);
  assert.equal(standFuer(mit, "tom", "body"), null);
});
test("Gefragt wird nur nach gewählten Bereichen, höchstens drei, im Alarm gar nicht", () => {
  const a = (x: object) => ({ ausgangslage: "", zweig_ziel: { text: "", area: "" }, zweig_baseline: { besser: [] }, zweig_halten: { gut: [] }, ...x }) as never;
  assert.deepEqual(gefragteBereiche(a({ ausgangslage: "ziel", zweig_ziel: { text: "Laufen", area: "body" } })), ["body"]);
  assert.deepEqual(gefragteBereiche(a({ ausgangslage: "halten", zweig_halten: { gut: ["Sport", "Ernährung", "Arbeit", "Finanzen", "Ordnung"] } })), ["body", "work", "finance"]);
  assert.deepEqual(gefragteBereiche(a({ ausgangslage: "alarm", zweig_ziel: { text: "Laufen", area: "body" } })), []);
});
test("Kacheln ergeben die Stufe, eine eigene Wahl geht vor, Unbekanntes fällt weg", () => {
  const p = daten.bereiche[0].grundpfeiler;
  assert.equal(antwortAus(null, [], p), null);
  assert.equal(antwortAus(null, ["protokoll:schlaf"], p)?.stufe, "einstieg");
  assert.equal(antwortAus(null, p.map(x => x.auf), p)?.stufe, "mittel");
  assert.deepEqual(antwortAus("fortgeschritten", ["protokoll:fremd"], p), { stufe: "fortgeschritten", laeuft: [] });
});
test("Ein Grundpfeiler trägt nach zehn von vierzehn Tagen oder wenn der Mensch es sagt", () => {
  const c = (n: number) => Array.from({ length: n }, (_, i) => ({ client_id: "lena", program_id: "p", step_id: "x", completed_at: `2027-01-${String(15 - i).padStart(2, "0")}T09:00:00Z`, note: "" }));
  const offen = (n: number, st = {}) => offenePfeiler(s([], st), daten, "lena", "body", [journey(null)], c(n), zeit).map(x => x.kurz);
  assert.deepEqual(offen(9), ["Dein Schlaf", "Bewegung"]);
  assert.deepEqual(offen(10), ["Dein Schlaf"]);
  assert.deepEqual(offen(0, { body: { stufe: "einstieg", laeuft: ["protokoll:schlaf"] } }), ["Bewegung"]);
  assert.deepEqual(offen(0, { body: { stufe: "mittel", laeuft: [] } }), []);
});
test("Der Hinweis kommt nur, wenn die Journey über dem Stand liegt", () => {
  const h = (stufe: string | null, stand: string | null, offen: Grundpfeiler[] = [], area = "body") => hinweisFuer(journey(stufe, area), "Lena", () => stand ? { stufe: stand, herkunft: "coach", am: "", von: "", grund: "" } as never : null, () => offen);
  assert.equal(h(null, null), null);
  assert.equal(h("einstieg", null), null);
  assert.equal(h("fortgeschritten", "fortgeschritten"), null);
  assert.match(h("fortgeschritten", "mittel")!, /Lena steht bei Vertiefung/);
  assert.match(h("mittel", "einstieg", daten.bereiche[0].grundpfeiler)!, /„Dein Schlaf“, „Bewegung“ tragen noch nicht/);
  assert.match(h("mittel", null)!, /Stand ist noch offen/);
  assert.match(h("mittel", null, [], "")!, /keinen Lebensbereich/);
});
test("Der Klient liest die Stufe ohne Grund und Namen, ein fremder Coach nichts, nicht geteilte Bereiche fehlen", () => {
  const liste = Object.fromEntries(["assignments", "step_completions", "steps_nicht_geteilt", "step_reflections", "session_preps", "messages", "onboarding_sessions", "acute_uses", "assessments", "coach_notes", "kdb_anfragen", "essen", "sov_importe", "messgroessen", "messwerte", "freie_zeit", "lernwahlen", "fenster_wahl", "fenster_antworten", "fenster_fragen", "reize", "reiz_wahl", "betreuung_entscheidungen", "schritt_anpassungen", "vorbereitet", "muster", "woche_erledigt", "stand_einwaende", "programs", "journey_versions", "journey_drafts"].map(k => [k, []]));
  const st = { ...liste, clients: [{ id: "lena" }], betreuung: [{ client_id: "lena", coach: "mara", vertretung: [] }], journey_besitzer: {}, coach_profile: null, coach_profile_weitere: {}, einstufungen: [e("2027-01-02T10:00:00Z", "mittel", { grund: "geheim" })] } as unknown as Store;
  const sieht = (wer: object) => sichtFuer(st, { wer: wer as never, erstes: "mara", tag: "2027-01-02" }).daten.einstufungen.length;
  assert.deepEqual([sieht({ art: "coach", id: "mara" }), sieht({ art: "coach", id: "jan" }), sieht({ art: "klient", id: "lena" })], [1, 0, 1]);
  const lena = (schreiben: boolean) => sichtFuer(st, { wer: { art: "klient", id: "lena" }, erstes: "mara", tag: "2027-01-02", schreiben }).daten.einstufungen;
  assert.deepEqual(lena(false).map(x => [x.stufe, x.grund, x.von]), [["mittel", "", ""]]);
  assert.equal(st.einstufungen[0].grund, "geheim", "Die Ablage bleibt, wie sie ist");
  assert.equal(lena(true).length, 0, "Beim Ändern fehlt sie ganz, sonst käme sie doppelt zurück");
  const a = { client_id: "lena", e0: { einwilligung: true, gesundheitsdaten: true }, areas: { body: { teilen: false }, mind: { teilen: true } }, stand: { body: { stufe: "mittel", laeuft: [] }, mind: { stufe: "mittel", laeuft: [] } } };
  assert.deepEqual(Object.keys(assessmentFuerCoach(a as never, () => ({}) as never).stand!), ["mind"]);
});
test("„Das sehe ich anders“ ändert nichts und gilt, bis der Coach es gesehen oder neu eingestuft hat", () => {
  const w = { id: "w", client_id: "lena", area: "body" as const, stufe: "mittel" as const, text: "", am: "2027-01-03T10:00:00Z", gesehen_am: null as string | null };
  const s = (einstufungen: object[], gesehen_am: string | null = null) => ({ einstufungen, assessments: [], stand_einwaende: [{ ...w, gesehen_am }] }) as unknown as Store;
  const alt = { id: "1", client_id: "lena", area: "body", stufe: "mittel", am: "2027-01-02T10:00:00Z", von: "Mara", grund: "" };
  assert.equal(offenerEinwand(s([alt]), "lena", "body")?.id, "w");
  assert.equal(standFuer(s([alt]), "lena", "body")?.stufe, "mittel");
  assert.equal(offenerEinwand(s([alt], "2027-01-03T11:00:00Z"), "lena", "body"), null);
  assert.equal(offenerEinwand(s([alt, { ...alt, id: "2", am: "2027-01-04T10:00:00Z" }]), "lena", "body"), null);
});
