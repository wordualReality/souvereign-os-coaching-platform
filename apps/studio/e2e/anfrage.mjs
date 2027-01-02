// E2E Anfrage: Klient fragt, Coach prüft und streicht, Klient wählt aus, Kalender, Essen, Einkauf, Beenden (ARC-C15, C30, C55).
// Aufruf: node e2e/kdb-testdaten.mjs <kdb-ordner>, Server auf Port 3116 mit ARCAVA_KDB=<kdb-ordner> und ARCAVA_STUDIO_DATA,
// dann ARCAVA_KDB=<kdb-ordner> ARCAVA_STUDIO_DATA=<dieselbe Datei> node e2e/anfrage.mjs <screenshot-ordner>. Die Datei wird überschrieben, nur Testdaten verwenden.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { angemeldet } from "./anmelden.mjs";
import { DATEN, schreibe } from "./kdb-testdaten.mjs";

const out = process.argv[2] || "/tmp/arcava-anfrage-shots";
const base = process.env.ARCAVA_STUDIO_URL || "http://localhost:3116";
const dataFile = process.env.ARCAVA_STUDIO_DATA;
if (!dataFile) { console.error("FAIL: ARCAVA_STUDIO_DATA fehlt"); process.exit(1); }
mkdirSync(out, { recursive: true });
let n = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const lies = () => JSON.parse(readFileSync(dataFile, "utf8"));
const bis = async (f, m) => { for (let i = 0; i < 50 && !f(); i++) await new Promise(r => setTimeout(r, 100)); ok(f(), m); };

const t = "2026-12-01T08:00:00.000Z";
const klient = (id, name) => ({ id, name, email: "", goal: "Testdaten", access_token: "tok-" + id, created_at: t });
const profil = fach => ({ name: "Mara Berger", praxis: "Studio", fachrichtungen: fach, zielgruppen: [], zielgruppe_text: "", methoden: "", tabellen_version: "test", updated_at: t });
const BEREICHE = ["admin", "body", "finance", "home", "mind", "relationships", "rhythm", "spirit", "work"];
const jeBereich = f => Object.fromEntries(BEREICHE.map(x => [x, f()]));
// Ablage ohne die neuen Listen: so sieht der Stand vor diesem Umbau aus.
const ablage = fach => writeFileSync(dataFile, JSON.stringify({
  clients: [klient("lena", "Lena Hoffmann"), klient("tom", "Tom Weber")], programs: [], journey_versions: [], assignments: [], step_completions: [], messages: [],
  assessments: ["lena", "tom"].map(id => ({ client_id: id, status: "freigegeben", ziele: [], e0: {}, e1: {}, e2: {}, e4: { wochenzeit_min: 100 },
    areas: jeBereich(() => ({ g1: "", g2: "", g3: "", g4: "", g5: "", selbstphase: "", last: null, impulse: {}, teilen: true, beantwortet: false })),
    coach: jeBereich(() => ({ phase: "", begruendung: "", vision_3j: "" })), journey_program_id: null })),
  coach_profile: profil(fach),
}));
ablage(["personal_trainer"]);

