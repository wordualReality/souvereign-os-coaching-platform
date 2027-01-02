// Erfundene KDB zum Durchklicken. Kein Inhalt daraus ist geprüft oder für Menschen gedacht.
// Aufruf: node e2e/kdb-testdaten.mjs <ordner>   danach den Server mit ARCAVA_KDB=<ordner> starten.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import notfall from "../lib/kdb/notfall.json" with { type: "json" };

const SATZ = "Erfundene Testdaten. Kein Ersatz für ärztlichen Rat. Ersetzt keine Beratung durch eine Fachperson.";
const frei = { status: "geprueft", geprueft_von: "Testperson A", geprueft_am: "2026-12-31", fachfreigabe_von: "Testperson B", fachfreigabe_am: "2026-12-31" };
const quelle = { id: "erfunden", titel: "Erfundene Quelle für Tests", typ: "webseite", kennung: { art: "url", wert: "https://example.org/test" }, jahr: 2026, lizenz: "test", nutzung: "zusammenfassen" };
const protokoll = (id, titel, area, dauer_min, mehr = {}) => ({ id, titel, area, modul: null, schritte: ["Erfundener Schritt eins.", "Erfundener Schritt zwei."], dauer_min, haeufigkeit: "nach Plan", voraussetzung: null,
  gegenanzeige: "Erfundene Gegenanzeige: nicht bei Testfieber.", hinweis: SATZ, quelle: quelle.titel, quellen: [quelle], heilkunde_bezug: false, freigabe_art: "einzeln", version: "1.0.0", ...frei, ...mehr });
const c = (id, area, art, was, titel, text, mehr = {}) => ({ id, area, modul: null, art, was, titel, text, klasse: "COACH", quelle: null, herkunft: "Erfunden", fundstelle: null, rezept: null, minuten: null, protokoll: null, tage_pro_woche: null, tageszeit: null, ...mehr });
const abend = (id, titel) => ({
  id, titel, warum: "Erfundener Grund: ruhige Abende und passendes Essen gehören in diesem Test zusammen.", wochen: 3,
  protokolle: [{ protokoll: "test-abendruhe", tage_pro_woche: 5, tageszeit: "abends" }], nicht_betroffen: ["ADMIN", "FINANCE", "SPIRIT"],
  auswirkungen: [
    c("test-pfanne", "BODY", "muss", "mahlzeit", "Gemüsepfanne", "Erfundener Grund für dieses Gericht.", { klasse: "TRADITION", quelle: "erfunden", herkunft: null, fundstelle: "Erfunden", tage_pro_woche: 2, rezept: { titel: "Gemüsepfanne", zutaten: ["Tofu", "Chinakohl", "Reis"], mahlzeit: "abend" } }),
    c("test-birne", "BODY", "hilft", "mahlzeit", "Birne mit Joghurt", "Erfundener Grund für dieses Frühstück.", { tage_pro_woche: 1, rezept: { titel: "Birne mit Joghurt", zutaten: ["Birnen", "Joghurt"], mahlzeit: "fruehstueck" } }),
    c("test-atem", "MIND", "hilft", "protokoll", "Danach kurz atmen", "Passt direkt an die Abendruhe.", { protokoll: "test-atem", tage_pro_woche: 2, tageszeit: "abends" }),
    c("test-licht", "HOME", "muss", "aufgabe", "Lampe ans Bett stellen", "Das helle Deckenlicht bleibt dann aus.", { minuten: 15 }),
    c("test-absprache", "RELATIONSHIPS", "hilft", "aufgabe", "Zuhause sagen, wann du Ruhe brauchst", "Dann wird der Abend seltener unterbrochen.", { minuten: 5 }),
    c("test-spaet", "WORK", "stoert", "pruefen", "Arbeit am späten Abend", "Prüfe, ob späte Termine wegkönnen."),
  ],
});
const anliegen = (id, titel, stichworte, mehr) => ({ id, titel, tradition: null, area: "BODY", modul: null, stichworte, kurz: "Erfundene Erklärung zum Testen.", abklaeren: "Testhinweis: Hält es an, kläre es ärztlich.",
  heilkunde_bezug: false, hinweis: SATZ, quellen: [quelle], aussagen: [{ text: "Erfundene Aussage zum Testen.", quelle_id: "erfunden", fundstelle: "Erfunden" }], wege: [], version: "1.0.0", ...frei, ...mehr });

