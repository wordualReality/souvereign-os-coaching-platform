// E2E: Stufe je Journey und Stand je Bereich (Doc 107, P26 Punkte 1 bis 3). Server auf Port 3123 mit ARCAVA_KDB=<Testordner>.
// Aufruf: ARCAVA_STUDIO_DATA=<Datenablage des Servers> node e2e/stufen.mjs <screenshot-ordner>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { angemeldet } from "./anmelden.mjs";
const out = process.argv[2] ?? "e2e-bilder", base = "http://localhost:3123", ablage = process.env.ARCAVA_STUDIO_DATA;
if (!ablage) { console.error("FAIL: ARCAVA_STUDIO_DATA fehlt"); process.exit(1); }
mkdirSync(out, { recursive: true });
const T = x => `[data-testid=${x}]`, lies = () => JSON.parse(readFileSync(ablage, "utf8"));
const j = (id, title, area = "body") => ({ id, created_at: "2026-12-01T10:00:00Z", version: 1, title, description: "", phases: [{ id: id + "a", title: "Ankommen", goal: "" }], steps: [{ id: id + "1", title: "Erster Schritt", body: "", video_url: null, minutes: 5, phase_id: id + "a", cadence: "taeglich", area }] });
// Journeys ohne Stufe wie aus einer älteren Ablage.
writeFileSync(ablage, JSON.stringify({ clients: [{ id: "tom", name: "Tom Brandt", email: "", goal: "", access_token: "tok-tom", created_at: "2026-12-01T10:00:00Z" }, { id: "lena", name: "Lena Hoffmann", email: "", goal: "", access_token: "tok-lena", created_at: "2026-12-01T10:00:00Z" }],
  programs: [j("schwer", "Kraft für Erfahrene"), j("leicht", "Erste Schritte"), j("alt", "Ältere Journey")],
  coach_profile: { name: "Mara Berger", praxis: "Studio Kraft", fachrichtungen: ["yoga"], zielgruppen: [], zielgruppe_text: "", methoden: "", tabellen_version: "", updated_at: "2026-12-01T10:00:00Z" } }));
const b = angemeldet(await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--no-sandbox"] }), ablage);
let n = 0;
const ok = (x, m) => { if (!x) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const bild = async (p, name) => { ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + " scrollt nicht quer"); await p.screenshot({ path: `${out}/${name}.png`, fullPage: true }); };
const gross = { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }, klein = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 };
const coach = await b.newPage(gross), k = await b.newPage(klein);
coach.setDefaultTimeout(10000); k.setDefaultTimeout(10000);
const bis = async (f, m) => { for (let i = 0; i < 50; i++) { if (f()) return ok(true, m); await new Promise(r => setTimeout(r, 100)); } ok(false, m); };

// 1 Journeys einordnen und filtern
await coach.goto(base + "/coach/programs");
ok(await coach.isVisible("text=Noch nicht eingeordnet (3)"), "Ältere Journeys stehen unter „Noch nicht eingeordnet“");
for (const [id, name] of [["schwer", "Fortgeschritten"], ["leicht", "Grundlage"]]) {
  await coach.goto(base + "/coach/programs/" + id);
  await coach.click(T("journey-stufe") + ` button:has-text('${name}')`);
  await coach.waitForSelector(T("journey-stufe") + ` button.on:has-text('${name}')`);
}
ok(lies().programs.find(p => p.id === "schwer").version === 1, "Einordnen legt keine neue Version an");
await coach.goto(base + "/coach/programs"); await bild(coach, "1-journeys-1280");
await coach.click(T("stufen-filter") + " a:has-text('Fortgeschritten')"); await coach.waitForURL(/stufe=fortgeschritten/);
ok((await coach.locator(T("journeys") + " li").allTextContents()).join().includes("Kraft für Erfahrene") && await coach.locator(T("journeys") + " li").count() === 1, "Der Filter zeigt nur die gewählte Stufe");