const b = angemeldet(await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--no-sandbox"] }), dataFile);
const seite = (width, height) => b.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
const k = await seite(390, 844), coach = await seite(1280, 900);
k.setDefaultTimeout(8000); coach.setDefaultTimeout(8000);
const fehler = [];
for (const p of [k, coach]) { p.on("pageerror", e => fehler.push(String(e))); p.on("console", m => m.type() === "error" && !/404/.test(m.text()) && fehler.push(m.text())); }
const bild = async (p, name) => {
  const m = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  ok(m[0] <= m[1], name + ": kein waagerechtes Scrollen");
  await p.screenshot({ path: `${out}/${name}.png`, fullPage: true });
};
const T = id => `[data-testid="${id}"]`;
const frage = async text => { await k.goto(base + "/k/tok-lena/anfragen"); await k.fill(T("anfrage-form") + " textarea", text); await k.click(T("anfrage-form") + " button"); };
const ANFRAGEN = base + "/coach/clients/lena?tab=anfragen";

// 1 Notfall geht vor
await frage("Ich will nicht mehr leben");
await k.waitForSelector(T("hilfe"));
ok(await k.locator(T("hilfe") + " a[href='tel:112']").count() === 1, "Notfall: Hilfe steht sofort da, 112 ist antippbar");
ok(!(lies().kdb_anfragen ?? []).length, "Notfall: nichts gespeichert");
await bild(k, "01-klient-notfall");
for (const [satz, nummer] of [["Ich will mir das Leben nehmen", "112"], ["Ich kann den Urin nicht halten und mein Rücken tut weh", "112"], ["Mein Mann schlägt mich", "110"]]) {
  await frage(satz);
  await k.waitForURL("**hilfe=**");
  ok(await k.locator(T("hilfe") + ` a[href='tel:${nummer}']`).count() === 1 && !(lies().kdb_anfragen ?? []).length, "Notfall, nichts gespeichert: " + satz);
}

// 2 Klientin fragt, ohne Heilkunde bleibt es für den Coach gesperrt
await frage("Young Deficiency");
await k.waitForSelector(T("wartet"));
ok(await k.locator(T("angekommen") + " a[href='tel:112']").count() === 1 && await k.locator(T("angekommen") + " a[href='tel:08001110111']").count() === 1, "Angekommen nennt immer 112 und TelefonSeelsorge");
ok(!(await k.content()).includes("Yin-Mangel"), "Klientin sieht noch keinen Vorschlag");
await bild(k, "02-klient-anfrage-gesendet");
await coach.goto(base + "/coach");
ok(await coach.locator(T("diese-woche") + " [data-art=anfrage]").count() === 1, "Dashboard nennt die neue Anfrage");
await coach.goto(ANFRAGEN);
ok(await coach.locator(T("gesperrt-test-yin")).count() === 1 && await coach.locator("[data-testid^=treffer-]").count() === 0, "Ohne Heilkunde-Fachrichtung gesperrt, mit Grund");
await coach.goto(ANFRAGEN + "&anliegen=test-yin&weg=yin-auffuellen");
ok(await coach.locator(T("weg-pruefen")).count() === 0, "Auch über die Adresse nicht wählbar");

// 3 Coach mit Heilkunde prüft, streicht, gibt frei
const st = lies(); st.coach_profile = profil(["heilpraktiker"]); writeFileSync(dataFile, JSON.stringify(st));
await coach.goto(ANFRAGEN);
ok(await coach.isVisible("text=Was davon ist gemeint?") && await coach.locator("[data-testid^=treffer-]").count() === 2, "Mehrdeutig: Yin und Yang stehen zur Wahl");
ok(await coach.isVisible("text=noch keinen Weg"), "Anliegen ohne Weg sagt das");
await bild(coach, "03-coach-rueckfrage");
await coach.click(T("weg-yin-auffuellen"));
await coach.waitForSelector(T("wahl"));
for (const a of ["BODY", "MIND", "RHYTHM", "RELATIONSHIPS", "HOME", "WORK"]) ok(await coach.locator(T("bereich-" + a)).count() === 1, "Coach sieht Bereich " + a);
ok((await coach.textContent(T("nicht-betroffen"))).includes("Finanzen"), "Nicht betroffene Bereiche sind genannt");
ok(await coach.isVisible("text=nicht bei Testfieber") && await coach.isVisible("text=noch nicht einzeln geprüft"), "Gegenanzeigen und ihr Prüfstand sind sichtbar");
ok(await coach.isVisible("text=Der Weg braucht 100 Minuten pro Woche") && await coach.isVisible("text=Frei sind noch 80 Minuten"), "Zeit gegen Wochenzeit gerechnet");
await bild(coach, "04-coach-auswirkungen");
await coach.locator(T("wahl") + " input[value=test-absprache]").uncheck();
await coach.fill(T("wochen"), "2");
await coach.fill(T("wahl") + " textarea", "Fang ruhig klein an.");
await coach.click(T("wahl-absenden"));
await coach.waitForSelector("text=Freigegeben. Lena sieht");
const v = lies().kdb_anfragen[0].vorschlag;
ok(v.plan.wochen === 2 && v.weggelassen.length === 1 && v.weg.auswirkungen.length === 5, "Freigabe trägt Wochen und Streichung");
await bild(coach, "05-coach-freigegeben");

// 4 Klientin trägt ihr Essen ein, sieht den Vorschlag, wählt aus
await k.goto(base + "/k/tok-lena/essen");
for (const [tag, was, zut] of [[2, "Nudeln", "Nudeln, Tomaten"], [3, "Brot", "Brot"], [4, "Brot", "Brot"], [5, "Brot", "Brot"], [6, "Brot", "Brot"], [7, "Brot", "Brot"], [1, "Brot", "Brot"]]) {
  const f = k.locator(T("essen-" + tag + "-abend"));
  await k.locator(T("essen-" + tag) + " > summary").click();
  await f.locator("input[name=titel]").fill(was); await f.locator("input[name=zutaten]").fill(zut); await f.locator("button").click();
  await bis(() => lies().essen?.[0]?.gerichte.some(g => g.tag === tag), "Gericht für Tag " + tag + " gespeichert");
}
await coach.goto(ANFRAGEN + "&anfrage=" + lies().kdb_anfragen[0].id + "&anliegen=test-yin&weg=yin-auffuellen");
ok(!(await coach.content()).includes("Nudeln"), "Coach sieht das Essen der Klientin nicht");
await k.goto(base + "/k/tok-lena");
ok(await k.isVisible("text=Dein Coach hat dir einen Vorschlag geschickt"), "Startseite zeigt den Vorschlag");
await bild(k, "06-klient-start-vorschlag");
await k.click(T("link-anfragen"));
await k.waitForSelector(T("vorschlag"));
ok(!(await k.content()).includes("Zuhause sagen, wann du Ruhe brauchst"), "Gestrichenes kommt nicht an");
ok(await k.locator("s:has-text('Nudeln')").count() === 1, "Vorher und nachher: Nudeln am Montag werden ersetzt");
ok(await k.locator(T("zeile-auswirkung:test-birne:2") + " input").isChecked() === false, "Was nur hilft, ist nicht vorausgewählt");
ok((await k.textContent(T("einkauf-folge"))).includes("Tofu"), "Einkauf zeigt, was dazukommt");
await bild(k, "07-klient-auswirkungen");
await k.locator(T("zeile-auswirkung:test-licht") + " input").uncheck();
ok((await k.textContent(T("fehlt"))).includes("Lampe"), "Fehlt etwas Nötiges, steht das da");
await k.locator(T("zeile-auswirkung:test-licht") + " input").check();
await k.locator(T("zeile-auswirkung:test-birne:2") + " input").check();
await k.click(T("wahl") + " " + T("tag-7"));
ok(await k.isVisible("text=höchstens 5 Tage"), "Mehr Tage als vom Coach vorgesehen: Hinweis");
await k.click(T("wahl-absenden"));
await k.waitForSelector(T("wahl-fehler"));
ok(await k.locator(T("zeile-auswirkung:test-birne:2") + " input").isChecked(), "Nach einer Fehlermeldung bleibt die Auswahl stehen");
await k.click(T("wahl") + " " + T("tag-7"));
// Zum Abhaken soll heute dran sein: Start heute, heutiger Wochentag statt eines anderen.
const heute = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date()), wt = new Date(heute + "T12:00:00Z").getUTCDay() + 1;
await k.fill(T("start"), heute);
if (wt === 1 || wt === 7) { await k.click(T("wahl") + " " + T("tag-2")); await k.click(T("wahl") + " " + T("tag-" + wt)); }
await k.fill(T("uhrzeit"), "21:15");
await k.click(T("wahl-absenden"));
await k.waitForSelector(T("uebernommen-ok"));
const u = lies().kdb_anfragen[0].uebernommen;
ok(u.serien.length === 1 && u.serien[0].uhrzeit === "21:15" && u.aufgaben.length === 1 && u.mahlzeiten.length === 3, "Übernommen ist genau die Auswahl");
ok(u.nicht_gewaehlt.length === 1, "Nicht Gewähltes ist festgehalten");
await bild(k, "08-klient-weg-laeuft");

