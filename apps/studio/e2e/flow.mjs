// E2E Bauschritt 1: Assessment nach Methode 05 und Doc 75 v2.0. Klient 390 px, Coach Desktop.
// Aufruf: node e2e/flow.mjs <screenshot-ordner>   (Server auf Port 3100, leere Datenablage)
import { chromium } from "playwright-core";
const out = process.argv[2], base = "http://localhost:3100";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const coach = await b.newPage({ viewport: { width: 1280, height: 900 } });
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png`, fullPage: true });
let n = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };

// Coach legt Klientin an
await coach.goto(base + "/coach");
await coach.fill("input[name=name]", "Lena Hoffmann");
await coach.fill("input[name=email]", "lena@example.com");
await coach.fill("textarea[name=goal]", "Wieder einen festen Tagesrhythmus finden und abends abschalten können.");
await coach.click("text=Klient anlegen >> nth=-1"); await coach.waitForURL(/\/coach\/clients\//);
const coachUrl = coach.url().split("?")[0];
ok(await coach.isVisible("h1:has-text('Lena Hoffmann')"), "Klientin angelegt");
ok(await coach.isVisible("text=Assessment: nicht begonnen"), "Status nicht begonnen");
const link = (await coach.textContent("[data-testid=client-link]")).trim();

// Klientin: Etappe 0
const k = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
const weiter = async (label = "Weiter") => { const cur = await k.getAttribute("form[data-testid]", "data-testid"); await k.click(`button:has-text('${label}')`); await k.waitForFunction(c => document.querySelector("form[data-testid]")?.getAttribute("data-testid") !== c, cur); };
await k.goto(link); await k.waitForURL(/assessment/);
ok(await k.isVisible("text=Willkommen, Lena"), "Assessment startet beim ersten Öffnen");
await shot(k, "11-assessment-willkommen");
await k.click("button:has-text('Weiter')"); await k.waitForSelector("p.warn");
ok(await k.isVisible("text=Bitte bestätige die Einwilligung"), "Ohne Einwilligung kein Weiter");
await k.click("label.choice:has-text('Als Klient und für mich selbst')");
await k.check("input[name=einwilligung]"); await k.check("input[name=gesundheitsdaten]");
await weiter();
// Etappe 1
ok(await k.isVisible("h1:has-text('Wo und wie du lebst')"), "Etappe 1 Ort");
await k.fill("input[name=wohnort]", "Köln");
await k.click("fieldset:has-text('Frierst du') label.chip:has-text('oft')");
await weiter();
// Etappe 2a Zustand
await k.click("fieldset:has-text('aufgedreht') label.chip:has-text('getrieben')");
await k.click("fieldset:has-text('Wie fühlt sich der Tag') label.chip:has-text('schwer')");
await k.click("fieldset:has-text('sortiert') label.chip:has-text('durcheinander')");
await k.fill("input[name=zustand_satz]", "Müde, aber ich will etwas ändern.");
await k.click("fieldset:has-text('Feuer') label.chip:has-text('Feuerlöschen')");
await k.click("fieldset:has-text('belastet dich') label.chip:has-text('Geld')");
await k.click("fieldset:has-text('belastet dich') label.chip:has-text('Arbeit')");
await shot(k, "12-assessment-zustand");
await weiter();
// Etappe 2b Last und Schlaf
await k.click("fieldset:has-text('Rhythmus') .scale-row label:has-text('8')");
await k.click("fieldset:has-text('Finanzen') .scale-row label:has-text('7')");
await k.click("fieldset:has-text('Körper') .scale-row label:has-text('4')");
await k.click("fieldset:has-text('Arbeit') .scale-row label:has-text('2')");
await k.fill("input[name=schlaf_bett]", "00:30"); await k.fill("input[name=schlaf_auf]", "07:15");
await k.fill("textarea[name=beschwerden]", "Verspannter Nacken.");
await shot(k, "13-assessment-last");
await weiter();
// Etappe 3 Rhythmus
ok(await k.isVisible("h1:has-text('Rhythmus')") && await k.isVisible("text=Bereich 1 von 9"), "Etappe 3 beginnt mit Rhythmus (Fundament zuerst)");
await k.fill("textarea[name=g1]", "Um 23 Uhr schlafen und morgens eine ruhige Stunde haben.");
await k.fill("textarea[name=g2]", "Abends hänge ich am Handy bis nach Mitternacht.");
await k.fill("textarea[name=g3]", "Morgens laufe ich gern.");
await k.fill("textarea[name=g4]", "Spätschichten zweimal pro Woche.");
await k.fill("textarea[name=g5]", "Ruhig und ausgeschlafen.");
await k.click("fieldset:has-text('Wo stehst du') label.chip:has-text('Alarm')");
await k.click("summary:has-text('Vertiefen')");
await k.fill("textarea[name=i_abendstoerer]", "Serien und Grübeln.");
await shot(k, "14-assessment-bereich-rhythmus");
await weiter("Speichern und weiter");
// Fortsetzbar: Seite neu laden landet auf Körper, Rhythmus ist gespeichert
await k.goto(link); await k.waitForURL(/assessment/);
ok(await k.isVisible("h1:has-text('Körper')"), "Fortsetzbar: nach Neuladen weiter bei Körper");
await k.fill("textarea[name=g2]", "Kaum Bewegung im Alltag.");
await k.click("fieldset:has-text('Wo stehst du') label.chip:has-text('Stabil')");
await weiter("Speichern und weiter");
await weiter("Speichern und weiter"); // Kopf leer
ok(await k.isVisible("h1:has-text('Finanzen')"), "Finanzen als vierter Bereich (Struktur)");
await k.fill("textarea[name=g2]", "Rechnungen stapeln sich, Rücklage reicht zwei Monate.");
await k.click("fieldset:has-text('Wo stehst du') label.chip:has-text('Alarm')");
await weiter("Speichern und weiter");
for (const name of ["Alltag und Pflichten", "Zuhause", "Beziehungen"]) { await k.waitForSelector(`h1:has-text('${name}')`); await weiter("Speichern und weiter"); }
await k.fill("textarea[name=g1]", "Eine Teamleitung in drei Jahren.");
await k.click("fieldset:has-text('Wo stehst du') label.chip:has-text('Wachstum')");
await weiter("Speichern und weiter");
ok(await k.isVisible("h1:has-text('Sinn und Spiritualität')"), "Neunter Bereich Sinn");
await k.fill("textarea[name=g1]", "Täglich meditieren.");
await k.uncheck("input[name=teilen]");
await weiter("Speichern und weiter");
// Etappe 4
await k.fill("input[name=wochenzeit_min]", "300");
await k.fill("textarea[name=non_negotiables]", "Sonntag gehört der Familie.");
await weiter();
ok(await k.isVisible("text=Fast geschafft"), "Abschlussseite");
ok(await k.locator("li:has-text('Sinn und Spiritualität') .pill:has-text('nicht geteilt')").count() === 1, "Abschluss zeigt nicht geteilten Bereich");
await shot(k, "15-assessment-abschluss");
await k.click("button:has-text('An meinen Coach schicken')");
await k.waitForSelector("[data-testid=warte-auf-coach]");
ok(true, "Klientin sieht Warte-Hinweis nach Abschicken");
await shot(k, "16-klient-wartet");

// Coach wertet aus
await coach.goto(base + "/coach");
ok(await coach.isVisible("text=Assessment auswerten"), "Coach-Liste zeigt Assessment auswerten");
await coach.goto(coachUrl + "?tab=assessment");
const rh = coach.locator("[data-testid=area-rhythm]");
ok(await rh.locator("text=Abends hänge ich am Handy bis nach Mitternacht.").count() === 1, "Coach sieht Antwort wörtlich (Rhythmus G2)");
ok(await rh.locator("text=Serien und Grübeln.").count() === 1, "Coach sieht Vertiefung");
ok(await coach.isVisible("[data-testid=nicht-geteilt-spirit]"), "Nicht geteilter Bereich ist verborgen");
ok(await coach.locator("[data-testid=area-spirit] >> text=Täglich meditieren.").count() === 0, "Antwort aus nicht geteiltem Bereich nicht sichtbar");
ok(await coach.isVisible("text=Verspannter Nacken."), "Coach sieht Beschwerden mit Einwilligung");
ok(await coach.isVisible("text=Klient und für sich selbst (Doppelrolle)"), "Doppelrolle sichtbar");
ok(await rh.locator("legend:has-text('Vorschlag S')").count() === 1, "Phasenvorschlag S für Rhythmus");
await shot(coach, "17-coach-assessment-alle-antworten");
await rh.locator("textarea[name=begruendung]").fill("Schlafmangel trägt alle anderen Bereiche.");
await rh.locator("button:has-text('Bereich speichern')").click(); await coach.waitForSelector("[data-testid=area-rhythm] .pill.S");
const fi = coach.locator("[data-testid=area-finance]");
await fi.locator("label.chip:has-text('S Stabilisieren')").click(); await fi.locator("button:has-text('Bereich speichern')").click();
await coach.waitForSelector("[data-testid=area-finance] .pill.S");
const wo = coach.locator("[data-testid=area-work]");
await wo.locator("label.chip:has-text('W Wachsen')").click(); await wo.locator("button:has-text('Bereich speichern')").click();
await coach.waitForSelector("[data-testid=area-work] .pill.W");
ok(true, "Phasen gesetzt: Rhythmus S, Finanzen S, Arbeit W");

// Ziele
await coach.goto(coachUrl + "?tab=ziele");
ok(await coach.isVisible("[data-testid=kapazitaet] >> text=240 Min"), "Kapazität 300 minus 20 Prozent = 240");
const addZiel = async (area, ziel, min, erwartet = "ok") => {
  await coach.goto(coachUrl + "?tab=ziele");
  const f = coach.locator(`[data-testid=neues-ziel-${area}]`);
  if (!(await f.isVisible())) await coach.click(`#area-${area} summary:has-text('Ziel-Kandidat hinzufügen')`);
  await f.locator("input[name=ziel]").fill(ziel); await f.locator("input[name=zeit_pro_woche_min]").fill(String(min));
  await f.locator("button:has-text('Ziel hinzufügen')").click();
  if (erwartet === "ok") await coach.waitForSelector(`#area-${area} summary:has-text("${ziel}")`);
  else await coach.waitForSelector(`[data-testid=fehler]:has-text("${erwartet}")`);
};
await addZiel("rhythm", "Bildschirmende 23 Uhr an 5 Abenden", 35);
await addZiel("rhythm", "Morgens 10 Minuten laufen", 70);
await addZiel("rhythm", "Abendnotiz 3 Zeilen", 21);
await addZiel("rhythm", "Viertes Ziel zu viel", 10, "höchstens 3 aktive Ziele");
ok(await coach.isVisible("text=höchstens 3 aktive Ziele"), "Regel: max. 3 aktive Ziele je Bereich");
await addZiel("work", "Bewerbung Teamleitung vorbereiten", 120, "nur ein Minimalziel");
ok(await coach.isVisible("text=nur ein Minimalziel"), "Regel: W-Bereich nur Minimalziel solange S existiert");
await addZiel("work", "Eine Stellenanzeige pro Woche lesen", 30);
await addZiel("finance", "Rechnungen sortieren, 2 pro Woche bezahlen", 60);
ok(await coach.isVisible("[data-testid=kapazitaet] >> text=216 Min"), "Aktive Ziele 216 Min");
await shot(coach, "18-coach-ziele-kapazitaet");
await coach.click("[data-testid=freigeben]"); await coach.waitForURL(/tab=journey/);
ok(await coach.isVisible("h3:has-text('Journey v1 für Lena')"), "Freigabe erzeugt erste Journey");
const titles = await coach.locator("ul.list li > span:first-child").allTextContents();
ok(titles[0].startsWith("Bildschirmende") && titles.at(-1).startsWith("Eine Stellenanzeige"), "Journey-Reihenfolge: S-Bereiche zuerst, W zuletzt");
await shot(coach, "19-coach-journey-erzeugt");

