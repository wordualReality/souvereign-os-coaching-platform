// E2E Journey-Builder (ARC-C13): Entwurf, Prüfung, Version, Klon, alte Datenablage, Doppeltipp, Menüleiste.
// Aufruf: ARCAVA_STUDIO_DATA=<Datenablage des Servers> node e2e/journey.mjs <screenshot-ordner>
// Server auf Port 3113 mit derselben Datenablage. Die Datei wird überschrieben, nur Testdaten verwenden.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { angemeldet } from "./anmelden.mjs";

const out = process.argv[2] || "/tmp/arcava-journey-shots";
const base = process.env.ARCAVA_STUDIO_URL || "http://localhost:3113";
const dataFile = process.env.ARCAVA_STUDIO_DATA;
if (!dataFile) { console.error("FAIL: ARCAVA_STUDIO_DATA fehlt"); process.exit(1); }
mkdirSync(out, { recursive: true });

let n = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const lies = () => JSON.parse(readFileSync(dataFile, "utf8"));
const t = "2026-12-01T08:00:00.000Z";

// Datenablage im Format vor Phasen und Versionen: kein journey_versions, keine phase_id, keine version.
const schritt = (id, title) => ({ id, title, body: "Anleitung " + title, video_url: null, minutes: 10 });
const altesProgramm = { id: "p-alt", title: "Abendruhe", description: "Aus der alten Ablage", created_at: t,
  steps: [schritt("s-a", "Licht dimmen"), schritt("s-b", "Handy weglegen"), schritt("s-c", "Drei Zeilen schreiben")] };
const klient = (id, name) => ({ id, name, email: "", goal: "Testdaten", access_token: "tok-" + id, created_at: t });
const assessment = id => ({ client_id: id, status: "freigegeben", areas: {}, coach: {}, ziele: [], e0: {}, e1: {}, e2: {}, e4: {}, journey_program_id: null });
const setzeAlt = () => writeFileSync(dataFile, JSON.stringify({
  clients: [klient("lena", "Lena Hoffmann"), klient("tom", "Tom Weber")],
  programs: [altesProgramm],
  assignments: [{ id: "z-1", client_id: "lena", program_id: "p-alt", assigned_at: t }],
  step_completions: [{ client_id: "lena", program_id: "p-alt", step_id: "s-a", completed_at: new Date().toISOString(), note: "", rating: "passend" }],
  messages: [], assessments: [assessment("lena"), assessment("tom")],
  coach_profile: { name: "Mara Berger", praxis: "Studio", fachrichtungen: ["personal_trainer"], zielgruppen: [], zielgruppe_text: "", methoden: "", tabellen_version: "test", updated_at: t },
}));
setzeAlt();

const b = angemeldet(await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--no-sandbox"],
}), dataFile);
const seite = (width, height, dpr = 2) => b.newPage({ viewport: { width, height }, deviceScaleFactor: dpr });
const coach = await seite(1280, 900);
const k = await seite(390, 844);
coach.setDefaultTimeout(8000); k.setDefaultTimeout(8000);
const bild = async name => {
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    await coach.setViewportSize({ width: w, height: h });
    const m = await coach.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    ok(m[0] <= m[1], name + " bei " + w + ": kein waagerechtes Scrollen");
    await coach.screenshot({ path: `${out}/${name}-${w}.png`, fullPage: true });
  }
  await coach.setViewportSize({ width: 1280, height: 900 });
};
const zustand = () => coach.textContent("[data-testid=zustand]");
const phase = i => coach.locator("[data-testid=phase]").nth(i);
const fuelleSchritt = async (i, { title, body = "", url = "", cadence = "einmalig", minutes = "" }) => {
  const f = phase(i).locator("[data-testid=neuer-schritt]");
  if (!(await f.isVisible())) await phase(i).locator("summary:has-text('Schritt hinzufügen')").click();
  await f.locator("input[name=title]").fill(title);
  await f.locator("textarea[name=body]").fill(body);
  await f.locator("input[name=video_url]").fill(url);
  await f.locator("select[name=cadence]").selectOption(cadence);
  await f.locator("input[name=minutes]").fill(minutes);
  await f.locator("button").click();
  await phase(i).locator("h3:has-text('" + title + "')").waitFor();
};
const veroeffentliche = async (erwartet = "veroeffentlicht") => { await coach.click("[data-testid=veroeffentlichen]"); await coach.waitForSelector("[data-testid=" + erwartet + "]"); };