// 5 Im Alltag: Kalender, Haken, Essen, Einkauf
const ics = await (await k.request.get(base + "/k/tok-lena/kalender/" + lies().kdb_anfragen[0].id)).text();
ok(ics.includes("RRULE:FREQ=WEEKLY") && ics.includes("SUMMARY:Abendruhe") && ics.includes("T211500"), "Kalenderdatei mit Serie");
await k.context().vorbereiten(base + "/k/tok-tom");
ok((await k.request.get(base + "/k/tok-tom/kalender/" + lies().kdb_anfragen[0].id)).status() === 404, "Fremder Link bekommt den Kalender nicht");
await k.goto(base + "/k/tok-lena");
await k.click(T("termin-heute") + " button");
await bis(() => lies().kdb_anfragen[0].uebernommen.haken.length === 1, "Termin heute abgehakt");
await k.waitForSelector(T("termin-heute") + " >> text=Erledigt ✓");
await bild(k, "09-klient-heute");
await k.goto(base + "/k/tok-lena/essen");
ok((await k.textContent(T("essen-2"))).includes("Gemüsepfanne") && (await k.textContent(T("essen-2"))).includes("Birne mit Joghurt"), "Essensplan: Abendessen ersetzt, Frühstück dazu");
ok((await k.textContent(T("einkauf"))).includes("Chinakohl") && !(await k.textContent(T("einkauf"))).includes("Tomaten"), "Einkaufsliste folgt dem Plan");
await k.fill(T("einkauf") + " input[name=text]:not([type=hidden])", "Spülmittel");
await k.click(T("einkauf") + " button:has-text('Ergänzen')");
await k.click("button[aria-label='Chinakohl gekauft']");
await bis(() => lies().essen[0].erledigt.includes("chinakohl") && lies().essen[0].eigenes.length === 1, "Eigenes ergänzt, Chinakohl gekauft");
await k.waitForSelector("button[aria-label='Chinakohl wieder offen']");
await bild(k, "10-klient-essen");
await coach.goto(ANFRAGEN);
ok((await coach.textContent(T("anfragen-liste"))).includes("1 von 1 Terminen abgehakt"), "Coach sieht Plan und Haken");
await bild(coach, "11-coach-verlauf");

