import { test } from "node:test";
import assert from "node:assert/strict";
import { aktivitaetFuer, leseArt, nachTagen, schrittTitel, type AktivitaetDaten } from "../lib/aktivitaet.ts";

const inhalt = (steps: [string, string][]) => ({ title: "Ruhe", description: "", phases: [], steps: steps.map(([id, title]) => ({ id, title, body: "", video_url: null, minutes: null, phase_id: "a", cadence: "einmalig" as const })) });
const daten: AktivitaetDaten = {
  programs: [{ id: "p1", created_at: "", version: 2, ...inhalt([["s1", "Neu"]]) }],
  journey_versions: [
    { journey_id: "p1", version: 1, published_at: "", ...inhalt([["s1", "Alt"], ["s2", "Entfernt"]]) },
    { journey_id: "p1", version: 2, published_at: "", ...inhalt([["s1", "Neu"]]) }],
  assignments: [{ id: "z", client_id: "k1", program_id: "p1", version: 1, assigned_at: "2026-12-01T08:00:00Z" }],
  step_completions: [
    { client_id: "k1", program_id: "p1", step_id: "s2", completed_at: "2026-12-02T08:00:00Z", note: "", rating: "zu_viel" },
    { client_id: "k2", program_id: "p1", step_id: "s1", completed_at: "2026-12-02T09:00:00Z", note: "" }],
  messages: [{ id: "m", client_id: "k1", author: "client", body: "Hilfe", sent_at: "2026-12-03T08:00:00Z", step: { program_id: "p1", step_id: "s1", title: "Neu" } }],
  acute_uses: [{ id: "u", client_id: "k1", protocol_id: "x", started_at: "2026-12-02T23:30:00Z", before: 8, after: null, note: "", seen_by_coach: false }],
  acute_protocols: [{ id: "x", title: "Atem" }],
  assessments: [], session_preps: [],
  step_reflections: (["privat", "coach"] as const).map((visibility, i) => ({ id: visibility, client_id: "k1", program_id: "p1", step_id: "s1", step_title: "Neu", body: "Inhalt " + visibility, visibility, created_at: "2026-12-04T0" + i + ":00:00Z", updated_at: "" })),
};

test("zeigt nur diesen Klienten, neueste zuerst", () => {
  const e = aktivitaetFuer(daten, "k1");
  assert.deepEqual(e.map(x => x.art), ["reflexion", "nachricht", "akut", "schritt", "rahmen"]);
  assert.equal(aktivitaetFuer(daten, "k2").length, 1);
});

test("private Reflexionen tauchen in keiner Form auf", () => {
  assert.ok(!JSON.stringify(aktivitaetFuer(daten, "k1")).includes("Inhalt privat"));
  assert.equal(aktivitaetFuer(daten, "k1", "reflexion").length, 1);
});

test("Titel: neueste Version zuerst, entfernte Schritte bleiben lesbar", () => {
  assert.equal(schrittTitel(daten, "p1", "s1"), "Neu");
  assert.equal(schrittTitel(daten, "p1", "s2"), "Entfernt");
  assert.equal(schrittTitel(daten, "p1", "weg"), "Schritt nicht mehr vorhanden");
});

test("Akut und „zu viel“ sind hervorgehoben", () => {
  assert.deepEqual(aktivitaetFuer(daten, "k1").filter(x => x.ton === "achtung").map(x => x.art), ["akut", "schritt"]);
});

test("Tage folgen der Berliner Zeit: 23:30 UTC gehört zum nächsten Tag", () => {
  const t = nachTagen(aktivitaetFuer(daten, "k1"));
  assert.deepEqual(t.map(x => x.eintraege.length), [1, 2, 1, 1]);
  assert.match(t[1].tag, /3\. Dezember 2026/);
});

test("leseArt nimmt nur bekannte Filter", () => {
  assert.equal(leseArt("akut"), "akut");
  assert.equal(leseArt(["schritt", "akut"]), "schritt");
  assert.equal(leseArt("alles"), null);
  assert.equal(leseArt(undefined), null);
});
