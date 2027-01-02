// E2E: Reize und Gewohnheiten, vom Antippen bis zum Vorschlag beim Coach (Doc 105, P20). Server auf Port 3127 mit ARCAVA_KDB auf die erfundene KDB.
// Aufruf: ARCAVA_STUDIO_DATA=<Datenablage des Servers> node e2e/reize.mjs <screenshot-ordner>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { angemeldet } from "./anmelden.mjs";
const out = process.argv[2] ?? "e2e-bilder", base = "http://localhost:3127", ablage = process.env.ARCAVA_STUDIO_DATA;
if (!ablage) { console.error("FAIL: ARCAVA_STUDIO_DATA fehlt"); process.exit(1); }
mkdirSync(out, { recursive: true });
const T = x => `[data-testid=${x}]`, lies = () => JSON.parse(readFileSync(ablage, "utf8"));
const zoneMit = h => { let d = h - new Date().getUTCHours(); if (d < -12) d += 24; if (d > 14) d -= 24; return "Etc/GMT" + (d > 0 ? "-" + d : "+" + -d); };
const ABEND = zoneMit(20);
const kl = (id, name, warnzeichen = "") => ({ client: { id, name, email: "", goal: "", access_token: "tok-" + id, created_at: "2026-12-01T10:00:00Z" }, a: { client_id: id, status: "freigegeben", areas: {}, coach: {}, ziele: [], e0: { einwilligung: true, gesundheitsdaten: true }, e1: { zeitzone: ABEND }, e2: { warnzeichen, beschwerden: "", behandlung: "" }, e4: { wochenzeit_min: 100 }, journey_program_id: null } });
// Vier Wochen erfundene Einträge: abends Ausruhen mit dem Handy, erst hilft es kaum, mit dem Fensterblick wird es besser.
let n0 = 0; const reiz = (client_id, tage, stunden, x) => ({ id: client_id + ++n0, client_id, am: new Date(Date.now() - tage * 864e5 - stunden * 36e5).toISOString(), art: "reiz", name: "Handy", beduerfnis: "ausruhen", koerper: "nichts", energie: 2, staerke: 6, nachher: null, angebote: [{ id: "test-fenster", titel: "Aus dem Fenster schauen" }], gewaehlt: "trotzdem", luecke: false, erfuellt: "nein", bewertung: "konsumiert", notiz: "", geteilt: true, notiz_geteilt: false, ...x });
const woche = new Date(Date.now() + (20 - new Date().getUTCHours()) * 36e5), seitMo = (woche.getUTCDay() + 6) % 7, vor = (w, i) => seitMo + 7 * w - i;
const lena = [3, 2, 1].flatMap(w => [0, 1, 2, 3, 4, 5].map(i => { const gut = i < [0, 4, 2, 1][w]; return reiz("lena", vor(w, i), 0, gut ? { gewaehlt: "test-fenster", erfuellt: "ja", bewertung: "erholt" } : {}); }))
  .concat([3, 2, 1].map(w => reiz("lena", vor(w, 2), 11, { name: "Kaffee", beduerfnis: "anregung", erfuellt: "ja", angebote: [] })), [reiz("lena", vor(1, 1), 1, { name: "Serien", beduerfnis: "belohnung", erfuellt: "teils" }), reiz("lena", vor(2, 1), 1, { name: "Serien", beduerfnis: "belohnung", erfuellt: "teils", luecke: true, angebote: [] })],
    [1, 2, 3, 4].map(i => reiz("lena", vor(1, i), 2, { name: "Geheimes Spiel", beduerfnis: "verbindung", notiz: "streng privat", geteilt: false })), [reiz("lena", vor(1, 3), 3, { name: "Süßes", beduerfnis: "belohnung", erfuellt: "ja", notiz: "Notiz nur für mich" })]);
const tom = [1, 2, 3, 4, 5].map(i => reiz("tom", vor(1, i), 0, { name: i === 1 ? "Bier" : "Handy" }));
const alle = [kl("lena", "Lena Hoffmann"), kl("tom", "Tom Brandt"), kl("mia", "Mia Sander", "Schwindel")];
writeFileSync(ablage, JSON.stringify({ clients: alle.map(x => x.client), assessments: alle.map(x => x.a), reize: [...lena, ...tom],
  programs: [{ id: "j1", created_at: "2026-12-01T10:00:00Z", version: 1, title: "Ruhige Abende", description: "", phases: [{ id: "p1", title: "Ankommen", goal: "" }], steps: [{ id: "s1", title: "Spaziergang", body: "", video_url: null, minutes: 5, phase_id: "p1", cadence: "taeglich" }] }], assignments: [{ client_id: "lena", program_id: "j1", version: 1, assigned_at: "2026-12-01T10:00:00Z" }] }));