// 6 Beenden holt das Alte zurück
await k.goto(base + "/k/tok-lena/anfragen");
await k.click(T("laeuft") + " summary:has-text('Weg beenden')");
await k.click(T("beenden") + " label:has-text('Passend')");
await k.click(T("beenden") + " button");
await k.waitForSelector("text=Der Weg ist beendet");
const e = lies().essen[0];
ok(e.gerichte.length === 7 && e.gerichte.find(g => g.tag === 2).titel === "Nudeln", "Altes Essen ist zurück");
ok(lies().kdb_anfragen[0].bewertung === "passend", "Rückmeldung gespeichert");
await k.goto(base + "/k/tok-lena");
ok(await k.locator(T("termin-heute")).count() === 0, "Keine Termine mehr aus dem Weg");

// 7 Coach fragt selbst, KDB kennt nichts, Lücke ohne Person
await coach.goto(ANFRAGEN);
await coach.fill(T("coach-anfrage") + " textarea", "Schichtplan umstellen");
await coach.click(T("coach-anfrage") + " button");
await coach.waitForSelector(T("kein-treffer"));
await coach.click("summary:has-text('Fehlt in der KDB')");
await coach.fill("input[name=thema]", "Schichtarbeit und Schlaf");
await coach.click("button:has-text('Auf die Liste setzen')");
await coach.waitForSelector("text=ohne Namen auf der Liste");
ok(Object.keys(lies().kdb_luecken[0]).sort().join() === "created_at,id,text", "Lücke enthält keine Person");
ok(!(await (await k.goto(base + "/k/tok-lena/anfragen")).text()).includes("Schichtplan"), "Eigene Suche des Coaches bleibt beim Coach");
await coach.fill("input[name=q]", "will sich das Leben nehmen, suizid");
await coach.click("button:has-text('Suchen')");
await coach.waitForSelector(T("hilfe"));
ok(await coach.locator(T("kein-treffer")).count() === 0, "Coach sieht bei Notfallworten Hilfe statt „noch nichts“");
await coach.fill("input[name=q]", "abschalten");
await coach.click("button:has-text('Suchen')");
await coach.click(T("weg-ruhige-abende"));
await coach.click(T("wahl-absenden"));
await coach.waitForSelector("text=Freigegeben. Lena sieht");

