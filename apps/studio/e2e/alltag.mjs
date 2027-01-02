// E2E Alltag: tägliche und wöchentliche Schritte kommen wieder, Eingaben im Entwurf gehen nicht verloren.
// Aufruf: ARCAVA_STUDIO_DATA=<Datenablage des Servers> node e2e/alltag.mjs <screenshot-ordner>
// Server auf Port 3114 mit derselben Datenablage. Die Datei wird überschrieben, nur Testdaten verwenden.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { angemeldet } from "./anmelden.mjs";

const out = process.argv[2] || "/tmp/arcava-alltag-shots";
const base = process.env.ARCAVA_STUDIO_URL || "http://localhost:3114";
const dataFile = process.env.ARCAVA_STUDIO_DATA;
if (!dataFile) { console.error("FAIL: ARCAVA_STUDIO_DATA fehlt"); process.exit(1); }
mkdirSync(out, { recursive: true });

let n = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const lies = () => JSON.parse(readFileSync(dataFile, "utf8"));
const schreib = d => writeFileSync(dataFile, JSON.stringify(d));
const t = "2026-12-01T08:00:00.000Z";
const TAG = 86400000;
const phasen = [{ id: "ph-1", title: "Ankommen", goal: "Ruhe" }, { id: "ph-2", title: "Ordnen", goal: "" }];
const schritt = (id, title, cadence, phase_id = "ph-1") => ({ id, title, body: "Anleitung " + title, video_url: null, minutes: 5, phase_id, cadence });
const inhalt = { title: "Alltag", description: "Testjourney", phases: phasen, steps: [
  schritt("s-atem", "Drei Atemzüge", "taeglich"), schritt("s-start", "Bestandsaufnahme", "einmalig"),
  schritt("s-woche", "Wochenrückblick", "woechentlich", "ph-2"), schritt("s-kraft", "Kraft üben", "mehrmals_woche", "ph-2")] };
const start = () => ({
  clients: [{ id: "lena", name: "Lena Hoffmann", email: "", goal: "Testdaten", access_token: "tok-lena", created_at: t }],
  programs: [{ id: "p-1", created_at: t, version: 1, ...inhalt }],
  journey_versions: [{ journey_id: "p-1", version: 1, published_at: t, ...inhalt }], journey_drafts: [],
  assignments: [{ id: "z-1", client_id: "lena", program_id: "p-1", version: 1, assigned_at: t }], step_completions: [], messages: [],
  assessments: [{ client_id: "lena", status: "freigegeben", areas: {}, coach: {}, ziele: [], e0: {}, e1: { zeitzone: "Europe/Berlin" }, e2: {}, e4: {}, journey_program_id: null }],
  coach_profile: { name: "Mara Berger", praxis: "Studio", fachrichtungen: ["personal_trainer"], zielgruppen: [], zielgruppe_text: "", methoden: "", tabellen_version: "test", updated_at: t },
});
const verschiebe = tage => { const d = lies(); for (const c of d.step_completions) c.completed_at = new Date(Date.parse(c.completed_at) - tage * TAG).toISOString(); schreib(d); };
schreib(start());

const b = angemeldet(await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--no-sandbox"] }), dataFile);
const k = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const coachKontext = await b.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
const coach = await coachKontext.newPage();
k.setDefaultTimeout(8000); coach.setDefaultTimeout(8000);
const fehler = []; for (const p of [k, coach]) p.on("pageerror", e => fehler.push(String(e)));
const schmal = async (p, wo) => { const m = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]); ok(m[0] <= m[1], wo + ": kein waagerechtes Scrollen"); };
const karte = title => k.locator("article:has(h2:has-text('" + title + "'))");
const naechster = () => k.textContent("[data-testid=als-naechstes]");
const tippe = async loc => { await k.waitForTimeout(800); await loc.click(); };
const auf = async () => { for (const d of await k.locator("[data-testid=klient-phase]:not([open]) > summary").all()) await d.click(); };

