import assert from "node:assert/strict";
import { test } from "node:test";
import { erzeugeLink, findeSitzung, kennwortPruefwert, kennwortStimmt, letzteVerwaltung, loeseLinkEin, meldeAn, oeffneSitzung, setzeKennwort, type Zugang } from "../lib/zugang.ts";

const t0 = new Date("2027-01-02T10:00:00Z"), nach = (min: number) => new Date(t0.getTime() + min * 60_000), TAG = 1440;
const neu = (): Zugang => {
  const z: Zugang = { konten: [{ id: "a", name: "A", email: "a@example.com", rollen: ["admin", "coach"], kennwort: null, aktiv: true, created_at: "" }], sitzungen: [], links: [], versuche: {} };
  setzeKennwort(z, "a", "richtig-und-lang");
  return z;
};

test("Kennwort: nur das richtige stimmt, gespeichert wird es nie", () => {
  const p = kennwortPruefwert("richtig-und-lang");
  assert.ok(!p.includes("richtig"));
  assert.deepEqual([kennwortStimmt("richtig-und-lang", p), kennwortStimmt("falsch", p), kennwortStimmt("", null)], [true, false, false]);
});

test("Nach fünf Fehlversuchen hilft auch das richtige Kennwort eine Viertelstunde nicht", () => {
  const z = neu();
  for (let i = 0; i < 5; i++) assert.deepEqual(meldeAn(z, "a@example.com", "falsch", t0), { fehler: "falsch" });
  assert.deepEqual(meldeAn(z, "A@example.com ", "richtig-und-lang", nach(5)), { fehler: "gesperrt" });
  assert.ok("konto" in meldeAn(z, "a@example.com", "richtig-und-lang", nach(16)));
  assert.deepEqual(meldeAn(z, "wer@example.com", "x", t0), { fehler: "falsch" });
});

test("Anmeldung: läuft ab, endet mit Sperre und neuem Kennwort, gilt nur für ihre Art", () => {
  const z = neu(), g = oeffneSitzung(z, "konto", "a", "Mac", t0);
  assert.ok(!JSON.stringify(z).includes(g));
  assert.ok(findeSitzung(z, "konto", g, nach(13 * TAG)));
  assert.equal(findeSitzung(z, "klient", g, t0), undefined);
  assert.equal(findeSitzung(z, "konto", g, nach(15 * TAG)), undefined);
  z.konten[0].aktiv = false;
  assert.equal(findeSitzung(z, "konto", g, t0), undefined);
  z.konten[0].aktiv = true; setzeKennwort(z, "a", "noch-ein-langes");
  assert.equal(findeSitzung(z, "konto", g, t0), undefined);
});

test("Ein Link gilt einmal, sieben Tage, nur für seinen Zweck, und ein neuer ersetzt ihn", () => {
  const z = neu(), alt = erzeugeLink(z, "klient", "lena", t0), code = erzeugeLink(z, "klient", "lena", t0);
  assert.equal(loeseLinkEin(z, "klient", alt, t0), null);
  assert.equal(loeseLinkEin(z, "kennwort", code, t0), null);
  assert.equal(loeseLinkEin(z, "klient", code, nach(8 * TAG)), null);
  assert.equal(loeseLinkEin(z, "klient", code, t0), "lena");
  assert.equal(loeseLinkEin(z, "klient", code, t0), null);
});

test("Das letzte Konto mit Verwaltung ist erkennbar, eine offene Einladung zählt nicht", () => {
  const z = neu();
  z.konten.push({ ...z.konten[0], id: "b", kennwort: null });
  assert.equal(letzteVerwaltung(z, "a"), true);
  setzeKennwort(z, "b", "langes-kennwort");
  assert.equal(letzteVerwaltung(z, "a"), false);
});
