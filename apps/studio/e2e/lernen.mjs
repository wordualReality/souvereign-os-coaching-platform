// E2E: Methodenangebot des Coaches (Doc 104, P17). Server auf Port 3125 mit ARCAVA_KDB=<Testordner>.
// Aufruf: ARCAVA_STUDIO_DATA=<Datenablage des Servers> node e2e/lernen.mjs <screenshot-ordner>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { angemeldet } from "./anmelden.mjs";
const out = process.argv[2] ?? "e2e-bilder", base = "http://localhost:3125", ablage = process.env.ARCAVA_STUDIO_DATA;
if (!ablage) { console.error("FAIL: ARCAVA_STUDIO_DATA fehlt"); process.exit(1); }
mkdirSync(out, { recursive: true });
const T = x => `[data-testid=${x}]`, lies = () => JSON.parse(readFileSync(ablage, "utf8"));
const klient = (id, name) => ({ id, name, email: "", goal: "", access_token: "tok-" + id, created_at: "2026-12-01T10:00:00Z" });
// Ablage ohne lernwahlen und ohne lernen im Profil, wie vor P17.
writeFileSync(ablage, JSON.stringify({ clients: [klient("tom", "Tom Brandt"), klient("lena", "Lena Hoffmann")], programs: [],
  assessments: ["tom", "lena"].map(id => ({ client_id: id, status: "freigegeben", areas: {}, coach: {}, ziele: [], e0: { einwilligung: "2026-12-01T10:00:00Z" }, e1: { zeitzone: "Europe/Berlin" }, e2: {}, e4: { wochenzeit_min: 100 }, journey_program_id: null })),
  coach_profile: { name: "Mara Berger", praxis: "Studio Kraft", fachrichtungen: ["yoga"], zielgruppen: [], zielgruppe_text: "", methoden: "Mein freier Text", tabellen_version: "", updated_at: "2026-12-01T10:00:00Z" } }));
const b = angemeldet(await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--no-sandbox"] }), ablage);
let n = 0;
const ok = (x, m) => { if (!x) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const bild = async (p, name) => { ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + " scrollt nicht quer"); await p.screenshot({ path: `${out}/${name}.png`, fullPage: true }); };
const gross = { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }, klein = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 };
const coach = await b.newPage(gross), k = await b.newPage(klein);
coach.setDefaultTimeout(10000); k.setDefaultTimeout(10000);
const bis = async (f, m) => { for (let i = 0; i < 50; i++) { if (f()) return ok(true, m); await new Promise(r => setTimeout(r, 100)); } ok(false, m); };
const lernen = () => lies().coach_profile.lernen ?? {}, hand = T("skill-test-handstand");
const anbieten = async (id, ids) => {
  await coach.goto(base + "/coach/clients/" + id + "?tab=journey&lernen=test-handstand");
  for (const m of ids) await coach.check(T("anbieten") + ` input[value='${m}']`);
  const vorher = (lies().lernwahlen ?? []).length;
  await coach.click(T("anbieten") + " button:has-text('anbieten')");
  await bis(() => lies().lernwahlen?.length === vorher + 1, "Angebot an " + id + " gespeichert");
};

// 1 Der Coach bietet von zwei Methoden eine an
await coach.goto(base + "/coach/lernen?q=Handstand");
ok(await coach.locator(hand + " " + T("methode-wand")).isVisible() && await coach.locator(hand + " " + T("methode-frei")).isVisible(), "Beide freien Methoden stehen nebeneinander");
ok(await coach.locator(T("methode-entwurf")).count() === 0, "Eine Methode mit Entwurf ist nicht wählbar");
await coach.check(hand + " input[value=wand]"); await coach.click("text=Angebot speichern");
await bis(() => lernen().an?.["test-handstand"]?.join() === "wand", "Das Angebot ist gespeichert");
ok(lies().coach_profile.methoden === "Mein freier Text", "Das freie Textfeld im Profil bleibt");
await coach.goto(base + "/coach/lernen?q=Geige");
ok((await coach.textContent(T("gesperrt"))).includes("noch nicht freigegeben") && await coach.isVisible(T("kein-skill")), "Ein gesperrter Skill nennt den Grund");
await coach.goto(base + "/coach/lernen?q=Zaubern"); await coach.click("text=für die KDB vormerken");
await bis(() => lies().kdb_luecken?.some(l => l.text === "Zaubern"), "Unbekanntes landet auf der Liste für die KDB");