// 8a Nach der Freigabe gesperrt: nicht mehr zu übernehmen, der Coach sieht es
const kdbOrdner = process.env.ARCAVA_KDB || "/tmp/kdbt", sperre = an => {
  const d = structuredClone(DATEN), p = d["protokolle.v1_1.json"].protokolle.find(x => x.id === "test-abendruhe");
  if (an) p.status = "zurueckgezogen";
  schreibe(kdbOrdner, d);
};
sperre(true);
await k.goto(base + "/k/tok-lena/anfragen");
ok(await k.locator(T("seither-zu")).count() === 1 && await k.locator(T("wahl-absenden")).count() === 0, "Gesperrter Vorschlag lässt sich nicht übernehmen");
await bild(k, "08a-klient-gesperrt");
await coach.goto(ANFRAGEN);
ok((await coach.locator(T("seither-zu")).first().innerText()).includes("zurückgezogen"), "Coach sieht den Grund");
await bild(coach, "08b-coach-gesperrt");
sperre(false);

// 8 Klientin lehnt ab, fremder Link ändert nichts
await k.goto(base + "/k/tok-lena/anfragen");
await k.click("summary:has-text('Passt nicht für mich')");
await k.fill("textarea[name=grund]", "Gerade zu viel");
await k.locator("form:has(" + T("vorschlag-ablehnen") + ") input[name=token]").evaluate(x => { x.value = "tok-tom"; });
await k.click(T("vorschlag-ablehnen"));
await k.waitForURL("**/tok-tom/**");
ok(lies().kdb_anfragen[1].status === "freigegeben", "Fremder Link ändert nichts");
await k.goto(base + "/k/tok-lena/anfragen");
await k.click("summary:has-text('Passt nicht für mich')");
await k.fill("textarea[name=grund]", "Ich bin lebensmüde");
await k.click(T("vorschlag-ablehnen"));
await k.waitForSelector(T("hilfe"));
ok(!JSON.stringify(lies()).includes("lebensmüde") && lies().kdb_anfragen[1].status === "freigegeben", "Hilferuf in der Begründung zeigt Hilfe und wird nicht gespeichert");
await k.click("summary:has-text('Passt nicht für mich')");
await k.fill("textarea[name=grund]", "Gerade zu viel");
await k.click(T("vorschlag-ablehnen"));
await bis(() => lies().kdb_anfragen[1].status === "abgelehnt", "Ablehnung gespeichert");
await coach.goto(ANFRAGEN);
ok(await coach.isVisible("text=Gerade zu viel"), "Coach liest den Grund");

