import { test } from "node:test";
import assert from "node:assert/strict";
import { eigeneReflexionen, geteilteReflexionen, leseSichtbarkeit, nachrichtenZuSchritt, zuSchritt } from "../lib/reflexion.ts";
import type { Message, StepReflection } from "../lib/store.ts";

const r = (id: string, client_id: string, visibility: "privat" | "coach", tag: string, step_id = "s1"): StepReflection =>
  ({ id, client_id, program_id: "p1", step_id, step_title: "Atmen", body: "Text " + id, visibility, created_at: "2026-12-" + tag + "T10:00:00Z", updated_at: "2026-12-" + tag + "T10:00:00Z" });
const alle = [r("a", "k1", "privat", "01"), r("b", "k1", "coach", "02"), r("c", "k2", "coach", "03"), r("d", "k1", "privat", "04", "s2")];

test("nur das ausdrückliche Teilen macht eine Reflexion sichtbar", () => {
  assert.equal(leseSichtbarkeit("coach"), "coach");
  for (const x of [null, undefined, "", "on", "Coach", "privat"]) assert.equal(leseSichtbarkeit(x), "privat");
});

test("der Coach bekommt nie private Einträge und nie die eines anderen Klienten", () => {
  assert.deepEqual(geteilteReflexionen(alle, "k1").map(x => x.id), ["b"]);
  assert.deepEqual(geteilteReflexionen(alle, "k3"), []);
});

test("ein Eintrag mit unbekannter Sichtbarkeit bleibt für den Coach verborgen", () => {
  const kaputt = { ...r("x", "k1", "privat", "05"), visibility: undefined } as unknown as StepReflection;
  assert.deepEqual(geteilteReflexionen([kaputt], "k1"), []);
});

test("der Klient sieht alle eigenen Einträge, neueste zuerst", () => {
  assert.deepEqual(eigeneReflexionen(alle, "k1").map(x => x.id), ["d", "b", "a"]);
  assert.deepEqual(zuSchritt(eigeneReflexionen(alle, "k1"), "p1", "s2").map(x => x.id), ["d"]);
});

test("Nachrichten zum Schritt: nur mit passendem Bezug, alte Nachrichten ohne Bezug stören nicht", () => {
  const m = (id: string, step?: Message["step"]): Message => ({ id, client_id: "k1", author: "client", body: id, sent_at: "2026-12-01T10:00:00Z", step });
  const msgs = [m("alt"), m("null", null), m("ja", { program_id: "p1", step_id: "s1", title: "Atmen" }), m("anderer", { program_id: "p1", step_id: "s2", title: "Gehen" })];
  assert.deepEqual(nachrichtenZuSchritt(msgs, "k1", "p1", "s1").map(x => x.id), ["ja"]);
  assert.deepEqual(nachrichtenZuSchritt(msgs, "k2", "p1", "s1"), []);
});
