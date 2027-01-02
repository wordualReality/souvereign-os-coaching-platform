// E2E: Überblick für Coaches, Druckseite und Stand in Worten beim Klienten (Doc 106 P23, Doc 107 P26 Punkte 5 und 6). Server auf Port 3128.
// Aufruf: ARCAVA_STUDIO_DATA=<Datenablage des Servers> node e2e/ueberblick.mjs <screenshot-ordner>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { angemeldet } from "./anmelden.mjs";
const out = process.argv[2] ?? "e2e-bilder", base = "http://localhost:3128", ablage = process.env.ARCAVA_STUDIO_DATA;
if (!ablage) { console.error("FAIL: ARCAVA_STUDIO_DATA fehlt"); process.exit(1); }
mkdirSync(out, { recursive: true });
const T = x => `[data-testid=${x}]`, lies = () => JSON.parse(readFileSync(ablage, "utf8")), vor = (tage, std = 10) => new Date(Date.parse(new Date().toISOString().slice(0, 10) + `T${std}:00:00Z`) - tage * 864e5).toISOString();
const st = (id, title, cadence, phase_id) => ({ id, title, body: "", video_url: null, minutes: 5, phase_id, cadence, area: "body" });
const phases = [{ id: "a", title: "Ankommen", goal: "" }, { id: "b", title: "Dranbleiben", goal: "" }];
const j = { title: "Ruhige Abende", description: "", phases, steps: [st("plan", "Plan aufhängen", "einmalig", "a"), st("gehen", "Abendrunde gehen", "taeglich", "a"), st("kraft", "Kraft üben", "woechentlich", "b"), st("privat", "Geheimer Schritt", "taeglich", "b")] };
const kl = [["lena", "Lena Hoffmann"], ["tom", "Tom Brandt"], ["mia", "Mia Sander"]], c = (client_id, step_id, rating, ...tage) => tage.map(t => ({ client_id, program_id: "p", step_id, completed_at: vor(t), note: "", rating }));
const antwort = (tag, wert, frage = "zustand") => ({ id: "a" + tag + frage, client_id: "lena", am: vor(tag), tag: vor(tag).slice(0, 10), fenster: "abends", frage, text: "Wie geht es dir gerade?", wert });
const seite = x => ({ id: "g", client_id: "lena", status: "abgeschlossen", stolz: "", haengt: "", versucht: "", klaeren: "", nicht_sprechen: "", programm: "", vereinbart: "", naechster_schritt: "", naechstes_am: "", created_at: vor(12), updated_at: vor(10), shared_at: vor(11), ...x });
writeFileSync(ablage, JSON.stringify({
  clients: kl.map(([id, name]) => ({ id, name, email: "", goal: "", access_token: "tok-" + id, created_at: vor(40) })),
  assessments: kl.map(([id]) => ({ client_id: id, status: "freigegeben", areas: {}, coach: {}, ziele: [], e0: { einwilligung: true, gesundheitsdaten: true }, e1: { zeitzone: "Europe/Berlin" }, e2: { warnzeichen: "", beschwerden: "", behandlung: "" }, e4: { wochenzeit_min: 100 }, journey_program_id: null })),
  programs: [{ id: "p", created_at: vor(40), version: 1, ...j }], journey_versions: [{ journey_id: "p", version: 1, published_at: vor(40), ...j }],
  assignments: kl.map(([id]) => ({ id: "x" + id, client_id: id, program_id: "p", version: 1, assigned_at: vor(35), wechsel: [{ version: 1, am: vor(35) }] })),
  step_completions: [...c("lena", "plan", "leicht", 34), ...c("lena", "gehen", "passend", 30, 29, 27, 24, 20, 17, 15, 12, 9, 8, 6, 5, 3, 2), ...c("lena", "kraft", "zu_viel", 9, 4, 1), ...c("lena", "privat", "zu_viel", 7, 5, 3, 2), ...c("tom", "plan", "leicht", 3), ...c("tom", "gehen", "zu_viel", 2)],
  steps_nicht_geteilt: [{ client_id: "lena", program_id: "p", step_id: "privat", seit: vor(20) }],
  session_preps: [seite({ naechster_schritt: "Nach dem Essen losgehen" }), seite({ id: "g2", status: "geteilt", stolz: "Neun Abende draußen", shared_at: vor(1), updated_at: vor(1) }), seite({ id: "g3", client_id: "tom", status: "entwurf", stolz: "Toms Entwurf", shared_at: null })],
  fenster_antworten: [antwort(14, "2"), antwort(9, "3"), antwort(4, "4"), antwort(1, "4")],
  messgroessen: [{ id: "m", client_id: "lena", name: "Klimmzüge", einheit: "", richtung: "mehr", geteilt: true, bezug: "", created_at: vor(30) }], messwerte: [[28, 2], [14, 4], [2, 6]].map(([t, wert]) => ({ id: "w" + t, client_id: "lena", groesse_id: "m", am: vor(t).slice(0, 10), wert })),
  einstufungen: [{ id: "e", client_id: "lena", area: "body", stufe: "mittel", am: vor(20), von: "Mara", grund: "Grund nur für mich" }],
}));
const b = angemeldet(await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--no-sandbox"] }), ablage);
let n = 0;
const ok = (x, m) => { if (!x) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const bild = async (p, name) => { ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + " scrollt nicht quer"); await p.screenshot({ path: `${out}/${name}.png`, fullPage: true }); };
const coach = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }), k = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
coach.setDefaultTimeout(10000); k.setDefaultTimeout(10000);
const t = (p, x) => p.textContent(T(x));

