import { test } from "node:test";
import assert from "node:assert/strict";
import { bestaetigteZiele, leseFelder, offeneSeite, uebergebeneSeiten } from "../lib/gespraech.ts";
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