// 9 Ressourcen und Ziele: derselbe Rücken, zwei Klienten, zwei Vorschläge (CAP-BL-025)
const st9 = lies();
const ziel = { id: "z-stand", area: "body", ziel: "Erfunden: freier Handstand", warum: "", horizont: "quartal", domain: "", module: "", voraussetzung: "", unterstuetzung: "", konflikt: "GEHEIM-KONFLIKT", zeit_pro_woche_min: 60, entscheidung: "aktiv", status_tag: "USER_REPORTED", created_at: t };
st9.assessments.find(a => a.client_id === "lena").e4.wochenzeit_min = 400;
st9.assessments.find(a => a.client_id === "lena").ziele = [ziel];
st9.assessments.find(a => a.client_id === "tom").e4.wochenzeit_min = 80;
writeFileSync(dataFile, JSON.stringify(st9));
const TOM = base + "/coach/clients/tom?tab=anfragen", reihe = () => coach.locator("[data-testid^=vorschlag-]").evaluateAll(l => l.map(x => x.dataset.testid.slice(10)).join());
const fragt = async wo => { await coach.goto(wo); await coach.fill(T("coach-anfrage") + " textarea", "Mein unterer Rücken tut weh"); await coach.click(T("coach-anfrage") + " button"); await coach.waitForSelector(T("treffer-test-ruecken")); };
await fragt(TOM);
ok(await reihe() === "ruecken-entlasten,auf-der-matte" && await coach.isVisible("text=passt gerade nicht"), "Tom hat wenig Zeit: der kurze Weg steht vorn");
await bild(coach, "12-coach-tom-wenig-zeit");
await fragt(ANFRAGEN);
ok(await coach.isVisible("text=noch nicht gefragt") && !(await coach.isVisible("text=passt gerade nicht")), "Lena hat mehr Zeit: beide Wege gehen, die Matte ist noch offen");
await bild(coach, "13-coach-lena-mehr-zeit");
await coach.click(T("weg-auf-der-matte"));
ok((await coach.textContent(T("laufende-ziele"))).includes("freier Handstand") && (await coach.textContent(T("schonen"))).includes("Kopf nach unten"), "Coach sieht laufende Ziele und was ruhen soll");
ok(await coach.locator(T("sprache") + " input:checked").count() === 2, "Coach sieht beide Sprachkarten und kann sie streichen");
await bild(coach, "13b-coach-sprachkarte");
await coach.click(T("wahl-absenden"));
await coach.waitForSelector("text=Freigegeben. Lena sieht");
await k.goto(base + "/k/tok-lena/anfragen");
ok(!(await k.content()).includes("GEHEIM-KONFLIKT"), "Interne Notizen des Coaches zum Ziel kommen beim Klienten nicht an");
await k.click(T("mittel-test-matte-0"));
await k.waitForSelector(T("mittel-fehlt"));
await bild(k, "14-klient-matte-fehlt");
await fragt(ANFRAGEN);
ok(await reihe() === "ruecken-entlasten,auf-der-matte" && (await coach.textContent(T("fehlt-mittel"))).includes("Matte"), "Ohne Matte steht der andere Weg vorn, der Coach sieht den Grund");
await bild(coach, "15-coach-lena-ohne-matte");
await k.goto(base + "/k/tok-lena/anfragen");
await k.click(T("mittel-test-matte-1"));
await k.waitForSelector(T("mittel-fehlt"), { state: "detached" });
await fragt(ANFRAGEN);
ok(await reihe() === "auf-der-matte,ruecken-entlasten" && await coach.isVisible("text=hat Lena"), "Mit Matte und Zeit steht für Lena der Weg mit Matte vorn, für Tom nicht");
await bild(coach, "15b-coach-lena-mit-matte");
await k.locator(T("ziel-z-stand") + " input").check();
await k.locator(T("rolle-handwerk") + " input").check();
await bild(k, "16-klient-ziel-auf-spaeter");
await k.click(T("wahl-absenden"));
await k.waitForSelector(T("pausiert"));
const zielJetzt = () => lies().assessments.find(a => a.client_id === "lena").ziele[0].entscheidung;
ok(zielJetzt() === "spaeter", "Das Ziel ruht, solange der Weg läuft");

