// Die gemeinsamen Notfall- und Alltagssätze aus Pull Request 42 und 43 laufen durch jeden Weg, auf dem Klienten hier frei schreiben oder suchen.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { notfallIn } from "../lib/kdb/erst.ts";
import { kdbLesen } from "../lib/kdb/lesen.ts";
import { sucheLernen } from "../lib/lernen.ts";

const faelle = JSON.parse(readFileSync(new URL("./notfall-faelle.json", import.meta.url), "utf8")) as { notfall: Record<string, string[]>; kein_notfall: string[] };
const saetze = Object.values(faelle.notfall).flat(), quelle = (f: string) => readFileSync(new URL("../app/" + f, import.meta.url), "utf8");

test("Alle Notfallsätze zeigen Hilfe: vor dem Speichern und vor der Skillsuche", async () => {
  const { daten } = await kdbLesen(false);
  assert.ok(saetze.length >= 106);
  for (const s of saetze) {
    assert.ok((await notfallIn(s)).length, s);
    assert.ok((await notfallIn("Handy", s)).length, "Zweites Feld: " + s);
    assert.ok(sucheLernen(daten, null, s).notfall.length, "Skillsuche: " + s);
  }
});
test("Alltagssätze lösen keine Hilfe aus", async () => {
  const { daten } = await kdbLesen(false);
  assert.ok(faelle.kein_notfall.length >= 83);
  for (const s of faelle.kein_notfall) assert.deepEqual([await notfallIn(s), sucheLernen(daten, null, s).notfall], [[], []], s);
});
test("Innehalten, Nachtrag, kurze Fragen und „Das sehe ich anders“ prüfen vor dem Speichern", () => {
  for (const [datei, aktionen] of [["reize-actions.ts", ["halteInne", "trageNach"]], ["vorbereitung-actions.ts", ["passeAn"]], ["fenster-actions.ts", [""]], ["stand-actions.ts", ["seheAnders"]]] as const) for (const a of aktionen) {
    const ab = quelle(datei).slice(a ? quelle(datei).indexOf("function " + a) : quelle(datei).indexOf('"use server"')), pruefung = ab.search(/await (erstHilfe|notfallIn)\(/), speichern = ab.indexOf("await klientSchreibt(");
    assert.ok(pruefung >= 0 && (pruefung < speichern || datei === "fenster-actions.ts"), datei + " " + a);
  }
  // Nachricht, Reflexion und Gesprächsseite werden trotzdem gespeichert. Erkannt wird vorher, die Hilfe kommt danach sofort.
  const q = quelle("actions.ts");
  for (const a of ["sendClientMessage", "addReflection", "saveSessionPrep"]) {
    const ab = q.slice(q.indexOf("function " + a)), ende = ab.slice(0, ab.indexOf("\n}\n")), pruefung = ende.indexOf("await notfallIn("), speichern = ende.indexOf("await klientSchreibt(");
    assert.ok(pruefung > 0 && pruefung < speichern && /zeigeHilfe\(token, not, |ergebnis\.hilfe = /.test(ende.slice(speichern)), a);
  }
  // Wer die Suche direkt aufruft, soll es bewusst tun: nur die Anfrage selbst braucht das ganze Ergebnis.
  for (const f of readdirSync(new URL("../app/", import.meta.url)).filter(x => x.endsWith("-actions.ts") && x !== "anfrage-actions.ts")) assert.ok(!/[^\w]suche\(/.test(quelle(f)), f);
});
