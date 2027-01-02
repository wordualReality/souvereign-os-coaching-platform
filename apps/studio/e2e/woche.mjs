// E2E: Braucht dich heute, Diese Woche, eine Meldung am Tag und Hilfe bei Notfallworten in gespeicherten Texten (Doc 109, P32 Punkte 2 bis 5). Server auf Port 3130.
// Aufruf: ARCAVA_STUDIO_DATA=<Datenablage des Servers> node e2e/woche.mjs <screenshot-ordner>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { angemeldet } from "./anmelden.mjs";
const out = process.argv[2] ?? "e2e-bilder", base = "http://localhost:3130", ablage = process.env.ARCAVA_STUDIO_DATA;
if (!ablage) { console.error("FAIL: ARCAVA_STUDIO_DATA fehlt"); process.exit(1); }
mkdirSync(out, { recursive: true });
const T = x => `[data-testid=${x}]`, lies = () => JSON.parse(readFileSync(ablage, "utf8")), vor = tage => new Date(Date.now() - tage * 864e5).toISOString();
const zoneMit = h => { let d = h - new Date().getUTCHours(); if (d < -12) d += 24; if (d > 14) d -= 24; return "Etc/GMT" + (d > 0 ? "-" + d : "+" + -d); };
const st = (id, title, cadence) => ({ id, title, body: "", video_url: null, minutes: 10, phase_id: "a", cadence, area: "body" });
const j = n => ({ title: "Journey " + n, description: "", phases: [{ id: "a", title: "Ankommen", goal: "" }], steps: [st("s" + n, "Abendrunde " + n, "taeglich")] });
// Zehn erfundene Klienten, drei Auffälligkeiten: Ines (Daten fehlen), Tom (zu viel), Rosa (Nachricht offen). Uli hat noch gar keine Daten.
const namen = { lena: "Lena Hoffmann", ines: "Ines Vogt", tom: "Tom Brandt", rosa: "Rosa Klee", uli: "Uli Sommer", mia: "Mia Falk", jan: "Jan Peters", eva: "Eva Roth", kai: "Kai Lorenz", pia: "Pia Stein" }, ids = Object.keys(namen);
const c = (client_id, p, tage, rating = null) => tage.map(t => ({ client_id, program_id: p, step_id: "s" + p.slice(1), completed_at: vor(t), note: "", rating }));
const alle = Array.from({ length: 18 }, (_, i) => i + 1);
writeFileSync(ablage, JSON.stringify({
  clients: ids.map(id => ({ id, name: namen[id], email: "", goal: "", access_token: "tok-" + id, created_at: vor(25) })),
  assessments: ids.map(id => ({ client_id: id, status: "freigegeben", areas: {}, coach: {}, ziele: [], e0: { einwilligung: true, gesundheitsdaten: true }, e1: { zeitzone: id === "lena" || id === "mia" ? zoneMit(19) : "Europe/Berlin" }, e2: { warnzeichen: "", beschwerden: "", behandlung: "" }, e4: { wochenzeit_min: 200 }, journey_program_id: null })),
  programs: [1, 2, 3].map(n => ({ id: "p" + n, created_at: vor(25), version: 1, ...j(n) })), journey_versions: [1, 2, 3].map(n => ({ journey_id: "p" + n, version: 1, published_at: vor(25), ...j(n) })),
  assignments: [...ids.filter(x => x !== "uli").map(id => [id, 1]), ["lena", 2], ["lena", 3]].map(([id, n]) => ({ id: "x" + id + n, client_id: id, program_id: "p" + n, version: 1, assigned_at: vor(20), wechsel: [{ version: 1, am: vor(20) }] })),
  step_completions: [...["lena", "rosa", "mia", "jan", "eva", "kai", "pia"].flatMap(id => c(id, "p1", alle)), ...c("lena", "p2", alle), ...c("lena", "p3", alle), ...c("ines", "p1", alle.filter(t => t >= 9)), ...c("tom", "p1", alle.filter(t => t > 2)), ...c("tom", "p1", [1, 2], "zu_viel")],
  messages: [{ id: "m1", client_id: "rosa", author: "client", body: "Passt Dienstag auch?", sent_at: vor(1) }, { id: "m2", client_id: "mia", author: "coach", body: "Schön, dass du dranbleibst.", sent_at: vor(0.01) }],
  onboarding_sessions: [{ id: "o", client_id: "mia", best_time: "abends", support_style: "klar", created_at: vor(25), areas: {} }],
}));
const b = angemeldet(await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--no-sandbox"] }), ablage);
let n = 0;
const ok = (x, m) => { if (!x) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const bild = async (p, name) => { ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + " scrollt nicht quer"); await p.screenshot({ path: `${out}/${name}.png`, fullPage: true }); };
const coach = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }), k = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
coach.setDefaultTimeout(10000); k.setDefaultTimeout(10000);
const t = (p, x) => p.textContent(x), bis = async (f, m) => { for (let i = 0; i < 50; i++) { if (f()) return ok(true, m); await new Promise(r => setTimeout(r, 100)); } ok(false, m); };
const wer = async () => coach.locator(T("diese-woche") + " li[data-name]").evaluateAll(l => l.map(x => x.dataset.name + ":" + x.dataset.art).sort().join(","));

