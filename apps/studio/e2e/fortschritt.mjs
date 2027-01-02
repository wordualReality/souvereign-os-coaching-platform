// E2E Fortschritt und nächste Aktion. Server auf Port 3111, eigene Datenablage.
// Aufruf: ARCAVA_STUDIO_DATA=<Datenablage des Servers> node e2e/fortschritt.mjs <screenshot-ordner>
import { chromium } from "playwright-core";
import { angemeldet, klientAdresse } from "./anmelden.mjs";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const out = process.argv[2] || "/tmp/arcava-fortschritt-shots";
const base = "http://localhost:3111";
const dataFile = process.env.ARCAVA_STUDIO_DATA;
if (!dataFile) { console.error("FAIL: ARCAVA_STUDIO_DATA fehlt"); process.exit(1); }
mkdirSync(out, { recursive: true });

const b = angemeldet(await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--no-sandbox"],
}), dataFile);
let n = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const shot = (p, name) => p.screenshot({ path: `${out}/${name}.png`, fullPage: true });
const keinScroll = async (p, wo) => {
  const mass = await p.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  ok(mass.scroll <= mass.inner + 1, wo + ": kein waagerechtes Scrollen (" + mass.scroll + " <= " + mass.inner + ")");
};

const coach = await b.newPage({ viewport: { width: 1280, height: 900 } });

async function profil() {
  await coach.goto(base + "/coach");
  await coach.waitForURL(/\/coach\/profil/);
  await coach.fill("input[name=name]", "Mara Berger");
  await coach.fill("input[name=praxis]", "Studio Kraft und Atem");
  await coach.click("label.kachel:has-text('Personal Trainer')");
  await coach.click("button:has-text('Profil speichern')");
  await coach.waitForSelector("[data-testid=profil-gespeichert]");
}

