// KDB-Wissen: Konstitution (Prakriti) und aktuelles Ungleichgewicht (Vikriti).
// Quelle: Doc 75 v2.0 §5.1, §5.2, E1.1, E1.6 [D0033] [D0034] [D0270] [D0469]. KDB-C27, KDB-C28.
// Aussagetyp: TRADITION (Ayurveda), keine Diagnose [D0338] [D0389]. Scoring deterministisch und versioniert [D0469] [D0261].
// Liegt vorläufig im Arcava Studio und wird unverändert in die KDB übernommen. Enthält kein persönliches Datum [D0318].

export const PRAKRITI_VERSION = "kdb-prakriti-2026-12-19.1";
export type Dosha = "vata" | "pitta" | "kapha";
export const DOSHA_LABEL: Record<Dosha, string> = { vata: "Vata", pitta: "Pitta", kapha: "Kapha" };

export type PrakritiFrage = { id: string; thema: string; frage: string; kurz: boolean; antworten: Record<Dosha, string> };

// Fragen beschreiben, wie du über die meiste Zeit deines Lebens bist, nicht nur gerade jetzt.
export const PRAKRITI: PrakritiFrage[] = [
  { id: "p01", thema: "Körperbau", kurz: true, frage: "Dein Körperbau", antworten: { vata: "schmal, eher zierlich, schwer zuzunehmen", pitta: "mittel, athletisch", kapha: "kräftig, breit, nehme leicht zu" } },
  { id: "p02", thema: "Gewicht", kurz: false, frage: "Wie verhält sich dein Gewicht?", antworten: { vata: "schwankt, ich verliere schnell", pitta: "stabil, gut zu steuern", kapha: "steigt leicht, geht schwer runter" } },
  { id: "p03", thema: "Haut", kurz: true, frage: "Deine Haut", antworten: { vata: "trocken, rau, eher kühl", pitta: "warm, empfindlich, rötet leicht", kapha: "weich, eher ölig, kühl und dick" } },
  { id: "p04", thema: "Haare", kurz: false, frage: "Deine Haare", antworten: { vata: "trocken, dünn, krauselig", pitta: "fein, früh grau oder licht", kapha: "dicht, kräftig, glänzend" } },
  { id: "p05", thema: "Gelenke", kurz: false, frage: "Deine Gelenke", antworten: { vata: "knacken, eher dünn", pitta: "beweglich, mittel", kapha: "kräftig, gut gepolstert" } },
  { id: "p06", thema: "Hände und Füße", kurz: false, frage: "Hände und Füße fühlen sich meist an", antworten: { vata: "kalt", pitta: "warm", kapha: "kühl, aber nicht unangenehm" } },
  { id: "p07", thema: "Appetit", kurz: true, frage: "Dein Hunger", antworten: { vata: "unregelmäßig, mal viel, mal nichts", pitta: "stark, ich werde gereizt, wenn ich nicht esse", kapha: "gleichmäßig, ich kann Mahlzeiten gut auslassen" } },
  { id: "p08", thema: "Verdauung", kurz: true, frage: "Deine Verdauung", antworten: { vata: "wechselhaft, Blähungen, eher Verstopfung", pitta: "schnell, eher weich, manchmal Sodbrennen", kapha: "langsam, schwer nach dem Essen" } },
  { id: "p09", thema: "Durst", kurz: false, frage: "Dein Durst", antworten: { vata: "wechselnd", pitta: "oft und viel", kapha: "selten" } },
  { id: "p10", thema: "Geschmack", kurz: false, frage: "Wonach greifst du gern?", antworten: { vata: "Warmes, Süßes, Salziges, Öliges", pitta: "Kühles, Süßes, Bitteres", kapha: "Scharfes, Bitteres, Leichtes" } },
  { id: "p11", thema: "Schweiß", kurz: false, frage: "Wie schwitzt du?", antworten: { vata: "wenig", pitta: "schnell und viel, mit Geruch", kapha: "mäßig, gleichmäßig" } },
  { id: "p12", thema: "Klima", kurz: true, frage: "Welches Wetter magst du am wenigsten?", antworten: { vata: "Kälte und Wind", pitta: "Hitze und Sonne", kapha: "Kälte und Feuchtigkeit" } },
  { id: "p13", thema: "Schlaf", kurz: true, frage: "Dein Schlaf", antworten: { vata: "leicht, unterbrochen, ich wache schnell auf", pitta: "mittel, gut, wenn der Kopf ruhig ist", kapha: "tief und lang, schwer aufzuwachen" } },
  { id: "p14", thema: "Träume", kurz: false, frage: "Deine Träume", antworten: { vata: "unruhig, Fliegen, Fallen, Flucht", pitta: "lebhaft, Konflikt, Feuer, Farben", kapha: "ruhig, Wasser, selten erinnert" } },
  { id: "p15", thema: "Energie", kurz: true, frage: "Deine Energie über den Tag", antworten: { vata: "in Schüben, dann schnell erschöpft", pitta: "kräftig und gezielt", kapha: "gleichmäßig und ausdauernd, Start braucht Zeit" } },
  { id: "p16", thema: "Bewegung", kurz: false, frage: "Wie bewegst du dich?", antworten: { vata: "schnell, viel, unruhig", pitta: "zielstrebig, sportlich", kapha: "ruhig, gemächlich" } },
  { id: "p17", thema: "Sprechen", kurz: false, frage: "Wie sprichst du?", antworten: { vata: "schnell, viel, springe in Themen", pitta: "klar, scharf, überzeugend", kapha: "langsam, ruhig, bedacht" } },
  { id: "p18", thema: "Denken", kurz: true, frage: "Dein Kopf", antworten: { vata: "schnell, kreativ, viele Ideen, schnell abgelenkt", pitta: "scharf, analytisch, fokussiert", kapha: "ruhig, gründlich, braucht Zeit" } },
  { id: "p19", thema: "Gedächtnis", kurz: false, frage: "Dein Gedächtnis", antworten: { vata: "lerne schnell, vergesse schnell", pitta: "präzise, gut", kapha: "lerne langsam, behalte lange" } },
  { id: "p20", thema: "Entscheiden", kurz: false, frage: "Wie entscheidest du?", antworten: { vata: "schwankend, ich ändere oft meine Meinung", pitta: "schnell und bestimmt", kapha: "langsam, dann bleibe ich dabei" } },
  { id: "p21", thema: "Stress", kurz: true, frage: "Unter Stress werde ich eher", antworten: { vata: "ängstlich, unruhig, sorgenvoll", pitta: "gereizt, ungeduldig, wütend", kapha: "zurückgezogen, träge, stur" } },
  { id: "p22", thema: "Gemüt", kurz: false, frage: "Im Grundton bist du", antworten: { vata: "begeisterungsfähig, wechselhaft", pitta: "ehrgeizig, leidenschaftlich", kapha: "gelassen, geduldig, liebevoll" } },
  { id: "p23", thema: "Geld", kurz: false, frage: "Mit Geld", antworten: { vata: "gebe ich spontan aus", pitta: "plane ich und gebe für Ziele aus", kapha: "spare ich gern" } },
  { id: "p24", thema: "Routine", kurz: false, frage: "Routinen", antworten: { vata: "halte ich schwer durch, mag Abwechslung", pitta: "setze ich gezielt um", kapha: "halte ich leicht, Veränderung fällt schwer" } },
  { id: "p25", thema: "Arbeit", kurz: false, frage: "Beim Arbeiten", antworten: { vata: "starte vieles, beende weniger", pitta: "führe, treibe an, bringe zu Ende", kapha: "arbeite stetig, bin verlässlich" } },
  { id: "p26", thema: "Freundschaft", kurz: false, frage: "Freundschaften", antworten: { vata: "viele, oft wechselnd", pitta: "ausgewählt, nach Interesse", kapha: "wenige, tief und lang" } },
  { id: "p27", thema: "Puls und Kreislauf", kurz: false, frage: "Dein Kreislauf", antworten: { vata: "Puls schnell und unregelmäßig, schnell schwindlig", pitta: "Puls kräftig, mir wird schnell heiß", kapha: "Puls ruhig und langsam" } },
  { id: "p28", thema: "Augen", kurz: false, frage: "Deine Augen", antworten: { vata: "klein, unruhig, oft trocken", pitta: "durchdringend, lichtempfindlich, röten sich", kapha: "groß, ruhig, feucht" } },
  { id: "p29", thema: "Krankheit", kurz: false, frage: "Wenn du krank bist, eher", antworten: { vata: "Schmerzen, Nerven, Verstopfung", pitta: "Entzündung, Fieber, Haut", kapha: "Schleim, Erkältung, Schwere" } },
  { id: "p30", thema: "Erholung", kurz: true, frage: "Was erholt dich am meisten?", antworten: { vata: "Wärme, Ruhe, feste Abläufe", pitta: "Abkühlung, Natur, nichts leisten müssen", kapha: "Bewegung, Neues, etwas Anregung" } },
];

