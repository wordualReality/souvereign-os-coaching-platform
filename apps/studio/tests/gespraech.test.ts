import { test } from "node:test";
import assert from "node:assert/strict";
import { bestaetigteZiele, leseFelder, offeneSeite, uebergebeneSeiten, wendeGespraechAn } from "../lib/gespraech.ts";
import type { SessionPrep, Ziel } from "../lib/store.ts";

const p = (id: string, status: SessionPrep["status"], shared_at: string | null, client_id = "k1"): SessionPrep =>
  ({ id, client_id, status, ...leseFelder(() => ""), created_at: "", updated_at: "", shared_at });

test("der Coach sieht nur übergebene Seiten dieses Klienten, neueste zuerst", () => {
  const alle = [p("a", "abgeschlossen", "2026-12-01"), p("b", "entwurf", null), p("c", "geteilt", "2026-12-20"), p("d", "geteilt", "2026-12-21", "k2"), p("e", "entwurf", "2026-12-22")];
  assert.deepEqual(uebergebeneSeiten(alle, "k1").map(x => x.id), ["c", "a"]);
});

test("offen ist die Seite, die nicht abgeschlossen ist", () => {
  assert.equal(offeneSeite([p("a", "abgeschlossen", "2026-12-01"), p("b", "entwurf", null)], "k1")?.id, "b");
  assert.equal(offeneSeite([p("a", "abgeschlossen", "2026-12-01")], "k1"), undefined);
});

test("leseFelder verwirft unbekannte Auswahl und kaputtes Datum", () => {
  const lies = (o: Record<string, string>) => leseFelder(k => o[k] ?? "");
  assert.equal(lies({ programm: "super" }).programm, "");
  assert.equal(lies({ programm: "zu_viel" }).programm, "zu_viel");
  assert.equal(lies({ naechstes_am: "2026-13-45" }).naechstes_am, "");
  assert.equal(lies({ naechstes_am: "morgen" }).naechstes_am, "");
  assert.equal(lies({ naechstes_am: "2027-01-15" }).naechstes_am, "2027-01-15");
});

test("Ziele erscheinen erst nach der Freigabe, nur aktive, ohne interne Felder", () => {
  const z = (id: string, entscheidung: Ziel["entscheidung"]) => ({ id, area: "body", ziel: "Z", warum: "W", zeit_pro_woche_min: 30, entscheidung, konflikt: "intern", status_tag: "UNKNOWN" }) as Ziel;
  const ziele = [z("1", "aktiv"), z("2", "spaeter"), z("3", "verworfen")];
  assert.deepEqual(bestaetigteZiele({ status: "abgeschlossen", ziele }), []);
  assert.deepEqual(bestaetigteZiele(undefined), []);
  const sicht = bestaetigteZiele({ status: "freigegeben", ziele });
  assert.deepEqual(sicht.map(x => x.id), ["1"]);
  assert.ok(!JSON.stringify(sicht).includes("intern"));
});

const T1 = "2026-12-20T10:00:00.000Z", T2 = "2026-12-20T11:00:00.000Z";
const seite = (id: string, status: SessionPrep["status"], felder: Partial<SessionPrep> = {}): SessionPrep => ({ ...p(id, status, status === "entwurf" ? null : T1), updated_at: T1, ...felder });
const sende = (alle: SessionPrep[], id: string | null, stand: string | null, aktion: string, felder: Record<string, string>, zeit = T2) =>
  wendeGespraechAn(alle, "k1", { id, stand, aktion, wert: k => felder[k] ?? null }, zeit, "neu");

test("ohne offene Seite entsteht eine, passender Stand speichert", () => {
  const alle: SessionPrep[] = [];
  assert.equal(sende(alle, "", "", "speichern", { haengt: "a" }).meldung, "gespeichert");
  assert.deepEqual([alle.length, alle[0].id, alle[0].haengt, alle[0].updated_at], [1, "neu", "a", T2]);
});

test("nicht gezeigte Felder bleiben, gezeigte leere werden geleert", () => {
  const alle = [seite("a", "entwurf", { vereinbart: "bleibt", stolz: "weg" })];
  sende(alle, "a", T1, "speichern", { stolz: "" });
  assert.deepEqual([alle[0].vereinbart, alle[0].stolz], ["bleibt", ""]);
});

test("alter Stand schreibt nichts in die geteilte Seite und gibt den Text zurück", () => {
  const alle = [seite("a", "geteilt", { haengt: "alt", vereinbart: "bleibt", updated_at: T2 })];
  const vorher = structuredClone(alle);
  const r = sende(alle, "a", T1, "speichern", { haengt: "geheim", stolz: "" });
  assert.deepEqual(alle, vorher);
  assert.deepEqual(r, { meldung: "konflikt_geteilt", reste: [{ l: "Hier hänge ich fest", v: "geheim" }] });
  assert.equal(sende(alle, null, null, "uebergeben", { haengt: "x" }).meldung, "konflikt_geteilt", "Formular ohne Kennung zählt als alt");
  assert.deepEqual(alle, vorher);
});

test("zweites Abschließen legt keine neue Seite an", () => {
  const alle = [seite("a", "geteilt", { haengt: "x" })];
  assert.equal(sende(alle, "a", T1, "abschliessen", { haengt: "x" }).meldung, "abgeschlossen");
  assert.deepEqual(sende(alle, "a", T1, "abschliessen", { haengt: "x" }), { meldung: "konflikt_abgeschlossen", reste: [] });
  assert.equal(alle.length, 1);
});

test("Zurücknehmen gilt auch aus einem alten Fenster, ohne dessen Text zu schreiben", () => {
  const alle = [seite("a", "geteilt", { haengt: "neu", updated_at: T2 })];
  const r = sende(alle, "a", T1, "zuruecknehmen", { haengt: "alt" });
  assert.deepEqual([r.meldung, alle[0].status, alle[0].shared_at, alle[0].haengt], ["zurueckgenommen", "entwurf", null, "neu"]);
  assert.ok(alle[0].updated_at > T2, "auch in derselben Millisekunde entsteht ein neuer Stand");
});

test("Seiten anderer Klienten bleiben unberührt", () => {
  const alle = [{ ...seite("a", "geteilt"), client_id: "k2" }];
  const vorher = structuredClone(alle);
  sende(alle, "a", T1, "zuruecknehmen", { haengt: "fremd" });
  assert.deepEqual(alle, vorher);
});