// 1 Tag eins
await k.goto(base + "/k/tok-lena");
ok((await naechster()).includes("Drei Atemzüge"), "Tag 1: der tägliche Schritt ist dran");
await tippe(k.locator("[data-testid=naechstes-erledigt]"));
await karte("Drei Atemzüge").locator("button:has-text('Heute erledigt ✓')").waitFor();
ok((await naechster()).includes("Bestandsaufnahme"), "Danach kommt der einmalige Schritt");
await karte("Drei Atemzüge").locator("button:has-text('Leicht')").click();
await k.waitForFunction(() => document.querySelector("article button:not(.ghost)[class*=knopf]:not(.done)"));
await tippe(k.locator("[data-testid=naechstes-erledigt]"));
await k.waitForSelector("[data-testid=als-naechstes] >> text=Wochenrückblick");
await tippe(k.locator("[data-testid=naechstes-erledigt]"));
await k.waitForSelector("[data-testid=als-naechstes] >> text=Kraft üben");
await tippe(k.locator("[data-testid=naechstes-erledigt]"));
await k.waitForSelector("text=Für heute ist alles erledigt. Gut gemacht.");
ok(lies().step_completions.length === 4, "Vier Abschlüsse gespeichert, danach ist für heute Schluss");
await auf();
ok(await karte("Wochenrückblick").locator("button:has-text('Diese Woche erledigt ✓')").count() === 1, "Wöchentlicher Schritt gilt für die Woche");
await schmal(k, "Klient Tag 1"); await k.screenshot({ path: out + "/1-tag-eins-390.png", fullPage: true });

// 2 Offene Seite über Nacht: ohne Neuladen wieder offen
verschiebe(1);
await k.clock.setSystemTime(new Date(Date.now() + TAG));
await k.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
await karte("Drei Atemzüge").locator("button:has-text('Als erledigt markieren')").waitFor();
ok((await naechster()).includes("Drei Atemzüge"), "Neuer Tag: die offene Seite zeigt den täglichen Schritt von selbst wieder an");
await k.clock.setSystemTime(new Date());
await k.goto(base + "/k/tok-lena");
ok(await k.isVisible("text=4 von 4 Schritten erledigt"), "Der Fortschritt in der Journey bleibt");
ok(await karte("Bestandsaufnahme").locator("button:has-text('Erledigt ✓')").count() === 1, "Einmaliges bleibt erledigt");
await tippe(k.locator("[data-testid=naechstes-erledigt]"));
await karte("Drei Atemzüge").locator("button:has-text('Heute erledigt ✓')").waitFor();
let atem = lies().step_completions.filter(c => c.step_id === "s-atem");
ok(atem.length === 2 && atem[0].rating === "leicht" && !atem[1].rating, "Zweiter Tag hat einen eigenen Eintrag, die Bewertung von gestern bleibt");
await karte("Drei Atemzüge").locator("button:has-text('Zu viel')").click();
await k.waitForTimeout(500);
atem = lies().step_completions.filter(c => c.step_id === "s-atem");
ok(atem[0].rating === "leicht" && atem[1].rating === "zu_viel", "Bewertet wird nur heute");
await k.goto(base + "/k/tok-lena/fortschritt");
ok(await k.locator("[data-testid=erledigte-schritte] li").count() === 4 && await k.isVisible("text=An 2 Tagen, zuletzt"), "Fortschritt: eine Zeile je Schritt mit Anzahl der Tage");
await schmal(k, "Fortschritt"); await k.screenshot({ path: out + "/2-fortschritt-390.png", fullPage: true });
await coach.goto(base + "/coach/clients/lena?tab=journey");
ok(/täglich, 5 Min · diese Woche an \d Tag(en)?, insgesamt an 2 Tagen/.test(await coach.locator("[data-testid=klient-schritt]").first().textContent()), "Coach sieht Kadenz und Tage");
await coach.screenshot({ path: out + "/3-coach-klient-1280.png", fullPage: true });