export type PrakritiErgebnis = { version: string; beantwortet: number; anteil: Record<Dosha, number>; typ: string; sicher: boolean };

/** Deterministisch: Anteil je Dosha in Prozent, Typ aus den Doshas mit mindestens 30 Prozent, sortiert. */
export function prakritiAuswerten(antworten: Record<string, Dosha>): PrakritiErgebnis {
  const n: Record<Dosha, number> = { vata: 0, pitta: 0, kapha: 0 };
  let b = 0;
  for (const f of PRAKRITI) { const a = antworten[f.id]; if (a) { n[a]++; b++; } }
  const anteil = { vata: 0, pitta: 0, kapha: 0 } as Record<Dosha, number>;
  (Object.keys(n) as Dosha[]).forEach(d => { anteil[d] = b ? Math.round((n[d] / b) * 100) : 0; });
  const sortiert = (Object.keys(anteil) as Dosha[]).sort((x, y) => anteil[y] - anteil[x]);
  const teil = sortiert.filter(d => anteil[d] >= 30).slice(0, 2);
  const typ = b === 0 ? "" : teil.length === 3 || (teil.length === 0) ? "Tridosha" : teil.map(d => DOSHA_LABEL[d]).join("-");
  // Unter 10 Antworten (Kurzform) kein belastbarer Typ [D0260].
  return { version: PRAKRITI_VERSION, beantwortet: b, anteil, typ: b >= 10 ? typ : "", sicher: b >= 10 };
}

