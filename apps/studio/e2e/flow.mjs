// E2E: Coach-Profil und Einstieg nach Doc 75A v1.2, Vollversion nach Doc 75 v2.0 / Methode 05. Klient 390 px, Coach Desktop.
// Aufruf: node e2e/flow.mjs <screenshot-ordner>   (Server auf Port 3100, leere Datenablage)
import { chromium } from "playwright-core";
import { angemeldet, klientAdresse } from "./anmelden.mjs";
const out = process.argv[2], base = "http://localhost:3100";
const dataFile = process.env.ARCAVA_STUDIO_DATA;
const b = angemeldet(await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] }), dataFile);
const coach = await b.newPage({ viewport: { width: 1280, height: 900 } });
// Kein Text läuft aus einer Kachel, einem Chip oder einer Taste, und keine Seite scrollt quer (Aydin 19.12.: "Text lief aus den Kacheln").
const ueberlauf = [];
const pruefeUeberlauf = async (p, n) => {
  const funde = await p.evaluate(() => {
    const f = [];
    if (document.documentElement.scrollWidth > window.innerWidth + 1) f.push(`Seite scrollt quer: ${document.documentElement.scrollWidth} > ${window.innerWidth}`);
    for (const el of document.querySelectorAll("label.kachel, label.chip, label.choice, button, .pill, a.button")) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const t = (el.textContent || "").trim().slice(0, 40);
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) f.push(`Inhalt größer als Feld: "${t}"`);
      if (r.right > window.innerWidth + 1 || r.left < -1) f.push(`Feld ragt aus dem Bildschirm: "${t}"`);
      for (const k of el.querySelectorAll("strong, span, small, em")) {
        const kr = k.getBoundingClientRect();
        if (kr.width && (kr.right > r.right + 1 || kr.left < r.left - 1 || kr.bottom > r.bottom + 1 || kr.top < r.top - 1)) f.push(`Text ragt aus dem Feld: "${t}"`);
      }
    }
    return [...new Set(f)];
  });
  for (const x of funde) ueberlauf.push(`${n}: ${x}`);
};
const shot = async (p, n) => { await pruefeUeberlauf(p, n); return p.screenshot({ path: `${out}/${n}.png`, fullPage: true }); };
let n = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };

// Coach-Profil zuerst (P1)
await coach.goto(base + "/coach"); await coach.waitForURL(/\/coach\/profil/);
ok(true, "Ohne Profil landet der Coach im Coach-Profil");
await coach.fill("input[name=name]", "Mara Berger"); await coach.fill("input[name=praxis]", "Studio Kraft und Atem");
await coach.click("label.kachel:has-text('Personal Trainer')"); await coach.click("label.kachel:has-text('Atemarbeit')");
await coach.click("label.chip:has-text('Regulation')");
await coach.click("button:has-text('Profil speichern')"); await coach.waitForSelector("[data-testid=profil-gespeichert]");
const frei = await coach.textContent("[data-testid=freigeschaltet]");
ok(frei.includes("Kraft") && frei.includes("Atem aktivierend") && frei.includes("Akut") && !frei.includes("Phytotherapie"), "Fachrichtung schaltet passende KDB-Familien frei, andere nicht");
ok(frei.includes("bleiben gesperrt"), "Ohne Heilkunde-Zulassung bleiben Heilkundefragen gesperrt");
const zg = await coach.locator("label.chip:has(input[name=zielgruppe])").allTextContents();
ok(zg.join("|") === "Männer nach Trennung|Männer nach Burnout|Regulation|spirituelle Themen|Trauma", "Zielgruppen nur aus dem Archiv (75A v1.2 P1), keine erfundenen Einträge");
ok(frei.includes("Körper") && !/\bbody\b|\brhythm\b/.test(frei), "Schwerpunkt-Bereiche auf Deutsch, keine Systemnamen");
await shot(coach, "30-coach-profil");