// Ein Thema mit zwei Wegen: einer braucht Zeit und eine Matte, der andere nichts.
const matte = { id: "test-matte", titel: "Matte", art: "geraet", domains: ["MOVEMENT_PHYSICAL_CAPACITY"], pflicht: true, ersatz: null };
// Zwei erfundene, allgemeine Rollen. Keine echten Personen.
const sprache = [
  { id: "gaertnerei", rolle: "Gärtnerei", satz: "Ich kümmere mich jeden Tag ein wenig.", benutzen: ["pflegen", "ruhig", "Schritt", "genug", "wachsen"], weglassen: ["müssen", "kaputt", "sofort"], mantra: { titel: "Ein wenig, jeden Tag.", herkunft: "Erfunden" }, klang: null },
  { id: "handwerk", rolle: "Handwerk", satz: "Ich baue auf, was mich trägt.", benutzen: ["aufbauen", "tragen", "sauber", "Maß", "fertig"], weglassen: ["irgendwie", "nie", "schwach"], mantra: null, klang: { titel: "Regen auf einem Dach", herkunft: "Erfunden" } },
];
const ruecken = (id, titel, protokoll, tage_pro_woche, mehr = {}) => ({ id, titel, ...mehr, warum: "Erfundener Grund zum Testen.", wochen: 4, protokolle: [{ protokoll, tage_pro_woche, tageszeit: "morgens" }], schonen: ["ueberkopf"], auswirkungen: [], nicht_betroffen: ["ADMIN", "FINANCE", "HOME", "MIND", "RELATIONSHIPS", "SPIRIT", "WORK"] });

// Ein Skill mit zwei Methoden, eine dritte hängt an einem Entwurf und darf nie erscheinen.
const methode = (id, titel, p, mehr = {}) => ({ id, titel, von: "kdb", unterschied: "Erfundener Unterschied: " + titel + ".", passt_fuer: "Erfunden: wer so üben mag.", nicht_fuer: "Erfunden: wer das nicht mag.", vorsicht: "Erfundener Hinweis: weicher Boden.", niveau: "anfang", wochen: 6, einheiten_pro_woche: [2, 3], tageszeit: "egal", mittel: [],
  techniken: [{ protokoll: p, stufen: ["neu", "sicher"] }], belege: [{ text: "Erfundener Beleg zum Testen.", klasse: "ERFAHRUNG", quelle: "erfunden", fundstelle: "Erfunden" }], ...mehr });
const skillWeg = (m, p, stufe, n, minuten) => ({ skill: "test-handstand", methode: m, stufe, einheiten_pro_woche: n, minuten_pro_woche: n * minuten, weg: { id: `${m}-${stufe}-${n}`, titel: m, warum: "Erfunden", wochen: 6, protokolle: [{ protokoll: p, tage_pro_woche: n, tageszeit: "egal" }], auswirkungen: [], nicht_betroffen: [] } });
const stufe = (id, titel, ziel) => ({ id, titel, test: { frage: "Wie lange stehst du sicher?", einheit: "Sekunden", richtung: "hoch", ziel } });

