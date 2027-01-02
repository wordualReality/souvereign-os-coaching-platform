// E2E: Bild je Journey für Klient und Coach (Doc 106, P22). Server auf Port 3122.
// Aufruf: ARCAVA_STUDIO_DATA=<Datenablage des Servers> node e2e/bild.mjs <screenshot-ordner>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { angemeldet } from "./anmelden.mjs";
const out = process.argv[2] ?? "e2e-bilder", base = "http://localhost:3122", ablage = process.env.ARCAVA_STUDIO_DATA;
if (!ablage) { console.error("FAIL: ARCAVA_STUDIO_DATA fehlt"); process.exit(1); }
mkdirSync(out, { recursive: true });
const je = x => Object.fromEntries(["finance", "admin", "body", "mind", "relationships", "rhythm", "spirit", "home", "work"].map(k => [k, structuredClone(x)]));
const T = x => `[data-testid=${x}]`, lies = () => JSON.parse(readFileSync(ablage, "utf8"));
// Alles hängt am Montag dieser Woche, damit der Durchlauf an jedem Wochentag dasselbe prüft.
const heute = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Berlin" }), d0 = new Date(heute + "T10:00:00Z"), seitMontag = (d0.getUTCDay() + 6) % 7;
const tag = (woche, i) => { const d = new Date(d0); d.setUTCDate(d.getUTCDate() - seitMontag + woche * 7 + i); return d.toISOString(); };
const st = (id, title, cadence, phase_id, x = {}) => ({ id, title, body: "Anleitung " + title, video_url: null, minutes: 5, phase_id, cadence, area: "body", ...x });
const phases = [{ id: "a", title: "Ankommen", goal: "" }, { id: "b", title: "Dranbleiben", goal: "" }, { id: "c", title: "Selbst steuern", goal: "" }];
const v1 = { title: "Ruhige Abende", description: "", phases, steps: [st("einmal", "Plan aufhängen", "einmalig", "a"), st("gehen", "Abendrunde gehen", "taeglich", "a"), st("ende", "Rückblick schreiben", "einmalig", "c")] };
const v2 = { ...v1, steps: [...v1.steps.slice(0, 2), st("kraft", "Kraft üben", "mehrmals_woche", "b", { pro_woche: 3 }), v1.steps[2]] };
const fertig = { title: "Schlafplatz einrichten", description: "", phases: [phases[0]], steps: [st("f1", "Vorhang kaufen", "einmalig", "a")] };
const c = (program_id, step_id, woche, ...tage) => tage.map(i => ({ client_id: "lena", program_id, step_id, completed_at: tag(woche, i), note: "", rating: "passend" }));
const dieseTage = Array.from({ length: Math.min(5, seitMontag + 1) }, (_, i) => i);
writeFileSync(ablage, JSON.stringify({
  clients: [{ id: "lena", name: "Lena Hoffmann", email: "", goal: "", access_token: "tok-lena", created_at: tag(-7, 0) }],
  programs: [{ id: "p", created_at: tag(-7, 0), version: 2, ...v2 }, { id: "f", created_at: tag(-7, 0), version: 1, ...fertig }],
  journey_versions: [{ journey_id: "p", version: 1, published_at: tag(-7, 0), ...v1 }, { journey_id: "p", version: 2, published_at: tag(-3, 0), ...v2 }, { journey_id: "f", version: 1, published_at: tag(-7, 0), ...fertig }],
  assignments: [{ id: "x", client_id: "lena", program_id: "p", version: 2, assigned_at: tag(-6, -1), wechsel: [{ version: 1, am: tag(-6, -1) }, { version: 2, am: tag(-2, 0) }] },
    { id: "y", client_id: "lena", program_id: "f", version: 1, assigned_at: tag(-6, 0) }],
  step_completions: [...c("p", "einmal", -6, 1), ...c("p", "gehen", -6, 0, 1, 2), ...c("p", "gehen", -5, 0, 1, 2, 3), ...c("p", "gehen", -4, 0, 2), ...c("p", "gehen", -3, 0, 1, 2, 3, 4, 5), ...c("p", "gehen", -2, 0, 1, 2, 4), ...c("p", "kraft", -2, 1, 3),
    ...c("p", "gehen", -1, 0, 2, 4), ...c("p", "kraft", -1, 1, 2, 3, 5), ...c("p", "gehen", 0, ...dieseTage), ...c("f", "f1", -5, 2)],
  assessments: [{ client_id: "lena", status: "freigegeben", vollversion: false, started_at: tag(-7, 0), updated_at: tag(-7, 0), completed_at: tag(-7, 0), freigegeben_at: tag(-7, 0), e0: { rolle: "klient", einwilligung: true, gesundheitsdaten: true, teilen_standard: true }, e1: { wohnort: "Köln", zeitzone: "Europe/Berlin", kaelte: "", hitze: "" },
    e2: { zustand: {}, stressoren: [], beschwerden: "", warnzeichen: "", behandlung: "" }, areas: je({ g1: "", g2: "", g3: "", g4: "", g5: "", selbstphase: "", last: null, impulse: {}, teilen: true, beantwortet: false }), coach: je({ phase: "", begruendung: "", vision_3j: "" }), e4: {}, ziele: [] }],
  coach_profile: { name: "Mara Berger", praxis: "Studio Kraft", fachrichtungen: ["personal_trainer"], zielgruppen: [], zielgruppe_text: "", methoden: "", tabellen_version: "", updated_at: tag(-7, 0) },
}));
const b = angemeldet(await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--no-sandbox"] }), ablage);
let n = 0;
const ok = (x, m) => { if (!x) { console.error("FAIL: " + m); process.exit(1); } n++; console.log("OK: " + m); };
const bild = async (p, name) => { ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + " scrollt nicht quer"); await p.screenshot({ path: `${out}/${name}.png`, fullPage: true }); };
const coach = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }), k = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
coach.setDefaultTimeout(10000); k.setDefaultTimeout(10000);
const fort = (zeit = "") => k.goto(base + "/k/tok-lena/fortschritt" + zeit);
const zeilen = p => p.locator("section:has-text('Ruhige Abende') " + T("wochen-zahlen") + " >> nth=0 >> tbody tr").evaluateAll(l => l.map(tr => [...tr.cells].slice(1).map(td => td.textContent)));