// 2 Neuer Klient: sofort einstufen und zuweisen
await coach.goto(base + "/coach/clients/tom?tab=journey");
await coach.selectOption("select[name=program_id]", "schwer");
ok((await coach.textContent(T("stufen-hinweis"))).includes("„Beweglicher Rücken“, „Kraft im Alltag“ tragen noch nicht"), "Der Hinweis nennt offene Grundpfeiler aus der KDB");
ok(!(await coach.content()).includes("Entwurf, darf nie erscheinen"), "Ein Entwurf aus der KDB erscheint nirgends");
ok(await coach.isEnabled("button:has-text('Trotzdem zuweisen')"), "Zuweisen bleibt mit einem Tipp möglich");
await bild(coach, "2-hinweis-1280");
await coach.goto(base + "/coach/clients/tom");
const koerper = coach.locator(T("stand-body"));
ok((await koerper.locator(T("herkunft")).textContent()) === "offen", "Ohne Antwort ist der Stand offen");
await koerper.locator("summary").click(); await koerper.locator("input[name=grund]").fill("trainiert seit Jahren");
await koerper.locator("button:has-text('Fortgeschritten')").click();
await koerper.locator("button.on:has-text('Fortgeschritten')").waitFor();
const ein = lies().einstufungen[0];
ok(ein.stufe === "fortgeschritten" && ein.grund === "trainiert seit Jahren" && ein.von && ein.am, "Ein Tipp speichert Stufe, Grund, Datum und Namen");
ok((await koerper.locator(T("herkunft")).textContent()).startsWith(ein.von), "Name und Datum stehen daneben");
await bild(coach, "3-stand-1280");
await coach.goto(base + "/coach/clients/tom?tab=journey");
await coach.selectOption("select[name=program_id]", "schwer");
ok(!await coach.isVisible(T("stufen-hinweis")), "Nach der Einstufung kommt kein Hinweis mehr");
await coach.click("button:has-text('Zuweisen')");
await bis(() => lies().assignments?.length === 1, "Die fortgeschrittene Journey ist sofort zugewiesen");
await coach.goto(base + "/coach/clients/tom?tab=aktivitaet");
ok((await coach.textContent(T("aktivitaet"))).includes("Gesetzt von " + ein.von), "Die Änderung steht im Verlauf");

// 3 Frage im Assessment
await k.goto(base + "/k/tok-lena/assessment");
await k.click("input[name=einwilligung]"); await k.click("button[value=weiter]");
const seite = s => k.waitForSelector(T("schritt-" + s));
const weiter = async s => { await k.click("button[value=ueberspringen]"); await seite(s); };
await seite("profil"); await weiter("start");
await k.click("label.kachel:has-text('Ziele erreichen')"); await k.click("button[value=weiter]"); await seite("lage");
await weiter("ort"); await weiter("dosha_kurz"); await weiter("zweig_ziel");
await k.fill("input[name=ziel_text]", "Zehn Klimmzüge"); await k.click("button[value=weiter]"); await seite("stufen");
ok(await k.locator("[data-testid^=stand-]").count() === 1, "Gefragt wird nur nach dem gewählten Bereich");
await bild(k, "4-frage-390");
await k.click("label.chip:has-text('Beweglicher Rücken')"); await k.click("button[value=weiter]");
await bis(() => lies().assessments[0].stand?.body?.stufe === "einstieg", "Eine Kachel reicht als Antwort, die Stufe ergibt sich daraus");
await coach.goto(base + "/coach/clients/lena");
ok((await coach.locator(T("stand-body") + " " + T("herkunft")).textContent()).startsWith("Antwort im Assessment"), "Der Startwert ist die Antwort im Assessment");
await coach.goto(base + "/coach/clients/lena?tab=journey"); await coach.selectOption("select[name=program_id]", "schwer");
const h = await coach.textContent(T("stufen-hinweis"));
ok(h.includes("Kraft im Alltag") && !h.includes("Beweglicher Rücken"), "Was Lena schon kann, fehlt im Hinweis");

// 4 Handy und Klientensicht
const mobil = await b.newPage(klein); await mobil.goto(base + "/coach/clients/tom"); await bild(mobil, "5-stand-390");
await mobil.goto(base + "/coach/programs"); await bild(mobil, "6-journeys-390");
await k.goto(base + "/k/tok-tom");
ok(!/Fortgeschritten|trainiert seit Jahren/.test(await k.content()), "Tom sieht keine Einstufung und keinen Grund");
console.log("ALLE " + n + " PRÜFUNGEN GRÜN");
await b.close();
