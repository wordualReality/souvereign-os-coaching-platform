// E2E: Vorbereitung am Vortag, Wenn-dann-Satz, Muster und „Was kam dir zuletzt dazwischen?“ (Doc 108, P29 Punkte 1, 3 und 4). Server auf Port 3129 mit ARCAVA_KDB.
// Aufruf: ARCAVA_KDB=<erfundene KDB> ARCAVA_STUDIO_DATA=<Datenablage des Servers> node e2e/vorbereitung.mjs <screenshot-ordner>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { angemeldet } from "./anmelden.mjs";
const out = process.argv[2] ?? "e2e-bilder", base = "http://localhost:3129", ablage = process.env.ARCAVA_STUDIO_DATA;
if (!ablage) { console.error("FAIL: ARCAVA_STUDIO_DATA fehlt"); process.exit(1); }
mkdirSync(out, { recursive: true });
const T = x => `[data-testid=${x}]`, lies = () => JSON.parse(readFileSync(ablage, "utf8")), vor = tage => new Date(Date.now() - tage * 864e5).toISOString();
const zoneMit = h => { let d = h - new Date().getUTCHours(); if (d < -12) d += 24; if (d > 14) d -= 24; return "Etc/GMT" + (d > 0 ? "-" + d : "+" + -d); };
const st = (id, title, cadence, x = {}) => ({ id, title, body: "", video_url: null, minutes: 20, phase_id: "a", cadence, area: "body", ...x });
const j = { title: "Starke Woche", description: "", phases: [{ id: "a", title: "Ankommen", goal: "" }], steps: [st("kraft", "Krafttraining", "mehrmals_woche", { pro_woche: 4 }), st("gehen", "Abendrunde", "taeglich"), st("kochen", "Frisch kochen", "taeglich"),
  st("matte", "Kräftigen auf der Matte", "mehrmals_woche", { kdb: { id: "test-matte", titel: "Kräftigen auf der Matte", gegenanzeige: null, hinweis: null, belegt: true } })] };
const kl = [["lena", "Lena Hoffmann"], ["tom", "Tom Brandt"]], c = (client_id, step_id, tage) => tage.map(t => ({ client_id, program_id: "p", step_id, completed_at: vor(t), note: "", rating: null })), tage = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
writeFileSync(ablage, JSON.stringify({
  clients: kl.map(([id, name]) => ({ id, name, email: "", goal: "", access_token: "tok-" + id, created_at: vor(20) })),
  assessments: kl.map(([id]) => ({ client_id: id, status: "freigegeben", areas: {}, coach: {}, ziele: [], e0: { einwilligung: true, gesundheitsdaten: true }, e1: { zeitzone: zoneMit(20) }, e2: { warnzeichen: "", beschwerden: "", behandlung: "" }, e4: { wochenzeit_min: 100 }, journey_program_id: null })),
  programs: [{ id: "p", created_at: vor(20), version: 1, ...j }], journey_versions: [{ journey_id: "p", version: 1, published_at: vor(20), ...j }], journey_drafts: [{ journey_id: "p", base_version: 1, cloned_from: null, created_at: vor(1), updated_at: vor(1), ...j }],
  assignments: kl.map(([id]) => ({ id: "x" + id, client_id: id, program_id: "p", version: 1, assigned_at: vor(14), wechsel: [{ version: 1, am: vor(14) }] })),
  step_completions: [...c("lena", "gehen", tage), ...c("lena", "kraft", [12, 10, 8, 6]), ...c("lena", "kochen", tage.filter(t => ![12, 10, 8, 4].includes(t))), ...c("tom", "gehen", [1, 2])],
}));
const b = angemeldet(await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--no-sandbox"] }), ablage);
let n = 0;
const ok = (x, m) => { if (!x) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const bild = async (p, name) => { ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + " scrollt nicht quer"); await p.screenshot({ path: `${out}/${name}.png`, fullPage: true }); };
const coach = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }), k = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
coach.setDefaultTimeout(10000); k.setDefaultTimeout(10000);
const t = (p, x) => p.textContent(x), bis = async (f, m) => { for (let i = 0; i < 50; i++) { if (f()) return ok(true, m); await new Promise(r => setTimeout(r, 100)); } ok(false, m); };
const S = id => `[id="s:p:${id}"]`;