// Coach legt Klientin an
await coach.goto(base + "/coach");
await coach.fill("input[name=name]", "Lena Hoffmann");
await coach.fill("input[name=email]", "lena@example.com");
await coach.fill("textarea[name=goal]", "Wieder einen festen Tagesrhythmus finden und abends abschalten können.");
await coach.click("text=Klient anlegen >> nth=-1"); await coach.waitForURL(/\/coach\/clients\//);
const coachUrl = coach.url().split("?")[0];
ok(await coach.isVisible("h1:has-text('Lena Hoffmann')"), "Klientin angelegt");
ok(await coach.isVisible("text=Assessment: nicht begonnen"), "Status nicht begonnen");
const link = klientAdresse(coach.url(), dataFile);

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
// P2 Personenprofil
ok(await k.isVisible("h1:has-text('Wer bist du?')"), "Personenprofil kommt nach der Einwilligung");
await k.fill("textarea[name=satz]", "Ich arbeite im Büro von 9 bis 5 und habe zwei Kinder.");
await k.click("button:has-text('Vorschlag aus meinem Satz')"); await k.waitForSelector("[data-testid=profil-vorschlag]");
ok(await k.isChecked("input[name=life_phase][value=office_fixed]") && await k.isChecked("input[name=household][value=children]"), "Vorschlag aus dem Satz: Büro, mit Kindern (Vertrag v1)");
await k.click("fieldset:has-text('Alter') label.chip:has-text('36 bis 45')");
const spalten = await k.evaluate(() => Math.min(...[...document.querySelectorAll(".kacheln.klein")].map(g => getComputedStyle(g).gridTemplateColumns.split(" ").length)));
ok(spalten >= 2, "Kleine Kacheln stehen am Handy (390) in zwei Spalten, nicht untereinander");
await shot(k, "31-klient-profil");
await weiter();
// Ausgangslage
ok(await k.isVisible("h1:has-text('Was willst du gerade?')"), "Ausgangslage mit vier Kacheln");
await shot(k, "32-klient-ausgangslage");
await k.click("label.kachel:has-text('Ziele erreichen')"); await weiter();
await k.click("fieldset:has-text('Wie belastet') .scale-row label:has-text('4')");
await k.click(".feld-zelle[title='Energie 3, angenehm 3']");
await k.click("fieldset:has-text('Was meldet') label.chip:has-text('frisch')");
await k.click("fieldset:has-text('Wo zieht') label.chip:has-text('Nacken')");
await shot(k, "33-klient-zustand-feld");
await weiter();
ok(!(await k.isVisible("[data-testid=alarm-angebot]")), "Bei Belastung 4 kein Alarm-Angebot");
await k.fill("input[name=wohnort]", "Köln");
await k.click("fieldset:has-text('Wetter') label.chip:has-text('ja')");
await k.click("fieldset:has-text('Kälte') label.chip:has-text('friere schnell')");
await weiter();
ok(await k.locator("fieldset.scale:has(label.choice)").count() === 10, "Dosha-Kurzform mit 10 Fragen");
const fs = k.locator("fieldset.scale:has(label.choice)");
for (let i = 0; i < 10; i++) await fs.nth(i).locator("label.choice").nth(i < 7 ? 1 : 0).click();
await shot(k, "34-klient-dosha-kurz");
await weiter();
ok(await k.isVisible("h1:has-text('Dein Ziel')"), "Zweig A: Ziel");
await k.click("label.chip:has-text('Klimmzüge schaffen')");
await k.fill("input[name=start]", "5"); await k.fill("input[name=zielwert]", "100"); await k.fill("input[name=einheit]", "Wiederholungen");
await k.click("fieldset:has-text('Wochen') label.chip:has-text('12 Wochen')");
await k.click("fieldset:has-text('Tage pro Woche') label.chip >> text='3'");
await shot(k, "35-klient-zweig-ziel");
await weiter();
ok(await k.isVisible("h1:has-text('Was läuft schon von selbst?')"), "Frage nach dem, was schon läuft");
await k.click("label.chip:has-text('Die Grundlagen laufen')");
await weiter();
ok(await k.isVisible("h1:has-text('Fragen deines Coaches')") && await k.isVisible("text=Trainingserfahrung"), "Fachfragen aus dem Coach-Profil");
await k.click("fieldset:has-text('Trainingserfahrung') label.chip:has-text('unter 1 Jahr')");
await k.click("fieldset:has-text('zur Verfügung') label.chip:has-text('Klimmzugstange')");
await k.fill("input[name=f_at_warnzeichen]", "Schwindel bei Wim Hof");
await weiter();
ok(await k.isVisible("h1:has-text('Das reicht für den Start')"), "Vertiefen ist freiwillig");
await weiter("Ausführlich weitermachen");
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
await k.goto(link);
ok((await k.textContent("[data-testid=weitermachen]")).includes("Körper"), "Mitten in den Fragen zeigt der Link die Tagesansicht mit dem offenen Schritt daneben");
await k.click("a:has-text('Weitermachen')"); await k.waitForURL(/assessment/);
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
await k.fill("input[name=wochenzeit_min]", "400");
await k.fill("textarea[name=non_negotiables]", "Sonntag gehört der Familie.");
await weiter();
ok(await k.isVisible("h1:has-text('Muster (freiwillig)')"), "Etappe 5 Muster freiwillig");
await k.fill("textarea[name=m_schleifen]", "Serien bis spät.");
await weiter();
ok(await k.locator("fieldset.scale:has(label.choice), fieldset.scale:has(label.chip)").count() === 25, "Konstitution komplett: 20 weitere plus 5 Gleichgewicht");
await weiter();
ok(await k.isVisible("text=Fertig für den Start"), "Abschlussseite");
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
ok(!(await coach.isVisible("text=Verspannter Nacken.")) && await coach.isVisible("text=Nur mit Heilkunde-Zulassung sichtbar"), "Beschwerden ohne Heilkunde-Zulassung nur als Hinweis");
const ein = await coach.textContent("[data-testid=einstieg]");
ok(ein.includes("A Ziele erreichen") && ein.includes("Klimmzüge schaffen") && ein.includes("von 5 auf 100"), "Coach sieht Ausgangslage und Ziel");
ok(ein.includes("Büro") && ein.includes("Pitta") && ein.includes("Vorschlag Sattva"), "Coach sieht Profil, Konstitution und Guna-Vorschlag");
ok(ein.includes("Schwindel bei Wim Hof") && ein.includes("unter 1 Jahr"), "Coach sieht Fachfragen");
ok(await coach.isVisible("text=Klient und für sich selbst (Doppelrolle)"), "Doppelrolle sichtbar");
ok(await rh.locator("legend:has-text('Vorschlag S')").count() === 1, "Phasenvorschlag S für Rhythmus");
await shot(coach, "17-coach-assessment-alle-antworten");
await rh.locator("textarea[name=begruendung]").fill("Schlafmangel trägt alle anderen Bereiche.");
await rh.locator("button:has-text('Bereich speichern')").click(); await coach.waitForSelector("[data-testid=area-rhythm] .pill.S");
const fi = coach.locator("[data-testid=area-finance]");
await fi.locator("label.chip:has-text('S Alarm, stabilisieren')").click(); await fi.locator("button:has-text('Bereich speichern')").click();
await coach.waitForSelector("[data-testid=area-finance] .pill.S");
const wo = coach.locator("[data-testid=area-work]");
await wo.locator("label.chip:has-text('W Wachstum, wachsen')").click(); await wo.locator("button:has-text('Bereich speichern')").click();
await coach.waitForSelector("[data-testid=area-work] .pill.W");
ok(true, "Phasen gesetzt: Rhythmus S, Finanzen S, Arbeit W");

// Ziele
await coach.goto(coachUrl + "?tab=ziele");
ok(await coach.isVisible("[data-testid=kapazitaet] >> text=320 Min"), "Kapazität 400 minus 20 Prozent = 320");
ok(await coach.isVisible("#area-body summary:has-text('Klimmzüge schaffen von 5 auf 100 Wiederholungen in 12 Wochen')"), "Ziel aus Zweig A vorbefüllt");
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
ok(await coach.isVisible("[data-testid=kapazitaet] >> text=276 Min"), "Aktive Ziele 276 Min");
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
// Zweite Klientin: Zweig C Alarm, Schichtarbeit
await coach.goto(base + "/coach");
await coach.fill("input[name=name]", "Tom Weber");
await coach.click("text=Klient anlegen >> nth=-1"); await coach.waitForURL(/\/coach\/clients\//);
const tomUrl = coach.url().split("?")[0];
const tomLink = klientAdresse(coach.url(), dataFile);
await k.goto(tomLink); await k.waitForURL(/assessment/);
await k.check("input[name=einwilligung]"); await weiter();
await k.fill("textarea[name=satz]", "Ich bin Elektriker auf der Baustelle und arbeite Schicht.");
await k.click("button:has-text('Vorschlag aus meinem Satz')"); await k.waitForSelector("[data-testid=profil-vorschlag]");
ok(await k.isChecked("input[name=life_phase][value=shift_physical]"), "Vorschlag: Schicht oder körperliche Arbeit");
await weiter();
await k.click("label.kachel:has-text('Ziele erreichen')"); await weiter();
await k.click("fieldset:has-text('Wie belastet') .scale-row label:has-text('9')");
await k.click(".feld-zelle[title='Energie 4, angenehm 0']");
await weiter();
ok(await k.isVisible("[data-testid=alarm-angebot]"), "Belastung 9 bietet Alarm an, ohne zu zwingen");
await shot(k, "36-klient-alarm-angebot");
await k.click("button:has-text('Zu Alarm wechseln')"); await k.waitForSelector("[data-testid=alarm-angebot]", { state: "detached" });
ok((await k.textContent(".schrittinfo")).includes("C Raus aus dem Alarm"), "Zweig gewechselt zu Alarm");
await weiter();
await weiter(); // Dosha-Kurzform übersprungen, im Alarm erlaubt
ok(await k.isVisible("h1:has-text('Was belastet dich gerade?')") && await k.isVisible("text=Schichtwechsel bringt Schlaf durcheinander"), "Problemliste mit Kacheln aus dem Profil Schicht");
await k.click("label.chip:has-text('Schichtwechsel')"); await k.click("label.chip:has-text('Geld wird knapp')");
await k.click("label.chip:has-text('Post und Fristen liegen')"); await k.click("label.chip:has-text('Kopf voll')");
await shot(k, "37-klient-alarm-probleme");
await weiter();
await k.click("fieldset:has-text('Platz 1') label.chip:has-text('Geld wird knapp')");
await k.click("fieldset:has-text('Platz 2') label.chip:has-text('Schichtwechsel')");
await k.click("fieldset:has-text('Platz 3') label.chip:has-text('Post und Fristen')");
await weiter();
await k.click("fieldset:has-text('Geld wird knapp') label.chip:has-text('eine offene Rechnung klären')");
await k.click("fieldset:has-text('Schichtwechsel') label.chip:has-text('Schlafzeit je Schicht festlegen')");
await k.fill("input[name=eigen_post_fristen]", "Montag 15 Minuten Post");
await shot(k, "38-klient-alarm-erleichterung");
await weiter();
ok(await k.isVisible("text=Fertig für den Start") && !(await k.isVisible("text=Ausführlich weitermachen")), "Im Alarm keine Vollversion, direkt Abschluss");
await k.click("button:has-text('An meinen Coach schicken')"); await k.waitForSelector("[data-testid=warte-auf-coach]");
await coach.goto(tomUrl);
const ub = await coach.textContent("main");
ok(ub.includes("C Raus aus dem Alarm") && ub.includes("Geld wird knapp: eine offene Rechnung klären"), "Coach sieht drei Akutprobleme im Überblick");
await shot(coach, "39-coach-alarm-ueberblick");
await coach.goto(tomUrl + "?tab=ziele");
ok(await coach.isVisible("text=nicht erhoben"), "Kapazität im Alarm nicht erhoben");
await coach.click("[data-testid=freigeben]"); await coach.waitForURL(/tab=journey/); await coach.waitForSelector("h3:has-text('Journey v1 für Tom')");
const tt = await coach.locator("ul.list li > span:first-child").allTextContents();
ok(tt.length === 3 && tt[0].startsWith("eine offene Rechnung klären"), "Journey Woche 1 aus drei Akutproblemen");
await shot(coach, "40-coach-alarm-journey");

if (ueberlauf.length) { console.error("FAIL: Überlauf auf " + ueberlauf.length + " Stellen\n" + ueberlauf.join("\n")); process.exit(1); }
n++; console.log("OK: Kein Text läuft aus Kachel, Chip oder Taste, keine Seite scrollt quer (alle Bildschirme)");
console.log("ALLE " + n + " PRÜFUNGEN GRÜN");
await b.close();
