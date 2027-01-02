// E2E: Einstieg von der leeren App bis zur ersten Tagesansicht, Coach und Klient in einem Lauf. Ein Bild je Schritt.
// Aufruf: BASE=http://localhost:3117 node e2e/einstieg.mjs <ordner> <store.json>   (Server mit leerer Ablage ARCAVA_STUDIO_DATA=<store.json>)
import { readFileSync, mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { angemeldet, klientAdresse } from "./anmelden.mjs";
const [out, ablage] = process.argv.slice(2), base = process.env.BASE ?? "http://localhost:3117";
mkdirSync(out, { recursive: true });
const b = angemeldet(await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] }), ablage);
let n = 0, bild = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const daten = () => JSON.parse(readFileSync(ablage, "utf8")); // fehlt die Datei, läuft der Test gegen den falschen Server
const shot = async (p, name) => {
  const quer = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (quer > 1) { console.error(`FAIL: ${name} scrollt quer (${quer}px)`); process.exit(1); }
  await p.screenshot({ path: `${out}/${String(++bild).padStart(2, "0")}-${name}.png`, fullPage: true });
};
const coach = await b.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2 });
const handy = () => b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const schritt = p => p.getAttribute("form[data-testid]", "data-testid");
const druck = async (p, knopf) => { const alt = await schritt(p); await p.click(knopf); await p.waitForFunction(c => document.querySelector("form[data-testid]")?.getAttribute("data-testid") !== c, alt); };
const weiter = p => druck(p, "button[value=weiter]"), skip = p => druck(p, "[data-testid=ueberspringen]");
const anlegen = async name => {
  await coach.goto(base + "/coach"); await coach.fill("input[name=name]", name);
  await coach.click("button:has-text('Klient anlegen')"); await coach.waitForURL(/\/coach\/clients\//);
  return { url: coach.url().split("?")[0], link: klientAdresse(coach.url(), ablage) };
};

// 1 Coach: leere App bis zum Link
await coach.goto(base + "/coach"); await coach.waitForURL(/\/coach\/profil/);
await shot(coach, "coach-erster-start");
await coach.click("[data-testid=profil-spaeter]"); await coach.waitForSelector("[data-testid=erste-schritte]");
ok(await coach.getAttribute("[data-testid=erst-profil]", "data-da") === "nein", "Coach: Profil lässt sich aufschieben, der Weg steht auf der Startseite");
await shot(coach, "coach-ohne-profil");
await coach.click("[data-testid=erst-profil] a"); await coach.waitForURL(/profil/);
await coach.fill("input[name=name]", "Mara Berger"); await coach.click("label.kachel:has-text('Personal Trainer')");
await coach.click("button:has-text('Profil speichern')"); await coach.click("[data-testid=profil-naechstes]");
await coach.waitForSelector("[data-testid=erste-schritte]");
ok(await coach.getAttribute("[data-testid=erst-profil]", "data-da") === "ja" && await coach.isVisible("[data-testid=erst-klient] a"), "Coach: nach dem Profil ist der erste Klient dran");
await shot(coach, "coach-erste-schritte");
const lena = await anlegen("Lena Hoffmann");
await shot(coach, "coach-link");

// 2 Klientin: umsehen ohne Einwilligung
const k = await handy();
await k.goto(lena.link); await k.waitForURL(/assessment/);
await shot(k, "klient-willkommen");
await k.uncheck("input[name=teilen_standard]"); await k.click("button[value=weiter]"); await k.waitForSelector("p.warn");
ok(!(await k.isChecked("input[name=teilen_standard]")), "Ohne Einwilligung bleibt ein abgewähltes Teilen abgewählt");
ok(daten().assessments.length === 0, "Ohne Einwilligung wird nichts gespeichert");
await k.click("[data-testid=umsehen]"); await k.waitForSelector("main[data-testid=umsehen]");
ok(await k.isVisible("text=0800 111 0 111") && daten().assessments.length === 0, "Umsehen geht ohne Einwilligung, Krisennummer sichtbar, weiter nichts gespeichert");
await shot(k, "klient-umsehen");
await k.click("text=Jetzt anfangen"); await k.waitForURL(/assessment/);
await k.check("input[name=einwilligung]"); await weiter(k);

// 3 Fragen: Hinweis, Überspringen, Später, Fortsetzen
await k.click("button[value=weiter]"); await k.waitForSelector("p.warn");
ok((await k.textContent("p.warn")).includes("überspring"), "Der Hinweis auf eine leere Seite nennt das Überspringen");
await k.click("label.kachel:has-text('Büro')"); await shot(k, "klient-profil"); await weiter(k);
await k.click("label.kachel:has-text('Raus aus dem Alarm')"); await shot(k, "klient-was-willst-du"); await weiter(k);
await k.click("fieldset:has-text('Wie belastet') .scale-row label:has-text('8')"); await shot(k, "klient-zustand");
await k.click("[data-testid=spaeter]"); await k.waitForSelector("[data-testid=weitermachen]");
ok((await k.textContent("[data-testid=weitermachen]")).includes("Zustand") && daten().assessments[0].belastung === 8, "Später: Tagesansicht mit offenem Schritt, die angefangene Seite ist gespeichert");
await shot(k, "klient-pause-tagesansicht");
await k.click("nav a:has-text('Fortschritt')"); await k.waitForSelector("[data-testid=fortschritt-kein-programm]");
ok(true, "Auch der Fortschritt öffnet mitten in den Fragen, ohne Umleitung");
await k.close();
const k2 = await handy(); // neues Fenster, wie am nächsten Morgen
await k2.goto(lena.link); await k2.click("a:has-text('Weitermachen')"); await k2.waitForURL(/assessment/);
ok(await k2.isChecked("input[name=belastung][value='8']"), "Fortsetzen an derselben Stelle mit der alten Antwort");
await weiter(k2); await skip(k2); await skip(k2);
ok(await schritt(k2) === "schritt-probleme", "Ort und Konstitution übersprungen");
await k2.click("label.chip:has-text('Geld wird knapp')"); await k2.click("label.chip:has-text('Kopf voll')"); await shot(k2, "klient-probleme"); await weiter(k2);
await k2.click("fieldset:has-text('Platz 1') label.chip:has-text('Kopf voll')"); await k2.click("fieldset:has-text('Platz 2') label.chip:has-text('Geld wird knapp')"); await shot(k2, "klient-rangfolge"); await weiter(k2);
await k2.click("fieldset:has-text('Kopf voll') label.chip:has-text('eine Hauptsache pro Tag')"); await shot(k2, "klient-erleichterung"); await weiter(k2);
await shot(k2, "klient-abschluss");
await k2.click("button[value=abschicken]"); await k2.waitForSelector("[data-testid=erster-tag]");
const tag = await k2.textContent("[data-testid=erster-tag]");
ok(await k2.isVisible("h1:has-text('eine Hauptsache pro Tag')") && tag.includes("offen") && tag.includes("noch kein Plan von deinem Coach"), "Erster Tag: eigener Schritt von Platz 1, Fehlendes offen, als eigene Wahl benannt");
ok(await k2.isVisible("[data-testid=warte-auf-coach]") && await k2.isVisible("h2:has-text('Nachricht an deinen Coach')"), "Erster Tag: Warten auf den Coach ist erklärt, Nachricht ist möglich");
await shot(k2, "klient-erster-tag");

// 4 Coach gibt frei, der Tag wird zur Journey
await coach.goto(base + "/coach");
ok(await coach.getAttribute("[data-testid=erst-link]", "data-da") === "ja", "Coach: Link gilt als angekommen, sobald die Klientin angefangen hat");
await shot(coach, "coach-antworten-da");
await coach.goto(lena.url + "?tab=ziele"); await coach.click("[data-testid=freigeben]"); await coach.waitForURL(/tab=journey/);
await coach.goto(base + "/coach");
ok(!(await coach.isVisible("[data-testid=erste-schritte]")), "Coach: nach der ersten Journey verschwinden die ersten Schritte");
await k2.goto(lena.link);
ok(await k2.isVisible("[data-testid=als-naechstes]") && !(await k2.isVisible("[data-testid=erster-tag]")), "Klientin: die freigegebene Journey löst den ersten Tag ab");
await shot(k2, "klient-journey");

// 5 Wer alles überspringt, kommt auch an
const tom = await anlegen("Tom Weber"), t = await handy();
await t.goto(tom.link); await t.check("input[name=einwilligung]"); await weiter(t);
let schritte = 0;
while (await schritt(t) !== "schritt-fertig") { await skip(t); if (++schritte > 20) ok(false, "Überspringen endet"); }
await t.click("button[value=abschicken]"); await t.waitForSelector("[data-testid=erster-tag]");
ok(await t.isVisible("h1:has-text('Schön, dass du da bist')"), `Alles übersprungen (${schritte} Seiten): Tagesansicht ohne erfundenen Inhalt`);
await shot(t, "klient-alles-uebersprungen");

// 6 Jeder Zweig führt auch dann zum Ziel, wenn er leer bleibt
for (const [titel, zweig] of [["Ziele erreichen", "zweig_ziel"], ["Zurück auf meine Baseline", "zweig_baseline"], ["Raus aus dem Alarm", "probleme"], ["Meinen Stand halten", "zweig_halten"]]) {
  const x = await anlegen("Test " + titel), p = await handy();
  await p.goto(x.link); await p.check("input[name=einwilligung]"); await weiter(p); await skip(p);
  await p.click(`label.kachel:has-text('${titel}')`); await weiter(p);
  const seiten = [];
  while (!["schritt-fertig", "schritt-vertiefen"].includes(await schritt(p))) { seiten.push(await schritt(p)); await skip(p); if (seiten.length > 20) ok(false, "Überspringen endet"); }
  if (await schritt(p) === "schritt-vertiefen") await druck(p, "button[value=kurz]");
  await p.click("button[value=abschicken]"); await p.waitForSelector("[data-testid=erster-tag]");
  ok(seiten.includes("schritt-" + zweig) && await p.isVisible("h1:has-text('Noch offen')"), `Zweig ${titel}: leer übersprungen, Tagesansicht ehrlich offen`);
  await p.close();
}
console.log(`ALLE ${n} PRÜFUNGEN GRÜN, ${bild} Bilder`);
await b.close();
