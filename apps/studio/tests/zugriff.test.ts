import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { aendereInSicht, assessmentFuerCoach, betreut, JE_KLIENT, sichtFuer, type Wer } from "../lib/sicht.ts";
import { doppelteFuer, namensform } from "../lib/doppelt.ts";

const wurzel = new URL("..", import.meta.url).pathname;
const text = (p: string) => readFileSync(wurzel + p, "utf8");
const A: Wer = { art: "coach", id: "A" }, B: Wer = { art: "coach", id: "B" }, LENA: Wer = { art: "klient", id: "lena" };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function ablage(): any {
  const je = Object.fromEntries(JE_KLIENT.map(k => [k, ["lena", "tom"].map(c => ({ id: k + c, client_id: c, program_id: "pa", step_id: "s" }))]));
  return { ...je, clients: [{ id: "lena", access_token: "l" }, { id: "tom", access_token: "t" }],
    step_reflections: [{ id: "r1", client_id: "lena", visibility: "privat" }, { id: "r2", client_id: "lena", visibility: "coach" }],
    session_preps: [{ id: "g1", client_id: "lena", status: "entwurf" }, { id: "g2", client_id: "lena", status: "uebergeben" }],
    assessments: [{ client_id: "lena", e0: { einwilligung: true }, areas: {} }, { client_id: "tom", e0: { einwilligung: true }, areas: {} }],
    assignments: [{ id: "a1", client_id: "lena", program_id: "pa" }, { id: "a2", client_id: "tom", program_id: "pb" }], step_completions: [],
    programs: [{ id: "pa", title: "A" }, { id: "pb", title: "B" }, { id: "pb2", title: "B2" }], journey_versions: [{ journey_id: "pa" }, { journey_id: "pb" }], journey_drafts: [{ journey_id: "pb2" }],
    betreuung: [{ client_id: "tom", coach: "B", vertretung: [] }], journey_besitzer: { pb: "B", pb2: "B" },
    coach_profile: { name: "A" }, coach_profile_weitere: { B: { name: "B" } }, material_zurueckgezogen: [], acute_protocols: [], kdb_luecken: [] };
}
const r = (wer: Wer, tag = "2027-01-02") => ({ wer, erstes: "A", tag });

test("Ein Coach sieht nur eigene Klienten, in jeder Liste mit client_id", () => {
  const { daten } = sichtFuer(ablage(), r(A));
  assert.deepEqual(daten.clients.map(c => c.id), ["lena"]);
  for (const k of JE_KLIENT) assert.ok((daten[k] as { client_id: string }[]).every(z => z.client_id === "lena"), k);
  assert.deepEqual(daten.programs.map(p => p.id), ["pa"]);
  assert.deepEqual(daten.step_reflections.map(x => x.id), ["r2"]);
  assert.deepEqual(daten.session_preps.map(x => x.id), ["g2"]);
  assert.equal(sichtFuer(ablage(), r(B)).daten.coach_profile?.name, "B");
});

test("Ein Klient sieht nur sich, keine Coach-Notizen und das Profil seines Coaches", () => {
  const { daten } = sichtFuer(ablage(), r({ art: "klient", id: "tom" }));
  assert.deepEqual(daten.clients.map(c => c.id), ["tom"]);
  assert.equal(daten.coach_notes.length, 0);
  assert.equal(daten.coach_profile?.name, "B");
  assert.deepEqual([daten.programs.map(p => p.id), daten.journey_drafts.length], [["pb"], 0]);
});

test("Vertretung gilt bis zum letzten Tag und endet danach", () => {
  const b = { client_id: "lena", coach: "A", vertretung: [{ coach: "B", bis: "2027-01-10" }] };
  assert.deepEqual([betreut(b, "B", "2027-01-10"), betreut(b, "B", "2027-01-11"), betreut(b, "C", "2027-01-10")], [true, false, false]);
});

test("Ändern lässt Verborgenes unberührt und nimmt nichts für fremde Klienten an", () => {
  const s = ablage(), vorher = structuredClone(s);
  aendereInSicht(s, r(A), d => {
    assert.equal(d.clients.find(c => c.id === "tom"), undefined);
    d.messages.push({ id: "fremd", client_id: "tom" } as never, { id: "eigen", client_id: "lena" } as never);
    d.step_reflections = d.step_reflections.filter(x => x.id !== "r2");
    d.journey_drafts.push({ journey_id: "pb" } as never);
  });
  assert.deepEqual(s.messages.map((m: { id: string }) => m.id), ["messageslena", "messagestom", "eigen"]);
  assert.deepEqual(s.step_reflections.map((x: { id: string }) => x.id), ["r1"]);
  assert.deepEqual(s.journey_drafts, vorher.journey_drafts);
  assert.deepEqual([s.clients, s.programs, s.betreuung], [vorher.clients, vorher.programs, vorher.betreuung]);
});