// Kleine Übungen mit Bedürfnis, Energie und Wirkung (P18). Eine gehört zur Heilkunde, eine hält die Luft an. Beide dürfen nie erscheinen.
const einsatz = (beduerfnis, bereitschaft_min, wirkung, mehr = {}) => ({ beduerfnis, bereitschaft_min, wirkung, akut_tauglich: true, sozial: ["allein"], ort: "ueberall", nur_im_weg: false,
  betreuung: { worum: "Erfunden: worum es geht.", fragen: ["Erfundene Frage eins?", "Erfundene Frage zwei?", "Erfundene Frage drei?"], erster_schritt: "Erfundener erster Schritt.", woran: "Erfunden: woran man es merkt.", abgeben: "Erfunden: an eine ärztliche Praxis.", quelle_id: "erfunden", fundstelle: "Erfunden" }, ...mehr });
const reizUebungen = [
  protokoll("test-fenster", "Aus dem Fenster schauen", "RHYTHM", 3, { einsatz: einsatz(["ausruhen"], 1, ["beruhigend"]) }),
  protokoll("test-liegen", "Zehn Minuten hinlegen", "RHYTHM", 10, { einsatz: einsatz(["ausruhen"], 1, ["beruhigend"]) }),
  protokoll("test-tee", "Tee in Ruhe trinken", "HOME", 8, { einsatz: einsatz(["ausruhen", "belohnung", "naehrung"], 1, ["naehrend"]) }),
  protokoll("test-sprint", "Treppen hochlaufen", "RHYTHM", 5, { einsatz: einsatz(["anregung", "ausruhen"], 1, ["aktivierend"]) }),
  protokoll("test-fieber", "Warm einpacken", "RHYTHM", 5, { gegenanzeige: "Nicht bei Schwindel.", einsatz: einsatz(["ausruhen"], 1, ["beruhigend"]) }),
  protokoll("test-luft", "Ruhe durch Anhalten", "MIND", 2, { schritte: ["Atme ein und halte 4 Sekunden die Luft an."], einsatz: einsatz(["ausruhen"], 1, ["beruhigend"]) }),
  protokoll("test-heilkunde", "Darf nie erscheinen", "MIND", 5, { heilkunde_bezug: true, einsatz: einsatz(["ausruhen"], 1, ["beruhigend"]) }),
];