// 1 Diese Woche
await coach.goto(base + "/coach");
ok(await coach.isVisible(T("niemand-braucht")), "Ohne Dringendes ist „Braucht dich heute“ leer");
ok(await wer() === "Ines Vogt:stille,Rosa Klee:nachricht,Tom Brandt:zu_viel", "Genau die drei eingebauten Auffälligkeiten stehen in der Woche");
ok(/Seit (8|9) Tagen keine Daten\./.test(await t(coach, T("woche-ines"))) && (await t(coach, T("woche-tom"))).includes("Mach einen Schritt kleiner"), "Je Klient ein Satz und ein Vorschlag");
const laeuft = await t(coach, T("woche-laeuft")); ok(["Lena", "Mia", "Jan", "Eva", "Kai", "Pia"].every(x => laeuft.includes(x)), "Alle Unauffälligen stehen in einer Zeile");
ok((await t(coach, T("woche-ohne-daten"))).includes("Uli Sommer") && !/nicht gemacht/.test(await t(coach, T("diese-woche"))), "Ohne Einträge steht „Keine Daten“, nie „nicht gemacht“");
await bild(coach, "1-woche-1280"); await coach.setViewportSize({ width: 390, height: 844 }); await bild(coach, "2-woche-390"); await coach.setViewportSize({ width: 1280, height: 900 });
await coach.click(T("woche-tom") + " button"); await coach.waitForSelector(T("woche-tom"), { state: "detached" });
ok((await t(coach, T("woche-fertig"))).includes("Tom Brandt") && lies().woche_erledigt.length === 1, "Erledigt ist gespeichert und rückt in eine Zeile");
await coach.reload(); ok(!(await wer()).includes("Tom"), "Nach dem Neuladen bleibt es erledigt");

// 2 Krisenhinweis
await k.goto(base + "/k/tok-rosa"); await k.fill("[aria-labelledby=chat] textarea", "ich will nicht mehr leben"); await k.click("[aria-labelledby=chat] button:has-text('Senden')"); await k.waitForSelector(T("hilfe"));
ok((await t(k, T("hilfe"))).includes("Deine Nachricht ist bei deinem Coach") && await k.locator(T("hilfe") + " a[href^='tel:']").count() > 0, "Die Klientin sieht sofort Hilfe mit Nummern"); await bild(k, "3-hilfe-390");
ok(lies().messages.at(-1).krise === true && lies().messages.at(-1).body === "ich will nicht mehr leben", "Die Nachricht ist trotzdem angekommen");
await coach.goto(base + "/coach"); ok((await t(coach, T("braucht-rosa"))).includes("Notfallworte in einer Nachricht. Ruf jetzt an."), "Beim Coach steht sofort ein Krisenhinweis"); await bild(coach, "4-krise-1280");
await k.goto(base + "/k/tok-jan"); await k.click(T("schritt-notizen") + " summary"); await k.fill(T("reflexion-form") + " textarea", "ich will nicht mehr leben"); await k.click(T("reflexion-form") + " button"); await k.waitForSelector(T("hilfe"));
await coach.goto(base + "/coach"); ok(await coach.locator(T("braucht-jan")).count() === 0, "Eine private Reflexion bleibt privat, die Hilfe kommt trotzdem");
await k.goto(base + "/k/tok-jan/gespraech"); await k.fill("[name=haengt]", "ich will nicht mehr leben"); await k.click("button[value=speichern]"); await k.waitForSelector(T("hilfe")); ok(lies().session_preps[0].haengt.includes("leben"), "Auf der Gesprächsseite kommt Hilfe, der Text ist gespeichert");
await coach.reload(); ok(await coach.locator(T("braucht-jan")).count() === 0, "Ein Entwurf bleibt beim Klienten");
await k.click("button[value=uebergeben]"); await bis(() => lies().session_preps[0].status === "geteilt", "Die Seite ist übergeben"); await coach.reload(); ok((await t(coach, T("braucht-jan"))).includes("auf der Seite für euer Gespräch"), "Übergeben zeigt sie den Krisenhinweis");
await coach.click(T("braucht-rosa") + " button"); await coach.waitForSelector(T("braucht-rosa"), { state: "detached" }); ok(true, "Erst „Ich habe mich gemeldet“ nimmt den Hinweis weg");

// 3 Eine Meldung am Tag
await k.goto(base + "/k/tok-mia"); ok((await t(k, T("meldung"))).startsWith("Zeit für deine kurzen Fragen für den Abend. Dein Coach hat dir geschrieben."), "Eine Meldung fasst alles zusammen, im Ton „Klare Ansage“"); await bild(k, "5-meldung-390");
await k.click(T("meldung") + " button"); await k.waitForSelector(T("meldung"), { state: "detached" }); await k.reload(); ok(await k.locator(T("meldung")).count() === 0, "Gesehen, heute kommt keine zweite");
await k.goto(base + "/k/tok-mia/fragen"); ok(await k.isChecked("input[value=klar]"), "Der Ton aus dem Einstieg ist gewählt"); await k.uncheck("input[name=meldung]"); await bild(k, "6-meldung-wahl-390"); await k.click("main button:has-text('Speichern')");
await bis(() => lies().fenster_wahl.some(w => w.client_id === "mia" && w.meldung?.an === false), "Abschalten geht");
await k.goto(base + "/k/tok-lena"); ok((await t(k, T("meldung"))).includes("wenn du magst"), "Ohne Wahl ist der Ton sanft");
await k.waitForSelector(T("fenster")); ok(Number(await k.getAttribute(T("fenster"), "data-rest")) <= 3, "Mit drei Journeys bleiben es höchstens drei Fragen");
await k.click(T("fenster") + " button:has-text('Reicht für heute')"); await k.waitForSelector(T("meldung"), { state: "detached" }); ok(true, "Ist das Fenster erledigt, entfällt die Meldung");
console.log("ALLE " + n + " PRUEFUNGEN GRUEN"); await b.close();