// 3 Zurücknehmen und alte Seite
await k.goto(base + "/k/tok-lena");
await tippe(karte("Drei Atemzüge").locator("button:has-text('Heute erledigt')"));
await karte("Drei Atemzüge").locator("button:has-text('Als erledigt markieren')").waitFor();
ok(lies().step_completions.filter(c => c.step_id === "s-atem").length === 1, "Zurücknehmen löscht nur heute, gestern bleibt");
await tippe(karte("Drei Atemzüge").locator("button:has-text('Als erledigt')"));
await karte("Drei Atemzüge").locator("button:has-text('Heute erledigt')").waitFor();
verschiebe(1);
await tippe(karte("Drei Atemzüge").locator("button:has-text('Heute erledigt')"));
await k.waitForTimeout(600);
ok(lies().step_completions.filter(c => c.step_id === "s-atem").length === 2, "Tipp auf einer veralteten Seite löscht nichts von gestern");
verschiebe(7);
await k.goto(base + "/k/tok-lena"); await auf();
ok(await karte("Wochenrückblick").locator("button:has-text('Als erledigt markieren')").count() === 1, "Neue Woche: der Wochenrückblick ist wieder offen");

// 4 Hinweis für den Coach, wenn jemand nach dem ersten Durchgang aufhört
await coach.goto(base + "/coach");
ok(await coach.locator("text=/Seit \\d+ Tagen keine Aktivität/").count() > 0, "Coach sieht, dass der tägliche Schritt liegen bleibt");

// 5 Entwurf: Autospeichern
const seite = base + "/coach/programs/p-1";
await coach.goto(seite); await coach.click("button:has-text('Bearbeiten')");
await coach.waitForSelector("[data-testid=angaben]");
const entwurf = () => lies().journey_drafts[0];
const schrittKarte = title => coach.locator("[data-testid=schritt]:has(h3:has-text('" + title + "'))");
const feld = (form, name) => coach.locator("[data-testid=" + form + "] [name=" + name + "]").first();
const stand = (form, s) => coach.locator("[data-testid=" + form + "] [data-stand=" + s + "]").first().waitFor({ state: "attached" });
await feld("angaben", "description").fill("Testjourney, jetzt länger");
await stand("angaben", "gespeichert");
ok(entwurf().description === "Testjourney, jetzt länger", "Angaben speichern sich selbst");
await schrittKarte("Drei Atemzüge").locator("summary").click();
const atemForm = schrittKarte("Drei Atemzüge").locator("[data-testid=schritt-form]");
await atemForm.locator("[name=body]").fill("Erster Teil.");
await atemForm.locator("[data-stand=gespeichert]").waitFor({ state: "attached" });
await atemForm.locator("[name=body]").press("End"); await atemForm.locator("[name=body]").pressSequentially(" Zweiter Teil.", { delay: 60 });
ok(await atemForm.locator("[name=body]").evaluate(e => e === document.activeElement && e.value === "Erster Teil. Zweiter Teil."), "Weitertippen während des Speicherns: Fokus und Text bleiben");
await atemForm.locator("[data-stand=gespeichert]").waitFor({ state: "attached" });
ok(entwurf().steps[0].body === "Erster Teil. Zweiter Teil." && lies().journey_versions[0].steps[0].body === "Anleitung Drei Atemzüge", "Der Entwurf hat alles, die Version bleibt");
await atemForm.locator("[name=cadence]").selectOption("woechentlich");
await schrittKarte("Drei Atemzüge").locator(".pill:has-text('einmal pro Woche')").waitFor();
ok(entwurf().steps[0].cadence === "woechentlich" && await atemForm.locator("[name=cadence]").inputValue() === "woechentlich", "Auswahlfelder speichern sich auch");

