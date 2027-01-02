// Material zurückziehen (ARC-NEU-02). Aufruf siehe README. Überschreibt ARCAVA_STUDIO_DATA.
import { chromium } from "playwright-core";
import { angemeldet } from "./anmelden.mjs";
import { promises as fs } from "node:fs";
const B = "http://localhost:3119", AUS = process.argv[2] ?? "e2e-bilder", DATA = process.env.ARCAVA_STUDIO_DATA;
const CHROME = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
if (!DATA) throw new Error("ARCAVA_STUDIO_DATA fehlt");
await fs.mkdir(AUS, { recursive: true });
let fehler = 0;
const pruefe = (ok, was) => { console.log((ok ? "OK   " : "FEHL ") + was); if (!ok) fehler++; };
const t = "2026-12-01T08:00:00.000Z", LINK = "https://beispiel.de/plan.pdf", YT = "https://youtu.be/dQw4w9WgXcQ";
const inhalt = { title: "Ruhe", description: "", phases: [{ id: "ph", title: "Ankommen", goal: "" }],
  steps: [{ id: "s1", title: "Lesen", body: "Lies den Plan", video_url: LINK, minutes: 5, phase_id: "ph", cadence: "einmalig" },
    { id: "s2", title: "Atmen", body: "", video_url: YT, minutes: 5, phase_id: "ph", cadence: "einmalig" }] };
const assessment = { client_id: "c1", status: "freigegeben", e0: {}, e1: { zeitzone: "Europe/Berlin" }, e2: {}, e4: {}, areas: {}, coach: {}, ziele: [], started_at: t, updated_at: t };
await fs.writeFile(DATA, JSON.stringify({
  clients: [{ id: "c1", name: "Lena Test", email: "", goal: "", access_token: "tokenlena", created_at: t }],
  programs: [{ id: "j", created_at: t, version: 1, ...inhalt }], journey_versions: [{ journey_id: "j", version: 1, published_at: t, ...inhalt }],
  assignments: [{ id: "a", client_id: "c1", program_id: "j", version: 1, assigned_at: t }], assessments: [assessment],
  coach_profile: { name: "Coach", praxis: "", fachrichtungen: ["coaching"], zielgruppen: [], zielgruppe_text: "", methoden: "", tabellen_version: "", updated_at: t },
}));
const br = angemeldet(await chromium.launch({ executablePath: CHROME }), DATA);
const p = await br.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
const html = async pf => { await p.context().vorbereiten(B + pf); return (await p.request.get(B + pf)).text(); };
const zeile = url => p.locator('[data-testid="material"]', { hasText: url });
const ziehe = async (url, grund) => {
  await zeile(url).locator("summary").click();
  await zeile(url).locator('input[name="grund"]').fill(grund);
  await zeile(url).locator('button[type="submit"]').click();
  await p.locator('[data-zustand="zurueckgezogen"]', { hasText: url }).waitFor();
};
pruefe((await html("/k/tokenlena")).includes(LINK), "Klient sieht den Link vor dem Rückzug");
await p.goto(B + "/coach/material");
pruefe(await p.locator('[data-testid="material"]').count() === 2, "Übersicht zeigt beide Links");
pruefe((await zeile(LINK).innerText()).includes("Ruhe: Lesen"), "Übersicht nennt Journey und Schritt");
await ziehe(LINK, "Es gibt eine neuere Fassung");
await ziehe(YT, "");
await p.screenshot({ path: AUS + "/1-material-1280.png", fullPage: true });
let k = await html("/k/tokenlena");
pruefe(!k.includes("beispiel.de/plan"), "Der Link steht nirgends mehr in der Antwort an den Klienten");
pruefe(!k.includes("dQw4w9WgXcQ"), "Das Video auch nicht");
pruefe(k.includes("neuere Fassung"), "Der Klient liest den Grund");
pruefe(k.includes("Lies den Plan"), "Die Anleitung des Schritts bleibt");
const roh = JSON.parse(await fs.readFile(DATA, "utf8"));
pruefe(roh.journey_versions[0].steps[0].video_url === LINK, "Die veröffentlichte Version ist unverändert");
await p.goto(B + "/coach/programs/j");
pruefe((await p.locator("main").innerText()).includes("Klienten sehen dieses Material nicht"), "Der Coach sieht den Rückzug in der Journey");
await p.locator("button", { hasText: "Bearbeiten" }).click();
await p.locator("button", { hasText: "Prüfen und veröffentlichen" }).click();
await p.locator('[data-testid="pruefung"]').waitFor();
pruefe((await p.locator('[data-testid="pruefung"]').innerText()).includes("zurückgezogen"), "Mit zurückgezogenem Material lässt sich nichts Neues veröffentlichen");
await p.goto(B + "/coach/material");
await zeile(LINK).locator("button", { hasText: "Wieder zeigen" }).click();
await p.locator('[data-zustand="sichtbar"]', { hasText: LINK }).waitFor();
k = await html("/k/tokenlena");
pruefe(k.includes(LINK) && !k.includes("dQw4w9WgXcQ"), "Wieder zeigen gilt nur für diesen Link");
const m = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
for (const [n, pf] of [["2-klient-390", "/k/tokenlena"], ["3-material-390", "/coach/material"]]) {
  await m.goto(B + pf);
  pruefe(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n + ": kein Überlauf");
  await m.screenshot({ path: AUS + "/" + n + ".png", fullPage: true });
}
await br.close();
console.log(fehler ? fehler + " Fehler" : "ALLE PRÜFUNGEN OK");
process.exit(fehler ? 1 : 0);
