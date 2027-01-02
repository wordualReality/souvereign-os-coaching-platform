// E2E: Übernahme aus SOV, Freigaben, KDB-Schritte mit Gegenanzeigen, zurückgezogene Quellen, Verlauf, Profil (ARC-C07, C24, C25, C26, C55, C65, NEU-11, SOV-C29).
// Aufruf: node e2e/kdb-testdaten.mjs <kdb>, Server auf Port 3121 mit ARCAVA_KDB=<kdb>, dann ARCAVA_KDB und ARCAVA_STUDIO_DATA gleich setzen.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { angemeldet } from "./anmelden.mjs";
import { DATEN, schreibe } from "./kdb-testdaten.mjs";
import { SOV } from "./sov-testdatei.mjs";
const out = process.argv[2] ?? "e2e-bilder", base = "http://localhost:3121", ablage = process.env.ARCAVA_STUDIO_DATA, kdb = process.env.ARCAVA_KDB;
if (!ablage || !kdb) { console.error("FAIL: ARCAVA_STUDIO_DATA oder ARCAVA_KDB fehlt"); process.exit(1); }
const ruhe = DATEN["protokolle.v1_1.json"].protokolle.find(p => p.id === "test-abendruhe");
DATEN["protokolle.v1_1.json"].protokolle.push({ ...ruhe, id: "test-sanft", titel: "Sanfter Abend", gegenanzeige: null });
mkdirSync(out, { recursive: true }); schreibe(kdb);
const t = "2026-12-01T08:00:00.000Z", heute = new Date().toISOString(), T = x => `[data-testid=${x}]`, lies = () => JSON.parse(readFileSync(ablage, "utf8"));
const AREAS = ["finance", "admin", "body", "mind", "relationships", "rhythm", "spirit", "home", "work"], je = x => Object.fromEntries(AREAS.map(k => [k, structuredClone(x)]));
const inhalt = { title: "Ruhige Wochen", description: "", phases: [{ id: "ph", title: "Ankommen", goal: "" }], steps: [
  { id: "s1", title: "Gehen", body: "Zieh feste Schuhe an.\nGeh zehn Minuten.", aufgabe: "Schreib einen Satz dazu.", video_url: "https://beispiel.de/plan.pdf", minutes: 10, phase_id: "ph", cadence: "taeglich", area: "body" },
  { id: "s2", title: "Aufräumen", body: "Ein Fach.", video_url: null, minutes: 10, phase_id: "ph", cadence: "woechentlich", area: "home" }] };
