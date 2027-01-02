// E2E: Messwerte, Rückblick und Wetter (Doc 103, P14). Server auf Port 3124, gestartet mit ARCAVA_WETTER_URL=http://127.0.0.1:3924.
// Das Wetter kommt aus einem Ersatzdienst in diesem Durchlauf: in Köln Regen, in Berlin trocken. So ist er unabhängig vom echten Wetter.
// Aufruf: ARCAVA_STUDIO_DATA=<Datenablage des Servers> node e2e/messwerte.mjs <screenshot-ordner>
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { angemeldet } from "./anmelden.mjs";
const out = process.argv[2] ?? "e2e-bilder", base = "http://localhost:3124", ablage = process.env.ARCAVA_STUDIO_DATA;
if (!ablage) { console.error("FAIL: ARCAVA_STUDIO_DATA fehlt"); process.exit(1); }
mkdirSync(out, { recursive: true });
const je = x => Object.fromEntries(["finance", "admin", "body", "mind", "relationships", "rhythm", "spirit", "home", "work"].map(k => [k, structuredClone(x)]));
const T = x => `[data-testid=${x}]`, lies = () => JSON.parse(readFileSync(ablage, "utf8"));
// Alles hängt am Montag dieser Woche, damit der Durchlauf an jedem Wochentag dasselbe prüft.
const heute = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Berlin" }), d0 = new Date(heute + "T10:00:00Z"), seitMontag = (d0.getUTCDay() + 6) % 7;
const tag = (woche, i) => { const d = new Date(d0); d.setUTCDate(d.getUTCDate() - seitMontag + woche * 7 + i); return d.toISOString(); };
const st = (id, title, cadence, x = {}) => ({ id, title, body: "Anleitung " + title, video_url: null, minutes: 20, phase_id: "a", cadence, area: "body", ...x });
const v1 = { title: "Ruhige Abende", description: "", phases: [{ id: "a", title: "Ankommen", goal: "" }], steps: [st("gehen", "Abendrunde gehen", "taeglich", { ort: "draussen" }), st("lesen", "Ein Kapitel lesen", "taeglich"), st("dehnen", "Dehnen auf der Matte", "taeglich", { ort: "drinnen", minutes: 10 }), st("plan", "Plan aufhängen", "einmalig")] };
const c = (step_id, woche, tage, rating = "passend") => tage.map(i => ({ client_id: "lena", program_id: "p", step_id, completed_at: tag(woche, i), note: "", rating }));
writeFileSync(ablage, JSON.stringify({
  clients: [{ id: "lena", name: "Lena Hoffmann", email: "", goal: "", access_token: "tok-lena", created_at: tag(-7, 0) }],
  programs: [{ id: "p", created_at: tag(-4, 0), version: 1, ...v1 }], journey_versions: [{ journey_id: "p", version: 1, published_at: tag(-4, 0), ...v1 }],
  assignments: [{ id: "x", client_id: "lena", program_id: "p", version: 1, assigned_at: tag(-4, 0), wechsel: [{ version: 1, am: tag(-4, 0) }] }],
  step_completions: [...c("plan", -3, [1]), ...c("gehen", -2, [0, 1, 2]), ...c("gehen", -1, [0, 1, 2, 3]), ...c("dehnen", -1, [2, 4], "zu_viel"), ...c("lesen", -1, [5])],
  assessments: [{ client_id: "lena", status: "freigegeben", vollversion: false, started_at: tag(-7, 0), updated_at: tag(-7, 0), completed_at: tag(-7, 0), freigegeben_at: tag(-7, 0), e0: { rolle: "klient", einwilligung: true, gesundheitsdaten: true, teilen_standard: true }, e1: { wohnort: "Köln", zeitzone: "Europe/Berlin", kaelte: "", hitze: "" },
    e2: { zustand: {}, stressoren: [], beschwerden: "", warnzeichen: "", behandlung: "" }, areas: je({ g1: "", g2: "", g3: "", g4: "", g5: "", selbstphase: "", last: null, impulse: {}, teilen: true, beantwortet: false }), coach: je({ phase: "", begruendung: "", vision_3j: "" }), e4: {}, wetter_erlaubt: null, ziele: [{ id: "z", area: "body", ziel: "Zehn Klimmzüge", warum: "", horizont: "quartal", entscheidung: "aktiv", zeit_pro_woche_min: 30 }] }],
  coach_profile: { name: "Mara Berger", praxis: "Studio Kraft", fachrichtungen: ["personal_trainer"], zielgruppen: [], zielgruppe_text: "", methoden: "", tabellen_version: "", updated_at: tag(-7, 0) },
}));
const b = angemeldet(await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--no-sandbox"] }), ablage);
let n = 0;
const ok = (x, m) => { if (!x) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const bild = async (p, name) => { ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + " scrollt nicht quer"); await p.screenshot({ path: `${out}/${name}.png`, fullPage: true }); };
const coach = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }), k = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
coach.setDefaultTimeout(10000); k.setDefaultTimeout(10000);
const anfragen = [];
const wetter = createServer((q, r) => {
  const u = new URL(q.url, "http://x"), von = Date.parse(u.searchParams.get("date")), koeln = u.searchParams.get("lat") === "50.9";
  anfragen.push(u.search);
  r.setHeader("content-type", "application/json");
  r.end(JSON.stringify({ weather: Array.from({ length: 6 }, (_, i) => ({ timestamp: new Date(von + i * 3600000).toISOString(), temperature: 6, precipitation: koeln ? 1.2 : 0, condition: koeln ? "rain" : "dry" })) }));
}).listen(3924, "127.0.0.1");
const url = base + "/k/tok-lena", tagText = d => d.toISOString().slice(0, 10), G = name => `${T("messgroesse")}:has(h3:text-is("${name}"))`;
const wartet = async (p, tu) => { await Promise.all([p.waitForResponse(r => r.request().method() === "POST"), tu()]); await p.waitForTimeout(400); };
const neu = async (name, einheit, richtung, bezug, teilen) => {
  await k.goto(url + "/werte");
  const f = k.locator(T("neue-messgroesse"));
  await f.locator("[name=name]").fill(name); await f.locator("[name=einheit]").fill(einheit);
  await f.locator("[name=richtung]").selectOption(richtung); if (bezug) await f.locator("[name=bezug]").selectOption({ label: bezug });
  if (teilen) await f.locator("[name=geteilt]").check();
  await wartet(k, () => f.locator("button").click());
};
const wert = async (name, zahl, am) => { const f = k.locator(G(name)); await f.locator("form:has([name=am]) [name=wert]").fill(zahl); await f.locator("[name=am]").fill(am); await wartet(k, () => f.locator("button:text-is('Eintragen')").click()); };