// 1 Alte Datenablage
await k.goto(base + "/k/tok-lena");
ok(await k.isVisible("text=1 von 3 Schritten erledigt"), "Alte Ablage: Klientin sieht ihren Fortschritt");
ok(await k.locator("[data-testid=klient-phase]").count() === 0 && await k.locator("article").count() === 3, "Alte Ablage: keine künstliche Phase für die Klientin");
await coach.goto(base + "/coach/programs");
ok(await coach.isVisible("li:has-text('Abendruhe') >> text=Version 1"), "Alte Ablage: Programm erscheint als Version 1");
await coach.click("text=Abendruhe");
await coach.waitForSelector("[data-testid=version-ansicht]");
ok((await zustand()).includes("Veröffentlicht, Version 1") && await coach.locator("[data-testid=schritt]").count() === 3, "Alte Ablage: drei Schritte in einer Phase");
ok(await coach.locator("[data-testid=version-ansicht] form").count() === 0, "Veröffentlichte Version hat keine Eingabefelder");

// 2 Neuer Entwurf und Prüfung mit Fehlern
await coach.goto(base + "/coach/programs");
await coach.fill("input[name=title]", "Vier Wochen Klarheit");
await coach.fill("textarea[name=description]", "Ankommen, ordnen, dranbleiben.");
await coach.click("button:has-text('Journey anlegen')");
await coach.waitForSelector("[data-testid=neuer-schritt]");
const url = coach.url(); const jid = url.split("/").pop();
ok((await zustand()) === "Entwurf für Version 1", "Neue Journey startet als Entwurf");
await coach.goto(base + "/coach/clients/tom?tab=journey");
ok(await coach.locator("select[name=program_id] option:has-text('Vier Wochen Klarheit')").count() === 0, "Entwurf ist nicht zuweisbar");
await coach.goto(url);
await phase(0).locator("summary:has-text('Phase umbenennen')").click();
await phase(0).locator("[data-testid=phase-form] input[name=phase_title]").fill("Ankommen");
await phase(0).locator("[data-testid=phase-form] input[name=goal]").fill("Du kennst deinen Ausgangspunkt.");
await phase(0).locator("button:has-text('Phase speichern')").click();
await coach.waitForSelector("h2:has-text('Ankommen')");
await fuelleSchritt(0, { title: "Bestandsaufnahme", body: "Schreib auf, was dich gerade beschäftigt.", url: "https://youtu.be/kaputt!", minutes: "20" });
await fuelleSchritt(0, { title: "Morgens drei Atemzüge", body: "Noch vor dem Handy.", cadence: "taeglich", minutes: "2" });
await coach.fill("[data-testid=neue-phase] input[name=phase_title]", "Ordnen");
await coach.click("button:has-text('Phase hinzufügen')");
await coach.waitForSelector("h2:has-text('Ordnen')");
await coach.fill("[data-testid=angaben] input[name=title]", "");
await coach.click("button:has-text('Angaben speichern')");
await coach.waitForSelector("h1:has-text('Ohne Titel')");
ok(await coach.locator("[data-testid^=fehler-]").count() === 0, "Vor der Prüfung stehen keine Fehler da");
await veroeffentliche("pruefung");
ok(await coach.locator("[data-testid=pruefung] li").count() === 3, "Prüfung nennt drei Stellen");
ok(await coach.locator("[data-testid=angaben] >> text=Der Journey fehlt ein Titel").count() === 1, "Fehler zum Titel steht am Titel");
ok(await phase(1).locator("[data-testid=fehler-phase]:has-text('Ordnen')").count() === 1, "Fehler zur leeren Phase steht an der Phase");
ok(await coach.locator("[data-testid=schritt]:has-text('Bestandsaufnahme') [data-testid=fehler-schritt]").count() === 1, "Fehler zum Videolink steht am Schritt");
ok(!lies().programs.some(p => p.id === jid), "Mit Fehlern wird nichts veröffentlicht");
await bild("1-pruefung-mit-fehlern");

// Phase ohne Phasen: eigene Meldung
await phase(1).locator("summary:has-text('Phase umbenennen')").click();
await phase(1).locator("button:has-text('Phase entfernen')").click();
await coach.waitForSelector("h2:has-text('Ordnen')", { state: "detached" });
ok(await coach.locator("[data-testid=phase]").count() === 1, "Leere Phase lässt sich entfernen");