// Klientin sieht Journey
await k.goto(link);
ok(await k.isVisible("h1:has-text('Journey v1 für Lena')"), "Klientin sieht ihre Journey");
await k.click("button:has-text('Als erledigt markieren') >> nth=0"); await k.waitForSelector("text=Erledigt ✓");
await k.click(".ratings button:has-text('Passend')"); await k.waitForSelector(".ratings button:not(.ghost):has-text('Passend')");
await shot(k, "20-klient-journey");

// Akut bleibt verfügbar
await k.click("nav >> text=Akut"); await k.waitForSelector("h1:has-text('Was ist gerade los?')");
ok(await k.isVisible("text=0800 111 0 111"), "Akut mit Krisennummer");
await k.click(".scale-row label:has-text('8')"); await k.click("button:has-text('Los geht')");
await k.waitForSelector("ol.acute-steps"); await k.click(".scale-row label:has-text('4')");
await k.click("button:has-text('Fertig')"); await k.waitForSelector("text=Vorher 8, jetzt 4");

// Coach: Überblick, Notiz
await coach.goto(coachUrl);
ok(await coach.isVisible("text=1 Akut ungesehen"), "Coach sieht Akut im Überblick");
await shot(coach, "21-coach-ueberblick");
await coach.goto(coachUrl + "?tab=notizen");
await coach.fill("textarea[name=body]", "Erstgespräch: Schlaf zuerst, Finanzen parallel klein halten.");
await coach.click("button:has-text('Notiz speichern')"); await coach.waitForSelector("text=Erstgespräch: Schlaf zuerst");
ok(true, "Private Coach-Notiz gespeichert");
await k.goto(link);
ok(!(await k.isVisible("text=Erstgespräch: Schlaf zuerst")), "Klientin sieht Coach-Notiz nicht");
console.log("ALLE " + n + " PRÜFUNGEN GRÜN");
await b.close();
