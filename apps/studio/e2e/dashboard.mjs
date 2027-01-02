// E2E Coach-Dashboard: wer braucht mich heute, Filter, Schwellen knapp unter und auf der Grenze.
// Aufruf: ARCAVA_STUDIO_DATA=... node e2e/dashboard.mjs <screenshot-ordner>
// Server auf Port 3112, Chrome unter /Applications/Google Chrome.app
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { angemeldet } from "./anmelden.mjs";

const out = process.argv[2] || "/tmp/arcava-dashboard-shots";
const dataFile = process.env.ARCAVA_STUDIO_DATA;
const base = process.env.ARCAVA_STUDIO_URL || "http://localhost:3112";
if (!dataFile) {
  console.error("FAIL: ARCAVA_STUDIO_DATA fehlt");
  process.exit(1);
}

mkdirSync(out, { recursive: true });

const TAG = 24 * 60 * 60 * 1000;
const jetzt = Date.now();
const iso = ms => new Date(ms).toISOString();
const vorTagen = n => iso(jetzt - n * TAG);

const profil = {
  name: "Mara Berger",
  praxis: "Studio Kraft und Atem",
  fachrichtungen: ["personal_trainer"],
  zielgruppen: ["Regulation und Stress"],
  zielgruppe_text: "",
  methoden: "",
  tabellen_version: "profil-tabelle-2026-12-19.1",
  updated_at: iso(jetzt),
};

const leer = () => ({
  clients: [],
  programs: [],
  assignments: [],
  step_completions: [],
  messages: [],
  onboarding_sessions: [],
  acute_protocols: [],
  acute_uses: [],
  assessments: [],
  coach_notes: [],
  coach_profile: profil,
});

const schreibe = store => writeFileSync(dataFile, JSON.stringify(store, null, 2));

const klient = (id, name, tage = 1) => ({
  id,
  name,
  email: name.toLowerCase().replace(/\s+/g, ".") + "@example.test",
  goal: "Erfundener Testdatensatz",
  access_token: "tok-" + id,
  created_at: vorTagen(tage),
});

const programm = (id, schritte) => ({
  id,
  title: "Programm " + id,
  description: "Testdaten",
  created_at: vorTagen(20),
  steps: schritte.map((title, i) => ({
    id: id + "-s" + (i + 1),
    title,
    body: "Schritt",
    video_url: null,
    minutes: 10,
  })),
});

const zuweisung = (clientId, programId, tage) => ({
  id: "asg-" + clientId,
  client_id: clientId,
  program_id: programId,
  assigned_at: vorTagen(tage),
});

const abschluss = (clientId, programId, stepId, tage, rating) => ({
  client_id: clientId,
  program_id: programId,
  step_id: stepId,
  completed_at: vorTagen(tage),
  note: "",
  rating: rating ?? null,
});

const nachricht = (id, clientId, author, tage) => ({
  id,
  client_id: clientId,
  author,
  body: "Testhinweis",
  sent_at: vorTagen(tage),
});

const akut = (id, clientId, tage, seen) => ({
  id,
  client_id: clientId,
  protocol_id: "akut-atem",
  started_at: vorTagen(tage),
  before: 7,
  after: 4,
  note: "",
  seen_by_coach: seen,
});

const assessment = (clientId, status, coachPhase) => ({
  client_id: clientId,
  katalog_version: "arcava-assessment-2026-12-19.1",
  status,
  schritt: 1,
  started_at: vorTagen(4),
  updated_at: vorTagen(1),
  completed_at: status === "in_arbeit" ? null : vorTagen(1),
  freigegeben_at: status === "freigegeben" ? vorTagen(1) : null,
  journey_program_id: null,
  e0: { rolle: "", einwilligung: true, gesundheitsdaten: false, teilen_standard: true },
  e1: { wohnort: "", zeitzone: "Europe/Berlin", kaelte: "", hitze: "" },
  e2: {
    zustand: {}, zustand_satz: "", ausgangslage: "", ueberleben: "", stressoren: [],
    schlaf_bett: "", schlaf_auf: "", schlaf_qualitaet: null, beschwerden: "", warnzeichen: "", behandlung: "",
  },
  areas: {},
  e4: { wochenzeit_min: null, non_negotiables: "", praeferenzen: "", veraenderungstyp: "" },
  coach: {
    rhythm: { phase: coachPhase ?? "", begruendung: "", vision_3j: "" },
    body: { phase: "", begruendung: "", vision_3j: "" },
  },
  ziele: [],
});

