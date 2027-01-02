// E2E Begleitung: Reflexion mit Sichtbarkeit (ARC-C25, C54), Nachricht zum Schritt (C62), Aktivität (C10, C11), Zeitbudget (C13).
// Aufruf: ARCAVA_STUDIO_DATA=<Datenablage des Servers> node e2e/begleitung.mjs <screenshot-ordner>
// Server auf Port 3115 mit derselben Datenablage. Die Datei wird überschrieben, nur Testdaten verwenden.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { angemeldet } from "./anmelden.mjs";

const out = process.argv[2] || "/tmp/arcava-begleitung-shots";
const base = process.env.ARCAVA_STUDIO_URL || "http://localhost:3115";
const dataFile = process.env.ARCAVA_STUDIO_DATA;
if (!dataFile) { console.error("FAIL: ARCAVA_STUDIO_DATA fehlt"); process.exit(1); }
mkdirSync(out, { recursive: true });
let n = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const lies = () => JSON.parse(readFileSync(dataFile, "utf8"));
const bis = async (f, m) => { for (let i = 0; i < 50 && !f(); i++) await new Promise(r => setTimeout(r, 100)); ok(f(), m); };

const t = "2026-12-01T08:00:00.000Z";
const klient = (id, name) => ({ id, name, email: "", goal: "Testdaten", access_token: "tok-" + id, created_at: t });
const schritt = (id, title, minutes, cadence) => ({ id, title, body: "Anleitung " + title, video_url: null, minutes, phase_id: "ph", cadence });
const BEREICHE = ["admin", "body", "finance", "home", "mind", "relationships", "rhythm", "spirit", "work"];
const jeBereich = f => Object.fromEntries(BEREICHE.map(x => [x, f()]));
const inhalt = { title: "Abendruhe", description: "", phases: [{ id: "ph", title: "Ankommen", goal: "" }], steps: [schritt("s-a", "Licht dimmen", 10, "taeglich"), schritt("s-b", "Drei Zeilen schreiben", 5, "woechentlich")] };
// Ablage ohne step_reflections, ohne step an Nachrichten und ohne Budget: so sieht der Stand vor diesem Umbau aus.
writeFileSync(dataFile, JSON.stringify({
  clients: [klient("lena", "Lena Hoffmann"), klient("tom", "Tom Weber")],
  programs: [{ id: "p", created_at: t, version: 1, ...inhalt }],
  journey_versions: [{ journey_id: "p", version: 1, published_at: t, ...inhalt }],
  assignments: ["lena", "tom"].map(id => ({ id: "z-" + id, client_id: id, program_id: "p", version: 1, assigned_at: t })),
  step_completions: [], messages: [{ id: "m0", client_id: "lena", author: "client", body: "Alte Nachricht ohne Bezug", sent_at: t }],
  assessments: ["lena", "tom"].map(id => ({ client_id: id, status: "freigegeben",
    ziele: [["zg-1", "Um 22 Uhr Licht aus", "aktiv"], ["zg-2", "Spaeter einmal laufen", "spaeter"]].map(([zid, ziel, entscheidung]) => ({ id: zid, area: "rhythm", ziel, warum: "Ich will wach sein", horizont: "quartal", domain: "", module: "", voraussetzung: "", unterstuetzung: "", konflikt: "Interner Konflikt", zeit_pro_woche_min: 70, entscheidung, status_tag: "UNKNOWN", created_at: t })), e0: {}, e1: {}, e2: {}, e4: {},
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
const GEHEIM = "Nur fuer mich: ich war heute wuetend", OFFEN = "Das Licht hilft mir wirklich";

// 1 Klientin: Reflexion ist ohne Zutun privat
await k.goto(base + "/k/tok-lena");
ok(await k.isVisible("text=Alte Nachricht ohne Bezug"), "Alte Ablage bleibt lesbar");
const art = k.locator("article").first();
await art.locator("[data-testid=schritt-notizen] > summary").click();
const rf = art.locator("[data-testid=reflexion-form]");
ok(!(await rf.locator("input[name=visibility]").isChecked()), "Teilen ist nicht vorausgewählt");
await rf.locator("textarea").fill(GEHEIM);
await rf.locator("button").click();
await art.locator("[data-testid=letzte-reflexion]:has-text('" + GEHEIM + "')").waitFor();
ok(lies().step_reflections[0].visibility === "privat", "Ohne Haken gespeichert als privat");
await rf.locator("textarea").fill(OFFEN);
await rf.locator("input[name=visibility]").check();
await rf.locator("button").click();
await art.locator("[data-testid=letzte-reflexion]:has-text('" + OFFEN + "')").waitFor();
ok(lies().step_reflections[1].visibility === "coach", "Mit Haken gespeichert als geteilt");

// 2 Nachricht zum Schritt
const nf = art.locator("[data-testid=schritt-nachricht]");
await nf.locator("textarea").fill("Wie dunkel soll es sein?");
await nf.locator("button").click();
await art.locator("[data-testid=schritt-chat] >> text=Wie dunkel soll es sein?").waitFor();
ok(lies().messages.at(-1).step?.step_id === "s-a", "Nachricht trägt den Schrittbezug");
ok(await k.isVisible("section:has(#chat) >> text=Zu „Licht dimmen“"), "Bezug steht auch im Chat");
await bild(k, "1-klient-schritt-390");

// 3 Coach sieht nur Geteiltes, auf jeder Seite des Klienten
for (const tab of ["ueberblick", "ziele", "journey", "aktivitaet", "nachrichten", "notizen"]) {
  const antwort = await coach.request.get(base + "/coach/clients/lena?tab=" + tab);
  const html = await antwort.text();
  ok(antwort.ok() && !html.includes("wuetend"), "Reiter " + tab + ": privater Text steht nicht in der Antwort des Servers");
}
await coach.goto(base + "/coach/clients/lena?tab=aktivitaet");
ok(await coach.locator("[data-art=reflexion]").count() === 1 && await coach.isVisible("text=" + OFFEN), "Aktivität zeigt die geteilte Reflexion");
ok(await coach.isVisible("text=Nachricht vom Klienten zu: Licht dimmen"), "Aktivität nennt den Schritt zur Nachricht");
await bild(coach, "2-coach-aktivitaet-1280");
await coach.setViewportSize({ width: 390, height: 844 });
await bild(coach, "2-coach-aktivitaet-390");
await coach.setViewportSize({ width: 1280, height: 900 });
await coach.click("[aria-label='Aktivität filtern'] >> text=Nachrichten");
await coach.waitForURL(/art=nachricht/);
ok(await coach.locator("[data-testid=aktivitaet-eintrag]:not([data-art=nachricht])").count() === 0, "Filter zeigt nur Nachrichten");

// 4 Coach antwortet am Schritt
await coach.goto(base + "/coach/clients/lena?tab=journey");
await coach.click("[data-testid=schritt-begleitung] > summary");
const bs = coach.locator("[data-testid=begleitung-schritt]").first();
await bs.locator("textarea").fill("So, dass du noch lesen kannst.");
await bs.locator("button").click();
await bs.locator(".bubble:has-text('So, dass du noch lesen kannst.')").waitFor();
await bild(coach, "3-coach-schritt-1280");
await k.reload();
await k.locator("article").first().locator("[data-testid=schritt-notizen] > summary").click();
ok(await k.locator("article").first().locator("[data-testid=schritt-chat] .them").count() === 1, "Antwort steht beim Klienten am Schritt");

// 5 Klientin ändert Sichtbarkeit und löscht
await k.goto(base + "/k/tok-lena/reflexionen");
ok(await k.locator("[data-testid=reflexion]").count() === 2, "Übersicht zeigt beide Reflexionen");
await bild(k, "4-klient-reflexionen-390");
await k.click("button:has-text('Wieder privat machen')");
await bis(() => lies().step_reflections.every(r => r.visibility === "privat"), "Teilen lässt sich zurücknehmen");
await coach.goto(base + "/coach/clients/lena?tab=aktivitaet");
ok(await coach.locator("[data-art=reflexion]").count() === 0, "Zurückgenommene Reflexion ist beim Coach weg");
const eintrag = k.locator("[data-testid=reflexion]:has-text('" + GEHEIM + "')");
await eintrag.locator("summary").click();
await eintrag.locator("button:has-text('Endgültig löschen')").click();
await bis(() => lies().step_reflections.length === 1, "Klientin kann löschen");

// 6 Fremder Zugriff: Tom schickt Lenas Kennung mit
const fremd = lies().step_reflections[0].id;
await k.goto(base + "/k/tok-tom");
const tf = k.locator("article").first().locator("[data-testid=reflexion-form]");
await k.locator("article").first().locator("[data-testid=schritt-notizen] > summary").click();
await tf.locator("textarea").fill("Toms Eintrag");
await tf.locator("button").click();
await bis(() => lies().step_reflections.length === 2, "Tom legt eine eigene Reflexion an");
await k.goto(base + "/k/tok-tom/reflexionen");
ok(await k.locator("[data-testid=reflexion]").count() === 1, "Tom sieht nur seine eigene");
await k.locator("input[name=reflection_id]").first().evaluate((el, id) => { el.value = id; }, fremd);
await k.click("button:has-text('Mit Coach teilen')");
await new Promise(r => setTimeout(r, 800));
ok(lies().step_reflections.every(r => r.visibility === "privat"), "Mit fremder Kennung ändert Tom nichts bei Lena");

// 7 Bestätigte Ziele und Seite zum Mitbringen
await k.goto(base + "/k/tok-lena");
const ziele = await k.textContent("[data-testid=deine-ziele]");
ok(ziele.includes("Um 22 Uhr Licht aus") && !ziele.includes("Spaeter") && !(await k.content()).includes("Interner Konflikt"), "Klientin sieht nur bestätigte Ziele, keine internen Felder");
await k.click("text=Nächstes Gespräch vorbereiten");
await k.fill("textarea[name=haengt]", "Am Wochenende klappt es nicht");
await k.fill("input[name=nicht_sprechen]", "Umzugssache");
await k.click("label.chip:has-text('zu viel')");
await k.click("button:has-text('Speichern')");
await k.waitForSelector("[data-testid=gespraech-meldung]:has-text('Gespeichert')");
const coachHtml = async () => (await (await coach.request.get(base + "/coach/clients/lena")).text());
ok(!(await coachHtml()).includes("Umzugssache"), "Entwurf der Gesprächsseite erreicht den Coach nicht");
await k.click("button:has-text('An Coach übergeben')");
await k.waitForSelector("[data-testid=gespraech-meldung]:has-text('Übergeben')");
await bild(k, "6-klient-gespraech-390");
await coach.goto(base + "/coach/clients/lena");
ok((await coach.textContent("[data-testid=gespraech-coach]")).includes("Am Wochenende klappt es nicht"), "Coach sieht die übergebene Seite im Überblick");
await bild(coach, "7-coach-ueberblick-1280");
await k.click("button:has-text('Zurücknehmen')");
await k.waitForSelector("[data-testid=gespraech-meldung]:has-text('Zurückgenommen')");
ok(!(await coachHtml()).includes("Umzugssache"), "Zurückgenommen: Coach sieht sie nicht mehr");
await k.click("button:has-text('An Coach übergeben')");
await k.waitForSelector("textarea[name=vereinbart]");
await k.fill("textarea[name=vereinbart]", "Nur noch werktags");
await k.fill("input[name=naechstes_am]", "2027-01-15");
await k.click("button:has-text('Gespräch abschließen')");
await k.waitForSelector("[data-testid=letztes-gespraech]:has-text('Nur noch werktags')");
ok(await k.inputValue("textarea[name=haengt]") === "", "Nach dem Abschluss beginnt eine leere Seite");
await k.goto(base + "/k/tok-lena");
await bild(k, "8-klient-start-390");

// 7b Alte Fenster der Gesprächsseite: nichts geht ungewollt an den Coach, nichts geht verloren
const pfad = "/k/tok-lena/gespraech", meldung = "[data-testid=gespraech-meldung]", offen = () => lies().session_preps.find(p => p.client_id === "lena" && p.status !== "abgeschlossen");
await k.goto(base + "/k/tok-lena");
await k.click("text=Nächstes Gespräch vorbereiten");
await k.waitForSelector("textarea[name=haengt]");
await k.fill("textarea[name=haengt]", "eins");
await k.click("button:has-text('An Coach übergeben')");
await k.waitForSelector("textarea[name=vereinbart]");
await k.goBack();
await k.waitForSelector("text=Nächstes Gespräch vorbereiten");
await k.goForward();
await k.waitForSelector("[data-testid=gespraech-stand]");
ok((await k.textContent("[data-testid=gespraech-stand]")).startsWith("Dein Coach sieht diese Seite"), "Zurück und vor: Seite zeigt, dass sie übergeben ist");
await k.click("button:has-text('Zurücknehmen')");
await k.waitForSelector(meldung + ":has-text('Zurückgenommen')");
// Fenster eins zeigt den Entwurf, Fenster zwei übergibt und trägt die Vereinbarung ein
const zwei = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }), w1 = await zwei.newPage(), w2 = await zwei.newPage();
await w1.goto(base + pfad); await w2.goto(base + pfad);
await w2.click("button:has-text('An Coach übergeben')");
await w2.waitForSelector("textarea[name=vereinbart]");
await w2.fill("textarea[name=vereinbart]", "Bleibt stehen");
await w2.click("button:has-text('Speichern')");
await w2.waitForSelector(meldung + ":has-text('Gespeichert')");
await w1.fill("textarea[name=haengt]", "Das soll mein Coach noch nicht wissen");
await w1.click("button:has-text('Speichern')");
await w1.waitForSelector(meldung + ":has-text('Nicht gespeichert')");
ok(!(await coachHtml()).includes("noch nicht wissen") && offen().haengt === "eins", "Altes Fenster: Text erreicht den Coach nicht");
ok(offen().vereinbart === "Bleibt stehen", "Altes Fenster: Vereinbarung wird nicht geleert");
ok((await w1.textContent("[data-testid=nicht-gespeichert]")).includes("Das soll mein Coach noch nicht wissen"), "Altes Fenster: getippter Text bleibt sichtbar");
ok((await w1.textContent("[data-testid=gespraech-stand]")).startsWith("Dein Coach sieht diese Seite") && await w1.inputValue("textarea[name=haengt]") === "eins", "Altes Fenster zeigt danach den aktuellen Stand");
await bild(w1, "9-klient-nicht-gespeichert-390");
await w1.click("button:has-text('Speichern')");
await w1.waitForSelector(meldung + ":text-is('Gespeichert.')");
ok(await w1.locator("[data-testid=nicht-gespeichert]").count() === 1, "Nicht gespeicherter Text bleibt nach dem nächsten Speichern stehen");
await w1.click("button:has-text('Ausblenden')");
ok(await w1.locator("[data-testid=nicht-gespeichert]").count() === 0, "Nicht gespeicherter Text lässt sich ausblenden");
// Volle Zurück-Taste des Browsers aus einer fremden Seite (Seite kommt aus dem Browserspeicher)
await w2.goto(base + pfad); await w2.click("button:has-text('Zurücknehmen')");
await w2.waitForSelector(meldung + ":has-text('Zurückgenommen')");
await w1.goto(base + pfad); await w1.goto("about:blank");
await w2.click("button:has-text('An Coach übergeben')");
await w2.waitForSelector("textarea[name=vereinbart]");
await w1.goBack(); await w1.waitForSelector("textarea[name=haengt]");
const zeigtPrivat = (await w1.textContent("[data-testid=gespraech-stand]")).startsWith("Nur du siehst");
await w1.fill("textarea[name=haengt]", "Nach der Zurück-Taste");
await w1.click("button:has-text('Speichern')");
await w1.waitForSelector(meldung);
console.log("Nach der Zurück-Taste zeigte die Seite: " + (zeigtPrivat ? "privat (alter Stand)" : "übergeben (aktueller Stand)"));
ok((await coachHtml()).includes("Nach der Zurück-Taste") !== zeigtPrivat, "Zurück-Taste: Der Coach bekommt den Text nur, wenn die Seite das vorher sagte");
// Doppelt abschließen
await w1.goto(base + pfad); await w2.goto(base + pfad);
const vorher = lies().session_preps.length;
await w1.click("button:has-text('Gespräch abschließen')");
await w1.waitForSelector(meldung + ":has-text('Abgeschlossen')");
await w2.click("button:has-text('Gespräch abschließen')");
await w2.waitForSelector(meldung + ":has-text('schon abgeschlossen')");
ok(lies().session_preps.length === vorher && !offen(), "Doppelt abgeschlossen: keine neue Seite mit altem Inhalt");
ok(await w2.inputValue("textarea[name=haengt]") === "", "Danach steht dort eine leere Seite");
ok((await k.request.get(base + pfad + "?ok=constructor")).status() === 200 && (await k.request.get(base + "/coach/clients/lena?fehler=constructor")).status() === 200, "Veränderte Adresse gibt keinen Fehler");
await zwei.close();

// 7c Zweimal schnell tippen, langer Link
await k.goto(base + "/k/tok-lena");
await k.locator("[data-testid=schritt-notizen] > summary").first().click();
for (const [form, liste] of [["reflexion-form", "step_reflections"], ["schritt-nachricht", "messages"]]) {
  const wort = "Doppelt" + form + "x".repeat(120), feld = k.locator("[data-testid=" + form + "]").first();
  await feld.locator("textarea").fill(wort);
  await feld.locator("button").evaluate(e => { e.click(); e.click(); });
  await bis(() => lies()[liste].some(x => x.body === wort), "Zweimal getippt: " + form + " ist gespeichert");
  await new Promise(r => setTimeout(r, 800));
  ok(lies()[liste].filter(x => x.body === wort).length === 1, "Zweimal getippt: " + form + " steht nur einmal da");
}
await k.setViewportSize({ width: 320, height: 700 });
ok(await k.evaluate(() => document.documentElement.scrollWidth <= 320), "Langer Link bei 320 Pixel: kein waagerechtes Scrollen");
await k.setViewportSize({ width: 390, height: 844 });

// 8 Zeitbudget
await coach.goto(base + "/coach/programs/p");
ok(await coach.isVisible("[data-testid=phasen-zeit]:has-text('75 Min')"), "Wochenzeit: 7 mal 10 plus 5 sind 75 Minuten");
await coach.click("button:has-text('Bearbeiten')");
const budget = async wert => { await coach.fill("input[name=budget_min_woche]", wert); await coach.click("button:has-text('Budget speichern')"); };
await budget("60");
await coach.waitForSelector("[data-testid=budget-warnung]");
await bild(coach, "5-zeitbudget-1280");
await coach.click("[data-testid=veroeffentlichen]");
await coach.waitForSelector("[data-testid=veroeffentlicht]");
ok(lies().programs[0].version === 2 && lies().programs[0].budget_min_woche === 60, "Trotz Warnung veröffentlicht, Budget steht in der Version");
ok((lies().journey_versions.find(v => v.version === 1).budget_min_woche ?? null) === null, "Version 1 bleibt unverändert");
await coach.click("button:has-text('Bearbeiten')");
await budget("80");
await coach.waitForSelector("[data-testid=budget-passt]");
ok(await coach.locator("[data-testid=budget-warnung]").count() === 0, "Im Budget keine Warnung");
await coach.fill("input[name=budget_min_woche]", "90");
await coach.click("[data-testid=veroeffentlichen]");
await coach.waitForSelector("[data-testid=veroeffentlicht]");
ok(lies().programs[0].budget_min_woche === 90, "Budget ohne Klick auf Speichern geht beim Veröffentlichen nicht verloren");
await b.close();
console.log(n + " von " + n + " Prüfungen grün");