async function klientAnlegen(name) {
  await coach.goto(base + "/coach");
  await coach.fill("input[name=name]", name);
  await coach.fill("input[name=email]", name.split(" ")[0].toLowerCase() + "@example.com");
  await coach.fill("textarea[name=goal]", "Einen ruhigen Tagesrhythmus finden.");
  await coach.click("text=Klient anlegen >> nth=-1");
  await coach.waitForURL(/\/coach\/clients\//);
  const url = coach.url().split("?")[0];
  const link = klientAdresse(coach.url(), dataFile);
  return { url, link };
}

async function assessmentKurz(page, link, vorname) {
  await page.goto(link);
  await page.waitForURL(/assessment/);
  ok(await page.isVisible("text=Willkommen, " + vorname), vorname + " startet im Assessment");
  await page.check("input[name=einwilligung]");
  await page.click("button:has-text('Weiter')");
  await page.waitForSelector("h1:has-text('Wer bist du?')");
  await page.click("fieldset:has-text('Lebensphase') label.kachel:has-text('Büro')");
  await page.click("button:has-text('Weiter')");
  await page.waitForSelector("h1:has-text('Was willst du gerade?')");
  await page.click("label.kachel:has-text('Ziele erreichen')");
  await page.click("button:has-text('Weiter')");
  await page.waitForSelector("h1:has-text('Wie geht es dir?')");
  await page.click("fieldset:has-text('Wie belastet') .scale-row label:has-text('3')");
  await page.click("button:has-text('Weiter')");
  await page.waitForSelector("h1:has-text('Wo lebst du?')");
  await page.click("button:has-text('Weiter')");
  await page.waitForSelector("h1:has-text('Deine Konstitution')");
  await page.click("button:has-text('Weiter')");
  await page.waitForSelector("h1:has-text('Dein Ziel')");
  await page.fill("input[name=ziel_text]", "Abends früher zur Ruhe kommen");
  await page.click("button:has-text('Weiter')");
  await page.waitForSelector("h1:has-text('Was läuft schon von selbst?')");
  await page.click("button:has-text('Weiter')");
  await Promise.race([
    page.waitForSelector("h1:has-text('Fragen deines Coaches')"),
    page.waitForSelector("h1:has-text('Das reicht für den Start')"),
  ]);
  if (await page.locator("h1:has-text('Fragen deines Coaches')").isVisible()) {
    await page.click("button:has-text('Weiter')");
  }
  await page.waitForSelector("h1:has-text('Das reicht für den Start')");
  await page.click("button:has-text('Weiter zum Abschicken')");
  await page.waitForSelector("text=Fertig für den Start");
  await page.click("button:has-text('An meinen Coach schicken')");
  await page.waitForSelector("[data-testid=warte-auf-coach]");
}

async function programmAnlegen(title, steps) {
  await coach.goto(base + "/coach/programs");
  await coach.fill("input[name=title]", title);
  await coach.fill("textarea[name=description]", "Vier kurze Schritte für den Alltag.");
  await coach.click("button:has-text('Journey anlegen')");
  await coach.waitForURL(/\/coach\/programs\//);
  const url = coach.url();
  for (const st of steps) {
    const f = coach.locator("[data-testid=neuer-schritt]");
    if (!(await f.isVisible())) await coach.click("summary:has-text('Schritt hinzufügen')");
    await f.locator("input[name=title]").fill(st.title);
    await f.locator("textarea[name=body]").fill(st.body);
    await f.locator("input[name=minutes]").fill(String(st.minutes));
    await f.locator("button:has-text('Schritt hinzufügen')").click();
    await coach.waitForSelector("h3:has-text('" + st.title + "')");
  }
  await coach.click("[data-testid=veroeffentlichen]");
  await coach.waitForSelector("[data-testid=veroeffentlicht]");
  return url;
}

/** Leere Journeys lassen sich nicht mehr veröffentlichen. In alten Datenablagen gibt es sie noch, deshalb direkt im alten Format. */
function altesLeeresProgramm(title) {
  const store = JSON.parse(readFileSync(dataFile, "utf8"));
  store.programs.push({ id: "alt-leer", title, description: "", steps: [], created_at: new Date().toISOString() });
  writeFileSync(dataFile, JSON.stringify(store, null, 2));
}

async function zuweisen(clientUrl, title) {
  await coach.goto(clientUrl + "?tab=journey");
  await coach.selectOption("select[name=program_id]", { label: title });
  await coach.click("button:has-text('Zuweisen')");
  await coach.waitForSelector("h3:has-text('" + title + "')");
}

await profil();
ok(true, "Coach-Profil gespeichert");

const a = await klientAnlegen("Lena Hoffmann");
ok(Boolean(a.link.includes("/k/")), "Klientin angelegt, Link sichtbar");

const k = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });

await k.goto(a.link + "/fortschritt");
await k.waitForURL(/assessment/);
ok(await k.isVisible("text=Willkommen, Lena"), "Offenes Assessment leitet die Fortschrittsseite um");

await assessmentKurz(k, a.link, "Lena");
ok(await k.isVisible("[data-testid=warte-auf-coach]"), "Ohne Programm sieht die Klientin den Warte-Hinweis");

const schritte = [
  { title: "Abendlicht dimmen", body: "Mach das Licht eine Stunde vor dem Schlafen dunkler.", minutes: 5 },
  { title: "Zehn Minuten gehen", body: "Geh nach dem Essen eine kurze Runde.", minutes: 10 },
  { title: "Handy außer Reichweite", body: "Leg das Handy vor dem Schlafen in einen anderen Raum.", minutes: 3 },
  { title: "Drei Zeilen notieren", body: "Schreib auf, was heute gut war.", minutes: 5 },
];
await programmAnlegen("Abendruhe", schritte);
await zuweisen(a.url, "Abendruhe");
ok(true, "Programm mit vier Schritten zugewiesen");