// 3 Fehler beheben, sortieren, veröffentlichen
await coach.fill("[data-testid=angaben] input[name=title]", "Vier Wochen Klarheit");
await coach.click("button:has-text('Angaben speichern')");
await coach.waitForSelector("h1:has-text('Vier Wochen Klarheit')");
const s1 = coach.locator("[data-testid=schritt]:has-text('Bestandsaufnahme')");
await s1.locator("summary").click();
await s1.locator("input[name=video_url]").fill("javascript:alert(1)");
await s1.locator("button:has-text('Schritt speichern')").click();
await coach.waitForTimeout(400);
ok(await coach.locator("[data-testid=fehler-schritt]").count() === 1, "javascript-Adresse gilt als ungültiger Link");
if (!(await s1.locator("input[name=video_url]").isVisible())) await s1.locator("summary").click();
await s1.locator("input[name=video_url]").fill("https://youtu.be/dQw4w9WgXcQ");
await s1.locator("select[name=cadence]").selectOption("woechentlich");
await s1.locator("button:has-text('Schritt speichern')").click();
await coach.waitForSelector("[data-testid=schritt] iframe");
ok(await coach.locator("[data-testid^=fehler-]").count() === 0, "Behobene Fehler verschwinden");
ok((await s1.locator("select[name=cadence]").inputValue()) === "woechentlich" && await s1.locator(".pill:has-text('einmal pro Woche')").count() === 1, "Kadenz ist gespeichert und bleibt ausgewählt");
await coach.click("[aria-label='Morgens drei Atemzüge nach oben']");
await coach.waitForSelector("[data-testid=schritt]:first-child h3:has-text('1. Morgens drei Atemzüge')");
ok(true, "Schritt lässt sich nach oben schieben");
await coach.fill("[data-testid=neue-phase] input[name=phase_title]", "Dranbleiben");
await coach.click("button:has-text('Phase hinzufügen')");
await coach.waitForSelector("h2:has-text('Dranbleiben')");
await fuelleSchritt(1, { title: "Wochenrückblick", body: "Was hat getragen?", cadence: "woechentlich", minutes: "15" });
await bild("2-entwurf");
await veroeffentliche();
ok((await zustand()) === "Veröffentlicht, Version 1" && await coach.isVisible("[data-testid=veroeffentlicht]"), "Version 1 ist veröffentlicht");

// 4 Zuweisen, Klient arbeitet
await coach.goto(base + "/coach/clients/tom?tab=journey");
await coach.selectOption("select[name=program_id]", { label: "Vier Wochen Klarheit" });
await coach.click("button:has-text('Zuweisen')");
await coach.waitForSelector("h3:has-text('Vier Wochen Klarheit')");
await k.goto(base + "/k/tok-tom");
ok(await k.isVisible("[data-testid=als-naechstes] >> text=Morgens drei Atemzüge"), "Klient sieht den ersten Schritt der Journey");
ok(await k.isVisible("[data-testid=als-naechstes] >> text=täglich") && (await k.textContent("[data-testid=naechstes-woher]")).includes("Phase „Ankommen“"), "Karte nennt Kadenz und Phase");
const staende = () => k.locator("[data-testid=klient-phase]").evaluateAll(l => l.map(x => x.dataset.stand + (x.open ? "+" : "-")).join());
ok((await staende()) === "jetzt+,spaeter-", "Erste Phase ist dran und offen, die spätere ist zugeklappt");
ok(await k.isVisible("[data-testid=klient-phase] >> text=Du kennst deinen Ausgangspunkt."), "Ziel der Phase steht dabei");
await k.click("[data-testid=klient-phase] summary:has-text('Dranbleiben')");
ok(await k.isVisible("article:has-text('Wochenrückblick') >> text=einmal pro Woche"), "Spätere Phase lässt sich öffnen und zeigt die Kadenz");
await k.screenshot({ path: `${out}/7-klient-phasen-390.png`, fullPage: true });
await k.click("[data-testid=naechstes-erledigt]");
await k.waitForSelector("[data-testid=als-naechstes] >> text=Bestandsaufnahme");
await k.click("[data-testid=klient-phase] summary:has-text('Dranbleiben')");
await k.waitForTimeout(800);
await k.click("[data-testid=naechstes-erledigt]");
await k.waitForSelector("[data-testid=als-naechstes] >> text=Wochenrückblick");
ok((await staende()) === "geschafft+,jetzt+", "Phase geschafft: Die nächste geht von selbst auf, die Bewertung bleibt erreichbar");
await k.goto(base + "/k/tok-tom/fortschritt");
const pf = await k.locator("[data-testid=phasen-fortschritt] li").allTextContents();
ok(pf.length === 2 && pf[0].includes("2 von 2") && pf[1].includes("0 von 1"), "Fortschritt zeigt den Stand je Phase");
await k.screenshot({ path: `${out}/8-klient-fortschritt-390.png`, fullPage: true });
await k.goto(base + "/k/tok-tom");
await k.click("article:has-text('Bestandsaufnahme') button:has-text('Erledigt')");
await k.waitForSelector("text=1 von 3 Schritten erledigt");

