import { test } from "node:test";
import assert from "node:assert/strict";
import { eintragId } from "../lib/eingabe.ts";

const A = "11111111-1111-4111-8111-111111111111";
const da = [{ id: A, client_id: "k1", body: "Hallo" }];

test("neuer Eintrag übernimmt die Kennung des Formulars", () => assert.equal(eintragId([], "k1", A, "Hallo", "neu"), A));
test("derselbe Text mit derselben Kennung ist eine Wiederholung", () => assert.equal(eintragId(da, "k1", A, "Hallo", "neu"), null));
test("anderer Text oder anderer Klient geht nicht verloren", () => {
  assert.equal(eintragId(da, "k1", A, "Anderes", "neu"), "neu");
  assert.equal(eintragId(da, "k2", A, "Hallo", "neu"), "neu");
});
test("fehlende oder kaputte Kennung wird ersetzt", () => {
  assert.equal(eintragId(da, "k1", "", "Hallo", "neu"), "neu");
  assert.equal(eintragId(da, "k1", "constructor", "Hallo", "neu"), "neu");
});
