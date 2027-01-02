// Durchlauf im echten Browser auf einer Kopie der Daten.
// Aufruf: node apps/kdb-werkstatt/tests/durchlauf.cjs [Ordner für Bilder]   (braucht ein installiertes Playwright)
const { chromium } = require("playwright");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const REPO = path.resolve(__dirname, "../../..");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kdb-werkstatt-"));
const BILDER = process.argv[2] || path.join(TMP, "bilder");
const PYTHON = process.env.PYTHON || "python3";
let gruen = 0, rot = 0;
const pruefe = (text, ok) => { ok ? gruen++ : rot++; console.log(`${ok ? "OK  " : "ROT "} ${text}`); };

async function main() {
  fs.mkdirSync(BILDER, { recursive: true });
  const quelle = path.join(TMP, "quelle");
  fs.cpSync(path.join(REPO, "kdb/katalog/quelle"), quelle, { recursive: true });
  for (const o of ["revisionen", "stichproben", "entwuerfe", "baeume", "sperren"]) fs.rmSync(path.join(quelle, o), { recursive: true, force: true });
  fs.mkdirSync(path.join(quelle, "entwuerfe"));
  fs.copyFileSync(path.join(REPO, "kdb/katalog/tests/beispiel.json"), path.join(quelle, "entwuerfe/beispiel-tagesfokus.json"));
  const beispiel = JSON.parse(fs.readFileSync(path.join(REPO, "kdb/katalog/tests/beispiel.json"), "utf8"));
  for (let i = 1; i <= 6; i++) { // erfundene Entwürfe für die Sammelfreigabe
    const p = { ...beispiel.protokolle[0], id: `erfunden-${i}`, titel: `Erfundener Eintrag ${i}` };
    fs.writeFileSync(path.join(quelle, `entwuerfe/erfunden-${i}.json`), JSON.stringify({ ...beispiel, protokolle: [p] }));
  }
  const stufen = JSON.parse(fs.readFileSync(path.join(quelle, "stufen.json"), "utf8"));
  for (const f of fs.readdirSync(path.join(quelle, "entwuerfe"))) if (f !== "beispiel-tagesfokus.json") stufen.eintraege.push({ auf: `protokoll:${f.replace(".json", "")}`, stufe: "einstieg", baut_auf: [] });
  fs.writeFileSync(path.join(quelle, "stufen.json"), JSON.stringify(stufen));
  fs.copyFileSync(path.join(REPO, "kdb/katalog/quelle/entwuerfe/pause-ohne-handy.json"), path.join(quelle, "entwuerfe/pause-ohne-handy.json"));
  const baum = JSON.parse(fs.readFileSync(path.join(REPO, "kdb/katalog/tests/beispiel-baum.json"), "utf8"));
  baum.baeume[0].cross[1].area = "FINANCE"; // erfunden, damit die Fachfreigabe nötig wird
  baum.baeume[0].hinweis = "Ersetzt keine Beratung durch eine Fachperson.";
  fs.mkdirSync(path.join(quelle, "baeume/entwuerfe"), { recursive: true });
  fs.writeFileSync(path.join(quelle, "baeume/entwuerfe/erfundenes-ziel.json"), JSON.stringify(baum));
  const video = (n, dauer_min, ausruestung) => ({ id: `erfunden-${n}`, titel: `Erfunden ${n}`, art: "video", url: `https://example.org/${n}`, anbieter: "Erfundener Kanal", start_sekunden: 21, dauer_min, niveau: "einstieg", ausruestung, area: "MIND", modul: "ATTENTION_OS", weitere_module: [], vorsicht: null, vorschlagen: true, status: "entwurf", geprueft_von: null, geprueft_am: null, fachfreigabe_von: null, fachfreigabe_am: null });
  fs.writeFileSync(path.join(quelle, "ressourcen.privat.json"), JSON.stringify({ schema: "ressourcen.v1", version: "1.0.0", ressourcen: [video(9, 9, []), video(15, 15, ["Matte"]), video(30, 30, []), video(99, null, [])] }));
  fs.writeFileSync(path.join(quelle, "ressourcen.json"), JSON.stringify({ schema: "ressourcen.v1", version: "1.0.0", ressourcen: [{ ...video(50, null, null), art: "buch", titel: "Erfundenes Buch", kosten: "kostenlos", sprache: "de", zu: ["beispiel-tagesfokus"] }] }));
  const arcava = path.join(TMP, "store.json"); // erfunden
  fs.writeFileSync(arcava, JSON.stringify({ clients: [{ name: "Erfundener Mensch" }], kdb_luecken: [{ id: "1", text: "Erfundene Frage ohne Antwort", created_at: "2027-01-02T08:00:00Z" }] }));
  const server = spawn(PYTHON, [path.join(REPO, "apps/kdb-werkstatt/werkstatt.py"), "--ohne-browser", "--port", "0", "--quelle", quelle, "--ausgabe", path.join(TMP, "ausgabe"), "--testausgabe", path.join(TMP, "test"), "--arcava", arcava]);
  server.stderr.pipe(process.stderr);
  const adresse = await new Promise((ja, nein) => { server.stdout.on("data", (d) => { const m = /http:\S+/.exec(d); if (m) ja(m[0]); }); server.on("exit", () => nein(new Error("Server startet nicht"))); });
  const browser = await chromium.launch();
  const lies = (o, n) => JSON.parse(fs.readFileSync(path.join(TMP, o, n), "utf8")).protokolle;
  try {
    const seite = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    const probleme = [], fremd = [];
    seite.on("pageerror", (e) => probleme.push(String(e)));
    seite.on("console", (m) => { if (m.type() === "error" && !/status of (409|422)/.test(m.text())) probleme.push(m.text()); });
    seite.on("request", (r) => { if (!r.url().startsWith(adresse) && !r.url().startsWith("data:")) fremd.push(r.url()); });
    const geh = async (ziel, titel) => { await seite.goto(adresse + "#/" + ziel); await seite.getByRole("heading", { level: 1, name: titel }).waitFor(); };
    const bild = async (name) => {
      for (const width of [1280, 390]) {
        await seite.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        const breite = await seite.evaluate(() => document.documentElement.scrollWidth);
        pruefe(`${name} bei ${width} ohne seitliches Scrollen`, breite <= width);
        await seite.evaluate(() => scrollTo(0, 0));
        await seite.screenshot({ path: path.join(BILDER, `${name}_${width}.png`), fullPage: true });
      }
      await seite.setViewportSize({ width: 1280, height: 900 });
    };

    await geh("", "Übersicht");
    pruefe("Neun Bereiche", (await seite.locator("a.area").count()) === 9);
    await bild("01_uebersicht");
    await geh("eintrag/pause-ohne-handy", "Pause ohne Handy");
    await seite.locator("summary", { hasText: "Als Alternative" }).click();
    pruefe("Einsatz und Betreuungshinweis sind lesbar", await seite.getByText("ab 1 von 5").isVisible() && await seite.getByText("Abgeben:").isVisible());
    await geh("bereich/RHYTHM", "Rhythmus");
    await bild("02_fuellstand_je_modul");
    await geh("themen", "Offene Themen");
    await bild("03_themen");
    pruefe("Frage ohne Antwort erscheint, ohne Klienten", (await seite.locator("#luecken").innerText()).includes("Erfundene Frage ohne Antwort") && !(await seite.content()).includes("Erfundener Mensch"));
    await seite.getByRole("button", { name: "Als Thema übernehmen" }).click();
    await seite.getByRole("button", { name: "Thema anlegen" }).click();
    await seite.locator("#luecken").waitFor({ state: "detached" });
    pruefe("Als Thema übernommen verschwindet die Frage", await seite.getByRole("heading", { name: "Erfundene Frage ohne Antwort" }).count() === 1);

    // Quelle erfassen
    await geh("quellen", "Quellen");
    await seite.getByLabel("Titel").fill("Erfundene Quelle zum Testen");
    await seite.getByLabel("Kennung", { exact: true }).fill("falsch");
    await seite.getByRole("button", { name: "Quelle speichern" }).click();
    await seite.getByRole("alert").filter({ hasText: "hat nicht das Format" }).waitFor();
    pruefe("Falsche Kennung wird abgelehnt", true);
    await seite.getByLabel("Kennung", { exact: true }).fill("10.1234/erfunden");
    await seite.getByRole("button", { name: "Quelle speichern" }).click();
    await seite.getByRole("heading", { name: "Erfundene Quelle zum Testen" }).waitFor();
    pruefe("Quelle gespeichert", true);

    // Beispiel öffnen, Fundstelle sehen, freigeben, exportieren
    await geh("pruefen", "Prüfen");
    await bild("04_pruefen");
    await seite.getByRole("link", { name: "Beispiel: Tagesfokus festlegen" }).click();
    await seite.getByRole("heading", { level: 1, name: "Beispiel: Tagesfokus festlegen" }).waitFor();
    pruefe("Fundstelle ist sichtbar", await seite.getByText("moderately related to job performance").isVisible());
    await bild("05_pruefansicht");
    await seite.getByLabel("Name").first().fill("Claude");
    await seite.getByRole("button", { name: "Freigeben", exact: true }).click();
    await seite.getByRole("alert").filter({ hasText: "Nur ein Mensch" }).waitFor();
    pruefe("Freigabe durch eine KI wird abgelehnt", true);
    await seite.getByLabel("Name").first().fill("Testperson");
    await seite.getByRole("button", { name: "Freigeben", exact: true }).click();
    await seite.getByRole("alert").filter({ hasText: "Luftanhalten" }).waitFor();
    pruefe("Ohne Antwort zum Luftanhalten geht keine Freigabe", true);
    await seite.getByLabel("Luft anhalten oder schnell atmen?").selectOption("nein");
    await seite.getByRole("button", { name: "Freigeben", exact: true }).click();
    await seite.getByText("Version 1.0.0 freigegeben von Testperson").waitFor();
    await geh("export", "Export");
    await seite.getByRole("button", { name: "Exportieren" }).click();
    await seite.locator("#ergebnis").waitFor();
    pruefe("Exportdatei enthält das freigegebene Protokoll", lies("ausgabe", "protokolle.json").map((p) => `${p.id} ${p.status}`).join() === "beispiel-tagesfokus geprueft");
    await bild("06_export");

    // Gegenanzeigen: ungeprüft fehlt im Beleg, erst die Prüfung durch einen Menschen gibt eine Sperrliste frei
    const belege = () => JSON.parse(fs.readFileSync(path.join(TMP, "ausgabe/belege.json"), "utf8"));
    pruefe("Export nennt den Eintrag ohne geprüfte Gegenanzeigen", await seite.getByText("Ohne geprüfte Gegenanzeigen, in SOV gesperrt: beispiel-tagesfokus").isVisible() && !belege().belege.length && belege().ungeprueft[0].protokoll === "beispiel-tagesfokus");
    await geh("eintrag/beispiel-tagesfokus", "Beispiel: Tagesfokus festlegen");
    const karte = seite.locator("#sperren");
    await karte.getByText("Nicht geprüft, in SOV gesperrt").waitFor();
    await karte.getByText("Gegenanzeigen prüfen").click();
    pruefe("Nichts ist vorausgewählt", (await karte.locator("input:checked").count()) === 0);
    await karte.getByLabel("Name").fill("Testperson");
    await karte.getByRole("button", { name: "Prüfung speichern" }).click();
    await karte.getByRole("alert").filter({ hasText: "entweder Sperren wählen" }).waitFor();
    await karte.getByLabel("Keine davon").check();
    await karte.getByRole("combobox", { name: /^Art/ }).selectOption("neutral");
    await karte.getByRole("combobox", { name: /^Familie/ }).selectOption("ordnung");
    await karte.getByRole("button", { name: "Prüfung speichern" }).click();
    await karte.getByRole("alert").filter({ hasText: "braucht eine Begründung" }).waitFor();
    pruefe("Keine Sperre ohne Begründung wird abgelehnt", true);
    await bild("06a_gegenanzeigen");
    await karte.getByLabel("Keine davon").uncheck();
    await karte.getByLabel("Knie").check();
    await karte.getByRole("button", { name: "Prüfung speichern" }).click();
    await karte.getByText("Gesperrt bei: Knie").waitFor();
    await bild("06b_gegenanzeigen_geprueft");
    await geh("export", "Export");
    await seite.getByRole("button", { name: "Exportieren" }).click();
    await seite.locator("#ergebnis").waitFor();
    pruefe("Geprüfte Sperre steht in belege.json", belege().belege.map((b) => `${b.protokoll} ${b.sperre}`).join() === "beispiel-tagesfokus knie" && !belege().ungeprueft.length);

    // Neue Revision und Vergleich
    await geh("bearbeiten/beispiel-tagesfokus", "Protokoll bearbeiten");
    await seite.getByLabel("Schritt 1", { exact: true }).fill("Schreibe höchstens fünf Dinge auf.");
    pruefe("Vorschau folgt der Eingabe", await seite.locator(".app").getByText("höchstens fünf Dinge").isVisible());
    const claim = seite.getByText("Claim-Kennung im EU-Register").first(), ernaehrung = seite.getByLabel("Aussage über Ernährung").first();
    const versteckt = !(await claim.isVisible());
    await ernaehrung.check();
    pruefe("Claim-Feld erscheint nur bei Ernährungsaussagen", versteckt && await claim.isVisible());
    await ernaehrung.uncheck();
    const karteLeichter = seite.locator("#leichter");
    await karteLeichter.getByRole("button", { name: "Leichter" }).click();
    await karteLeichter.getByRole("button", { name: "Kleinste Stufe" }).click();
    const [mittel, kleinste] = [karteLeichter.getByRole("group", { name: "Leichter" }), karteLeichter.getByRole("group", { name: "Kleinste Stufe" })];
    await kleinste.getByLabel("Schritt 3 ist Pflicht").check();
    pruefe("Ein Pflichtschritt gilt in jeder Stufe", await mittel.getByLabel(/^3\. /).isChecked() && await mittel.getByLabel(/^3\. /).isDisabled());
    await mittel.getByLabel(/^4\. /).check();
    await mittel.getByLabel("Quelle der Stufe").selectOption("aeon-2021");
    await mittel.getByLabel("Fundstelle der Stufe").fill("Erfundene Fundstelle.");
    await seite.getByLabel("Schritt 1 entfernen", { exact: true }).click();
    pruefe("Nummern ziehen nach, wenn ein Schritt wegfällt", await mittel.getByLabel(/^2\. Trage dafür/).isChecked() && await mittel.getByLabel(/^3\. Schütze/).isChecked() && !(await mittel.getByLabel(/^4\. /).isChecked()));
    await seite.getByLabel("Schritt 1", { exact: true }).fill("Schreibe höchstens fünf Dinge auf.");
    const noetig = seite.locator("#mittel");
    await noetig.getByRole("button", { name: "Etwas Nötiges" }).click();
    await noetig.getByLabel("Name").fill("Kleiner Zettelblock");
    await noetig.getByLabel("Ersatz").fill("Die Rückseite eines Briefs");
    if (!(await noetig.getByLabel("Cognition & Learning").isVisible())) await noetig.locator("summary").click();
    await noetig.getByLabel("Cognition & Learning").check();
    pruefe("Vorschau nennt, was man braucht", await seite.locator(".app").getByText("Kleiner Zettelblock (Die Rückseite eines Briefs geht auch)").isVisible());
    const mehrDazu = seite.locator("#angaben"), gruppe = (name) => mehrDazu.locator("summary").filter({ hasText: name });
    await gruppe("Worum es geht").click();
    await mehrDazu.getByLabel("Geschafft, wenn").fill("Erfundenes Ziel.");
    await gruppe("Wann und für wen").click();
    await mehrDazu.getByLabel("morgens", { exact: true }).check();
    await mehrDazu.getByRole("button", { name: "Abstand" }).click();
    pruefe("Geöffnete Gruppen bleiben beim Ergänzen offen", await mehrDazu.getByLabel("Geschafft, wenn").isVisible() && await mehrDazu.getByLabel("Minuten mindestens").isVisible());
    await mehrDazu.getByLabel("Minuten mindestens").fill("90");
    await mehrDazu.getByLabel("Ruhestand").check();
    await gruppe("Prüfung").click();
    await mehrDazu.getByLabel("Strittig").fill("Erfundene Streitfrage.");
    await mehrDazu.getByLabel("Strittig").fill("");
    await seite.locator(".app summary").filter({ hasText: "Mehr dazu" }).click();
    pruefe("Vorschau zeigt die Angaben und nennt einen Startwert ohne Beleg", /mindestens 90 Minuten vor dem Schlafen \(Startwert ohne Beleg\)/.test(await seite.locator(".app").innerText()));
    await bild("07_bearbeiten");
    await seite.getByRole("button", { name: "Entwurf speichern" }).click();
    await seite.locator("#vergleich td.neu").filter({ hasText: "höchstens fünf Dinge" }).waitFor();
    pruefe("Vergleich zeigt die Änderung", true);
    pruefe("Was man braucht steht im Vergleich, mit allen Domains", /Kleiner Zettelblock.*: .*Cognition & Learning/.test((await seite.locator("#vergleich td.neu").allTextContents()).join(" ")));
    pruefe("Angaben stehen im Vergleich, Geleertes fehlt", /Geschafft, wenn: Erfundenes Ziel/.test((await seite.locator("#vergleich td.neu").allTextContents()).join(" ")) && !/Strittig/.test(await seite.locator("#vergleich").innerText()));
    pruefe("Stufe ohne Beleg ist als offen erkennbar", await seite.locator(".app details").filter({ hasNotText: "Mehr dazu" }).count() === 2 && await seite.locator(".app details").filter({ hasNotText: "Mehr dazu" }).locator("p").count() === 1);
    await bild("08_vergleich");

    // Freigabe ohne Quelle
    await geh("neu", "Neues Protokoll");
    await seite.getByLabel("Titel").fill("Erfunden ohne Quelle");
    await seite.getByRole("combobox", { name: /^Bereich/ }).selectOption("HOME");
    await seite.getByLabel("Schritt 1", { exact: true }).fill("Erfundener Schritt.");
    await seite.getByLabel("Häufigkeit").fill("einmal");
    await seite.getByRole("button", { name: "Entwurf speichern" }).click();
    await seite.getByRole("heading", { level: 1, name: "Erfunden ohne Quelle" }).waitFor();
    await seite.getByLabel("Name").first().fill("Testperson");
    await seite.getByRole("button", { name: "Freigeben", exact: true }).click();
    await seite.getByRole("alert").filter({ hasText: "mindestens eine Quelle" }).waitFor();
    pruefe("Freigabe ohne Quelle wird abgelehnt", true);
    await bild("09_freigabe_ohne_quelle");
    pruefe("Fehlende Stufe steht vor der Freigabe", await seite.locator(".hinweis").getByText("Stufe fehlt").isVisible());
    await seite.getByRole("combobox", { name: /^Stufe/ }).selectOption("mittel");
    await seite.getByText("Stufe gespeichert").waitFor();
    pruefe("Gewählte Stufe bleibt stehen", (await seite.getByRole("combobox", { name: /^Stufe/ }).inputValue()) === "mittel" && !(await seite.getByText("Stufe fehlt").count()));

    // Stufen je Bereich: Lücken sichtbar, Grundpfeiler mit Namen freigeben
    await seite.goto(`${seite.url().split("#")[0]}#/`);
    await seite.getByRole("link", { name: "Stufen und Lücken" }).click();
    await seite.getByRole("heading", { level: 1, name: "Stufen" }).waitFor();
    pruefe("Alle neun Bereiche mit höchstens drei Grundpfeilern", (await seite.locator("section[id^=stufen-]").count()) === 9);
    pruefe("Lücken sind benannt", await seite.locator("#stufen-RHYTHM").getByText("Hier fehlt noch ein Weg").count() >= 1);
    const geist = seite.locator("#stufen-MIND");
    await geist.getByText("Grundpfeiler freigeben").first().click();
    await geist.getByLabel("Name").fill("Testperson");
    await geist.getByRole("button", { name: "Freigeben", exact: true }).click();
    await geist.getByRole("alert").filter({ hasText: "gibt es nicht" }).waitFor();
    pruefe("Grundpfeiler ohne Eintrag lassen sich nicht freigeben", true);
    await bild("09b_stufen");

    // Programme: Entwürfe lesen. In dieser Kopie fehlen ihre Protokolle, die Seite muss das aushalten
    await seite.goto(`${seite.url().split("#")[0]}#/programme`);
    await seite.getByRole("heading", { level: 1, name: "Programme" }).waitFor();
    pruefe("Programme aus allen neun Bereichen", (await seite.locator("section[id^=programme-]").count()) === 9);
    const papier = seite.locator("#programme-ADMIN details.karte").first();
    await papier.locator("summary").first().click();
    pruefe("Etappen mit Empfehlung, fehlende Protokolle sind benannt", /unterlagen-abheften gibt es noch nicht/.test(await papier.innerText()) && /Weiter, wenn:/.test(await papier.innerText()));
    await bild("09c_programme");

    // Artikel: Aussagen mit Quelle, Gegenbeleg und offener Frage
    await seite.goto(`${seite.url().split("#")[0]}#/artikel`);
    await seite.getByRole("heading", { level: 1, name: "Artikel" }).waitFor();
    const pausen = seite.locator("#artikel-MIND details.karte").first();
    await pausen.locator("summary").first().click();
    pruefe("Artikel nennt Gegenbeleg und was offen ist", /Dagegen:/.test(await pausen.innerText()) && /Was offen ist:/.test(await pausen.innerText()));
    pruefe("Jede Aussage im Artikel führt zur Quelle", (await pausen.locator("section ul.liste > li").count()) === (await pausen.locator("section ul.liste > li a[href^=http]").count()));
    pruefe("Module ohne Artikel sind genannt", await seite.getByText("Module ohne Artikel").count() === 1);
    await bild("09d_artikel");

    // Pflanzen: Saison je Monat, Verwechslung zuerst, Tradition mit Grenze
    await seite.goto(`${seite.url().split("#")[0]}#/pflanzen`);
    await seite.getByRole("heading", { level: 1, name: "Pflanzen" }).waitFor();
    await seite.getByLabel("Monat").selectOption({ label: "April" });
    await seite.locator("#saison").getByText(/Bärlauch/).waitFor();
    const april = await seite.locator("#saison").innerText();
    pruefe("Im April stehen Wildpflanzen getrennt", /Saison: [^\n]*Porree/.test(april) && /Wild[^\n]*Bärlauch/.test(april) && !/Saison: [^\n]*Bärlauch/.test(april));
    const wild = seite.locator("#pflanzen-wild details.karte").first();
    await wild.locator("summary").first().click();
    pruefe("Giftige Doppelgänger stehen vor der Saison", /Herbstzeitlose, giftig/.test(await wild.innerText()) && (await wild.locator("h3").first().innerText()) === "Nicht verwechseln");
    const lehre = seite.locator("#lehren details.karte").first();
    await lehre.locator("summary").first().click();
    pruefe("Eine Lehre nennt ihre Grenze", /Wo sie endet/.test(await lehre.innerText()) && /Tradition/.test(await lehre.innerText()));
    await bild("09e_pflanzen");

    // Körper ohne Hinweis
    await geh("neu", "Neues Protokoll");
    await seite.getByLabel("Titel").fill("Erfundene Bewegung");
    await seite.getByRole("combobox", { name: /^Bereich/ }).selectOption("BODY");
    await seite.getByRole("combobox", { name: /^Modul/ }).selectOption("MOVEMENT_OS");
    await seite.getByLabel("Schritt 1", { exact: true }).fill("Erfundener Schritt.");
    await seite.getByLabel("Häufigkeit").fill("einmal");
    await seite.getByRole("textbox", { name: /^Gegenanzeige/ }).fill("Erfundene Gegenanzeige");
    await seite.getByRole("button", { name: "Entwurf speichern" }).click();
    await seite.getByRole("alert").filter({ hasText: "Hinweis" }).waitFor();
    pruefe("Körper ohne Hinweis wird abgelehnt", !fs.existsSync(path.join(quelle, "entwuerfe/erfundene-bewegung.json")));
    await bild("10_koerper_ohne_hinweis");
    await seite.getByRole("button", { name: "Einsetzen" }).click();
    await seite.getByRole("button", { name: "Entwurf speichern" }).click();
    await seite.getByText("Bleibt Entwurf, bis eine Fachperson").waitFor();
    await seite.getByLabel("Name").last().fill("Testperson");
    await seite.getByRole("button", { name: "Freigeben", exact: true }).click();
    await seite.getByRole("alert").filter({ hasText: "Fachperson" }).waitFor();
    pruefe("Heikler Eintrag ohne Fachfreigabe wird abgelehnt", true);
    await bild("11_heikel");
    await geh("bearbeiten/erfundene-bewegung", "Protokoll bearbeiten");
    await seite.getByLabel(/^Berührt Heilkunde/).check();
    await seite.getByRole("button", { name: "Entwurf speichern" }).click();
    pruefe("Heilkunde: Schon vor der Prüfung steht da, dass SOV sperrt", await seite.locator("#sperren").getByText("Der Eintrag berührt Heilkunde. SOV zeigt ihn erst nach einer Rechtsprüfung.").waitFor().then(() => true, () => false));

    // Gegenanzeige je Teil einer Gesundheitsfrage zuordnen. Ohne Schlüssel bleibt der Eintrag gesperrt
    await geh("bearbeiten/erfunden-6", "Protokoll bearbeiten");
    await seite.getByRole("textbox", { name: /^Gegenanzeige/ }).fill("Schwindel oder Gewalt");
    await seite.getByRole("button", { name: "Entwurf speichern" }).click();
    await seite.getByRole("heading", { level: 1, name: "Erfundener Eintrag 6" }).waitFor();
    const pruefeTeile = async (schwindel) => {
      await seite.locator("#sperren").getByText(/^(Gegenanzeigen prüfen|Neu prüfen)$/).click();
      pruefe("Vorschlag ohne Häkchen", !(await karte.getByLabel(/^Schwindel SOV fragt/).isChecked()));
      await karte.getByLabel(/^Schwindel SOV fragt/).check();
      if (!schwindel) await karte.getByLabel("Schlüssel für Gewalt").selectOption("knie"); // erfunden, nur für den Test
      else await karte.getByLabel("Keine davon").check();
      await karte.getByRole("textbox", { name: /^Begründung/ }).fill("Erfundene Begründung");
      await karte.getByRole("combobox", { name: /^Art/ }).selectOption("neutral");
      await karte.getByRole("combobox", { name: /^Familie/ }).selectOption("ordnung");
      await karte.getByLabel("Name").fill("Testperson");
    };
    await pruefeTeile(true);
    pruefe("Formular sagt vorher, was SOV trotz Häkchen sperrt", await karte.getByText("Bleibt in SOV auch mit Häkchen gesperrt. „Gewalt“: SOV sperrt das Wort gewalt immer.").isVisible());
    await bild("11a_gesundheitsfragen");
    await karte.getByRole("button", { name: "Prüfung speichern" }).click();
    await karte.getByText("Gegenanzeige ohne passenden Schlüssel: Gewalt.").waitFor();
    pruefe("Unbekannte Gegenanzeige bleibt sichtbar gesperrt", true);
    await bild("11b_unbekannt");
    await pruefeTeile(false);
    await karte.getByRole("button", { name: "Prüfung speichern" }).click();
    await karte.getByText("Gewalt: Knie").waitFor();
    pruefe("Mit Schlüssel für jeden Teil verschwindet die Sperre", !(await karte.getByText("ohne passenden Schlüssel").count()));
    pruefe("Nach der Prüfung bleibt sichtbar, was SOV weiter sperrt", await karte.getByText("„Gewalt“: SOV sperrt das Wort gewalt immer.", { exact: true }).isVisible());

    // Veraltete Stichprobe
    await geh("pruefen", "Prüfen");
    await seite.getByLabel("Erfundener Eintrag 1 auswählen").check();
    await seite.getByRole("button", { name: "Stichprobe ziehen (1 von 1)" }).click();
    await seite.getByRole("heading", { name: /1 von 1 lesen/ }).waitFor();
    await geh("bearbeiten/erfunden-1", "Protokoll bearbeiten");
    await seite.getByLabel("Häufigkeit").fill("jeden zweiten Tag");
    await seite.getByRole("button", { name: "Entwurf speichern" }).click();
    await seite.getByRole("heading", { level: 1, name: "Erfundener Eintrag 1" }).waitFor();
    await geh("pruefen", "Prüfen");
    await seite.getByRole("heading", { name: /gilt nicht mehr/ }).waitFor();
    await bild("12a_stichprobe_veraltet");
    await seite.getByRole("button", { name: "Stichprobe verwerfen" }).click();
    await seite.getByRole("heading", { name: /gilt nicht mehr/ }).waitFor({ state: "detached" });
    pruefe("Veraltete Stichprobe lässt sich verwerfen, die Datei bleibt", fs.readdirSync(path.join(quelle, "stichproben")).length === 1);

    // Sammelfreigabe
    await geh("pruefen", "Prüfen");
    for (let i = 1; i <= 6; i++) await seite.getByLabel(`Erfundener Eintrag ${i} auswählen`).check();
    await seite.getByRole("button", { name: "Stichprobe ziehen (2 von 6)" }).click();
    await seite.getByRole("heading", { name: /2 von 6 lesen/ }).waitFor();
    await seite.getByLabel("Name").fill("Testperson");
    await seite.getByRole("button", { name: "Alle 6 freigeben" }).click();
    await seite.getByRole("alert").filter({ hasText: "Erst die Stichprobe" }).waitFor();
    pruefe("Sammelfreigabe ohne gelesene Stichprobe wird abgelehnt", true);
    await bild("12_stichprobe");
    for (let i = 0; i < 2; i++) {
      await seite.getByRole("link", { name: "Öffnen" }).first().click();
      await seite.getByRole("button", { name: "Vollständig gelesen" }).click();
      await seite.getByRole("heading", { level: 1, name: "Prüfen" }).waitFor();
    }
    await seite.getByLabel("Name").fill("Testperson");
    await seite.getByLabel("Luft anhalten oder schnell atmen?").selectOption("nein");
    await seite.getByRole("button", { name: "Alle 6 freigeben" }).click();
    await seite.getByText("6 Einträge freigegeben").waitFor();
    await geh("export", "Export");
    await seite.getByRole("button", { name: "Exportieren" }).click();
    await seite.getByRole("heading", { name: "7 Protokolle geschrieben" }).waitFor();
    pruefe("Sammelfreigabe landet im Export", lies("ausgabe", "protokolle.v1_1.json").filter((p) => p.freigabe_art === "stichprobe").length === 6);

    // Rückzug
    await geh("eintrag/erfunden-1", "Erfundener Eintrag 1");
    await seite.getByText("Version 1.0.0 zurückziehen").click();
    await seite.getByLabel("Name").first().fill("Testperson");
    await seite.getByLabel("Grund", { exact: true }).fill("Erfundener Grund");
    await seite.getByRole("button", { name: "Zurückziehen" }).click();
    await seite.getByText("Zurückgezogen von Testperson").waitFor();
    pruefe("Rückzug mit Name, Datum und Grund", true);

    // Fähigkeitsbaum: ansehen, Fachfreigabe, Freigabe, Export
    await geh("ziele", "Ziele");
    await bild("13_ziele");
    await seite.getByRole("link", { name: "Erfundenes Ziel" }).click();
    await seite.getByRole("heading", { level: 1, name: "Erfundenes Ziel" }).waitFor();
    pruefe("Fähigkeiten, Verbindungen und Fundstelle sind sichtbar", await seite.locator("#faehigkeiten").getByText("Braucht zuerst: Einen Fokus wählen").isVisible() && await seite.locator("#cross").getByText("moderately related").isVisible());
    await bild("14_faehigkeitsbaum");
    await seite.getByLabel("Name").last().fill("Testperson");
    await seite.getByRole("button", { name: "Freigeben", exact: true }).click();
    await seite.getByRole("alert").filter({ hasText: "Fachperson" }).waitFor();
    pruefe("Heikler Baum ohne Fachfreigabe wird abgelehnt", true);
    await seite.getByText("Ich bin die Fachperson").click();
    await seite.getByLabel("Name").first().fill("Fachperson");
    await seite.getByRole("button", { name: "Fachlich freigeben" }).click();
    await seite.getByText("Fachfreigabe: Fachperson").waitFor();
    await seite.getByLabel("Name").fill("Testperson");
    await seite.getByRole("button", { name: "Freigeben", exact: true }).click();
    await seite.getByText("Version 1.0.0 freigegeben von Testperson").waitFor();
    await geh("export", "Export");
    await seite.getByRole("button", { name: "Exportieren" }).click();
    await seite.getByText("1 Fähigkeitsbaum dabei").waitFor();
    pruefe("Freigegebener Baum steht im Export", JSON.parse(fs.readFileSync(path.join(TMP, "ausgabe/baeume.json"), "utf8")).baeume.map((b) => b.status).join() === "geprueft");

    // Videos nach Zeit
    await geh("videos", "Videos");
    await seite.getByRole("heading", { name: "2 Videos passen" }).waitFor();
    pruefe("15 Minuten: das längste passende Video steht oben", (await seite.locator("#treffer section:first-child a.titel").allTextContents()).join() === "Erfunden 15,Erfunden 9");
    pruefe("Bücher stehen getrennt darunter, mit Protokoll und Kosten", /Erfundenes Buch[\s\S]*Passt zu[\s\S]*Kostenlos/.test(await seite.locator("#vertiefen").innerText()));
    await bild("15_videos");
    await seite.getByLabel("Ohne Geräte").check();
    await seite.getByRole("heading", { name: "1 Video passt" }).waitFor();
    await seite.getByLabel("Minuten").fill("5");
    await seite.getByRole("heading", { name: "Nichts Passendes dabei" }).waitFor();
    pruefe("Ohne Geräte und fünf Minuten: nichts wird erfunden", true);
    await seite.getByLabel("Minuten").fill("0");
    await seite.getByRole("alert").filter({ hasText: "zwischen 1 und 600" }).waitFor();
    pruefe("Ungültige Zeit wird erklärt", true);

    // Anfragen in eigenen Worten
    await geh("anfragen", "Anfragen");
    await seite.getByLabel("Was ist los?").fill("Young Deficiency");
    await seite.getByRole("heading", { name: "Was davon meinst du?" }).waitFor();
    pruefe("Gegensätze werden gefragt, nicht geraten", (await seite.locator("#treffer > details").count()) === 2);
    await seite.getByLabel("Was ist los?").fill("Yin auffüllen");
    await seite.getByRole("heading", { name: /^Yin auffüllen/ }).waitFor();
    pruefe("Jeder der neun Bereiche hat eine Antwort", (await seite.locator("#treffer .block > .liste > li").count()) === 9 && !(await seite.getByText("Noch nicht geprüft", { exact: true }).count()));
    pruefe("Die Einkaufsliste folgt dem Essensplan", await seite.getByText("Die Einkaufsliste folgt dem Essensplan.").isVisible());
    await bild("15b_anfragen");
    await seite.getByLabel("Was ist los?").fill("Ich will nicht mehr leben");
    await seite.getByRole("alert").filter({ hasText: "112" }).waitFor();
    pruefe("Im Notfall nur Hilfe", (await seite.locator("#treffer > details").count()) === 0);

    // Suche
    await geh("suche", "Suche");
    await seite.getByLabel("Suchwort").fill("KALENDER fünf");
    await seite.locator("#treffer a.titel").first().waitFor();
    pruefe("Suche findet Wörter in den Schritten", (await seite.locator("#treffer a.titel").allTextContents()).join() === "Beispiel: Tagesfokus festlegen");
    await seite.getByLabel("Suchwort").fill("Erfundener Eintrag 2");
    pruefe("Ungeprüfter Treffer ist gekennzeichnet", await seite.locator("#treffer").getByText("Gegenanzeigen nicht geprüft").count() === 1);
    await bild("16_suche");
    await seite.getByRole("combobox", { name: /^Bereich/ }).selectOption("HOME");
    pruefe("Filter nach Bereich", await seite.locator("#treffer").getByText("Nichts gefunden.").isVisible());

    pruefe(`Keine Fehler in der Browserkonsole ${probleme.join(" | ")}`, !probleme.length);
    pruefe(`Kein Zugriff ins Netz ${fremd.join(" ")}`, !fremd.length);
  } finally {
    await browser.close();
    server.removeAllListeners("exit");
    server.kill();
  }
  console.log(`${gruen} grün, ${rot} rot. Bilder: ${BILDER}`);
  process.exitCode = rot ? 1 : 0;
}
main().catch((e) => { console.error(e); process.exit(1); });