// 1 Coach: Vorschlag aus der KDB und eigener Text
await coach.goto(base + "/coach/programs/p");
ok((await t(coach, "#schritt-matte " + T("vorbereitung-kdb"))).includes("Leg die Matte bereit.") && (await t(coach, "#schritt-matte " + T("danach-schwer"))).includes("Kochen"), "Die KDB schlägt eine Vorbereitung vor und sagt, was danach schwerfällt");
await coach.click("#schritt-matte " + T("vorbereitung-kdb") + " button"); await coach.waitForSelector("#schritt-matte " + T("schritt-vorbereitung"));
ok(await coach.locator(T("vorbereitung-kdb")).count() === 0, "Ein Klick übernimmt sie");
const F = coach.locator("#schritt-kraft " + T("schritt-form")); await coach.click("#schritt-kraft summary:has-text('Schritt bearbeiten')");
await F.locator("[name=vorbereitung]").fill("Tasche am Vorabend packen"); await F.locator("[name=vorbereitung_min]").fill("2"); await F.locator("[name=wenn]").fill("ich spät aus dem Training komme"); await F.locator("[name=dann]").fill("dann wärme ich das fertige Essen auf."); await F.locator("button:has-text('Schritt speichern')").click();
await bis(() => lies().journey_drafts[0].steps[0].wenn_dann?.dann === "wärme ich das fertige Essen auf", "Eigener Text wird gespeichert, „dann“ steht nicht doppelt");
ok(!(await (async () => { await k.goto(base + "/k/tok-lena"); return k.content(); })()).includes("Tasche am Vorabend packen"), "Vor dem Veröffentlichen sieht der Klient nichts");
await coach.reload(); await coach.click("#schritt-kraft summary:has-text('Schritt bearbeiten')"); await bild(coach, "1-schritt-1280");
await coach.click(T("veroeffentlichen")); await coach.waitForSelector(T("veroeffentlicht")); await coach.goto(base + "/coach/programs/p?version=2"); await coach.locator("button:has-text('Auf Version 2 umstellen')").first().click();
await bis(() => lies().assignments.some(a => a.client_id === "lena" && a.version === 2), "Nach dem Umstellen gilt es für Lena");

// 2 Klient am Vorabend
await k.goto(base + "/k/tok-lena"); await k.waitForSelector(T("fenster") + "[data-frage=vorbereitung]");
const karte = await t(k, T("fenster")); ok(karte.includes("Was legst du dir für morgen bereit?") && karte.includes("Tasche am Vorabend packen. Für „Krafttraining“, 2 Min") && karte.includes("Leg die Matte bereit."), "Am Vorabend steht die Vorbereitung als erste Frage da");
ok((await t(k, S("kraft"))).includes("Wenn ich spät aus dem Training komme, dann wärme ich das fertige Essen auf."), "Am Schritt steht der Wenn-dann-Satz"); await bild(k, "2-vorabend-390");
await k.click(T("fenster") + " label:has-text('Tasche')"); await k.click(T("fenster") + " button:has-text('Weiter')"); await k.waitForSelector(T("fenster") + "[data-frage=vorbereitung]", { state: "detached" });
ok(lies().vorbereitet.length === 1 && lies().vorbereitet[0].step_id === "kraft", "Der Haken ist gespeichert"); ok((await t(k, S("kraft"))).includes("Vorbereitet ✓") && !(await t(k, S("matte"))).includes("Vorbereitet ✓"), "und steht am Schritt");
await k.click(S("matte") + " " + T("vorbereiten") + " button"); await bis(() => lies().vorbereitet.length === 2, "Abhaken geht auch am Schritt");