// 1 Startseite
await coach.goto(base + "/coach");
ok(await coach.evaluate(() => document.querySelector("[data-testid=braucht-heute]").compareDocumentPosition(document.querySelector("[data-testid=je-journey]")) & 4), "„Braucht dich heute“ bleibt oben");
const z = await t(coach, "journey-zeile"); ok(z.includes("3 Klienten: 1 in „Dranbleiben“, 2 in „Ankommen“") || z.includes("3 Klienten: 2 in"), "Je Journey stehen Zahl und Phasen: " + z);
ok(z.includes("Am häufigsten zu viel") && z.includes("Unvollständig") && !z.includes("Geheimer"), "Dazu der Schritt, der am häufigsten zu viel war, ohne Ungeteiltes"); await bild(coach, "1-start-1280");

// 2 Überblick
await coach.goto(base + "/coach/clients/lena");
ok((await t(coach, "lage-steht")).includes("Phase „Dranbleiben“") && (await t(coach, "lage-stand")).includes("Vertiefung"), "Wo sie steht, mit Stand als Wort");
const v = await t(coach, "lage-veraendert"); ok(/Seit dem letzten Gespräch am \d\d\.\d\d\.: 9-mal etwas gemacht, in gleich langer Zeit davor 4-mal/.test(v) && v.includes("Bestwert bei Klimmzüge"), "Was sich seit dem Gespräch verändert hat: " + v);
ok((await t(coach, "lage-zuviel")) === "„Kraft üben“, 3-mal.", "Was zu viel war"); ok((await t(coach, "lage-naechster")).includes("Im Gespräch vereinbart: Nach dem Essen losgehen"), "Was der nächste Schritt ist");
ok((await t(coach, "hilft")).includes("14 von 14-mal") && (await t(coach, "war-zu-viel")).includes("3 von 3-mal"), "Was hilft und was zu viel war, mit Anzahl");
ok(!/Geheimer Schritt|Nur du siehst|Wie es dir ging/.test(await coach.content()), "Ungeteiltes und das Befinden fehlen beim Coach");
await coach.locator(T("wochen-balken") + " a").nth(2).click(); await coach.waitForSelector(T("woche-offen")); ok((await t(coach, "woche-offen")).includes("Abendrunde gehen"), "Ein Tipp auf die Woche zeigt die Schritte dahinter"); await bild(coach, "2-ueberblick-1280");
await coach.click(T("messwert-eintraege") + " summary"); ok(await coach.locator(T("messwert-eintraege") + " li").count() === 3, "Hinter der Linie stehen alle Werte");