// 5 Neue Version: v1 bleibt, Klient bleibt auf v1, Umstellen behält Erledigtes
const v1 = JSON.stringify(lies().journey_versions.find(v => v.journey_id === jid && v.version === 1));
await coach.goto(url);
await coach.click("button:has-text('Bearbeiten')");
await coach.waitForSelector("[data-testid=neue-phase]");
ok((await zustand()) === "Entwurf für Version 2", "Bearbeiten öffnet einen Entwurf für Version 2");
await fuelleSchritt(1, { title: "Eine Sache weglassen", cadence: "mehrmals_woche" });
const s2 = coach.locator("[data-testid=schritt]:has-text('Bestandsaufnahme')");
await s2.locator("summary").click();
await s2.locator("select[name=phase_id]").selectOption({ label: "Dranbleiben" });
await s2.locator("input[name=title]").fill("Bestandsaufnahme neu");
await s2.locator("button:has-text('Schritt speichern')").click();
await phase(1).locator("h3:has-text('Bestandsaufnahme neu')").waitFor();
ok(true, "Schritt wechselt die Phase");
await k.goto(base + "/k/tok-tom");
ok(await k.isVisible("text=1 von 3 Schritten erledigt") && await k.locator("text=Bestandsaufnahme neu").count() === 0, "Klient sieht vom Entwurf nichts");
await veroeffentliche();
ok((await zustand()) === "Veröffentlicht, Version 2", "Version 2 ist veröffentlicht");
ok(JSON.stringify(lies().journey_versions.find(v => v.journey_id === jid && v.version === 1)) === v1, "Version 1 ist unverändert gespeichert");
await k.goto(base + "/k/tok-tom");
ok(await k.isVisible("text=1 von 3 Schritten erledigt") && await k.locator("text=Eine Sache weglassen").count() === 0, "Klient behält Version 1");
await coach.goto(base + "/coach/clients/tom?tab=journey");
ok((await coach.textContent("[data-testid=klient-version]")) === "Version 1, neu: Version 2", "Coach sieht beim Klienten, dass es eine neue Version gibt");
await coach.goto(url);
await bild("3-version-2");
await coach.click("button:has-text('Auf Version 2 umstellen')");
await coach.waitForSelector("[data-testid=klienten] >> text=Version 2, 1 von 4 erledigt");
ok(true, "Umstellen behält den erledigten Schritt");
await k.goto(base + "/k/tok-tom");
ok(await k.isVisible("text=1 von 4 Schritten erledigt") && await k.locator("h2:has-text('Eine Sache weglassen')").count() === 1, "Klient sieht Version 2 mit seinem Fortschritt");
await k.screenshot({ path: `${out}/4-klient-version-2-390.png`, fullPage: true });
await coach.goto(url + "?version=1");
ok((await zustand()) === "Veröffentlicht, Version 1" && await coach.locator("[data-testid=schritt]").count() === 3, "Version 1 bleibt ansehbar");
ok((await coach.goto(url + "?version=9")).status() === 404, "Unbekannte Version liefert Seite nicht gefunden");

