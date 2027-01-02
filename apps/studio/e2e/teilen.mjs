// E2E Teilen: Klient widerruft den Fortschritt je Schritt, danach sieht der Coach davon nichts mehr (ARC-NEU-02).
// Aufruf: ARCAVA_STUDIO_DATA=<Datenablage des Servers> node e2e/teilen.mjs <screenshot-ordner>
// Server auf Port 3118 mit derselben Datenablage. Die Datei wird überschrieben, nur Testdaten verwenden.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { angemeldet } from "./anmelden.mjs";

const out = process.argv[2] || "/tmp/arcava-teilen-shots";
const base = process.env.ARCAVA_STUDIO_URL || "http://localhost:3118";
const dataFile = process.env.ARCAVA_STUDIO_DATA;
if (!dataFile) { console.error("FAIL: ARCAVA_STUDIO_DATA fehlt"); process.exit(1); }
mkdirSync(out, { recursive: true });
let n = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const lies = () => JSON.parse(readFileSync(dataFile, "utf8"));
const bis = async (f, m) => { for (let i = 0; i < 50 && !f(); i++) await new Promise(r => setTimeout(r, 100)); ok(f(), m); };
const t = "2026-12-01T08:00:00.000Z", gestern = new Date(Date.now() - 86400000).toISOString();
const klient = (id, name) => ({ id, name, email: "", goal: "Testdaten", access_token: "tok-" + id, created_at: t });
const schritt = (id, title, cadence) => ({ id, title, body: "Anleitung " + title, video_url: null, minutes: 5, phase_id: "ph", cadence });
const inhalt = { title: "Abendruhe", description: "", phases: [{ id: "ph", title: "Ankommen", goal: "" }], steps: [schritt("s-a", "Licht dimmen", "taeglich"), schritt("s-b", "Drei Zeilen schreiben", "einmalig")] };
const mal = (client_id, step_id, rating) => ({ client_id, program_id: "p", step_id, completed_at: gestern, note: "", rating });
const BEREICHE = ["admin", "body", "finance", "home", "mind", "relationships", "rhythm", "spirit", "work"];
const jeBereich = f => Object.fromEntries(BEREICHE.map(x => [x, f()]));
// Ablage ohne steps_nicht_geteilt, wie vor diesem Umbau. s-alt gibt es nur in Version 1.
writeFileSync(dataFile, JSON.stringify({
  clients: [klient("lena", "Lena Hoffmann"), klient("tom", "Tom Weber")],
  programs: [{ id: "p", created_at: t, version: 2, ...inhalt }],
  journey_versions: [{ journey_id: "p", version: 1, published_at: t, ...inhalt, steps: [...inhalt.steps, schritt("s-alt", "Alter Schritt", "einmalig")] }, { journey_id: "p", version: 2, published_at: t, ...inhalt }],
  assignments: ["lena", "tom"].map(id => ({ id: "z-" + id, client_id: id, program_id: "p", version: 2, assigned_at: t })),
  step_completions: [mal("lena", "s-a", "zu_viel"), mal("lena", "s-alt", "zu_viel"), mal("tom", "s-a", "leicht")],
  step_reflections: [{ id: "r1", client_id: "lena", program_id: "p", step_id: "s-a", step_title: "Licht dimmen", body: "Geteilter Gedanke", visibility: "coach", created_at: gestern, updated_at: gestern }], messages: [],
  assessments: ["lena", "tom"].map(id => ({ client_id: id, status: "freigegeben", ziele: [], e0: {}, e1: {}, e2: {}, e4: {},
    areas: jeBereich(() => ({ g1: "", g2: "", g3: "", g4: "", g5: "", selbstphase: "", last: null, impulse: {}, teilen: true, beantwortet: false })),
    coach: jeBereich(() => ({ phase: "", begruendung: "", vision_3j: "" })), journey_program_id: null })),
  coach_profile: { name: "Mara Berger", praxis: "Studio", fachrichtungen: ["personal_trainer"], zielgruppen: [], zielgruppe_text: "", methoden: "", tabellen_version: "test", updated_at: t },
}));

