import assert from "node:assert/strict";
import { test } from "node:test";
import { gibMaterialFrei, materialSchluessel, materialZeilen, rueckzugFuer, zieheMaterialZurueck, type ZurueckgezogenesMaterial } from "../lib/material.ts";

const YT = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

test("Derselbe Link in anderer Schreibweise ist dasselbe Material", () => {
  assert.equal(materialSchluessel(YT), materialSchluessel("https://youtu.be/dQw4w9WgXcQ"));
  assert.equal(materialSchluessel("https://www.beispiel.de/plan/"), materialSchluessel("http://beispiel.de/plan"));
  assert.notEqual(materialSchluessel("https://beispiel.de/a?x=1"), materialSchluessel("https://beispiel.de/a?x=2"));
});

test("Ohne Link gibt es nichts zurückzuziehen", () => {
  const l: ZurueckgezogenesMaterial[] = [];
  zieheMaterialZurueck(l, "", "x", "t");
  assert.equal(l.length, 0);
  assert.equal(rueckzugFuer(l, null), undefined);
});

test("Zurückziehen gilt für jede Schreibweise, zweimal ändert nur den Grund, freigeben hebt es auf", () => {
  const l: ZurueckgezogenesMaterial[] = [];
  zieheMaterialZurueck(l, YT, "alt", "t1");
  zieheMaterialZurueck(l, "https://youtu.be/dQw4w9WgXcQ", "neu", "t2");
  assert.equal(l.length, 1);
  assert.deepEqual([l[0].grund, l[0].seit], ["neu", "t1"]);
  assert.ok(rueckzugFuer(l, "https://youtube.com/embed/dQw4w9WgXcQ"));
  assert.equal(gibMaterialFrei(l, YT).length, 0);
});

test("Die Übersicht zählt alte Versionen, Entwürfe und Akut-Protokolle zusammen", () => {
  const st = (title: string, video_url: string | null) => ({ id: title, title, body: "", video_url, minutes: null, phase_id: "p", cadence: "einmalig" as const });
  const v = (version: number, steps: ReturnType<typeof st>[]) => ({ journey_id: "j", version, published_at: "", title: "Ruhe", description: "", phases: [], steps });
  const z = materialZeilen({
    programs: [], journey_versions: [v(1, [st("Atmen", YT)]), v(2, [st("Atmen", null)])], journey_drafts: [],
    acute_protocols: [{ id: "a", title: "Druck", when: "", steps: [], video_url: "https://youtu.be/dQw4w9WgXcQ", kdb_ref: null }],
    assignments: [{ client_id: "1", program_id: "j", version: 1 }, { client_id: "2", program_id: "j", version: 2 }], clients: [{ id: "1" }, { id: "2" }],
    material_zurueckgezogen: [],
  });
  assert.equal(z.length, 1);
  assert.deepEqual(z[0].orte, ["Ruhe: Atmen", "Akut: Druck"]);
  assert.equal(z[0].klienten, 2);
});