// 3 Druckseite
await coach.click("a:has-text('Seite für das Gespräch drucken')"); await coach.waitForSelector(T("druckseite"));
ok((await t(coach, "lage-veraendert")) === v, "Der Druck nennt dieselben Zahlen"); ok((await t(coach, "druck-mitbringen")).includes("Neun Abende draußen"), "„Zum Mitbringen“ ist dabei"); ok(!/Geheimer Schritt|Grund nur für mich/.test(await t(coach, "druckseite")), "Ungeteiltes fehlt auch im Druck"); await bild(coach, "3-druckseite-1280");
const pdf = await coach.pdf({ path: `${out}/druck.pdf`, preferCSSPageSize: true, printBackground: true }); ok((pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []).length === 1, "Gedruckt ist es eine Seite");
await coach.goto(base + "/coach/clients/tom/druck"); ok(!(await coach.content()).includes("Toms Entwurf"), "Ein Entwurf des Klienten kommt nicht in den Druck");

// 4 Wenige und keine Daten
await coach.goto(base + "/coach/clients/tom"); await bild(coach, "4-wenig-1280"); ok((await t(coach, "lage-veraendert")).includes("ein Gesprächsdatum fehlt"), "Ohne Gespräch gelten 14 Tage, und das steht dabei");
await coach.goto(base + "/coach/clients/mia"); ok((await t(coach, "lage-veraendert")).includes("nichts eingetragen") && await coach.locator(T("hilfreich")).count() === 0, "Ohne Daten kein leerer Kasten"); await bild(coach, "5-leer-1280");
await coach.setViewportSize({ width: 390, height: 844 }); await coach.goto(base + "/coach/clients/lena"); await bild(coach, "6-ueberblick-390"); await coach.goto(base + "/coach"); await bild(coach, "7-start-390");

// 5 Klient: Stand in Worten, „Das sehe ich anders“
await k.goto(base + "/k/tok-lena/fortschritt"); ok((await t(k, "worte-body")).includes("Die Grundlagen tragen dich schon"), "Der Klient liest seinen Stand in freundlichen Worten");
ok(!/Grund nur für mich/.test(await k.content()), "Den Grund des Coaches sieht er nicht"); ok((await t(k, "befinden")).includes("Nur du siehst das") && await k.locator(T("befinden") + " " + T("messwert-linie")).count() === 1, "Sein Befinden steht im Verlauf");
await bild(k, "8-klient-390");
const B = T("worte-body"); await k.click(B + " summary"); await k.fill(B + " input[name=text]", "Ich will nicht mehr leben"); await k.click(B + " button"); await k.waitForSelector(T("hilfe")); ok(!lies().stand_einwaende?.length, "Bei Notfallworten kommt Hilfe, gespeichert wird nichts");
await k.goto(base + "/k/tok-lena/fortschritt"); await k.click(B + " summary"); await k.fill(B + " input[name=text]", "Das Knie macht nicht mit"); await k.click(B + " button"); await k.waitForSelector(T("einwand-gesendet"));
ok(lies().einstufungen.length === 1 && lies().einstufungen[0].stufe === "mittel" && lies().einstufungen[0].grund === "Grund nur für mich", "Der Einspruch ändert die Einstufung nicht");
await coach.goto(base + "/coach/clients/lena"); ok((await t(coach, "einwand")).includes("Das Knie macht nicht mit"), "Der Coach liest ihn beim Bereich"); await coach.click(T("einwand") + " button"); await coach.waitForSelector(T("einwand"), { state: "detached" }); ok(Boolean(lies().stand_einwaende[0].gesehen_am), "Gesehen heißt erledigt");

// 6 Widerruf
const s = lies(); s.assessments[0].e0 = { einwilligung: false, gesundheitsdaten: false, widerrufen_am: vor(0) }; writeFileSync(ablage, JSON.stringify(s));
await coach.goto(base + "/coach/clients/lena"); ok(await coach.locator(T("lage")).count() === 0 && await coach.locator(T("hilfreich")).count() === 0, "Nach dem Widerruf ist die Auswertung weg");
await coach.goto(base + "/coach/clients/lena/druck"); ok((await t(coach, "druckseite")).includes("widerrufen") && !(await t(coach, "druckseite")).includes("Abendrunde"), "Auch im Druck");
console.log("ALLE " + n + " PRÜFUNGEN GRÜN"); await b.close();