await fort();
const satz = (await k.textContent(T("bild-satz") + " >> nth=0"));
ok(satz === `Diese Woche hast du ${dieseTage.length} von 11 geschafft.`, "Die Aussage zählt die laufende Woche: " + satz);
let z = await zeilen(k);
ok(z.length === 4 && z[1][0] === "6 und 1 mehr" && z[1][1] === "11", "Die Vorwoche hat eine eigene Zahl, Mehrarbeit füllt keine Lücke: " + z[1].join(" | "));
ok(z[2][1] === "11" && z[2][2].includes("Version 2 seit"), "Der Wechsel auf Version 2 steht an der richtigen Woche");
ok(z[3][1] === "8", "Vor dem Wechsel gilt der Plan der alten Version, der einmalige Schritt zählt nicht mehr");
ok((await k.textContent(T("einmal") + " >> nth=0")).startsWith("3 von 4"), "Jeden Schritt einmal gemacht steht getrennt von der Woche");
ok((await k.locator(T("phasen-fortschritt") + " li[data-stand=jetzt]").textContent()).includes("Selbst steuern"), "Der Weg zeigt, wo Lena gerade ist");
ok((await k.textContent(T("abgeschlossen"))).includes("abgeschlossen am"), "Eine fertige Journey steht mit Anfang und Ende da");
ok((await k.textContent("h1")) === "Was du geschafft hast", "Die Überschrift bleibt");
await bild(k, "1-klient-4-wochen-390");
await fort("?zeit=alles"); z = await zeilen(k);
ok(z.length === 7 && z.at(-1)[1] === "9", "Ganze Journey zeigt alle sieben Wochen, in der ersten zählt der einmalige Schritt"); await bild(k, "2-klient-ganz-390");
await fort("?zeit=7"); ok(await k.locator(T("sieben-tage") + " li").count() === 3, "Sieben Tage zeigt jeden Schritt, der diese Woche zählt"); await bild(k, "3-klient-7-tage-390");
await k.setViewportSize({ width: 1280, height: 900 }); await fort(); await bild(k, "4-klient-1280");

await coach.goto(base + "/coach/clients/lena"); const beimKlienten = await zeilen(k);
ok(JSON.stringify(await zeilen(coach)) === JSON.stringify(beimKlienten), "Klient und Coach sehen dieselben Zahlen");
ok((await coach.textContent(T("bild-satz") + " >> nth=0")) === satz.replace("du", "Lena").replace("hast", "hat"), "Beim Coach steht der Vorname");
await bild(coach, "5-coach-1280");
await k.goto(base + "/k/tok-lena/teilen"); await k.evaluate(() => 0);
const s = lies(); s.steps_nicht_geteilt = [{ client_id: "lena", program_id: "p", step_id: "gehen", seit: tag(0, 0) }]; writeFileSync(ablage, JSON.stringify(s));
await coach.reload(); ok(await coach.isVisible(T("bild-unvollstaendig")) && !(await coach.textContent(T("klient-bild") + " >> nth=0")).includes("Abendrunde"), "Nicht geteilte Schritte fehlen, und das Bild sagt es");
await fort(); ok((await k.textContent(T("coach-sieht"))).includes("unvollständig"), "Der Klient liest, dass der Coach das Bild unvollständig sieht");
await coach.setViewportSize({ width: 390, height: 844 }); await coach.reload(); await bild(coach, "6-coach-390");

// Umstellen schreibt den Tag mit.
const neu = lies(); neu.programs[0].version = 3; neu.programs[0].steps = v1.steps; neu.journey_versions.push({ journey_id: "p", version: 3, published_at: new Date().toISOString(), ...v1 }); writeFileSync(ablage, JSON.stringify(neu));
await coach.setViewportSize({ width: 1280, height: 900 }); await coach.goto(base + "/coach/programs/p?version=3"); await coach.click("button:has-text('Auf Version 3 umstellen')"); await coach.waitForSelector("text=Version 3, ");
const a = lies().assignments[0]; ok(a.version === 3 && a.wechsel.length === 3 && a.wechsel[2].version === 3 && a.wechsel[2].am.slice(0, 10) === new Date().toISOString().slice(0, 10), "Umstellen speichert Version und Tag");
await fort(); ok((await zeilen(k)).length === 4, "Nach der neuen Version bleibt alles lesbar");
await fort(); const y = lies().assignments[1]; ok(y.wechsel?.[0].am === y.assigned_at, "Eine ältere Zuweisung bekommt ihren bekannten Beginn, nichts Geschätztes");
console.log("ALLE " + n + " PRÜFUNGEN GRÜN"); await b.close();