await k.goto(a.link);
await k.setViewportSize({ width: 390, height: 844 });
ok(await k.isVisible("[data-testid=als-naechstes]"), "Karte Als Nächstes steht oben");
ok(await k.isVisible("[data-testid=als-naechstes] >> text=Abendlicht dimmen"), "Erster offener Schritt steht in der Karte");
ok(await k.isVisible("[data-testid=als-naechstes] >> text=5 Min"), "Dauer steht in der Karte");
ok(await k.isVisible("[data-testid=naechstes-erledigt]"), "Knopf Als erledigt markieren ist da");
ok(await k.isVisible("h2:has-text('Nachricht an deinen Coach')"), "Chat bleibt auf der Startseite");
await keinScroll(k, "Start 390");
await shot(k, "start-390");

await k.click("[data-testid=naechstes-erledigt]");
await k.waitForSelector("[data-testid=als-naechstes] >> text=Zehn Minuten gehen");
ok(true, "Nach dem Erledigen zeigt die Karte den nächsten Schritt");
await k.click(".ratings button:has-text('Passend')");
await k.waitForSelector(".ratings button:not(.ghost):has-text('Passend')");
ok(true, "Bewertung bleibt nutzbar");

await k.goto(a.link + "/fortschritt");
ok(await k.isVisible("[data-testid=fortschritt-anteil] >> text=25 %"), "Fortschritt zeigt 25 Prozent");
ok((await k.getAttribute("[data-testid=meilenstein-25]", "data-erreicht")) === "ja", "Meilenstein 25 Prozent ist erreicht");
ok((await k.getAttribute("[data-testid=meilenstein-50]", "data-erreicht")) === "nein", "Meilenstein 50 Prozent ist offen");
ok(await k.isVisible("[data-testid=erledigte-schritte] >> text=Abendlicht dimmen"), "Erledigter Schritt steht in der Liste");
ok(await k.isVisible("[data-testid=erledigte-schritte] >> text=Passend"), "Bewertung steht beim erledigten Schritt");
await keinScroll(k, "Fortschritt 390");
await shot(k, "fortschritt-390");

await k.setViewportSize({ width: 1280, height: 900 });
await k.goto(a.link);
await shot(k, "start-1280");
await k.goto(a.link + "/fortschritt");
await shot(k, "fortschritt-1280");

await k.setViewportSize({ width: 390, height: 844 });
for (let i = 0; i < 3; i++) {
  await k.goto(a.link);
  await k.click("[data-testid=naechstes-erledigt]");
  await k.waitForTimeout(400);
}
await k.goto(a.link);
ok(await k.isVisible("[data-testid=alles-erledigt]"), "Wenn alles erledigt ist, steht ein kurzer Satz");
ok(await k.isVisible("[data-testid=link-fortschritt]"), "Dann gibt es den Link zum Fortschritt");
await k.goto(a.link + "/fortschritt");
ok(await k.isVisible("[data-testid=fortschritt-anteil] >> text=100 %"), "Fortschritt zeigt 100 Prozent");
ok((await k.getAttribute("[data-testid=meilenstein-100]", "data-erreicht")) === "ja", "Meilenstein 100 Prozent ist erreicht");

const falsch = await b.newPage({ viewport: { width: 390, height: 844 } });
for (const pf of ["", "/fortschritt"]) {
  await falsch.goto(base + "/k/kein-gueltiger-token" + pf);
  ok(await falsch.isVisible("[data-testid=klient-nicht-angemeldet]"), "Falsche Adresse führt zur Anmeldung" + pf);
}

const leer = await klientAnlegen("Tom Weber");
const t = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
await assessmentKurz(t, leer.link, "Tom");
altesLeeresProgramm("Noch leer");
await zuweisen(leer.url, "Noch leer");
await t.goto(leer.link);
ok(await t.isVisible("[data-testid=ohne-schritte]"), "Programm ohne Schritte zeigt einen kurzen Hinweis");
await t.goto(leer.link + "/fortschritt");
ok(await t.isVisible("[data-testid=fortschritt-ohne-schritte]"), "Fortschritt nennt das Programm ohne Schritte");
await keinScroll(t, "Ohne Schritte 390");

console.log("ALLE " + n + " PRÜFUNGEN GRÜN");
console.log("SCREENSHOTS " + out);
await b.close();
