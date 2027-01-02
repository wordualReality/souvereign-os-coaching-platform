import assert from "node:assert/strict";
import { test } from "node:test";
import { fragenVon } from "../lib/profile.ts";
import { ersatzFuer, gleicheAb, hatTreffer, themenIn } from "../lib/gegenanzeige.ts";
import { verlaufJeBereich } from "../lib/verlauf.ts";
import type { Step } from "../lib/store.ts";

const st = (gegenanzeige: string | null, kdb = true) => ({ id: "s", title: "Atem", kdb: kdb ? { id: "p", titel: "Atem", gegenanzeige, belegt: true } : undefined }) as Step;
const a = (e2: object, gesundheitsdaten = true) => ({ e0: { gesundheitsdaten }, e2: { warnzeichen: "", beschwerden: "", behandlung: "", ...e2 } }) as never;
const sov = (gesundheit: string[] | null) => ({ bereiche: { body: { gesundheit } } }) as never;
const art = (...x: Parameters<typeof gleicheAb>) => gleicheAb(...x).map(y => y.art);

test("Gegenanzeige: Treffer über Themen, eigene Wörter und SOV", () => {
  assert.deepEqual(themenIn("Nicht bei Bluthochdruck oder Epilepsie"), ["blutdruck", "krampf"]);
  assert.deepEqual(art([st("Nicht bei Herzerkrankung.")], a({ warnzeichen: "Herz" }), undefined, false), ["treffer"]);
  assert.deepEqual(art([st("Nicht bei Asthma.")], a({ warnzeichen: "leichtes Asthma" }), undefined, false), ["treffer"]);
  assert.deepEqual(art([st("Nicht bei Bluthochdruck.")], undefined, sov(["blutdruck"]), false), ["treffer"]);
});

test("Gegenanzeige: Ohne Angaben heißt es nachfragen, nie Entwarnung", () => {
  for (const x of [undefined, a({}, false), a({}), a({ warnzeichen: "Knie" })]) {
    const r = gleicheAb([st("Nicht bei Schwangerschaft.")], x, undefined, false);
    assert.deepEqual([r[0].art, hatTreffer(r)], ["offen", false]);
  }
  assert.deepEqual(gleicheAb([st(null), st("x", false)], undefined, undefined, true), []);
});

test("Gegenanzeige: Ohne Heilkunde nennt der Hinweis die Beschwerden nicht", () => {
  const e = a({ beschwerden: "Epilepsie seit 2019" }), s = [st("Nicht bei Epilepsie.")];
  const ohne = gleicheAb(s, e, undefined, false)[0], mit = gleicheAb(s, e, undefined, true)[0];
  assert.equal(ohne.art, "treffer");
  assert.ok(!/epilep|krampf/i.test(ohne.text));
  assert.match(mit.text, /Krampfanfälle/);
});

test("Verlauf: zählt Tage je Woche und Bereich, auch für Schritte früherer Versionen", () => {
  const p = { id: "j", steps: [{ id: "a", area: "body" }, { id: "b", area: "mind" }] } as never, alt = { journey_id: "j", version: 1, steps: [{ id: "x", area: "body" }] } as never;
  const c = (step_id: string, tag: string, rating: string | null = null) => ({ client_id: "k", program_id: "j", step_id, completed_at: tag + "T10:00:00Z", rating }) as never;
  const z = verlaufJeBereich([p], [alt], [c("a", "2027-01-02", "leicht"), c("x", "2027-01-02"), c("a", "2026-12-28"), c("a", "2026-12-27"), c("a", "2026-01-01")], "k", { jetzt: new Date("2027-01-02T12:00:00Z"), zone: "Europe/Berlin" });
  assert.deepEqual(z.map(x => x.area).sort(), ["body", "mind"]);
  const body = z.find(x => x.area === "body")!;
  assert.deepEqual([body.wochen.length, body.wochen[7], body.wochen[6].tage, body.leicht], [8, { montag: "2026-12-28", tage: 2 }, 1, 1]);
});

test("Ersatz: gleicher Bereich, freigegeben, ohne Treffer, ähnliche Dauer zuerst", () => {
  const p = (id: string, area: string, dauer_min: number, mehr = {}) => ({ id, titel: id, area, dauer_min, gesperrt: null, gegenanzeige: null, ...mehr });
  const alt = { ...st("x"), area: "body", minutes: 10 } as Step;
  const r = ersatzFuer(alt, [alt], [p("p", "BODY", 10), p("lang", "BODY", 40), p("nah", "BODY", 12), p("zu", "BODY", 10, { gesperrt: "Nein" }), p("gegen", "BODY", 10, { gegenanzeige: "Herz" }), p("fremd", "MIND", 10)], x => x.kdb!.gegenanzeige === "Herz");
  assert.deepEqual(r.map(x => x.id), ["nah", "lang"]);
});

test("Fragenbank: Abgewähltes und entfernte eigene Fragen kommen nicht beim Klienten an", () => {
  const alle = fragenVon({ fachrichtungen: ["personal_trainer"] });
  assert.ok(alle.length > 1);
  const r = fragenVon({ fachrichtungen: ["personal_trainer"], fragen_aus: [alle[0].id], eigene_fragen: [{ id: "e1", frage: "Neu?" }, { id: "e2", frage: "Alt?", weg: true }] });
  assert.deepEqual([r.length, r.at(-1)!.frage, r.some(q => q.id === alle[0].id)], [alle.length, "Neu?", false]);
  assert.deepEqual(fragenVon(null), []);
});