let n = 0;
const ok = (c, m) => {
  if (!c) {
    console.error("FAIL: " + m);
    process.exit(1);
  }
  n++;
  console.log("OK: " + m);
};

const b = angemeldet(await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--no-sandbox"],
}), dataFile);
const coach = await b.newPage({ viewport: { width: 1280, height: 900 } });
const shot = (p, name) => p.screenshot({ path: `${out}/${name}.png`, fullPage: true });

const oeffne = async (pfad = "/coach") => {
  await coach.goto(base + pfad, { waitUntil: "networkidle" });
};

const brauchtText = async name => {
  const item = coach.locator("[data-testid=braucht-heute] li[data-name='" + name + "']");
  if (await item.count() === 0) return "";
  return (await item.innerText()).replace(/\s+/g, " ");
};

const wocheText = async name => {
  const item = coach.locator("[data-testid=diese-woche] li[data-name='" + name + "']");
  return await item.count() === 0 ? "" : (await item.innerText()).replace(/\s+/g, " ");
};

const listeNamen = async () => coach.locator("[data-testid=klienten-liste] li").evaluateAll(nodes => nodes.map(n => n.getAttribute("data-name")));

// 1. Ohne Profil weiter zum Coach-Profil
schreibe({ ...leer(), coach_profile: null });
await coach.goto(base + "/coach");
await coach.waitForURL(/\/coach\/profil/);
ok(true, "Ohne Profil landet der Coach im Coach-Profil");

// 2. Keine Klienten
schreibe(leer());
await oeffne();
ok(await coach.isVisible("[data-testid=keine-klienten-heute]"), "Leerer Stand: keine Klienten im Heute-Block");
ok(await coach.isVisible("text=Noch keine Klienten. Lege rechts den ersten an."), "Leerer Stand: Liste wie bisher");
ok(await coach.isVisible("text=Klient anlegen"), "Klient anlegen bleibt sichtbar");

