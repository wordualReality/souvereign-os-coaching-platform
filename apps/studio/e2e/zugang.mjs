// E2E: Anmeldung und Zugriff (ARC-C43, C44, C54, C56, NEU-15), alles über die Oberfläche, ohne den Helfer.
// Aufruf: Server auf Port 3120 mit leerer Ablage, dann ARCAVA_STUDIO_DATA=<dieselbe Datei> node e2e/zugang.mjs <ordner>
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";
const out = process.argv[2] ?? "e2e-bilder", base = "http://localhost:3120", ablage = process.env.ARCAVA_STUDIO_DATA;
if (!ablage) { console.error("FAIL: ARCAVA_STUDIO_DATA fehlt"); process.exit(1); }
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--no-sandbox"] });
let n = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const T = x => `[data-testid=${x}]`, daten = () => JSON.parse(readFileSync(ablage, "utf8"));
const gross = { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }, klein = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 };
const person = async o => { const p = await (await b.newContext(o)).newPage(); p.setDefaultTimeout(10000); return p; };
const bild = async (p, name) => { ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + " scrollt nicht quer"); await p.screenshot({ path: `${out}/${name}.png`, fullPage: true }); };
const profil = async (p, name) => { await p.goto(base + "/coach/profil"); await p.fill("input[name=name]", name); await p.click("label.kachel:has-text('Personal Trainer')"); await p.click("button:has-text('Profil speichern')"); await p.waitForSelector(T("profil-gespeichert")); };
const anlegen = async (p, name, email = "") => { await p.goto(base + "/coach?spaeter=1"); await p.fill("input[name=name]", name); await p.fill("input[name=email]", email); await p.click("button:has-text('Klient anlegen')"); };

// 1 Erster Start
const mara = await person(gross);
await mara.goto(base + "/coach"); await mara.waitForURL(/\/anmelden$/);
ok(await mara.isVisible("h1:has-text('Studio einrichten')"), "Ohne Konto führt jede Seite zur Einrichtung");
await mara.fill("input[name=name]", "Mara Berger"); await mara.fill("input[name=email]", "mara@example.com"); await mara.fill("input[name=kennwort]", "ruhig-und-lang");
await bild(mara, "1-einrichten-1280");
await mara.click("button:has-text('Konto anlegen')"); await mara.waitForURL(/\/coach/);
await profil(mara, "Mara Berger");