// 3 Anpassen
const A = S("kraft") + " " + T("anpassen"); await k.click(A + " summary"); await k.fill(A + " [name=dann]", "ich will nicht mehr leben"); await k.click(A + " button[value=speichern]"); await k.waitForSelector(T("hilfe")); ok(!lies().schritt_anpassungen?.length, "Bei Notfallworten kommt Hilfe, gespeichert wird nichts");
await k.goto(base + "/k/tok-lena"); await k.click(A + " summary"); await k.fill(A + " [name=vorbereitung]", "Schuhe an die Tür stellen"); await k.fill(A + " [name=dann]", "esse ich ein Brot"); await k.click(A + " button[value=speichern]"); await k.waitForSelector(S("kraft") + " >> text=Schuhe an die Tür stellen");
ok((await t(k, S("kraft"))).includes("dann esse ich ein Brot."), "Der Klient passt beides an");
await coach.goto(base + "/coach/clients/lena?tab=journey"); ok(!/Schuhe an die Tür|ein Brot/.test(await coach.content()), "Seine Fassung sieht der Coach nicht");
await k.click(A + " button[value=zurueck]"); await k.waitForSelector(S("kraft") + " >> text=Tasche am Vorabend packen"); ok(!lies().schritt_anpassungen.length, "Zurück zum Vorschlag vom Coach geht jederzeit");

// 4 Muster
const SATZ = "An Tagen mit „Krafttraining“ fiel „Frisch kochen“ 3 von 4 Mal aus, sonst 1 von 8 Mal.";
await k.goto(base + "/k/tok-lena/fortschritt"); const m = await t(k, T("muster")); ok(m.includes(SATZ) && m.includes("Das war oft zusammen"), "Der Klient sieht das Muster mit beiden Zahlen: " + m.slice(0, 160)); ok(!/versagt|geschafft hast du nicht|solltest|musst/.test(m), "ohne Vorwurf");
await coach.goto(base + "/coach/clients/lena"); ok(await coach.locator(T("muster-coach")).count() === 0, "Ohne Freigabe sieht der Coach nichts davon");
await k.click(T("muster") + " button:has-text('Stimmt') >> nth=0"); await k.waitForSelector(T("muster") + " button:has-text('Mit meinem Coach teilen')"); await coach.reload(); ok(await coach.locator(T("muster-coach")).count() === 0, "„Stimmt“ allein teilt nichts"); await bild(k, "3-muster-390");
await k.click(T("muster") + " button:has-text('Mit meinem Coach teilen')"); await k.waitForSelector(T("muster") + " button:has-text('Nicht mehr teilen')");
await coach.reload(); const mc = await t(coach, T("muster-coach")); ok(mc.includes(SATZ) && mc.includes("Fürs Gespräch"), "Nach der Freigabe liest der Coach denselben Satz und einen Vorschlag fürs Gespräch"); await bild(coach, "4-muster-1280");
await coach.goto(base + "/coach/clients/lena/druck"); ok((await t(coach, "main, body")).includes(SATZ), "Er steht auch auf der Druckseite");
await k.click(T("muster") + " button:has-text('Nicht mehr teilen')"); await k.waitForSelector(T("muster") + " button:has-text('Mit meinem Coach teilen')"); await coach.goto(base + "/coach/clients/lena"); ok(await coach.locator(T("muster-coach")).count() === 0, "Nach dem Widerruf ist es weg");
await k.click(T("muster") + " button:has-text('Stimmt doch nicht')"); await k.waitForSelector(T("muster"), { state: "detached" }); ok(true, "„Stimmt nicht“ lässt es verschwinden");
await k.goto(base + "/k/tok-tom/fortschritt"); ok(await k.locator(T("muster")).count() === 0, "Ohne Muster kein leerer Kasten");

// 5 Gespräch
await k.goto(base + "/k/tok-lena/gespraech"); await k.fill("[name=dazwischen]", "Späte Besprechungen"); await bild(k, "5-gespraech-390"); await k.click("button[value=uebergeben]"); await k.waitForSelector(T("gespraech-meldung"));
await coach.reload(); ok(/Was kam dir zuletzt dazwischen\?\s*Späte Besprechungen/.test(await t(coach, T("gespraech-coach"))), "Der Coach liest „Was kam dir zuletzt dazwischen?“");
await coach.setViewportSize({ width: 390, height: 844 }); await coach.goto(base + "/coach/programs/p?version=2"); await bild(coach, "6-schritt-390");
console.log(`ALLE ${n} PRÜFUNGEN GRÜN`); await b.close();