// 6 Sofort weg: Neuladen, Seitenwechsel, anderer Knopf
await atemForm.locator("[name=body]").fill("Kurz vor dem Neuladen getippt.");
await coach.reload();
await coach.waitForFunction(() => [...document.querySelectorAll("[data-testid=schritt-form] textarea")].some(e => e.value === "Kurz vor dem Neuladen getippt."));
await coach.waitForTimeout(700);
ok(entwurf().steps[0].body === "Kurz vor dem Neuladen getippt.", "Neuladen vor dem Speichern: Text ist da und wird nachgespeichert");
await feld("angaben", "description").fill("Vor dem Seitenwechsel");
await coach.click("a:has-text('Journeys') >> nth=-1"); await coach.waitForURL(/programs$/); await coach.waitForTimeout(700);
ok(entwurf().description === "Vor dem Seitenwechsel", "Seitenwechsel vor dem Speichern: Text kommt an");
await coach.goto(seite);
const neu = coach.locator("[data-testid=phase]").first().locator("[data-testid=neuer-schritt]");
await coach.locator("[data-testid=phase]").first().locator("summary:has-text('Schritt hinzufügen')").click();
await neu.locator("[name=title]").fill("Halb fertiger Schritt"); await neu.locator("[name=body]").fill("Noch nicht hinzugefügt");
await coach.click("[aria-label='Bestandsaufnahme nach oben']");
await coach.waitForSelector("h3:has-text('1. Bestandsaufnahme')");
ok(await neu.locator("[name=title]").inputValue() === "Halb fertiger Schritt", "Verschieben daneben lässt den halb fertigen Schritt stehen");
await coach.reload();
await coach.waitForFunction(() => [...document.querySelectorAll("[data-testid=neuer-schritt] input[name=title]")].some(e => e.value === "Halb fertiger Schritt"));
ok(await neu.locator("[name=title]").isVisible() && entwurf().steps.length === 4, "Nach dem Neuladen ist er aufgeklappt wieder da und noch nicht angelegt");
for (const w of [390, 1280]) { await coach.setViewportSize({ width: w, height: 900 }); await schmal(coach, "Entwurf " + w); await coach.screenshot({ path: out + "/4-entwurf-" + w + ".png", fullPage: true }); }

// 7 Ohne Netz
await coachKontext.setOffline(true);
await feld("angaben", "title").fill("Alltag ohne Netz");
await stand("angaben", "fehler");
ok(await coach.isVisible("text=Speichern klappt gerade nicht") && entwurf().title === "Alltag", "Ohne Netz: ehrliche Meldung, Text bleibt stehen");
await coach.click("[data-testid=veroeffentlichen]"); await coach.waitForSelector("[data-testid=hinweis-speichern]");
ok(lies().programs[0].version === 1, "Ohne Netz wird nichts veröffentlicht");
await coach.screenshot({ path: out + "/5-ohne-netz-1280.png" });
await coachKontext.setOffline(false);
await coach.waitForFunction(() => document.querySelector("[data-testid=angaben] [data-stand=gespeichert]"), null, { timeout: 12000 });
ok(entwurf().title === "Alltag ohne Netz", "Netz wieder da: speichert von selbst nach");

// 8 Zwei Fenster
await feld("angaben", "description").evaluate(() => localStorage.setItem("arcava-entwurf:p-1:angaben", JSON.stringify({ werte: { title: "Alltag ohne Netz", description: "Alte Eingabe" }, basis: [{ title: "Alltag", description: "ganz anders" }] })));
await coach.reload(); await coach.waitForSelector("[data-testid=konflikt]");
ok(await feld("angaben", "description").inputValue() === "Vor dem Seitenwechsel" && await coach.isVisible("[data-testid=konflikt] >> text=Alte Eingabe"), "Veraltete Eingabe überschreibt nichts, der Coach entscheidet");
await coach.screenshot({ path: out + "/6-konflikt-1280.png" });
await feld("angaben", "description").fill("Neu getippt"); await stand("angaben", "gespeichert"); await coach.reload();
ok(await coach.waitForSelector("[data-testid=konflikt] >> text=Alte Eingabe"), "Auch nach Weitertippen und Neuladen ist die alte Eingabe noch da");
await coach.click("button:has-text('Meine Eingabe übernehmen')"); await stand("angaben", "gespeichert");
ok(entwurf().description === "Alte Eingabe" && await coach.locator("[data-testid=konflikt]").count() === 0, "Übernehmen speichert sie");