const b = angemeldet(await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--no-sandbox"] }), ablage);
let n = 0;
const ok = (x, m) => { if (!x) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const bild = async (p, name) => { ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + " scrollt nicht quer"); await p.screenshot({ path: `${out}/${name}.png`, fullPage: true }); };
const coach = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }), k = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
coach.setDefaultTimeout(10000); k.setDefaultTimeout(10000);
const bis = async (f, m) => { for (let i = 0; i < 50; i++) { if (f()) return ok(true, m); await new Promise(r => setTimeout(r, 100)); } ok(false, m); };
const mias = () => lies().reize.filter(x => x.client_id === "mia");

// 1 Zwei Tipps bis zu den Alternativen
await k.goto(base + "/k/tok-mia"); await k.click(T("link-reize")); await k.waitForSelector(T("innehalten")); await bild(k, "1-innehalten-390");
await k.click("button[value=ausruhen]"); await k.waitForSelector(T("koerpercheck")); await bild(k, "2-koerper-390"); await k.click("button[value=muede]"); await k.waitForSelector(T("alternativen"));
const ang = await k.locator("[data-angebot]").evaluateAll(l => l.map(x => x.dataset.angebot));
ok(ang.length === 3 && !ang.includes("test-sprint"), "Erschöpft: höchstens drei Alternativen und nichts Aktivierendes");
ok(!ang.includes("test-fieber"), "Eine Gegenanzeige, die zur eigenen Angabe passt, fehlt in der Auswahl");
ok(!/Anhalten|Darf nie/.test(await k.content()), "Luftanhalten und Heilkunde erscheinen nicht");
ok(await k.locator("button[value=trotzdem]").count() === 1, "„Ich mache es trotzdem“ steht gleichwertig daneben");
ok((await k.textContent(T("alternativen"))).includes("Ruh dich erst aus"), "Der Körpercheck geht vor"); await bild(k, "3-alternativen-390");
await k.click("[data-angebot=test-fenster]"); await k.waitForSelector(T("entschieden")); ok((await k.textContent(T("entschieden"))).includes("Erfundener Schritt eins"), "Die Übung steht direkt da");
ok(mias()[0].geteilt === false, "Neue Einträge sind privat");

// 2 Abends eine Rückfrage auf der gemeinsamen Karte
await k.goto(base + "/k/tok-mia"); await k.click(T("fenster") + " button:has-text('Geht so')"); await k.waitForSelector(T("fenster") + "[data-frage^='reiz:']");
ok(await k.getAttribute(T("fenster"), "data-rest") === "1", "Abends gibt es dazu genau eine Frage"); await k.click(T("fenster") + " label:has-text('erholt')"); await bild(k, "4-rueckfrage-390"); await k.click(T("fenster") + " button:text-is('Teils')");
await bis(() => mias()[0].erfuellt === "teils" && mias()[0].bewertung === "erholt", "Ein Tipp speichert beide Bewertungen am Eintrag");
await k.waitForSelector(T("fenster"), { state: "detached" }); ok(true, "Danach fragt die App nicht weiter");

// 3 Alkohol, Notfallworte, Nachtrag und Gedankengang
await k.goto(base + "/k/tok-mia/reize"); await k.click("summary:has-text('Mehr angeben')"); await k.fill("input[name=eigener]", "Rotwein"); await k.click("button[value=beruhigung]"); await k.click("button[value=nichts]"); await k.waitForSelector(T("reiz-hilfe"));
ok(await k.locator("[data-angebot]").count() === 0 && (await k.textContent(T("reiz-hilfe"))).includes("01806 313031"), "Bei Alkohol kommt Hilfe und kein Vorschlag zum Weglassen"); await bild(k, "5-alkohol-390");
await k.goto(base + "/k/tok-mia/reize"); await k.click("summary:has-text('Im Rückblick')"); const G = T("nachtrag-gedanke"); await k.fill(G + " input[name=name]", "Ich will nicht mehr leben"); await k.click(G + " button"); await k.waitForSelector(T("hilfe"));
ok(!readFileSync(ablage, "utf8").includes("nicht mehr leben"), "Bei Notfallworten kommt Hilfe, gespeichert wird nichts");
await k.goto(base + "/k/tok-mia/reize"); await k.click("summary:has-text('Im Rückblick')"); await k.fill(G + " input[name=name]", "Das Gespräch von gestern"); await k.click(G + " label:has-text('Kreis')"); await k.click(G + " button");
await bis(() => mias().some(x => x.art === "gedanke" && x.bewertung === "konsumiert"), "Ein Gedankengang lässt sich hinterher bewerten");

// 4 Freigabe und Zurücknehmen
await k.goto(base + "/k/tok-mia/reize"); await k.click("button:has-text('Neue Einträge teilen')"); await k.waitForSelector(T("reiz-freigabe") + "[data-teilen=ja]");
ok(mias().every(x => !x.geteilt), "Wer teilen einschaltet, gibt Bisheriges nicht ungefragt mit"); await k.click("button:has-text('Bisherige auch teilen')"); await bis(() => mias().every(x => x.geteilt && !x.notiz_geteilt), "Bisheriges geht erst mit eigenem Tipp, Notizen bleiben");
await bild(k, "6-freigabe-390"); await k.click("button:has-text('Nichts mehr teilen')"); await bis(() => mias().every(x => !x.geteilt), "Aufhören nimmt alles zurück");