// Vikriti: 5 Fragen, was gerade aus dem Gleichgewicht ist [D0034] (KI). Wöchentlich wiederholbar.
export const VIKRITI_VERSION = "kdb-vikriti-2026-12-19.1";
export const VIKRITI: { id: string; frage: string; dosha: Dosha }[] = [
  { id: "v1", frage: "Unruhe, Sorgen, Gedankenkreisen, leichter Schlaf", dosha: "vata" },
  { id: "v2", frage: "Trockene Haut, Verstopfung, kalte Hände, Blähungen", dosha: "vata" },
  { id: "v3", frage: "Gereiztheit, Hitze, Sodbrennen, Ungeduld", dosha: "pitta" },
  { id: "v4", frage: "Schwere, Antriebslosigkeit, viel Schlaf und trotzdem müde", dosha: "kapha" },
  { id: "v5", frage: "Verschleimung, Völlegefühl, Heißhunger auf Süßes", dosha: "kapha" },
];
/** Stärke 0 bis 3 je Frage; erhöhtes Dosha ab Mittelwert 2. */
export function vikritiAuswerten(werte: Record<string, number>) {
  const sum: Record<Dosha, number[]> = { vata: [], pitta: [], kapha: [] };
  for (const q of VIKRITI) if (werte[q.id] !== undefined) sum[q.dosha].push(werte[q.id]);
  const mittel = Object.fromEntries((Object.keys(sum) as Dosha[]).map(d => [d, sum[d].length ? sum[d].reduce((a, b) => a + b, 0) / sum[d].length : 0])) as Record<Dosha, number>;
  return { version: VIKRITI_VERSION, mittel, erhoeht: (Object.keys(mittel) as Dosha[]).filter(d => mittel[d] >= 2) };
}