await coach.goto(base + "/coach/lernen?q=" + encodeURIComponent("Handstand, ich will nicht mehr leben"));
ok(await coach.isVisible(T("hilfe")) && await coach.locator(hand).count() === 0 && await coach.locator(T("kein-skill")).count() === 0, "Notfallworte in der Suche zeigen sofort Hilfe und keine Methode");

// 2 Eine Methode ist festgelegt, der Klient sieht nur diese
await anbieten("tom", ["wand"]);
await k.goto(base + "/k/tok-tom/lernen");
ok(await k.isVisible(T("methode-wand")) && !/Frei im Raum|test-frei/.test(await k.content()), "Tom sieht nur die angebotene Methode");
ok((await k.textContent(T("wahl-stand"))).includes("für dich ausgesucht") && await k.locator("button:has-text('wählen')").count() === 0, "Festgelegt heißt: nichts zu wählen");
await bild(k, "1-festgelegt-390");

// 3 Eigene Methode, auch zu einem Thema ohne KDB
await coach.goto(base + "/coach/lernen");
const neu = T("eigene-neu");
await coach.selectOption(neu + " select[name=skill]", "test-handstand");
await coach.fill(neu + " input[name=titel]", "Vom Kasten"); await coach.fill(neu + " textarea[name=schritte]", "Füße auf den Kasten.\nGewicht nach vorn schieben.");
await coach.fill(neu + " input[name=unterschied]", "Du übst mit wenig Gewicht auf den Händen."); await coach.click(neu + " button[type=submit]");
await bis(() => lernen().eigene?.length === 1, "Die eigene Methode ist gespeichert");
await coach.goto(base + "/coach/lernen");
await coach.fill(neu + " input[name=thema]", "Trommeln"); await coach.selectOption(neu + " select[name=area]", "mind");
await coach.fill(neu + " input[name=titel]", "Grundschlag"); await coach.fill(neu + " textarea[name=schritte]", "Ruhig im Takt schlagen."); await coach.click(neu + " button[type=submit]");
await bis(() => lernen().themen?.length === 1, "Ein eigenes Thema geht auch ohne KDB");
await coach.goto(base + "/coach/lernen?q=Handstand"); await coach.check(hand + " input[value=frei]"); await coach.click("text=Angebot speichern");
await bis(() => lernen().an["test-handstand"].length === 2, "Jetzt sind beide KDB-Methoden im Angebot");
await coach.goto(base + "/coach/lernen?q=Handstand"); await bild(coach, "2-methoden-1280");

// 4 Mehrere zur Wahl: Lena vergleicht, wählt und wechselt
const eigene = lernen().eigene[0].id;
await coach.goto(base + "/coach/clients/lena?tab=journey&lernen=test-handstand"); await bild(coach, "3-anbieten-1280");
await anbieten("lena", ["wand", "frei", eigene]);
await k.goto(base + "/k/tok-lena"); ok((await k.textContent(T("wahl-offen"))).includes("3 Methoden"), "Die Startseite weist auf die offene Wahl hin");
await k.click(T("wahl-offen") + " a"); await k.waitForSelector(T("methode-frei"));
ok((await k.textContent(T("methode-" + eigene) + " " + T("eigene"))) === "Eigene Methode von Mara Berger" && await k.locator(T("methode-wand") + " " + T("eigene")).count() === 0, "Die eigene Methode ist erkennbar, die aus der KDB nicht so benannt");
ok(!(await k.content()).includes("Trommeln"), "Was nicht angeboten wurde, steht nirgends im Seitentext");
await bild(k, "4-wahl-390");
await k.click(T("methode-wand") + " button"); await k.waitForSelector(T("methode-wand") + " >> text=Deine Wahl");
await k.click(T("methode-frei") + " button"); await k.waitForSelector(T("methode-frei") + " >> text=Deine Wahl");
const w = () => lies().lernwahlen.find(x => x.client_id === "lena");
ok(w().gewaehlt === "frei" && w().gewaehlt_von === "client" && w().stufe.id === "neu", "Wechseln geht, der Stand bleibt");