// 2 Klientin bekommt einen Link
await anlegen(mara, "Lena Hoffmann", "lena@example.com"); await mara.waitForURL(/\/coach\/clients\//);
const lenaUrl = mara.url().split("?")[0];
await mara.click("button:has-text('Anmeldelink erstellen')"); await mara.waitForSelector(T("neuer-link"));
const link = (await mara.textContent(T("neuer-link"))).trim(), token = daten().clients[0].access_token;
ok(!link.includes(token), "Der Anmeldelink verrät die Adresse des Bereichs nicht");
await bild(mara, "2-anmeldelink-1280");
const lena = await person(klein);
await lena.goto(base + "/k/" + token);
ok(await lena.isVisible(T("klient-nicht-angemeldet")), "Die Adresse allein öffnet nichts mehr");
await lena.request.get(link);
await lena.goto(link);
ok(!(await lena.textContent("body")).includes("Lena"), "Die Linkseite nennt keinen Namen");
await bild(lena, "3-klient-link-390");
await lena.click("button:has-text('Anmelden')"); await lena.waitForURL(/\/k\/.*assessment/);
ok(true, "Nach einer Vorschau gilt der Link noch, der Knopf meldet an");
const dritter = await person(klein);
await dritter.goto(link);
ok(await dritter.isVisible("h1:has-text('Dieser Link gilt nicht mehr')"), "Der Link gilt nur einmal");
for (const pf of ["", "/teilen", "/fortschritt", "/gespraech", "/reflexionen", "/akut", "/assessment", "/anfragen", "/essen", "/geraete"]) {
  await dritter.goto(base + "/k/" + token + pf); if (!await dritter.isVisible(T("klient-nicht-angemeldet"))) ok(false, "Fremdes Gerät sieht " + pf);
}
ok(true, "Alle zehn Klientenseiten bleiben für ein fremdes Gerät zu");
await lena.goto(base + "/coach"); ok(/\/anmelden$/.test(lena.url()), "Eine Klientin kommt nicht ins Studio");

// 3 Geräte
await lena.goto(base + "/k/" + token + "/geraete");
ok(await lena.locator(T("geraet")).count() === 1, "Die Klientin sieht ihr Gerät");
await lena.click("button:has-text('Link erstellen')"); await lena.waitForSelector(T("neuer-link"));
const tablet = await person(klein);
await tablet.goto((await lena.textContent(T("neuer-link"))).trim()); await tablet.click("button:has-text('Anmelden')"); await tablet.waitForURL(/\/k\//);
await lena.reload(); ok(await lena.locator(T("geraet")).count() === 2, "Zweites Gerät erscheint in der Liste");
await bild(lena, "4-geraete-390");
await lena.locator(T("geraet")).filter({ hasNotText: "dieses Gerät" }).locator("button").click();
await lena.waitForFunction(() => document.querySelectorAll("[data-testid=geraet]").length === 1);
await tablet.goto(base + "/k/" + token); ok(await tablet.isVisible(T("klient-nicht-angemeldet")), "Ein abgemeldetes Gerät ist sofort draußen");

// 4 Zweiter Coach
await mara.goto(base + "/coach/team");
await mara.fill("input[name=name]", "Jan Vogel"); await mara.fill("input[name=email]", "jan@example.com"); await mara.click("button:has-text('Einladen')");
await mara.waitForSelector(T("neuer-link"));
const einladung = (await mara.textContent(T("neuer-link"))).trim(), jan = await person(gross);
await jan.goto(einladung); await jan.fill("input[name=kennwort]", "kurz"); 
await jan.evaluate(() => document.querySelector("input[name=kennwort]").removeAttribute("minlength")); await jan.click("button:has-text('Kennwort speichern')"); await jan.waitForSelector(T("fehler"));
ok(true, "Zu kurzes Kennwort lehnt auch der Server ab");
await jan.fill("input[name=kennwort]", "jan-hat-ein-langes"); await jan.click("button:has-text('Kennwort speichern')"); await jan.waitForURL(/\/coach/);
await profil(jan, "Jan Vogel");
await jan.goto(base + "/coach"); ok(!(await jan.textContent("body")).includes("Lena"), "Jan sieht Maras Klientin nicht");
ok((await jan.goto(lenaUrl)).status() === 404, "Auch nicht über die Adresse");
await jan.goto(base + "/coach/team"); ok(await jan.isVisible(T("kein-zugriff")), "Ohne Verwaltung gibt es kein Team");
await bild(jan, "5-kein-zugriff-1280");
ok(daten().coach_profile.name === "Mara Berger" && Object.values(daten().coach_profile_weitere)[0].name === "Jan Vogel", "Jeder Coach hat sein eigenes Profil");

// 5 Doppelte
await anlegen(mara, "hoffmann lena"); await mara.waitForSelector(T("doppelt"));
ok(daten().clients.length === 1 && await mara.inputValue("input[name=name]") === "hoffmann lena", "Gleicher Name legt nichts an und die Eingabe bleibt");
await bild(mara, "6-doppelt-1280");
await anlegen(jan, "Lena Hoffmann", "lena@example.com"); await jan.waitForURL(/\/coach\/clients\//);
await mara.goto(base + "/coach/team"); ok((await mara.textContent(T("doppelte"))).includes("gleiche E-Mail"), "Die Verwaltung sieht mögliche Doppelte der Praxis");
await bild(mara, "7-team-1280");
await mara.setViewportSize(klein.viewport); await bild(mara, "8-team-390"); await mara.setViewportSize(gross.viewport);

// 6 Vertretung
await mara.goto(lenaUrl); await mara.click("summary:has-text('Vertretung eintragen')"); await mara.click("button:has-text('Vertretung eintragen')");
await mara.waitForSelector("text=Vertretung: Jan Vogel");
ok((await jan.goto(lenaUrl)).status() === 200, "Als Vertretung sieht Jan die Klientin");
ok(!await jan.isVisible("button:has-text('Beenden')"), "Eine Vertretung ändert die Zuordnung nicht");
await bild(mara, "9-vertretung-1280");
await mara.click("button:has-text('Beenden')"); await mara.waitForFunction(() => !document.body.innerText.includes("Vertretung: Jan"));
ok((await jan.goto(lenaUrl)).status() === 404, "Nach dem Beenden ist sofort Schluss");

// 7 Sperren, Abmelden, falsches Kennwort
await mara.goto(base + "/coach/team"); const zeile = mara.locator(T("konto") + "[data-name='Jan Vogel']");
ok(await mara.locator(T("konto") + "[data-name='Mara Berger'] button:has-text('sperren')").count() === 0, "Das letzte Verwaltungskonto lässt sich nicht sperren");
await zeile.locator("summary").click(); await zeile.locator("button:has-text('Konto sperren')").click(); await mara.waitForSelector("text=gesperrt");
await jan.goto(base + "/coach"); ok(/\/anmelden$/.test(jan.url()), "Ein gesperrtes Konto ist sofort draußen");
await mara.click("button:has-text('Abmelden')"); await mara.waitForURL(/\/anmelden$/);
await mara.goto(lenaUrl); ok(/\/anmelden$/.test(mara.url()), "Nach dem Abmelden sind Klientenseiten zu");
await mara.fill("input[name=email]", "mara@example.com"); await mara.fill("input[name=kennwort]", "falsch"); await mara.click("button[type=submit]"); await mara.waitForSelector(T("fehler"));
ok(await mara.inputValue("input[name=email]") === "mara@example.com", "Nach einem Fehler bleibt die E-Mail stehen");
await mara.setViewportSize(klein.viewport); await bild(mara, "10-anmelden-390");
await mara.fill("input[name=kennwort]", "ruhig-und-lang"); await mara.click("button[type=submit]"); await mara.waitForURL(/\/coach$/);
ok(true, "Mit dem richtigen Kennwort geht es weiter");
const roh = readFileSync(ablage.replace(/\.json$/, "") + ".zugang.json", "utf8");
ok(!roh.includes("ruhig-und-lang") && !roh.includes(link.split("/").at(-1)), "In der Zugangsdatei steht weder Kennwort noch Link");
console.log("ALLE " + n + " PRÜFUNGEN GRÜN");
await b.close();
