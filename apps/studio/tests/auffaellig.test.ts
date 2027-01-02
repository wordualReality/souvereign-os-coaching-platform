import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { test } from "node:test";
import { punkteFuer, wochenbild } from "../lib/auffaellig.ts";
import { gruendeHeute, type RisikoDaten } from "../lib/risiko.ts";
import type { Journey } from "../lib/rueckblick.ts";

const zeit = { jetzt: new Date("2027-01-13T10:00:00Z"), zone: "Europe/Berlin" }; // Mittwoch
const p = { id: "p", title: "Woche", description: "", version: 1, created_at: "", phases: [{ id: "a", title: "A", goal: "" }], steps: [{ id: "s", title: "Gehen", cadence: "taeglich", phase_id: "a" }] };
const daten = (x: Partial<RisikoDaten> = {}): RisikoDaten => ({ clients: [], programs: [p], assignments: [{ client_id: "k", program_id: "p", version: 1, assigned_at: "2026-12-20T08:00:00Z" }], step_completions: [], messages: [], acute_uses: [], assessments: [], ...x });
const journey = [{ assignment: { id: "x", client_id: "k", program_id: "p", version: 1, assigned_at: "2026-12-20T08:00:00Z", wechsel: [{ version: 1, am: "2026-12-20T08:00:00Z" }] }, program: p, versionen: [{ ...p, journey_id: "p", published_at: "2026-12-20T08:00:00Z" }] }] as unknown as Journey[];
const gemacht = (...tage: string[]) => tage.map(t => ({ client_id: "k", program_id: "p", step_id: "s", completed_at: t + "T09:00:00Z", rating: null }));
const vorige = ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"];
const arten = (d: RisikoDaten, j = journey) => punkteFuer(d, "k", j, zeit).map(x => x.art);

test("Ein Abbruch fällt früh auf: letzte Woche gegen die davor", () => {
  const d = daten({ step_completions: gemacht(...vorige, "2027-01-04", "2027-01-12") });
  assert.deepEqual(punkteFuer(d, "k", journey, zeit).map(x => x.satz), ["Letzte Woche 1 von 7 geplanten Malen eingetragen, davor 6 von 7."]);
  assert.deepEqual(arten(daten({ step_completions: gemacht(...vorige, "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07") })), []);
  assert.deepEqual(punkteFuer(daten({ step_completions: gemacht(...vorige, "2027-01-12") }), "k", journey, zeit)[0].satz, "Letzte Woche keine Daten, davor 6 von 7.");
});
test("Ohne Einträge steht „keine Daten“ da, nie „nicht gemacht“ und nichts über die Nutzung der App", () => {
  const [x] = punkteFuer(daten(), "k", journey, zeit);
  assert.equal(x.satz, "Seit 24 Tagen keine Daten.");
  const quelle = readFileSync(new URL("../lib/auffaellig.ts", import.meta.url), "utf8") + readFileSync(new URL("../app/coach/Woche.tsx", import.meta.url), "utf8");
  assert.ok(!/nicht gemacht|geöffnet|angemeldet|zuletzt online/i.test(quelle));
});
test("Erledigt bleibt erledigt, bis etwas Neues kommt, und der nächste Punkt rückt nach", () => {
  const d = daten({ messages: [{ client_id: "k", author: "client", sent_at: "2027-01-12T08:00:00Z" }], assessments: [{ client_id: "k", status: "abgeschlossen", completed_at: "2027-01-10T08:00:00Z" }] });
  const k = [{ id: "k" }], bild = (ab: string[]) => wochenbild(k, d, () => [], () => zeit, ab.map(schluessel => ({ id: "", client_id: "k", schluessel, am: "" })));
  const eins = bild([]).auffaellig[0]; assert.deepEqual([eins.punkt.art, eins.weitere], ["nachricht", 1]);
  const zwei = bild([eins.punkt.schluessel]).auffaellig[0]; assert.deepEqual([zwei.punkt.art, zwei.weitere], ["assessment", 0]);
  assert.equal(bild([eins.punkt.schluessel, zwei.punkt.schluessel]).erledigt.length, 1);
  d.messages.push({ client_id: "k", author: "client", sent_at: "2027-01-13T08:00:00Z" });
  assert.equal(bild([eins.punkt.schluessel, zwei.punkt.schluessel]).auffaellig[0].punkt.art, "nachricht");
});
test("Heute steht nur Dringendes, und Dringendes steht nie in der Woche", () => {
  const d = daten({ messages: [{ client_id: "k", author: "client", sent_at: "2027-01-10T08:00:00Z", krise: true }, { client_id: "k", author: "coach", sent_at: "2027-01-11T08:00:00Z" }],
    acute_uses: [1, 2, 3].map(i => ({ client_id: "k", started_at: "2027-01-1" + i + "T08:00:00Z", seen_by_coach: i < 3 })),
    session_preps: [{ id: "g", client_id: "k", status: "abgeschlossen", updated_at: "", naechstes_am: "2027-01-13", krise: null }],
    kdb_anfragen: [{ id: "q", client_id: "k", von: "client", status: "neu" }], assessments: [{ client_id: "k", status: "abgeschlossen" }] });
  assert.deepEqual(gruendeHeute(d, "k", zeit.jetzt).map(g => g.art), ["krise", "akut", "risiko", "termin"]);
  assert.deepEqual(arten(d, []), ["anfrage", "assessment"]);
  // Auch nach einer Antwort bleibt der Krisenhinweis, bis der Coach ihn abhakt.
  d.woche_erledigt = [{ client_id: "k", schluessel: "krise:nachricht:2027-01-10T08:00:00Z" }];
  assert.deepEqual(gruendeHeute(d, "k", zeit.jetzt).map(g => g.art), ["akut", "risiko", "termin"]);
  d.woche_erledigt = []; d.assessments[0].e0 = { widerrufen_am: "2027-01-12" };
  assert.deepEqual(gruendeHeute(d, "k", zeit.jetzt).map(g => g.art), ["krise"]);
});
test("Gesprochen wird nur über die Tastatur des Handys, die App hört nie selbst zu", () => {
  const alle = (ort: URL): URL[] => readdirSync(ort).flatMap(f => { const u = new URL(f, ort); return statSync(u).isDirectory() ? alle(new URL(f + "/", ort)) : [u]; });
  for (const f of [...alle(new URL("../app/", import.meta.url)), ...alle(new URL("../lib/", import.meta.url))].filter(u => /\.tsx?$/.test(u.pathname))) assert.ok(!/SpeechRecognition|getUserMedia|MediaRecorder/.test(readFileSync(f, "utf8")), f.pathname);
});