// 5 Coach: vier Antworten ohne Aufklappen
await coach.goto(base + "/coach/clients/lena"); await coach.click(T("klient-reize") + " a"); await coach.waitForSelector(T("reizbild"));
const seite = () => coach.textContent("main"); let t = await seite();
ok((await coach.textContent(T("reiz-satz"))).startsWith("Abends wird meist Ausruhen gesucht, in "), "Was gesucht wird, steht in einem Satz");
ok((await coach.textContent(T("bild-wann"))).includes("Abends am häufigsten"), "Wann"); ok((await coach.textContent(T("bild-verlauf"))).includes("Es wird besser"), "Ob es besser wird"); ok((await coach.textContent(T("bild-hilft"))).includes("„Aus dem Fenster schauen“ hat in 7 von 7 Fällen geholfen"), "Was hilft");
ok(await coach.locator(T("fluss")).isVisible(), "Ab zwanzig Einträgen gibt es das Flussbild");
ok(!/Geheimes Spiel|streng privat|Notiz nur für mich|Verbindung/.test(await coach.content()), "Nicht Freigegebenes fehlt in Bildern, Zahlen und Vorschlägen"); await bild(coach, "7-coach-1280");
ok(await coach.getAttribute(T("reizbild"), "data-n") === "24", "Gezählt wird nur Geteiltes");
await coach.click(T("bild-wann") + " a[href*='wann=']"); await coach.waitForSelector(T("reiz-eintraege") + "[open]"); ok(await coach.locator(T("reiz-eintraege") + " li").count() >= 1, "Ein Tipp auf das Bild führt zu den Einträgen");

// 6 Vorschläge
const V = T("vorschlag"); t = await coach.textContent(T("betreuung"));
ok(await coach.locator(V).count() <= 3 && await coach.locator(V).count() >= 1, "Höchstens drei Vorschläge"); ok(t.includes("außerhalb deines Angebots") && t.includes("So begleitest du das") && /in \d+ von \d+ Fällen/.test(t), "Mit Kennzeichen, Betreuungshinweis und Muster");
ok((await coach.textContent(T("abgeben"))).includes("Praxis") && !t.includes("Darf nie erscheinen"), "Bei Heilkunde steht nur, an wen abgeben"); ok(await coach.locator(T("reiz-luecke")).count() === 1, "Was der KDB fehlt, lässt sich vormerken");
const auf = await coach.getAttribute(V, "data-auf"), titel = (await coach.textContent(V + " h3")).split(" außerhalb")[0].trim();
await k.goto(base + "/k/tok-lena"); ok(!(await k.content()).includes(titel), "Der Klient sieht den Vorschlag nicht");
await coach.locator(V).first().locator("button:has-text('Als Entwurf')").click(); await coach.waitForURL(/\/coach\/programs\/j1/);
ok(lies().journey_drafts.some(d => d.journey_id === "j1" && d.steps.some(s => "protokoll:" + s.kdb?.id === auf)), "Übernehmen legt ihn in den Entwurf der Journey"); await k.reload(); ok(!(await k.content()).includes(titel), "Auch danach sieht der Klient nichts, bis der Coach veröffentlicht und umstellt");
await coach.goto(base + "/coach/clients/lena/gewohnheiten"); ok(!(await coach.locator(V).evaluateAll(l => l.map(x => x.dataset.auf))).includes(auf), "Übernommenes kommt nicht noch einmal");

// 7 Fünf Einträge: Balken. Bier: nur Abgabe
await coach.goto(base + "/coach/clients/tom/gewohnheiten"); ok(await coach.locator(T("fluss")).count() === 0 && await coach.locator(T("balken")).isVisible(), "Mit fünf Einträgen erscheinen Balken"); ok((await coach.textContent(T("betreuung"))).includes("Bier, 1 Eintrag"), "Bier führt zur Abgabe"); await bild(coach, "8-balken-1280");
const m = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }); await m.goto(base + "/coach/clients/lena/gewohnheiten"); ok(!(await m.locator(T("fluss")).isVisible()) && await m.locator(T("balken")).isVisible(), "Auf dem Handy werden aus dem Fluss Balken"); await bild(m, "9-coach-390");
await k.goto(base + "/k/tok-lena/reize/muster"); ok(await k.getAttribute(T("reizbild"), "data-n") === "28", "Der Klient sieht dasselbe Bild aus allen seinen Einträgen"); await bild(k, "10-muster-390");
console.log("ALLE " + n + " PRÜFUNGEN GRÜN");
await b.close();
