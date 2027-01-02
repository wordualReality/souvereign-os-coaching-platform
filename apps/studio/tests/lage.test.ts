import assert from "node:assert/strict";
import { test } from "node:test";
import { befinden, hilfreich, journeyZeilen, lageFuer, seitWann } from "../lib/lage.ts";
import type { Journey } from "../lib/rueckblick.ts";

const zeit = { jetzt: new Date("2027-01-22T19:00:00Z"), zone: "Europe/Berlin" };
const st = (id: string, phase_id = "a", cadence = "taeglich") => ({ id, title: "Schritt " + id, body: "", video_url: null, minutes: 5, phase_id, cadence });
const program = { id: "p", title: "Ruhige Abende", description: "", version: 1, created_at: "", phases: [{ id: "a", title: "Ankommen", goal: "" }, { id: "b", title: "Dranbleiben", goal: "" }], steps: [st("s1"), st("s2", "b")] };
const journey = (client_id = "lena", steps = program.steps) => ({ assignment: { id: "x" + client_id, client_id, program_id: "p", version: 1, assigned_at: "2026-12-01T10:00:00Z", wechsel: [{ version: 1, am: "2026-12-01T10:00:00Z" }] }, program: { ...program, steps }, versionen: [{ journey_id: "p", version: 1, published_at: "", title: "", description: "", phases: program.phases, steps }] }) as unknown as Journey;
const c = (tag: string, rating = "passend", client_id = "lena", step_id = "s1") => ({ client_id, program_id: "p", step_id, completed_at: tag + "T10:00:00Z", note: "", rating }) as never;
const seite = (x: object) => ({ id: "g", client_id: "lena", status: "abgeschlossen", naechster_schritt: "", updated_at: "2027-01-18T10:00:00Z", shared_at: "2027-01-17T10:00:00Z", ...x }) as never;
const d = (completions: never[], seiten: never[] = [], journeys = [journey()]) => ({ clientId: "lena", vorname: "Lena", journeys, completions, groessen: [], werte: [], akut: [], protokolle: [], titel: (_: string, s: string) => "Schritt " + s, zeit, seiten });

test("Gezählt wird ab dem letzten abgeschlossenen Gespräch, sonst 14 Tage, und das steht dabei", () => {
  assert.deepEqual(seitWann([seite({}), seite({ updated_at: "2027-01-10T10:00:00Z" })], "lena", zeit), { von: "2027-01-18", gespraech: true });
  assert.deepEqual(seitWann([seite({ status: "geteilt" }), seite({ client_id: "tom" })], "lena", zeit), { von: "2027-01-08", gespraech: false });
  assert.match(lageFuer(d([])).veraendert, /^In den letzten 14 Tagen, ein Gesprächsdatum fehlt: nichts eingetragen/);
});
test("Der Vergleich nimmt gleich lange Zeiten und fehlt, wenn die Begleitung davor noch nicht lief", () => {
  const l = [c("2027-01-19"), c("2027-01-20", "zu_viel"), c("2027-01-21", "zu_viel"), c("2027-01-14"), c("2027-01-12")];
  assert.equal(lageFuer(d(l, [seite({ naechster_schritt: "Licht früher aus" })])).veraendert, "Seit dem letzten Gespräch am 18.01.: 3-mal etwas gemacht, in gleich langer Zeit davor einmal.");
  const neu = journey(); neu.assignment.assigned_at = "2027-01-16T10:00:00Z";
  assert.equal(lageFuer(d(l, [seite({})], [neu])).veraendert, "Seit dem letzten Gespräch am 18.01.: 3-mal etwas gemacht.");
  const x = lageFuer(d(l, [seite({ naechster_schritt: "Licht früher aus" })]));
  assert.deepEqual(x.zuViel, [{ titel: "Schritt s1", n: 2 }]);
  assert.deepEqual([x.naechster, x.vereinbart], ["Schritt s1", "Licht früher aus"]);
  assert.match(x.steht[0].text, /^Phase „Dranbleiben“\. Diese Woche hat Lena/);
});
test("Was hilft steht erst ab drei Bewertungen da, mit Anzahl", () => {
  const l = [c("2027-01-19"), c("2027-01-20"), c("2027-01-21", "zu_viel"), c("2027-01-20", "zu_viel", "lena", "s2"), c("2027-01-21", "zu_viel", "lena", "s2")];
  assert.deepEqual(hilfreich(d(l), []), { hilft: [{ titel: "Schritt s1", gut: 2, von: 3 }], zuViel: [] });
});
test("Das Befinden ist ein Mittel je Tag, Lücken bleiben Lücken", () => {
  const a = (tag: string, wert: string, frage = "zustand") => ({ client_id: "lena", frage, wert, tag }) as never;
  assert.deepEqual(befinden([a("2027-01-20", "4"), a("2027-01-20", "2"), a("2027-01-18", "5"), a("2027-01-19", ""), a("2027-01-19", "3", "coach:1"), a("2026-12-01", "1")], "lena", "2027-01-01"), [{ tag: "2027-01-18", wert: 5 }, { tag: "2027-01-20", wert: 3 }]);
});
test("Je Journey gibt es Zahlen erst ab drei Klienten, sonst nur Namen", () => {
  const teil = (id: string, ganz = true) => ({ client: { id, name: id } as never, journey: journey(id), ganz, zeit });
  const l = [c("2027-01-20", "zu_viel", "lena"), c("2027-01-21", "zu_viel", "lena"), c("2027-01-20", "zu_viel", "tom")];
  assert.equal(journeyZeilen([teil("lena"), teil("tom")], l)[0].zahlen, null);
  const z = journeyZeilen([teil("lena"), teil("tom"), teil("mia", false)], l)[0];
  assert.deepEqual(z.zahlen, { phasen: [{ titel: "Dranbleiben", n: 2 }, { titel: "Ankommen", n: 1 }], zuViel: { titel: "Schritt s1", n: 2 }, unvollstaendig: true });
});