test("Fremde Journeys lassen sich lesen, aber nicht ändern", () => {
  const s = ablage();
  s.betreuung = [{ client_id: "tom", coach: "B", vertretung: [{ coach: "A", bis: null }] }];
  aendereInSicht(s, r(A), d => { d.programs.find(p => p.id === "pb")!.title = "geändert"; d.programs = d.programs.filter(p => p.id !== "pb"); });
  assert.deepEqual(s.programs.map((p: { title: string }) => p.title), ["A", "B", "B2"]);
});

test("Neue Klienten und Journeys gehören dem, der sie anlegt, oder dem genannten Haupt-Coach", () => {
  const s = ablage();
  aendereInSicht(s, r(B), d => {
    d.clients.push({ id: "neu" } as never); d.assignments.push({ id: "x", client_id: "neu", program_id: "n1" } as never);
    d.programs.push({ id: "n1" } as never, { id: "n2" } as never); d.journey_besitzer.n2 = "A";
  });
  assert.equal(s.betreuung.find((b: { client_id: string }) => b.client_id === "neu").coach, "B");
  assert.deepEqual([s.journey_besitzer.n1, s.journey_besitzer.n2], ["B", "A"]);
  assert.ok(s.assignments.some((a: { id: string }) => a.id === "x"));
});

test("Klienten ändern keine Journeys, Profile oder Zuordnungen", () => {
  const s = ablage(), vorher = structuredClone(s);
  aendereInSicht(s, r(LENA), d => { d.programs = []; d.coach_profile = null; d.acute_protocols.push({} as never); d.programs = []; });
  assert.deepEqual([s.programs, s.coach_profile, s.betreuung], [vorher.programs, vorher.coach_profile, vorher.betreuung]);
});

test("Nicht geteilte Bereiche kommen leer an, nach dem Widerruf kommt nichts mehr", () => {
  const bereich = (teilen: boolean) => ({ teilen, g1: "geheim", g2: "", g3: "", g4: "", g5: "", last: 3, impulse: {} });
  const a = { client_id: "lena", status: "abgeschlossen", e0: { einwilligung: true }, e1: {}, notfall: "geheim", areas: { body: bereich(false), mind: bereich(true) } } as never;
  const leer = () => ({ e1: {}, areas: {} }) as never;
  const sicht = assessmentFuerCoach(a, leer) as unknown as { areas: Record<string, { g1: string; last: number | null }> };
  assert.deepEqual([sicht.areas.body.g1, sicht.areas.body.last, sicht.areas.mind.g1], ["", null, "geheim"]);
  assert.ok(!JSON.stringify(assessmentFuerCoach({ ...(a as object), freigabe_widerrufen: "t" } as never, leer)).includes("geheim"));
  const s = ablage(); s.assessments[0].freigabe_widerrufen = "t";
  aendereInSicht(s, r(A), d => assert.equal(d.assessments.length, 0));
  assert.equal(s.assessments.length, 2);
});

test("Doppelte Klienten: Schreibweise und Reihenfolge zählen nicht", () => {
  assert.equal(namensform("Müller, Jörg"), namensform("joerg MUELLER"));
  const alle = [{ id: "1", name: "Lena Hoffmann", email: "Lena@example.com" }];
  assert.equal(doppelteFuer(alle, { name: "L. H.", email: " lena@EXAMPLE.com" })[0].grund, "gleiche E-Mail");
  assert.equal(doppelteFuer(alle, { name: "Hoffmann Lena", email: "" })[0].grund, "gleicher Name");
  assert.equal(doppelteFuer(alle, { name: "Lena Hofmann", email: "" }).length, 0);
});

test("Niemand liest oder schreibt die Ablage an der Zugriffsprüfung vorbei", () => {
  const dateien = (readdirSync(wurzel + "app", { recursive: true }) as string[]).filter(f => /\.tsx?$/.test(f));
  for (const f of dateien) for (const m of text("app/" + f).matchAll(/import\s*(type\s*)?\{([^}]*)\}\s*from\s*"@\/lib\/(store|sicht)"/g)) {
    assert.ok(!/\b(read|write|sichtFuer|aendereInSicht)\b/.test(m[2]), f + " umgeht lib/zugriff.ts");
  }
  for (const f of dateien.filter(f => /^(coach|k)\/.*(page\.tsx|route\.ts)$/.test(f))) assert.match(text("app/" + f), /coachLies|klientLies|teamLies/, f + " prüft keine Anmeldung");
});

test("Jede Liste mit client_id steht in JE_KLIENT", () => {
  const store = text("lib/store.ts"), felder = store.slice(store.indexOf("export type Store"), store.indexOf("\n};", store.indexOf("export type Store")));
  const quellen = readdirSync(wurzel + "lib").filter(f => f.endsWith(".ts")).map(f => text("lib/" + f)).join("\n");
  for (const [, feld, typ] of felder.matchAll(/^\s+(\w+): (\w+)\[\];/gm)) {
    const def = quellen.match(new RegExp("export type " + typ + " = [^;]*?\\{[\\s\\S]*?\\n?\\}"))?.[0] ?? "";
    if (/client_id/.test(def) && feld !== "betreuung") assert.ok((JE_KLIENT as readonly string[]).includes(feld), feld);
  }
});