const b = angemeldet(await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--no-sandbox"] }), dataFile);
const seite = (width, height) => b.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
const k = await seite(390, 844), coach = await seite(1280, 900);
k.setDefaultTimeout(8000); coach.setDefaultTimeout(8000);
const bild = async (p, name) => {
  const m = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  ok(m[0] <= m[1], name + ": kein waagerechtes Scrollen");
  await p.screenshot({ path: `${out}/${name}.png`, fullPage: true });
};
const reiter = async tab => { await coach.goto(base + "/coach/clients/lena?tab=" + tab); return coach.textContent("main, body"); };
const zeile = title => coach.locator("[data-testid=klient-schritt]:has-text('" + title + "')");

// 1 Vorher: der Coach sieht alles Geteilte
await reiter("journey");
ok((await zeile("Licht dimmen").textContent()).includes("zu viel"), "Vorher sieht der Coach Zeitpunkt und Bewertung");
await coach.goto(base + "/coach");
ok((await coach.textContent("[data-testid=klient-lena]")).includes("1/2 erledigt"), "Vorher: 1 von 2 in der Klientenliste");
ok((await coach.textContent("[data-testid=diese-woche]")).includes("waren zu viel"), "Vorher: Hinweis auf zu viel");

// 2 Widerruf am Schritt
await k.goto(base + "/k/tok-lena");
const teilen = k.locator("article").first().locator("[data-testid=schritt-teilen]");
ok(await teilen.getAttribute("data-geteilt") === "ja", "Der Klient liest am Schritt, dass der Coach ihn sieht");
await teilen.locator("summary").click();
await bild(k, "1-klient-geteilt-390");
await teilen.locator("button:has-text('Nicht mehr teilen')").click();
await k.locator("article").first().locator("[data-testid=schritt-teilen][data-geteilt=nein]").waitFor();
ok(lies().steps_nicht_geteilt.length === 1 && lies().step_completions.length === 3, "Widerruf gespeichert, der Verlauf des Klienten bleibt");
ok(lies().step_reflections[0].visibility === "privat", "Die geteilte Reflexion zum Schritt ist jetzt privat");
await bild(k, "2-klient-nicht-geteilt-390");

// 3 Danach ist beim Coach nichts mehr davon da
await reiter("journey");
const weg = await zeile("Licht dimmen").textContent();
ok(weg.includes("nicht geteilt") && !/zu viel|zuletzt|erledigt|diese Woche/.test(weg), "Journey: kein Zeitpunkt, keine Bewertung, kein Rhythmus");
ok((await coach.textContent("[data-testid=teilweise-geteilt]")).includes("1 von 2"), "Journey nennt, wie viele Schritte geteilt sind");
await bild(coach, "3-coach-journey-1280");
await coach.setViewportSize({ width: 390, height: 844 }); await bild(coach, "3-coach-journey-390"); await coach.setViewportSize({ width: 1280, height: 900 });
for (const tab of ["ueberblick", "assessment", "ziele", "journey", "anfragen", "aktivitaet", "nachrichten", "notizen"]) {
  const r = await coach.request.get(base + "/coach/clients/lena?tab=" + tab), html = await r.text();
  ok(r.ok() && !html.includes("Erledigt: Licht dimmen") && !html.includes("Geteilter Gedanke"), "Reiter " + tab + ": nichts aus dem Schritt in der Antwort des Servers");
}
await coach.goto(base + "/coach");
ok((await coach.textContent("[data-testid=klient-lena]")).includes("0/1 erledigt"), "Klientenliste zählt nur geteilte Schritte");
ok(!(await coach.textContent("[data-testid=diese-woche]")).includes("waren zu viel"), "Der Hinweis auf zu viel ist weg");
ok((await coach.textContent("[data-testid=klient-tom]")).includes("1/2 erledigt"), "Bei Tom ändert sich nichts");
await coach.goto(base + "/coach/programs/p");
ok((await coach.textContent("[data-testid=klienten]")).includes("0 von 1 geteilten Schritten erledigt"), "Journey-Seite zählt nur geteilte Schritte");

// 4 Der Klient macht weiter, es bleibt verborgen
await k.locator("[data-testid=naechstes-erledigt]").click();
await bis(() => lies().step_completions.length === 4, "Der Klient hakt den Schritt heute wieder ab");
ok(!(await reiter("aktivitaet")).includes("Erledigt: Licht dimmen"), "Auch der neue Abschluss bleibt beim Coach verborgen");

// 5 Übersicht, auch für frühere Schritte
await k.goto(base + "/k/tok-lena/teilen");
ok(await k.locator("[data-testid=teilen-zeile]").count() === 3, "Übersicht zeigt zwei aktuelle und einen früheren Schritt");
await bild(k, "4-klient-uebersicht-390");
await k.locator("[data-testid=teilen-zeile]:has-text('Alter Schritt') button").click();
await bis(() => lies().steps_nicht_geteilt.length === 2, "Auch ein früherer Schritt lässt sich widerrufen");
ok(!(await reiter("aktivitaet")).includes("Alter Schritt"), "Er verschwindet aus der Aktivität");

// 6 Wieder teilen
await k.locator("[data-testid=teilen-zeile]:has-text('Licht dimmen') button").click();
await bis(() => lies().steps_nicht_geteilt.length === 1, "Wieder teilen geht");
const akt = await reiter("aktivitaet");
ok(akt.includes("Erledigt: Licht dimmen") && !akt.includes("Geteilter Gedanke"), "Der Coach sieht den Fortschritt wieder, die Reflexion bleibt privat");

// 7 Fremde und erfundene Kennungen
await k.goto(base + "/k/tok-tom/teilen");
await k.locator("input[name=step_id]").first().evaluate(el => { el.value = "s-alt"; });
await k.locator("[data-testid=teilen-zeile] button").first().click();
await k.waitForTimeout(800);
ok(lies().steps_nicht_geteilt.length === 1 && lies().steps_nicht_geteilt[0].client_id === "lena", "Ein Schritt, den Tom nicht hat, ändert nichts");

await b.close();
console.log(n + " Prüfungen bestanden");