writeFileSync(ablage, JSON.stringify({
  clients: [{ id: "lena", name: "Lena Hoffmann", email: "", goal: "", access_token: "tok-lena", created_at: t }],
  programs: [{ id: "p", created_at: t, version: 1, ...inhalt }], journey_versions: [{ journey_id: "p", version: 1, published_at: t, ...inhalt }],
  assignments: [{ id: "a", client_id: "lena", program_id: "p", version: 1, assigned_at: t }], step_completions: [{ client_id: "lena", program_id: "p", step_id: "s1", completed_at: heute, note: "", rating: "passend" }],
  assessments: [{ client_id: "lena", status: "freigegeben", vollversion: true, started_at: t, updated_at: t, completed_at: t, freigegeben_at: t, e0: { rolle: "klient", einwilligung: true, gesundheitsdaten: true, teilen_standard: true }, e1: { wohnort: "Köln", zeitzone: "Europe/Berlin", kaelte: "", hitze: "" },
    e2: { zustand: {}, zustand_satz: "", ausgangslage: "", ueberleben: "", stressoren: [], schlaf_bett: "", schlaf_auf: "", schlaf_qualitaet: null, beschwerden: "", warnzeichen: "Ich habe öfter Testfieber", behandlung: "" },
    areas: je({ g1: "Antwort Kern", g2: "", g3: "", g4: "", g5: "", selbstphase: "", last: 4, impulse: {}, teilen: true, beantwortet: true }), coach: je({ phase: "", begruendung: "", vision_3j: "" }), e4: { wochenzeit_min: 300, non_negotiables: "", praeferenzen: "", veraenderungstyp: "" }, ziele: [] }],
  coach_profile: { name: "Mara Berger", praxis: "Studio Kraft", fachrichtungen: ["personal_trainer"], zielgruppen: [], zielgruppe_text: "", methoden: "Kraft und Atem", tabellen_version: "", updated_at: t },
}));
const b = angemeldet(await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--no-sandbox"] }), ablage);
let n = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const bild = async (p, name) => { ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + " scrollt nicht quer"); await p.screenshot({ path: `${out}/${name}.png`, fullPage: true }); };
const coach = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }), k = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
coach.setDefaultTimeout(10000); k.setDefaultTimeout(10000);
const beimCoach = async tab => { await coach.goto(base + "/coach/clients/lena?tab=" + tab); return coach.content(); };
const datei = d => ({ name: "SOV-Einstieg.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(d)) });

// 1 Übernahme aus SOV
await k.goto(base + "/k/tok-lena/teilen");
await k.setInputFiles(T("sov-hochladen") + " input[type=file]", datei({ ...SOV, coach_freigabe: false })); await k.waitForSelector(T("sov-fehler"));
ok((await k.textContent(T("sov-fehler"))).includes("Freigabe"), "Ohne Freigabe in SOV erklärt die Seite, was fehlt");
await k.setInputFiles(T("sov-hochladen") + " input[type=file]", datei(SOV)); await k.waitForSelector(T("sov-vorschau"));
ok(!(lies().sov_importe ?? []).length, "Die Vorschau speichert nichts");
ok(await k.locator("[data-testid^=sov-wahl-]").count() === 2, "Zur Wahl stehen nur die in SOV freigegebenen Bereiche");
await bild(k, "1-sov-vorschau-390");
await k.uncheck(T("sov-wahl-work") + " input"); await k.click("button:has-text('Übernehmen und Auswahl teilen')"); await k.waitForSelector(T("freigabe-allgemein"));
ok(!readFileSync(ablage, "utf8").includes("GEHEIM"), "Rohdaten und nicht freigegebene Bereiche stehen nicht in der Ablage");
await bild(k, "2-freigaben-390");
let html = await beimCoach("assessment");
ok(await coach.isVisible(T("sov-body")) && html.includes("Rücken tut weh"), "Der Coach sieht den geteilten Bereich Körper");
ok(!html.includes("Um 18 Uhr Schluss"), "Der nicht geteilte Bereich Arbeit steht nicht in der Antwort an den Coach");
await bild(coach, "3-coach-sov-1280");
await k.click(T("freigabe-work") + " >> nth=-1 >> button"); await k.waitForSelector("section" + T("freigaben-sov") + " " + T("freigabe-work") + "[data-geteilt=ja]");
ok((await beimCoach("assessment")).includes("Um 18 Uhr Schluss"), "Nach dem Teilen sieht der Coach ihn");
for (const x of ["work", "body", "allgemein"]) { await k.click(T("freigaben-sov") + " " + T("freigabe-" + x) + " button"); await k.waitForSelector(T("freigaben-sov") + " " + T("freigabe-" + x) + "[data-geteilt=nein]"); }
html = await beimCoach("assessment");
ok(!html.includes("Rücken tut weh") && !await coach.isVisible(T("sov-stand")), "Nach dem Widerruf ist sofort alles aus SOV weg");

// 2 Antworten je Bereich und ganz zurückziehen
await k.click(T("freigaben-fragen") + " " + T("freigabe-mind") + " button"); await k.waitForSelector(T("freigaben-fragen") + " " + T("freigabe-mind") + "[data-geteilt=nein]");
await beimCoach("assessment"); ok(await coach.isVisible(T("nicht-geteilt-mind")), "Ein zurückgezogener Bereich ist beim Coach leer");
await k.click(T("freigabe-alles")); await k.waitForSelector("text=Antworten wieder teilen");
html = await beimCoach("assessment"); ok(await coach.isVisible(T("widerrufen")) && !html.includes("Antwort Kern") && !html.includes("Testfieber"), "Nach dem ganzen Widerruf kommt keine Antwort mehr an");
await k.click(T("freigabe-alles")); await k.waitForSelector("text=Alle Antworten zurückziehen");

// 3 Schritt aus der KDB, Gegenanzeige, Halt beim Veröffentlichen und Zuweisen
await coach.goto(base + "/coach/programs/p"); await coach.click("button:has-text('Bearbeiten')"); await coach.waitForSelector(T("aus-kdb"));
await coach.click(T("aus-kdb") + " summary"); const optionen = await coach.locator(T("aus-kdb") + " option").allTextContents();
ok(optionen.some(x => x.startsWith("Abendruhe")) && !optionen.some(x => x.startsWith("Morgenlauf")), "Wählbar ist nur Freigegebenes");
await coach.selectOption(T("aus-kdb") + " select", "test-abendruhe"); await coach.click(T("aus-kdb") + " button"); await coach.waitForSelector(T("kdb-kennzeichen"));
ok((await coach.textContent(T("kdb-kennzeichen"))).includes("Testfieber"), "Der Schritt trägt Kennzeichen und Gegenanzeige");
await coach.click(T("veroeffentlichen")); await coach.waitForSelector(T("geprueft"));
ok(lies().programs[0].version === 1 && await coach.isVisible(T("abgleich") + "[data-art=treffer]"), "Bei einem Treffer wird noch nichts veröffentlicht");
ok(await coach.isVisible(T("ersatz-test-sanft")), "Beim Treffer steht ein Ersatz aus demselben Bereich bereit");
await bild(coach, "4-gegenanzeige-1280");
await coach.click(T("geprueft")); await coach.waitForSelector(T("veroeffentlicht")); ok(lies().programs[0].version === 2, "Nach der Bestätigung schon");
await coach.click("button:has-text('Auf Version 2 umstellen')"); await coach.waitForURL(/gegen=p/);
ok(lies().assignments[0].version === 1, "Auch das Umstellen hält bei einem Treffer an");
await coach.click(T("geprueft")); await coach.waitForURL(/tab=journey$/); ok(lies().assignments[0].version === 2, "Bestätigt stellt es um");

// 4 Beim Klienten: Anleitung, Aufgabe, Verlauf, Profil
await k.goto(base + "/k/tok-lena");
ok(await k.locator(".step " + T("anleitung") + " li").count() === 4 && await k.isVisible(T("kdb-hinweis")) && await k.isVisible(T("aufgabe")) && await k.isVisible(T("nicht-geeignet")), "Schritte zeigen Anleitung, Aufgabe und wann sie nicht passen");
ok(!await k.isVisible(T("quelle-zurueckgezogen")), "Ohne Rückzug gibt es keinen Hinweis");
await bild(k, "5-schritte-390");
await k.goto(base + "/k/tok-lena/fortschritt"); ok((await k.textContent(T("verlauf-body") + " li:last-child")).startsWith("1"), "Der Verlauf zählt den heutigen Tag bei Körper");
await bild(k, "6-verlauf-390");
ok(await k.isVisible(T("verlauf-home")), "Bereiche ohne Haken stehen mit null da");
await beimCoach("aktivitaet"); ok(await coach.isVisible(T("verlauf")), "Der Coach sieht den Verlauf geteilter Schritte");
await k.goto(base + "/k/tok-lena/profil"); ok(await k.locator(T("ressource")).count() === 1 && (await k.textContent(T("dein-coach"))).includes("Mara Berger"), "Profilseite zeigt Material und Coach");
await k.fill("input[name=email]", "lena@example.com"); await k.selectOption("select[name=zeitzone]", "Europe/Lisbon"); await k.click("button:has-text('Speichern')"); await k.waitForSelector("text=Gespeichert.");
ok(lies().clients[0].email === "lena@example.com" && lies().assessments[0].e1.zeitzone === "Europe/Lisbon", "Eigene Angaben lassen sich ändern");
await bild(k, "7-profil-390");

// 5 Quelle wird in der KDB zurückgezogen
DATEN["protokolle.v1_1.json"].protokolle.find(p => p.id === "test-abendruhe").status = "zurueckgezogen"; schreibe(kdb);
await k.goto(base + "/k/tok-lena"); ok(await k.locator(T("quelle-zurueckgezogen")).count() >= 1, "Der Klient sieht den Hinweis am Schritt");
await beimCoach("journey"); ok(await coach.isVisible(T("quelle-zurueckgezogen")), "Der Coach sieht ihn beim Klienten");
await coach.goto(base + "/coach"); ok((await coach.textContent(T("quelle-zurueckgezogen"))).includes("Lena"), "Und auf der Startseite mit Namen");
await bild(coach, "8-quelle-weg-1280");

await coach.goto(base + "/coach/programs/p"); await coach.click("button:has-text('Bearbeiten')"); await coach.waitForSelector(T("aus-kdb"));
await coach.click(T("veroeffentlichen")); await coach.waitForSelector(T("pruefung"));
ok((await coach.textContent(T("pruefung"))).includes("KDB") && lies().programs[0].version === 2, "Mit zurückgezogener Quelle lässt sich nicht veröffentlichen");
await bild(coach, "9-ersatz-1280");
await coach.click(T("ersatz-test-sanft")); await coach.waitForSelector(T("ersatz"), { state: "detached" });
const neuer = lies().journey_drafts[0].steps.at(-1); ok(neuer.kdb.id === "test-sanft" && neuer.cadence === "taeglich" && neuer.phase_id === "ph", "Ein Klick ersetzt den Schritt am selben Platz");
await coach.click(T("veroeffentlichen")); await coach.waitForSelector(T("veroeffentlicht")); ok(lies().programs[0].version === 3, "Danach geht die Veröffentlichung");

// 6 Fragenbank
await coach.goto(base + "/coach/profil"); const erste = coach.locator(T("fragenbank") + " input[name=frage]").first(), weg = await erste.getAttribute("value");
await erste.uncheck(); await coach.fill("input[name=eigene]", "Was hat dir früher gutgetan?"); await coach.click("button:has-text('Fragen speichern')"); await coach.waitForSelector("text=Fragen gespeichert");
ok(lies().coach_profile.fragen_aus[0] === weg && await coach.locator(T("fragenbank") + " .pill:has-text('Eigene')").count() === 1, "Coach wählt eine Frage ab und ergänzt eine eigene");
await bild(coach, "10-fragen-1280");

// 7 Aufnahme
await coach.goto(base + "/coach"); await coach.fill("input[name=name]", "Tom Neu"); await coach.click("button:has-text('Klient anlegen')"); await coach.waitForSelector(T("aufnahme") + "[data-dran=vereinbarung]");
ok(true, "Neuer Klient beginnt bei der Vereinbarung"); await coach.click("button:has-text('Liegt vor')"); await coach.waitForSelector(T("aufnahme") + "[data-dran=einladung]");
await coach.click("button:has-text('Anmeldelink erstellen')"); await coach.waitForSelector("text=/anmelden\\/klient/").catch(() => {}); await coach.reload(); await coach.waitForSelector(T("aufnahme") + "[data-dran=login]");
ok(true, "Nach Vereinbarung und Link fehlt nur die erste Anmeldung, auch nach Neuladen"); await bild(coach, "11-aufnahme-1280");
const tom = lies().clients.find(x => x.name === "Tom Neu");
await k.goto(base + "/k/" + tom.access_token + "/assessment"); await k.check("input[name=einwilligung]"); await k.click("button:has-text('Weiter')"); await k.goto(base + "/k/" + tom.access_token + "/assessment?schritt=fach");
await coach.goto(base + "/coach/clients/" + tom.id); ok(await coach.getAttribute(T("aufnahme"), "data-dran") === "fertig", "Mit dem ersten Eintrag ist die Aufnahme fertig");

// 8 Einwilligung widerrufen: nichts Neues, auch nicht aus einem offenen Fenster
await k.goto(base + "/k/tok-lena"); const alt = await k.context().newPage(); await alt.goto(base + "/k/tok-lena");
await k.goto(base + "/k/tok-lena/teilen"); await k.click(T("einwilligung-knopf")); await k.waitForSelector(T("einwilligung") + "[data-stand=widerrufen]"); await bild(k, "12-widerrufen-390");
const davor = JSON.stringify([lies().messages, lies().step_completions]);
await alt.fill("textarea[name=body] >> nth=-1", "Kommt das an?"); await alt.click("button:text-is('Senden') >> nth=-1"); await alt.waitForSelector(T("nicht-gespeichert"));
ok(JSON.stringify([lies().messages, lies().step_completions]) === davor, "Ein altes Fenster speichert danach keine Nachricht mehr und sagt es");
await k.goto(base + "/k/tok-lena/akut"); await k.click("button:has-text('Los')"); await k.waitForSelector(T("akut-ohne-speichern")); ok(!lies().acute_uses.length, "Akut hilft weiter, ohne zu speichern");
ok(!/halte|anhalten/i.test(await k.textContent(T("akut-ohne-speichern"))), "Die mitgelieferte Übung hält den Atem nicht an");
await coach.goto(base + "/coach/akut"); const neu = coach.locator("section:has(h2:text-is('Neues Protokoll')) form");
await neu.locator("[name=title]").fill("Ruhig zählen"); await neu.locator("[name=steps]").fill("Atme 4 Sekunden ein, halte 4, atme 4 aus."); await neu.locator("button").click();
await coach.waitForSelector("text=für Klienten ausgeblendet"); await bild(coach, "13-akut-ausgeblendet-1280");
await k.goto(base + "/k/tok-lena/akut"); ok(!(await k.textContent("main")).includes("Ruhig zählen"), "Ein eigenes Protokoll mit Atemanhalten kommt nicht hinter den Akut-Knopf");
await k.goto(base + "/k/tok-lena/akut?zeig=" + lies().acute_protocols.at(-1).id); ok(!(await k.textContent("main")).includes("halte 4"), "Auch ein direkter Link zeigt es nicht");
html = await beimCoach("journey"); ok(await coach.isVisible(T("einwilligung-widerrufen")) && !html.includes("Passend"), "Der Coach sieht den Widerruf und keinen Fortschritt");
await coach.goto(base + "/coach"); ok(!(await coach.textContent(T("braucht-heute"))).includes("Lena"), "Aus fehlenden Daten wird kein Hinweis");
await k.goto(base + "/k/tok-lena/teilen"); await k.click(T("einwilligung-knopf")); await k.waitForSelector(T("einwilligung") + "[data-stand=erteilt]");
ok((await beimCoach("journey")).includes("Gehen") && !await coach.isVisible(T("einwilligung-widerrufen")) && lies().step_completions.length === 1, "Wieder eingewilligt ist alles wie vorher");

// 9 Zustände
ok((await coach.goto(base + "/coach/clients/gibt-es-nicht")).status() === 404 && await coach.isVisible(T("nicht-gefunden")), "Unbekannte Adresse erklärt sich");
await coach.goto(base + "/coach"); await coach.route("**/coach/programs*", async r => { await new Promise(f => setTimeout(f, 1500)); await r.continue(); });
await coach.click("nav >> text=Journeys"); await coach.waitForSelector(T("laedt"), { timeout: 1400 }); await coach.waitForURL(/programs/); await coach.waitForSelector(T("laedt"), { state: "detached" }); ok(true, "Langsame Wechsel zeigen Lädt und räumen es weg");
const gut = readFileSync(ablage, "utf8"); writeFileSync(ablage, "{kaputt"); await k.goto(base + "/anmelden/klient"); await coach.goto(base + "/coach"); await coach.waitForSelector(T("seite-fehler"));
ok(readFileSync(ablage, "utf8") === "{kaputt", "Eine beschädigte Ablage zeigt einen Fehler und wird nicht überschrieben"); writeFileSync(ablage, gut);
await coach.click("button:has-text('Noch einmal versuchen')"); await coach.waitForSelector(T("braucht-heute")); ok(true, "Danach geht es weiter");
console.log("ALLE " + n + " PRÜFUNGEN GRÜN");
await b.close();