export const DATEN = {
  "skills.json": { schema: "skills.v1", version: "1.0.0", ungeprueft: [{ id: "test-geige", titel: "Geige spielen", stichworte: ["geige"], art: "skill", area: "MIND", grund: "noch nicht freigegeben" }],
    skills: [{ id: "test-handstand", titel: "Handstand", art: "skill", stichworte: ["handstand", "auf den händen stehen"], area: "BODY", domain: "TEST_BODY", modul: "", kurz: "Erfundene Erklärung: kopfüber stehen lernen.", abklaeren: "Testhinweis: bei Schmerzen im Handgelenk vorher klären.", hinweis: SATZ, heilkunde_bezug: false,
      stufen: [stufe("neu", "Ganz neu", 20), stufe("sicher", "Steht sicher", 45)], quellen: [quelle], methoden_offen: [], keine_zweite: null, version: "1.0.0", ...frei,
      methoden: [methode("wand", "An der Wand", "test-wand"), methode("frei", "Frei im Raum", "test-frei", { mittel: [matte] }), methode("entwurf", "Methode mit Entwurf", "test-entwurf")] }],
    wege: [["wand", "test-wand", 20], ["frei", "test-frei", 25], ["entwurf", "test-entwurf", 30]].flatMap(([m, p, min]) => ["neu", "sicher"].flatMap(st => [2, 3].map(n => skillWeg(m, p, st, n, min)))) },
  "katalog.json": { schema: "katalog.v1", version: "1.0.0", domains: ["BODY", "RHYTHM", "MIND", "HOME", "WORK", "RELATIONSHIPS"].map(a => ({ key: "TEST_" + a, area: a, heikel: a === "BODY" || a === "MIND" })), module: [] },
  "protokolle.v1_1.json": { schema: "protokolle.v1_1", version: "1.0.0", protokolle: [protokoll("test-abendruhe", "Abendruhe", "RHYTHM", 20), protokoll("test-atem", "Ruhig atmen", "MIND", 5), protokoll("test-matte", "Kräftigen auf der Matte", "BODY", 20, { mittel: [matte], vorbereitung: { schritte: ["Leg die Matte bereit."], dauer_min: 1, vorlauf: "vorabend", tage: null }, danach_schwer: ["kochen"] }), protokoll("test-ruecken", "Rücken lockern", "BODY", 10), protokoll("test-wand", "Handstand an der Wand", "BODY", 20), protokoll("test-frei", "Frei ins Gleichgewicht", "BODY", 25, { mittel: [matte] }), protokoll("test-entwurf", "Morgenlauf", "BODY", 30, { status: "entwurf", geprueft_von: null }), ...reizUebungen] },
  "belege.json": { schema: "belege.v1", version: "1.0.0", belege: ["test-abendruhe", "test-matte", "test-ruecken", ...reizUebungen.map(p => p.id)].map(protokoll => ({ protokoll })) },
  "stufen.json": { schema: "stufen.v1", version: "1.0.0",
    bereiche: [{ area: "BODY", grundpfeiler: [["test-ruecken", "Beweglicher Rücken"], ["test-matte", "Kraft im Alltag"], ["test-entwurf", "Entwurf, darf nie erscheinen"]].map(([p, kurz], i) => ({ auf: "protokoll:" + p, kurz, test: "Erfunden?", rang: i + 1, massstab: { tage: 10, von: 14 } })) }],
    eintraege: ["test-ruecken", "test-matte", "test-entwurf"].map(p => ({ auf: "protokoll:" + p, stufe: "einstieg", baut_auf: [], titel: p, area: "BODY", status: p === "test-entwurf" ? "entwurf" : "geprueft", heilkunde_bezug: false, protokolle: [p] })) },
  "anliegen.json": { schema: "anliegen.v1", version: "1.0.0", ...notfall, ungeprueft: [{ id: "test-offen", titel: "Offenes Testthema", stichworte: ["testthema"], tradition: null, grund: "noch nicht freigegeben" }], anliegen: [
    anliegen("test-yin", "Yin-Mangel", ["yin mangel", "yin deficiency", "young deficiency"], { tradition: "TCM", heilkunde_bezug: true, wege: [abend("yin-auffuellen", "Yin auffüllen")] }),
    anliegen("test-yang", "Yang-Mangel", ["yang mangel", "yang deficiency", "young deficiency"], { tradition: "TCM", heilkunde_bezug: true }),
    anliegen("test-abend", "Ich kann abends nicht abschalten", ["abschalten", "abends unruhig"], { area: "RHYTHM", wege: [abend("ruhige-abende", "Ruhige Abende")] }),
    anliegen("test-ruecken", "Mein unterer Rücken schmerzt", ["unterer ruecken", "rueckenschmerz"], { wege: [ruecken("auf-der-matte", "Rücken kräftigen auf der Matte", "test-matte", 4, { sprache }), ruecken("ruecken-entlasten", "Rücken entlasten", "test-ruecken", 5)] }),
  ] },
};
export function schreibe(ordner, daten = DATEN) {
  mkdirSync(ordner, { recursive: true });
  const dateien = {};
  for (const [name, d] of Object.entries(daten)) {
    const text = JSON.stringify(d, null, 2);
    writeFileSync(ordner + "/" + name, text);
    dateien[name] = { version: d.version, sha256: createHash("sha256").update(text).digest("hex") };
  }
  writeFileSync(ordner + "/manifest.json", JSON.stringify({ schema: "manifest.v1", mit_entwuerfen: false, dateien }));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) { console.error("Ordner fehlt"); process.exit(1); }
  schreibe(process.argv[2]);
  console.log("Erfundene KDB geschrieben: " + process.argv[2]);
}