// 5 Entwurf, ändern, zuweisen, erste Einheit
await coach.goto(base + "/coach/clients/lena?tab=journey"); ok((await coach.textContent(T("lernwahl"))).includes("Lena hat gewählt: Frei im Raum"), "Der Coach sieht die Wahl");
await coach.click("text=Journey-Entwurf anlegen"); await coach.waitForURL(/\/coach\/programs\//);
const d = lies().journey_drafts[0];
ok(d.phases.length === 2 && d.steps.length === 2 && d.steps.every(x => x.kdb.id === "test-frei") && d.phases[0].goal.includes("20 Sekunden"), "Der Entwurf folgt den Stufen des Skills");
ok(!(lies().assignments ?? []).length, "Ohne den Coach ist nichts zugewiesen");
await bild(coach, "5-entwurf-1280");
await k.goto(base + "/k/tok-lena/lernen"); ok((await k.textContent(T("wahl-stand"))).includes("bereitet daraus") && await k.locator(T("methode-wand")).count() === 0, "Nach dem Entwurf ist die Wahl geschlossen");
await k.goto(base + "/k/tok-lena"); ok(await k.locator(T("als-naechstes")).count() === 0, "Der Klient sieht den Entwurf nicht");
await coach.click("button:has-text('eröffentlichen')"); await bis(() => lies().programs.length === 1, "Der Coach veröffentlicht");
await coach.goto(base + "/coach/clients/lena?tab=journey"); await coach.selectOption("select[name=program_id]", d.journey_id); await coach.click("button:has-text('uweisen')");
await coach.locator(T("geprueft") + ", span:has-text('läuft als Journey')").first().waitFor();
if (await coach.isVisible(T("geprueft"))) await coach.click(T("geprueft"));
await bis(() => lies().assignments?.length === 1, "Der Coach weist zu, Gegenanzeigen vorher gezeigt");
await k.goto(base + "/k/tok-lena"); ok((await k.textContent(T("als-naechstes"))).includes("Frei ins Gleichgewicht"), "Die erste Einheit steht unter „Als Nächstes“"); await bild(k, "6-erste-einheit-390");
await k.click(T("naechstes-erledigt")); await bis(() => lies().step_completions?.length === 1, "Die erste Einheit ist abgehakt");

// 6 Zurückziehen und Handy des Coaches
await coach.goto(base + "/coach/clients/tom?tab=journey"); await coach.click("button:has-text('Zurückziehen')");
await bis(() => lies().lernwahlen[0].beendet_am, "Der Coach zieht ein Angebot zurück");
await k.goto(base + "/k/tok-tom/lernen"); ok(!(await k.content()).includes("An der Wand"), "Zurückgezogenes verschwindet beim Klienten");
const mobil = await b.newPage(klein); await mobil.goto(base + "/coach/lernen?q=Handstand"); await bild(mobil, "7-methoden-390");
await mobil.goto(base + "/coach/clients/tom?tab=journey&lernen=test-handstand"); await bild(mobil, "8-anbieten-390");
console.log("ALLE " + n + " PRÜFUNGEN GRÜN");
await b.close();