// 9 Veröffentlichen direkt nach dem Tippen
await feld("angaben", "description").fill("Letzte Änderung vor dem Veröffentlichen");
await coach.click("[data-testid=veroeffentlichen]"); await coach.waitForSelector("[data-testid=hinweis-hinzufuegen]");
ok(lies().programs[0].version === 1, "Halb fertiger Schritt hält das Veröffentlichen an");
await coach.click("button:has-text('Ohne diese Eingabe veröffentlichen')"); await coach.waitForSelector("[data-testid=veroeffentlicht]");
ok(lies().programs[0].version === 2 && lies().programs[0].description === "Letzte Änderung vor dem Veröffentlichen" && lies().programs[0].steps.length === 4, "Version 2 enthält die letzte Änderung");
await coach.click("button:has-text('Bearbeiten')"); await coach.waitForSelector("[data-testid=neuer-schritt]");
ok(await neu.locator("[name=title]").inputValue() === "Halb fertiger Schritt", "Im nächsten Entwurf ist der halb fertige Schritt noch da");
await neu.locator("button:has-text('Schritt hinzufügen')").click(); await coach.waitForSelector("h3:has-text('Halb fertiger Schritt')");
ok(await neu.locator("[name=title]").inputValue() === "" && await coach.evaluate(() => Object.keys(localStorage).filter(x => x.startsWith("arcava-entwurf:")).length) === 0, "Nach dem Hinzufügen ist das Formular leer und der Merkzettel weg");

// 10 Anderswo veröffentlicht, dann verwerfen
await feld("neue-phase", "phase_title").fill("Verlorene Phase");
{ const d = lies(); globalThis.weg = d.journey_drafts; d.journey_drafts = []; schreib(d); }
await coach.click("button:has-text('Phase hinzufügen')"); await coach.waitForSelector("[data-testid=version-ansicht]");
ok(await coach.evaluate(() => Object.entries(localStorage).some(([x, w]) => x.startsWith("arcava-entwurf:p-1:neue-phase") && w.includes("Verlorene Phase"))), "Entwurf ist woanders weg: die Eingabe bleibt im Browser");
{ const d = lies(); d.journey_drafts = globalThis.weg; schreib(d); }
await coach.goto(seite); await feld("angaben", "description").fill("Wird verworfen");
await coach.click("summary:has-text('Entwurf verwerfen')"); await coach.click("button:has-text('Entwurf endgültig verwerfen')");
await coach.waitForSelector("[data-testid=version-ansicht]"); await coach.waitForTimeout(500);
ok(await coach.evaluate(() => Object.keys(localStorage).filter(x => x.startsWith("arcava-entwurf:")).length) === 0, "Verwerfen räumt auch die gemerkten Eingaben weg");
await coach.click("button:has-text('Bearbeiten')"); await coach.waitForSelector("[data-testid=angaben]");
ok(await feld("angaben", "description").inputValue() === "Letzte Änderung vor dem Veröffentlichen", "Verworfenes kommt im nächsten Entwurf nicht zurück");

