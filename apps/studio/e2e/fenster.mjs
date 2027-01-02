// E2E: zwei kurze Fenster mit höchstens drei Fragen (Doc 109, P32 Punkt 1). Server auf Port 3126.
// Aufruf: ARCAVA_STUDIO_DATA=<Datenablage des Servers> node e2e/fenster.mjs <screenshot-ordner>
// Die Tageszeit kommt aus der Zeitzone des Testklienten, deshalb läuft der Test zu jeder Uhrzeit.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { angemeldet } from "./anmelden.mjs";
const out = process.argv[2] ?? "e2e-bilder", base = "http://localhost:3126", ablage = process.env.ARCAVA_STUDIO_DATA;
if (!ablage) { console.error("FAIL: ARCAVA_STUDIO_DATA fehlt"); process.exit(1); }
mkdirSync(out, { recursive: true });
const T = x => `[data-testid=${x}]`, lies = () => JSON.parse(readFileSync(ablage, "utf8"));
/** Zone, in der es gerade so spät ist. Etc/GMT zählt andersherum. */
const zoneMit = h => { let d = h - new Date().getUTCHours(); if (d < -12) d += 24; if (d > 14) d -= 24; return "Etc/GMT" + (d > 0 ? "-" + d : "+" + -d); };
const MORGEN = zoneMit(8), ABEND = zoneMit(20), MITTAG = zoneMit(13);
const j = n => ({ id: "j" + n, created_at: "2026-12-01T10:00:00Z", version: 1, title: "Journey " + n, description: "", phases: [{ id: "p" + n, title: "Ankommen", goal: "" }], steps: [1, 2].map(i => ({ id: "s" + n + i, title: ["Spaziergang", "Dehnen", "Abendruhe", "Tagebuch", "Atmen", "Lesen"][(n - 1) * 2 + i - 1], body: "", video_url: null, minutes: 5, phase_id: "p" + n, cadence: "taeglich", area: "body" })) });
const ziel = { id: "z1", area: "body", ziel: "Zehn Klimmzüge", warum: "", horizont: "quartal", domain: "", module: "", voraussetzung: "", unterstuetzung: "", konflikt: "", zeit_pro_woche_min: 30, entscheidung: "aktiv", status_tag: "VERIFIED", created_at: "2026-12-01T10:00:00Z" };
const kl = (id, name, zeitzone) => ({ client: { id, name, email: "", goal: "", access_token: "tok-" + id, created_at: "2026-12-01T10:00:00Z" }, a: { client_id: id, status: "freigegeben", areas: {}, coach: {}, ziele: [ziel], e0: { einwilligung: true }, e1: { zeitzone }, e2: {}, e4: { wochenzeit_min: 100 }, journey_program_id: null } });
const alle = [kl("lena", "Lena Hoffmann", ABEND), kl("tom", "Tom Brandt", MORGEN), kl("mia", "Mia Sander", MITTAG)];
// Ablage wie vor P32, ohne die neuen Listen.
writeFileSync(ablage, JSON.stringify({ clients: alle.map(x => x.client), assessments: alle.map(x => x.a), programs: [1, 2, 3].map(j),
  assignments: ["lena", "tom", "mia"].flatMap(c => [1, 2, 3].map(n => ({ client_id: c, program_id: "j" + n, version: 1, assigned_at: "2026-12-01T10:00:00Z" }))) }));
const b = angemeldet(await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--no-sandbox"] }), ablage);
let n = 0;
const ok = (x, m) => { if (!x) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const bild = async (p, name) => { ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + " scrollt nicht quer"); await p.screenshot({ path: `${out}/${name}.png`, fullPage: true }); };
const coach = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }), k = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
coach.setDefaultTimeout(10000); k.setDefaultTimeout(10000);
const bis = async (f, m) => { for (let i = 0; i < 50; i++) { if (f()) return ok(true, m); await new Promise(r => setTimeout(r, 100)); } ok(false, m); };
const auf = f => k.waitForSelector(T("fenster") + `[data-frage='${f}']`), zu = () => k.waitForSelector(T("fenster"), { state: "detached" });
const antworten = id => (lies().fenster_antworten ?? []).filter(a => a.client_id === id);

// 1 Der Coach schlägt Fragen vor, höchstens drei
await coach.goto(base + "/coach/clients/lena?tab=nachrichten");
for (const [i, t] of ["Hattest du heute eine Pause ohne Handy?", "Was war heute schön?", "Hast du genug getrunken?"].entries()) {
  const F = coach.locator(T("coachfragen") + " form:has(input[name=text])");
  await F.locator("input[name=text]").fill(t); if (i === 1) await F.locator("select[name=art]").selectOption("satz"); await F.locator("button").click();
  await coach.waitForSelector(T("coachfragen") + " >> text=" + t);
}
ok(lies().fenster_fragen.length === 3 && await coach.locator(T("coachfragen") + " input[name=text]").count() === 0, "Nach drei Vorschlägen ist Schluss");
ok((await coach.textContent(T("coachfragen"))).includes("keine Daten"), "Ohne Antwort steht „keine Daten“");