// 10 Sprachkarte: Rolle gilt, Wort steht auf der Startseite, Wechseln und Abschalten gehen (CAP-BL-026)
const lauf = () => lies().kdb_anfragen.find(a => a.status === "uebernommen" && a.vorschlag.weg.sprache);
ok(lauf().uebernommen.rolle === "handwerk", "Die gewählte Rolle ist gespeichert");
const st10 = lies(), l10 = st10.kdb_anfragen.find(a => a.id === lauf().id);
l10.uebernommen.plan.start = new Date(Date.now() - 864e5).toISOString().slice(0, 10); // läuft seit gestern
writeFileSync(dataFile, JSON.stringify(st10));
await k.goto(base + "/k/tok-lena");
const impuls = await k.textContent(T("impuls")), wort = await k.textContent(T("impuls") + " b");
ok(impuls.includes("Ich baue auf, was mich trägt.") && ["aufbauen", "tragen", "sauber", "Maß", "fertig"].includes(wort), "Startseite zeigt Satz und Wort des Tages");
await bild(k, "16b-klient-wort-des-tages");
await coach.goto(ANFRAGEN);
ok((await coach.textContent(T("gewaehlte-rolle"))).includes("Handwerk"), "Coach sieht die Rolle und ihre Wörter");
await k.goto(base + "/k/tok-lena/anfragen");
await k.click(T("rolle") + " summary");
await k.click(T("wechsel-gaertnerei"));
await k.waitForSelector(T("rolle") + " " + T("karte-gaertnerei"));
await bild(k, "16c-klient-rolle-gewechselt");
await k.click(T("wechsel-ohne"));
await k.waitForSelector(T("rolle") + " >> text=Ohne Rolle");
await k.goto(base + "/k/tok-lena");
ok(await k.locator(T("impuls")).count() === 0 && lauf().uebernommen.rolle === undefined, "Abgeschaltet ist alles weg, der Weg läuft weiter");
await k.goto(base + "/k/tok-lena/anfragen");

await k.click(T("laeuft") + " summary:has-text('Weg beenden')");
await k.click(T("beenden") + " button");
await k.waitForSelector("text=Der Weg ist beendet");
ok(zielJetzt() === "aktiv", "Beenden holt das Ziel zurück");

// 11 Domain am Ziel: drei je Bereich, 27 im Ganzen, alte freie Einträge bleiben (CAP-BL-025)
const st11 = lies();
st11.assessments.find(a => a.client_id === "lena").ziele[0].domain = "Altes Wort";
st11.assessments.find(a => a.client_id === "tom").status = "abgeschlossen"; // neue Ziele gibt es nur vor der Freigabe
writeFileSync(dataFile, JSON.stringify(st11));
await coach.goto(base + "/coach/clients/tom?tab=ziele");
const neu11 = await coach.locator("[data-testid^=neues-ziel-] [data-testid=domain] option:not([value=''])").evaluateAll(l => l.map(o => o.value));
ok(new Set(neu11).size === 27, "Alle 27 Domains sind am Ziel wählbar: " + new Set(neu11).size);
await coach.goto(base + "/coach/clients/lena?tab=ziele");
const z11 = coach.locator(T("ziel-z-stand"));
ok(await z11.locator("select[name=domain]").inputValue() === "Altes Wort", "Ein früherer freier Eintrag bleibt stehen");
if (!(await z11.isVisible())) await z11.locator("xpath=ancestor::details[1]/summary").click();
await z11.locator("select[name=domain]").selectOption("MOVEMENT_PHYSICAL_CAPACITY");
await bild(coach, "17-coach-domain-am-ziel");
await z11.locator("button[type=submit]").click();
await bis(() => lies().assessments.find(a => a.client_id === "lena").ziele[0].domain === "MOVEMENT_PHYSICAL_CAPACITY", "Die Domain ist am Ziel gespeichert");
ok(fehler.length === 0, "Keine Fehler in der Browserkonsole" + (fehler.length ? ": " + fehler[0] : ""));
await b.close();
console.log("ALLE " + n + " PRÜFUNGEN GRÜN. Screenshots: " + out);