// 11 Zwei Fenster am selben Entwurf
const angaben = (p, name) => p.locator("[data-testid=angaben] [name=" + name + "]");
const fertig = (p, s = "gespeichert") => p.locator("[data-testid=angaben] [data-stand=" + s + "]").waitFor({ state: "attached" });
const frisch = async anzahl => {
  const d = start(); d.journey_drafts = [{ journey_id: "p-1", base_version: 1, cloned_from: null, ...structuredClone(inhalt), created_at: t, updated_at: t }]; schreib(d);
  const kontext = await b.newContext({ viewport: { width: 1280, height: 900 } }); const seiten = [];
  for (let i = 0; i < anzahl; i++) { const p = await kontext.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", e => fehler.push(String(e))); await p.goto(seite); await p.waitForTimeout(400); seiten.push(p); }
  return { kontext, seiten };
};
{
  const { kontext, seiten: [a, z] } = await frisch(2);
  await angaben(a, "title").fill("Titel aus A"); await fertig(a);
  await angaben(z, "description").fill("Text aus B\nzweite Zeile"); await fertig(z);
  ok(entwurf().title === "Titel aus A" && entwurf().description.replace(/\r/g, "") === "Text aus B\nzweite Zeile", "Zwei Fenster, verschiedene Felder: beide Änderungen bleiben");
  ok(await angaben(z, "title").inputValue() === "Titel aus A" && await z.locator("[data-testid=konflikt]").count() === 0, "Das zweite Fenster zeigt den fremden Titel, ohne Rückfrage");
  await angaben(z, "description").fill("Text aus B\ndritte Zeile"); await fertig(z);
  ok(entwurf().description.endsWith("dritte Zeile") && await z.locator("[data-testid=konflikt]").count() === 0, "Zeilenumbrüche lösen keinen falschen Konflikt aus");
  await angaben(a, "description").fill("Text aus A"); await a.waitForSelector("[data-testid=konflikt] >> text=Text aus A");
  ok(entwurf().description.endsWith("dritte Zeile"), "Dasselbe Feld in beiden Fenstern: nichts wird überschrieben, der Coach entscheidet");
  await a.click("[data-testid=veroeffentlichen]"); await a.waitForSelector("[data-testid=hinweis-speichern]");
  ok(lies().programs[0].version === 1, "Eine offene Entscheidung hält das Veröffentlichen an");
  await a.screenshot({ path: out + "/7-zwei-fenster-1280.png" });
  await a.click("button:has-text('Meine Eingabe übernehmen')"); await fertig(a);
  await a.click("[data-testid=veroeffentlichen]"); await a.waitForSelector("[data-testid=veroeffentlicht]");
  ok(lies().programs[0].description === "Text aus A" && lies().programs[0].title === "Titel aus A", "Nach der Entscheidung wird veröffentlicht, der fremde Titel bleibt");
  await kontext.close();
}
{
  const { kontext, seiten: [a, z] } = await frisch(2);
  const form = p => p.locator("[data-testid=schritt-form]").first();
  for (const p of [a, z]) await p.locator("[data-testid=schritt] summary").first().click();
  await form(a).locator("[name=body]").fill("Langer Text aus A"); await form(a).locator("[name=title]").fill("");
  await form(a).locator("[data-stand=unvollstaendig]").waitFor({ state: "attached" });
  await form(z).locator("[name=minutes]").fill("9"); await form(z).locator("[data-stand=gespeichert]").waitFor({ state: "attached" });
  await a.reload(); await a.waitForFunction(() => document.querySelector("[data-testid=schritt-form] textarea")?.value === "Langer Text aus A");
  ok(await form(a).locator("[name=minutes]").inputValue() === "9", "Ein Fenster löscht nicht, was im anderen noch offen ist");
  const dritte = await kontext.newPage(); await dritte.goto(seite); await dritte.waitForTimeout(600); await dritte.close();
  await a.reload(); await a.waitForTimeout(600);
  ok(await form(a).locator("[name=body]").inputValue() === "Langer Text aus A", "Auch ein drittes Fenster nimmt den Text nicht weg");
  await kontext.close();
}

{
  const { kontext, seiten: [p] } = await frisch(1);
  await p.click("button:has-text('Angaben speichern')"); await fertig(p);
  await angaben(p, "description").fill("Nach leerem Speichern"); await p.waitForTimeout(1500);
  ok(entwurf().description === "Nach leerem Speichern", "Speichern ohne Änderung blockiert das nächste Speichern nicht");
  await p.click("button:has-text('Angaben speichern')"); await angaben(p, "description").fill("Direkt veröffentlicht");
  await p.locator("[data-testid=schritt] summary").first().click();
  const form = p.locator("[data-testid=schritt-form]").first();
  await form.locator("[name=title]").fill(""); await form.locator("[data-stand=unvollstaendig]").waitFor({ state: "attached" });
  await form.locator("[name=title]").fill("Wieder gefüllt"); await p.click("[data-testid=veroeffentlichen]"); await p.waitForSelector("[data-testid=veroeffentlicht]");
  ok(lies().programs[0].description === "Direkt veröffentlicht" && lies().programs[0].steps[0].title === "Wieder gefüllt", "Kurz leeres Pflichtfeld: danach wird alles gespeichert und veröffentlicht");
  await kontext.close();
}

// 12 Antwort geht verloren, der Server hat aber gespeichert
const verliereAntwort = async p => { let einmal = true; await p.route("**/coach/programs/**", async r => {
  if (einmal && r.request().method() === "POST") { einmal = false; await r.fetch(); await r.abort(); } else await r.continue(); }); };
{
  const { kontext, seiten: [p] } = await frisch(1);
  await verliereAntwort(p);
  await angaben(p, "description").fill("FALSCH"); await fertig(p, "fehler");
  ok(entwurf().description === "FALSCH", "Vorbedingung: gespeichert, aber die Antwort fehlt");
  await angaben(p, "description").fill("Testjourney"); await fertig(p);
  ok(entwurf().description === "Testjourney", "Zurückgeändert nach verlorener Antwort: der Server bekommt den alten Text wieder");
  await p.unrouteAll(); await verliereAntwort(p);
  const phase = p.locator("[data-testid=neue-phase]");
  await phase.locator("[name=phase_title]").fill("Nur einmal"); await phase.locator("button").click();
  await phase.locator("[data-stand=fehler]").waitFor({ state: "attached" }); await phase.locator("button").click();
  await phase.locator("[data-stand=ruhig]").waitFor({ state: "attached" });
  ok(entwurf().phases.filter(x => x.title === "Nur einmal").length === 1, "Zweimal hinzufügen nach verlorener Antwort legt nichts doppelt an");
  await p.unrouteAll(); await verliereAntwort(p);
  await phase.locator("[name=phase_title]").fill("Erste"); await phase.locator("[name=goal]").fill("Ziel der ersten"); await phase.locator("button").click();
  await phase.locator("[data-stand=fehler]").waitFor({ state: "attached" });
  await phase.locator("[name=phase_title]").fill("Zweite"); await phase.locator("[name=goal]").fill(""); await phase.locator("button").click();
  await phase.locator("[data-stand=ruhig]").waitFor({ state: "attached" });
  ok(entwurf().phases.filter(x => ["Erste", "Zweite"].includes(x.title)).map(x => x.title + "/" + x.goal).join() === "Erste/Ziel der ersten,Zweite/", "Nach verlorener Antwort etwas anderes hinzufügen: der erste Eintrag bleibt");
  await kontext.close();
}

// 13 Kadenz gewechselt und Seite von gestern
{
  const vor = tage => new Date(Date.now() - tage * TAG).toISOString();
  const mal = (tage, rating) => ({ client_id: "lena", program_id: "p-1", step_id: "s-atem", completed_at: vor(tage), note: "", rating });
  const d = start(); d.step_completions = [mal(3, "leicht"), mal(2, "passend"), mal(1, "zu_viel")];
  for (const j of [d.programs[0], d.journey_versions[0]]) j.steps = j.steps.map(x => (x.id === "s-atem" ? { ...x, cadence: "einmalig" } : x));
  schreib(d); await k.goto(base + "/k/tok-lena");
  ok(await karte("Drei Atemzüge").locator("[data-testid=bleibt-erledigt]").count() === 1 && await karte("Drei Atemzüge").locator("button:has-text('rledigt')").count() === 0, "Von täglich auf einmalig: frühere Tage lassen sich nicht aus Versehen löschen");
  await schmal(k, "Erledigt mit Verlauf"); await karte("Drei Atemzüge").screenshot({ path: out + "/8-bleibt-erledigt-390.png" });

  const e = start(); e.step_completions = [mal(0, "leicht")]; schreib(e); await k.goto(base + "/k/tok-lena");
  { const f = lies(); f.step_completions = [mal(1, "leicht"), mal(0)]; f.step_completions[0].completed_at = new Date(Date.parse(e.step_completions[0].completed_at) - TAG).toISOString(); schreib(f); }
  await tippe(karte("Drei Atemzüge").locator("button:has-text('Heute erledigt')")); await k.waitForTimeout(600);
  ok(lies().step_completions.length === 2, "Seite von gestern: der heutige Eintrag vom zweiten Gerät bleibt");
}
ok(fehler.length === 0, "Keine Fehler in der Browserkonsole " + fehler.join(" | "));

console.log("ALLE " + n + " PRÜFUNGEN GRÜN");
await b.close();