// Messwerte
await neu("Klimmzüge am Stück", "Stück", "mehr", "Zehn Klimmzüge", true);
await wert("Klimmzüge am Stück", "4", tag(-3, 1).slice(0, 10));
ok(await k.locator(G("Klimmzüge am Stück") + " " + T("bestwert")).count() === 0, "Der erste Wert ist noch kein Bestwert");
await wert("Klimmzüge am Stück", "60", tag(-2, 1).slice(0, 10));
await wert("Klimmzüge am Stück", "7", tag(-1, 1).slice(0, 10));
ok((await k.textContent(T("bestwert"))).includes("60 Stück"), "Ein Tippfehler steht zuerst als Bestwert da");
await k.locator(G("Klimmzüge am Stück") + " " + T("werte-aendern") + " summary").click();
const zeile = k.locator(T("werte-aendern") + " li >> nth=1"); await zeile.locator("[name=wert]").fill("6");
await wartet(k, () => zeile.locator("button:text-is('Speichern')").click());
await k.goto(url + "/werte");
const best = await k.textContent(T("bestwert"));
ok(best.includes("7 Stück") && best.includes("Davor 6 Stück"), "Nach der Korrektur stimmt der Bestwert mit dem davor: " + best);
await neu("Schlafdauer", "Stunden", "keine", "Ruhige Abende", true); await wert("Schlafdauer", "6,5", tag(-1, 2).slice(0, 10));
await neu("Gewicht", "kg", "weniger", "", false); await wert("Gewicht", "82,4", tag(-1, 2).slice(0, 10)); await wert("Gewicht", "81", tag(-1, 4).slice(0, 10));
await neu("Atem anhalten", "Sekunden", "mehr", "", false); await wert("Atem anhalten", "20", tag(-1, 2).slice(0, 10)); await wert("Atem anhalten", "40", tag(-1, 3).slice(0, 10));
ok(await k.locator(G("Atem anhalten") + " " + T("bestwert")).count() === 0 && (await k.textContent(T("atem-hinweis"))).includes("kein Ziel"), "Atem anhalten hat keinen Bestwert und keine Aufforderung");
await bild(k, "1-werte-390");
// Rückblick
await k.goto(url + "/fortschritt");
const text = (p, x) => p.textContent(T(x));
ok(await k.getAttribute(T("rueckblick"), "data-art") === "letzte", "Der Rückblick beginnt mit der letzten vollen Woche");
ok((await text(k, "rueckblick-getan")).includes("Abendrunde gehen, an 4 Tagen"), "Er nennt, was getan wurde");
const neues = await text(k, "rueckblick-neu");
ok(neues.includes("100 % in") && neues.includes("7 Stück") && neues.includes("81 kg"), "Meilenstein und Bestwerte stehen dabei: " + neues);
ok((await text(k, "rueckblick-half")).includes("4-mal") && (await text(k, "rueckblick-anpassung")).includes("2-mal zu viel"), "Was half und genau eine Anpassung");
ok((await k.textContent(T("bild-messwerte"))).includes("6,5 Stunden") && (await k.textContent(T("werte-uebersicht"))).includes("Zum Ziel „Zehn Klimmzüge“"), "Werte stehen beim Weg oder beim Ziel");
await bild(k, "2-fortschritt-390");
await k.click("text=Letzter Meilenstein");
await k.waitForSelector(T("rueckblick") + "[data-art=meilenstein]");
ok((await text(k, "rueckblick")).includes("100 % in „Ruhige Abende“"), "Der Rückblick am Meilenstein nennt den Anlass");
// Coach
await coach.goto(base + "/coach/clients/lena");
const seite = await coach.textContent("main");
ok(seite.includes("Klimmzüge am Stück") && seite.includes("6,5 Stunden"), "Der Coach sieht freigegebene Werte");
ok(!seite.includes("Gewicht") && !seite.includes("81") && !seite.includes("Atem anhalten"), "Nicht Geteiltes fehlt beim Coach auch im Rückblick");
await bild(coach, "3-coach-1280");
await k.goto(url + "/werte"); await wartet(k, () => k.click("[aria-label='Klimmzüge am Stück nicht mehr teilen']"));
await coach.reload();
ok(!(await coach.textContent("main")).includes("7 Stück"), "Ein Widerruf wirkt beim nächsten Aufruf");
// Wetter
await k.goto(url);
ok(await k.locator(T("wetter")).count() === 0 && anfragen.length === 0, "Ohne Antwort zum Wetter fragt die App keinen Dienst");
const erlaube = async (ort, ja) => { await k.goto(url + "/profil"); await k.fill("[name=wohnort]", ort); await k.selectOption("[name=wetter]", ja); await k.click("main button:text-is('Speichern')"); await k.waitForURL(/ok=1/); };
await erlaube("Köln", "nein"); await k.goto(url);
ok(await k.locator(T("wetter")).count() === 0 && anfragen.length === 0, "Bei nein auch nicht");
ok((await text(k, "als-naechstes")).includes("Abendrunde gehen"), "Dann gilt der Plan");
await erlaube("Köln-Ehrenfeld", "ja"); await k.goto(url);
const karte = await text(k, "als-naechstes");
ok(anfragen.length === 1 && /lat=50.9&lon=7&/.test(anfragen[0]) && !/K%C3%B6ln|lena|ehrenfeld/i.test(anfragen[0]), "Der Dienst bekommt nur gerundete Koordinaten: " + anfragen[0].slice(0, 20));
ok(karte.includes("Dehnen auf der Matte") && karte.includes("nass") && karte.includes("„Abendrunde gehen“ steht weiter unten"), "Regen tauscht draußen gegen drinnen aus derselben Journey, mit Grund");
ok((await text(k, "wetter")).includes("Hell von") && /mond/i.test(await text(k, "wetter")), "Tageslicht und Mond stehen dabei");
await bild(k, "4-regen-390");
await wartet(k, () => k.locator(T("als-naechstes") + " form button").first().click()); await k.goto(url);
ok(lies().step_completions.some(x => x.step_id === "dehnen" && x.completed_at > tag(0, 0).slice(0, 10)), "Abgehakt wird der getauschte Schritt");
ok((await text(k, "als-naechstes")).includes("Entscheide selbst"), "Ohne Schritt für drinnen entscheidet der Klient");
await k.click(T("freie-zeit") + " summary"); await wartet(k, () => k.click("button:text-is('Heute ist voll')"));
ok((await text(k, "heute-voll")).includes("nichts dran"), "Heute voll heißt kein Vorschlag");
await coach.reload(); ok(!(await coach.textContent("main")).toLowerCase().includes("voll."), "Der Coach sieht die freie Zeit nicht");
await wartet(k, () => k.click("button:text-is('Heute ist voll')"));
ok(lies().freie_zeit.length === 0, "Ein zweiter Tipp nimmt die Angabe zurück");
await erlaube("Berlin", "ja"); await k.goto(url);
ok((await text(k, "wetter")).includes("trocken") && anfragen.length === 2, "Ein anderer Ort wird neu gefragt");
await erlaube("Kleinkleckersdorf", "ja");
ok(await k.locator(T("ort-unbekannt")).count() === 1, "Ein unbekannter Ort wird erklärt");
await k.goto(url); ok(await k.locator(T("wetter")).count() === 0, "und nicht geraten");
console.log(n + " Prüfungen grün");
wetter.close(); await b.close();