// 3. Klient anlegen funktioniert wie vorher
await coach.fill("input[name=name]", "Lena Hoffmann");
await coach.fill("input[name=email]", "lena@example.test");
await coach.fill("textarea[name=goal]", "Wieder einen festen Tagesrhythmus finden.");
await coach.click("text=Klient anlegen >> nth=-1");
await coach.waitForURL(/\/coach\/clients\//);
ok(await coach.isVisible("h1:has-text('Lena Hoffmann')"), "Klient anlegen leitet weiter wie vorher");

// 4. Niemand braucht dich, Klient ohne Assessment
const ruhig = leer();
ruhig.clients = [klient("c-ruhig", "Nina Klar", 2)];
ruhig.assessments = [assessment("c-ruhig", "freigegeben")];
ruhig.programs = [programm("p-ruhig", ["Schritt A", "Schritt B"])];
ruhig.assignments = [zuweisung("c-ruhig", "p-ruhig", 2)];
ruhig.step_completions = [abschluss("c-ruhig", "p-ruhig", "p-ruhig-s1", 1, "passend")];
schreibe(ruhig);
await oeffne();
ok(await coach.isVisible("[data-testid=niemand-braucht]"), "Niemand braucht dich heute");
ok(!(await coach.locator("[data-testid=braucht-heute]").innerText()).includes("Assessment abgeschickt"), "Freigegebenes Assessment ist kein Heute-Grund");
ok((await listeNamen()).includes("Nina Klar"), "Ruhiger Klient steht in der Liste");
ok(await coach.locator("li[data-name='Nina Klar']").locator("text=Assessment offen").count() === 0, "Freigegebenes Assessment ist nicht offen");

const ohneAs = leer();
ohneAs.clients = [klient("c-ohne", "Omar Ohne", 1)];
schreibe(ohneAs);
await oeffne();
ok(!(await brauchtText("Omar Ohne")).includes("Assessment abgeschickt"), "Klient ohne Assessment erscheint nicht mit abgeschicktem Assessment");
ok(await coach.isVisible("[data-testid=niemand-braucht]"), "Ohne Assessment und ohne anderen Grund braucht niemand");
await oeffne("/coach?filter=assessment");
ok((await listeNamen()).includes("Omar Ohne"), "Klient ohne Assessment steht im Filter Assessment offen");

// 5. Grund: ungesehene Akut-Nutzung
const akutUngesehen = leer();
akutUngesehen.clients = [klient("c-akut", "Pia Akut", 1)];
akutUngesehen.acute_uses = [akut("u1", "c-akut", 0, false)];
schreibe(akutUngesehen);
await oeffne();
ok((await brauchtText("Pia Akut")).includes("Akut genutzt, noch nicht gesehen"), "Grund: ungesehene Akut-Nutzung");

const akutGesehen = leer();
akutGesehen.clients = [klient("c-akut2", "Pia Gesehen", 1)];
akutGesehen.acute_uses = [akut("u2", "c-akut2", 0, true)];
schreibe(akutGesehen);
await oeffne();
ok(await coach.isVisible("[data-testid=niemand-braucht]"), "Gesehene einzelne Akut-Nutzung ist kein Heute-Grund");

// 6. Grund: abgeschicktes Assessment
const abgeschickt = leer();
abgeschickt.clients = [klient("c-as", "Sven Schick", 1)];
abgeschickt.assessments = [assessment("c-as", "abgeschlossen")];
schreibe(abgeschickt);
await oeffne();
ok((await wocheText("Sven Schick")).includes("Assessment abgeschickt") && await coach.isVisible("[data-testid=niemand-braucht]"), "Abgeschicktes Assessment steht in der Woche, nicht bei heute");

const inArbeit = leer();
inArbeit.clients = [klient("c-as2", "Sven Arbeit", 1)];
inArbeit.assessments = [assessment("c-as2", "in_arbeit")];
schreibe(inArbeit);
await oeffne();
ok(await coach.isVisible("[data-testid=niemand-braucht]"), "Assessment in Arbeit ist kein Heute-Grund");

// 7. Grund: letzte Nachricht vom Klienten
const msgKlient = leer();
msgKlient.clients = [klient("c-msg", "Mira Mail", 1)];
msgKlient.messages = [
  nachricht("m1", "c-msg", "coach", 2),
  nachricht("m2", "c-msg", "client", 0),
];
schreibe(msgKlient);
await oeffne();
ok((await wocheText("Mira Mail")).includes("Hat dir geschrieben"), "Unbeantwortete Nachricht steht in der Woche");

const msgCoach = leer();
msgCoach.clients = [klient("c-msg2", "Mira Coach", 1)];
msgCoach.messages = [
  nachricht("m3", "c-msg2", "client", 2),
  nachricht("m4", "c-msg2", "coach", 0),
];
schreibe(msgCoach);
await oeffne();
ok(await coach.isVisible("[data-testid=niemand-braucht]"), "Antwort des Coaches nimmt den Nachrichtengrund weg");

// 8. Regel Inaktivität: knapp unter 7 und auf 7, offene Schritte, Zuweisungsdatum
const inaktivUnter = leer();
inaktivUnter.clients = [klient("c-in6", "Ina Sechs", 10)];
inaktivUnter.programs = [programm("p-in6", ["Offen", "Auch offen"])];
inaktivUnter.assignments = [zuweisung("c-in6", "p-in6", 10)];
inaktivUnter.step_completions = [abschluss("c-in6", "p-in6", "p-in6-s1", 6, "passend")];
schreibe(inaktivUnter);
await oeffne();
ok(!(await wocheText("Ina Sechs")).includes("keine Daten"), "Inaktivität knapp unter 7 Tagen ohne Hinweis");

const inaktivAuf = leer();
inaktivAuf.clients = [klient("c-in7", "Ina Sieben", 10)];
inaktivAuf.programs = [programm("p-in7", ["Offen", "Auch offen"])];
inaktivAuf.assignments = [zuweisung("c-in7", "p-in7", 10)];
inaktivAuf.step_completions = [abschluss("c-in7", "p-in7", "p-in7-s1", 7, "passend")];
schreibe(inaktivAuf);
await oeffne();
ok((await wocheText("Ina Sieben")).includes("Seit 7 Tagen keine Daten"), "Inaktivität auf 7 Tagen mit Hinweis");

const ohneAktUnter = leer();
ohneAktUnter.clients = [klient("c-zu6", "Zu Sechs", 6)];
ohneAktUnter.programs = [programm("p-zu6", ["Offen"])];
ohneAktUnter.assignments = [zuweisung("c-zu6", "p-zu6", 6)];
schreibe(ohneAktUnter);
await oeffne();
ok(!(await wocheText("Zu Sechs")).includes("keine Daten"), "Ohne Aktivität zählt Zuweisung knapp unter 7 Tagen nicht");

const ohneAktAuf = leer();
ohneAktAuf.clients = [klient("c-zu7", "Zu Sieben", 7)];
ohneAktAuf.programs = [programm("p-zu7", ["Offen"])];
ohneAktAuf.assignments = [zuweisung("c-zu7", "p-zu7", 7)];
schreibe(ohneAktAuf);
await oeffne();
ok((await wocheText("Zu Sieben")).includes("Seit 7 Tagen keine Daten"), "Ohne Aktivität zählt Zuweisung auf 7 Tagen");

const fertig = leer();
fertig.clients = [klient("c-fertig", "Fertig Fall", 10)];
fertig.programs = [programm("p-fertig", ["Einziger"])];
fertig.assignments = [zuweisung("c-fertig", "p-fertig", 10)];
fertig.step_completions = [abschluss("c-fertig", "p-fertig", "p-fertig-s1", 8, "passend")];
schreibe(fertig);
await oeffne();
ok(await coach.isVisible("[data-testid=niemand-braucht]"), "Ohne offene Schritte kein Inaktivitaetshinweis");

const msgAktiv = leer();
msgAktiv.clients = [klient("c-ma", "Mail Aktiv", 10)];
msgAktiv.programs = [programm("p-ma", ["Offen"])];
msgAktiv.assignments = [zuweisung("c-ma", "p-ma", 10)];
msgAktiv.messages = [nachricht("m-ma", "c-ma", "client", 1)];
schreibe(msgAktiv);
await oeffne();
ok(!(await wocheText("Mail Aktiv")).includes("keine Daten"), "Nachricht des Klienten zählt als Aktivität");
ok((await wocheText("Mail Aktiv")).includes("Hat dir geschrieben"), "Dieselbe Nachricht steht in der Woche");

// 9. Regel zu viel: 1 von 3 knapp unter, 2 von 3 auf der Schwelle
const zuVielUnter = leer();
zuVielUnter.clients = [klient("c-zv1", "Viel Eins", 3)];
zuVielUnter.programs = [programm("p-zv1", ["A", "B", "C", "D"])];
zuVielUnter.assignments = [zuweisung("c-zv1", "p-zv1", 3)];
zuVielUnter.step_completions = [
  abschluss("c-zv1", "p-zv1", "p-zv1-s1", 3, "zu_viel"),
  abschluss("c-zv1", "p-zv1", "p-zv1-s2", 2, "passend"),
  abschluss("c-zv1", "p-zv1", "p-zv1-s3", 1, "leicht"),
];
schreibe(zuVielUnter);
await oeffne();
ok(!(await wocheText("Viel Eins")).includes("zu viel"), "Eine Bewertung zu viel unter den letzten drei ohne Hinweis");

const zuVielAuf = leer();
zuVielAuf.clients = [klient("c-zv2", "Viel Zwei", 3)];
zuVielAuf.programs = [programm("p-zv2", ["A", "B", "C", "D"])];
zuVielAuf.assignments = [zuweisung("c-zv2", "p-zv2", 3)];
zuVielAuf.step_completions = [
  abschluss("c-zv2", "p-zv2", "p-zv2-s1", 3, "passend"),
  abschluss("c-zv2", "p-zv2", "p-zv2-s2", 2, "zu_viel"),
  abschluss("c-zv2", "p-zv2", "p-zv2-s3", 1, "zu_viel"),
];
schreibe(zuVielAuf);
await oeffne();
ok((await wocheText("Viel Zwei")).includes("zu viel"), "Zwei Bewertungen zu viel unter den letzten drei mit Hinweis");

// 10. Regel Akut in sieben Tagen: 2 knapp unter, 3 auf der Schwelle
const akutZwei = leer();
akutZwei.clients = [klient("c-a2", "Akut Zwei", 3)];
akutZwei.acute_uses = [akut("a21", "c-a2", 1, true), akut("a22", "c-a2", 2, true)];
schreibe(akutZwei);
await oeffne();
ok(!(await brauchtText("Akut Zwei")).includes("Akut-Nutzungen"), "Zwei Akut-Nutzungen in sieben Tagen ohne Hinweis");

const akutDrei = leer();
akutDrei.clients = [klient("c-a3", "Akut Drei", 3)];
akutDrei.acute_uses = [akut("a31", "c-a3", 1, true), akut("a32", "c-a3", 2, true), akut("a33", "c-a3", 3, true)];
schreibe(akutDrei);
await oeffne();
ok((await brauchtText("Akut Drei")).includes("3 Akut-Nutzungen in den letzten 7 Tagen"), "Drei Akut-Nutzungen in sieben Tagen mit Hinweis");

const akutAlt = leer();
akutAlt.clients = [klient("c-aalt", "Akut Alt", 10)];
akutAlt.acute_uses = [akut("aa1", "c-aalt", 1, true), akut("aa2", "c-aalt", 2, true), akut("aa3", "c-aalt", 8, true)];
schreibe(akutAlt);
await oeffne();
ok(!(await brauchtText("Akut Alt")).includes("Akut-Nutzungen"), "Akut-Nutzung aelter als sieben Tage zaehlt nicht zur Schwelle");

// 11. Reihenfolge der Gruende
const alleGruende = leer();
alleGruende.clients = [klient("c-alle", "Alle Gruende", 10)];
alleGruende.programs = [programm("p-alle", ["A", "B", "C", "D"])];
alleGruende.assignments = [zuweisung("c-alle", "p-alle", 10)];
alleGruende.step_completions = [
  abschluss("c-alle", "p-alle", "p-alle-s1", 8, "zu_viel"),
  abschluss("c-alle", "p-alle", "p-alle-s2", 7, "zu_viel"),
];
alleGruende.assessments = [assessment("c-alle", "abgeschlossen")];
alleGruende.messages = [nachricht("m-alle", "c-alle", "client", 7)];
alleGruende.acute_uses = [akut("ua", "c-alle", 0, false)];
schreibe(alleGruende);
await oeffne();
const reihe = await coach.locator("[data-testid=braucht-heute] li[data-name='Alle Gruende'] [data-testid^=grund-]").evaluateAll(nodes => nodes.map(n => n.getAttribute("data-testid")));
ok(reihe.join(",") === "grund-akut", "Bei heute steht nur das Dringende");
ok((await wocheText("Alle Gruende")).includes("Hat dir geschrieben") && (await wocheText("Alle Gruende")).includes("Danach noch 2 Punkte"), "Der Rest steht in der Woche, ein Punkt zur Zeit");

// 12. Filter
const filterStand = leer();
filterStand.clients = [
  klient("c-f1", "Filter Braucht", 1),
  klient("c-f2", "Filter Offen", 1),
  klient("c-f3", "Filter Phase", 1),
  klient("c-f4", "Filter Ruhig", 1),
];
filterStand.assessments = [
  assessment("c-f1", "abgeschlossen"),
  assessment("c-f2", "in_arbeit"),
  assessment("c-f3", "freigegeben", "S"),
  assessment("c-f4", "freigegeben", "W"),
];
filterStand.acute_uses = [akut("uf1", "c-f1", 0, false)];
schreibe(filterStand);
await oeffne("/coach");
ok((await listeNamen()).length === 4, "Ohne Filter alle Klienten");
await oeffne("/coach?filter=alle");
ok((await listeNamen()).length === 4, "Filter alle zeigt alle");
await oeffne("/coach?filter=braucht");
ok((await listeNamen()).join(",") === "Filter Braucht", "Filter braucht dich");
await oeffne("/coach?filter=assessment");
ok((await listeNamen()).includes("Filter Offen") && !(await listeNamen()).includes("Filter Braucht"), "Filter Assessment offen");
await oeffne("/coach?filter=phase-s");
ok((await listeNamen()).join(",") === "Filter Phase", "Filter Phase S");
await oeffne("/coach?filter=unbekannt");
ok((await listeNamen()).length === 4, "Unbekannter Filter zeigt alle");
await oeffne("/coach?filter=phase-s");
schreibe({ ...filterStand, assessments: filterStand.assessments.map(a => ({ ...a, coach: { rhythm: { phase: "W", begruendung: "", vision_3j: "" } } })) });
await oeffne("/coach?filter=phase-s");
ok(await coach.isVisible("[data-testid=filter-leer]"), "Filter ohne Treffer");

// 13. Bilder 1280 und 390 mit erfundenen Klienten
const bild = leer();
bild.clients = [
  klient("c-b1", "Pia Akut", 2),
  klient("c-b2", "Sven Schick", 2),
  klient("c-b3", "Mira Mail", 2),
  klient("c-b4", "Ina Sieben", 10),
  klient("c-b5", "Nina Klar", 2),
];
bild.programs = [programm("p-b4", ["Offen", "Weiter"]), programm("p-b5", ["Eins", "Zwei"])];
bild.assignments = [zuweisung("c-b4", "p-b4", 10), zuweisung("c-b5", "p-b5", 2)];
bild.step_completions = [
  abschluss("c-b4", "p-b4", "p-b4-s1", 7, "passend"),
  abschluss("c-b5", "p-b5", "p-b5-s1", 1, "passend"),
];
bild.acute_uses = [akut("ub1", "c-b1", 0, false)];
bild.assessments = [assessment("c-b2", "abgeschlossen"), assessment("c-b5", "freigegeben")];
bild.messages = [nachricht("mb3", "c-b3", "client", 0)];
schreibe(bild);
await coach.setViewportSize({ width: 1280, height: 900 });
await oeffne("/coach");
ok(await coach.isVisible("text=Pia Akut") && await coach.isVisible("text=Seit 7 Tagen keine Daten"), "Uebersicht fuer Desktop-Bild");
await shot(coach, "dashboard-1280");
await coach.setViewportSize({ width: 390, height: 844 });
await oeffne("/coach");
ok(await coach.isVisible("[data-testid=filter-braucht]"), "Filter bei 390 Pixel sichtbar");
await coach.click("[data-testid=filter-braucht]");
await coach.waitForURL(/filter=braucht/);
ok((await listeNamen()).length >= 1, "Filter bei 390 Pixel bedienbar");
await oeffne("/coach");
await shot(coach, "dashboard-390");

console.log("ALLE " + n + " PRUEFUNGEN GRUEN");
console.log("SCREENSHOTS " + out);
await b.close();