// 6 Klon ist unabhängig
await coach.goto(url);
await coach.click("button:has-text('Als Vorlage klonen')");
await coach.waitForSelector("[data-testid=herkunft]");
const klonId = coach.url().split("/").pop().split("?")[0];
ok(klonId !== jid && (await zustand()) === "Entwurf für Version 1", "Klon ist ein eigener Entwurf");
const st = lies(); const klon = st.journey_drafts.find(d => d.journey_id === klonId); const original = st.programs.find(p => p.id === jid);
const ids = new Set([...original.steps, ...original.phases].map(x => x.id));
ok(klon.steps.length === 4 && ![...klon.steps, ...klon.phases].some(x => ids.has(x.id)), "Klon hat alle Schritte mit eigenen IDs");
ok(klon.steps.every(x => klon.phases.some(p => p.id === x.phase_id)), "Schritte des Klons hängen an den Phasen des Klons");
await phase(0).locator("summary:has-text('Schritt bearbeiten')").first().click();
await phase(0).locator("[data-testid=schritt] button:has-text('Schritt entfernen')").first().click();
await coach.waitForFunction(() => document.querySelectorAll("[data-testid=schritt]").length === 3);
ok(JSON.stringify(lies().programs.find(p => p.id === jid)) === JSON.stringify(original), "Änderung am Klon lässt das Original unberührt");
await coach.goto(base + "/coach/programs");
ok(await coach.locator("[data-testid=journeys] > li").count() === 3, "Bibliothek zeigt drei Journeys");
await bild("5-bibliothek");
await coach.goto(base + "/coach/programs/" + klonId);
await coach.click("summary:has-text('Entwurf verwerfen')");
await coach.click("button:has-text('Entwurf endgültig verwerfen')");
await coach.waitForFunction(() => document.querySelectorAll("[data-testid=journeys] > li").length === 2);
ok(true, "Entwurf ohne Version verschwindet nach dem Verwerfen");

// 7 Dashboard rechnet mit der Version des Klienten
const vor10 = new Date(Date.now() - 10 * 864e5).toISOString();
const dash = lies();
dash.assignments = [{ id: "z-9", client_id: "tom", program_id: jid, version: 1, assigned_at: vor10 }];
// Nur einmalige Schritte: Ein täglicher Schritt, der zehn Tage liegen bleibt, ist seit alltag.mjs zu Recht ein Hinweis.
dash.journey_versions.find(v => v.journey_id === jid && v.version === 1).steps.forEach(x => { x.cadence = "einmalig"; });
dash.step_completions = dash.journey_versions.find(v => v.journey_id === jid && v.version === 1).steps.map(x => ({ client_id: "tom", program_id: jid, step_id: x.id, completed_at: vor10, note: "" }));
writeFileSync(dataFile, JSON.stringify(dash));
await coach.goto(base + "/coach");
ok(await coach.isVisible("[data-testid=niemand-braucht]"), "Fertig mit Version 1: kein Hinweis wegen neuer Schritte in Version 2");

// 8 Doppeltipp auf Erledigt, mit verschiedenen Abständen
for (const [name, sel] of [["Karte", "[data-testid=naechstes-erledigt]"], ["Liste", "article:has-text('Handy weglegen') button:has-text('erledigt')"]]) {
  for (const abstand of [0, 60, 150, 300]) {
    setzeAlt();
    await k.goto(base + "/k/tok-lena");
    await k.locator(sel).scrollIntoViewIfNeeded();
    const r = await k.locator(sel).boundingBox();
    const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
    await k.mouse.click(x, y); await k.waitForTimeout(abstand); await k.mouse.click(x, y);
    await k.waitForTimeout(700);
    ok(lies().step_completions.map(c => c.step_id).join() === "s-a,s-b", "Doppeltipp " + name + " mit " + abstand + " ms: genau ein Schritt erledigt");
  }
}
await k.waitForTimeout(800);
await k.click("article:has-text('Handy weglegen') button:has-text('Erledigt')");
await k.waitForSelector("text=1 von 3 Schritten erledigt");
ok(lies().step_completions.length === 1, "Ein bewusster Tipp öffnet den Schritt wieder");

// 9 Menüleiste des Coaches
for (const w of [320, 390, 768, 1280]) {
  await coach.setViewportSize({ width: w, height: 844 });
  await coach.goto(base + "/coach");
  const rechts = await coach.locator("nav.coach-top a").evaluateAll(a => Math.max(...a.map(x => x.getBoundingClientRect().right)));
  const m = await coach.evaluate(() => document.documentElement.scrollWidth);
  ok(rechts <= w && m <= w, "Menüleiste passt bei " + w + " Pixel");
  if (w === 390) await coach.screenshot({ path: `${out}/6-menueleiste-390.png` });
}

console.log("ALLE " + n + " PRÜFUNGEN GRÜN");
await b.close();