// 2 Abend mit drei Journeys: drei Fragen, dann ist Ruhe
await k.goto(base + "/k/tok-lena"); await auf("getan");
ok(await k.getAttribute(T("fenster"), "data-rest") === "3", "Drei Journeys und drei Coachfragen ergeben drei Fragen");
ok(await k.locator(T("fenster") + " input[type=checkbox]").count() === 6, "Was heute dran war, ist eine einzige Frage");
await bild(k, "1-abend-390");
await k.check("label:has-text('Spaziergang') input"); await k.check("label:has-text('Abendruhe') input"); await k.click(T("fenster") + " button:has-text('Weiter')");
await auf("zustand");
ok(lies().step_completions.length === 2, "Zwei Schritte sind mit einem Tipp abgehakt");
await k.click(T("fenster") + " button:has-text('Gar nicht gut')"); await k.waitForSelector(T("schwer"));
ok((await k.textContent(T("schwer"))).includes("0800 111 0 111"), "Geht es gar nicht gut, steht Hilfe sofort da");
await bild(k, "2-schwer-390");
const coachfrage = await k.getAttribute(T("fenster"), "data-frage");
ok(coachfrage.startsWith("coach:") && (await k.textContent(T("fenster"))).includes("Er sieht die Antwort"), "Die dritte Frage kommt vom Coach und sagt, wer die Antwort sieht");
await k.click(T("fenster") + " button:has-text('Teils')"); await zu();
ok(antworten("lena").length === 3, "Nach drei Fragen ist das Fenster zu");
await k.reload(); ok(await k.locator(T("fenster")).count() === 0, "Auch nach dem Neuladen kommt keine vierte");

// 3 Der Coach sieht nur seine Frage
await coach.goto(base + "/coach/clients/lena?tab=nachrichten"); const html = await coach.textContent(T("coachfragen"));
ok(html.includes("Teils") && !html.includes("Gar nicht gut"), "Der Coach sieht die Antwort auf seine Frage"); await bild(coach, "3-coach-1280");
for (const tab of ["", "?tab=aktivitaet", "?tab=assessment", "?tab=nachrichten"]) { await coach.goto(base + "/coach/clients/lena" + tab); ok(!/Gar nicht gut|Wie geht es dir gerade/.test(await coach.content()), "Das Befinden steht nirgends beim Coach" + (tab && ", " + tab.slice(5))); }

// 4 Morgen: Ziel, Notfallworte, nicht mehr fragen, Reicht für heute
await k.goto(base + "/k/tok-tom"); await auf("zustand"); await k.click(T("fenster") + " button:has-text('Überspringen')"); await auf("ziel:z1");
ok((await k.textContent(T("fenster"))).includes("Zehn Klimmzüge"), "Die Frage richtet sich nach dem eigenen Ziel"); await bild(k, "4-morgen-390");
await k.fill(T("fenster") + " input[name=wert]", "Ich will nicht mehr leben"); await k.click(T("fenster") + " button:has-text('Speichern')"); await k.waitForSelector(T("hilfe"));
ok(!readFileSync(ablage, "utf8").includes("nicht mehr leben"), "Bei Notfallworten kommt Hilfe, gespeichert wird nichts");
await k.click(T("fenster") + " button:has-text('Nicht mehr fragen')"); await zu();
ok(lies().fenster_wahl.find(w => w.client_id === "tom").stumm.join() === "ziel:z1", "Eine Frage lässt sich abstellen");
await k.goto(base + "/k/tok-mia"); ok(await k.locator(T("fenster")).count() === 0, "Mittags fragt die App nichts");

// 5 Einstellungen, eigene Frage, löschen
await k.goto(base + "/k/tok-mia/fragen"); await k.check("input[value=morgens]");
const d = new Date(Date.now() - 6e4), hm = d.toLocaleTimeString("de-DE", { timeZone: MITTAG, hour: "2-digit", minute: "2-digit" });
await k.fill("input[name=was_brauchst]", "Brauche ich gerade eine Pause"); await k.fill("input[name=um]", hm); await bild(k, "5-einstellungen-390"); await k.click("main button:has-text('Speichern')");
await bis(() => lies().fenster_wahl.some(w => w.client_id === "mia" && w.fenster === "morgens" && w.erinnerung?.um === hm), "Fenster und eigene Frage sind gespeichert");
await k.goto(base + "/k/tok-mia"); ok((await k.textContent(T("erinnerung"))).includes("Brauche ich gerade eine Pause?"), "Die eigene Frage erscheint zur gewählten Zeit"); await bild(k, "6-eigene-frage-390");
await k.click(T("erinnerung") + " button"); await k.waitForSelector(T("erinnerung"), { state: "detached" }); ok(true, "Einmal gesehen ist sie für heute weg");
await k.goto(base + "/k/tok-lena/fragen"); await k.locator(T("antworten") + " li", { hasText: "Pause ohne Handy" }).locator("button").click();
await bis(() => antworten("lena").find(a => a.frage === coachfrage).wert === "", "Eine Antwort lässt sich löschen");
await coach.goto(base + "/coach/clients/lena?tab=nachrichten"); ok(!(await coach.textContent(T("coachfragen") + " ul")).includes("Teils"), "Danach sieht sie auch der Coach nicht mehr");
const mobil = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }); await mobil.goto(base + "/coach/clients/lena?tab=nachrichten"); await bild(mobil, "7-coach-390");
console.log("ALLE " + n + " PRÜFUNGEN GRÜN");
await b.close();
