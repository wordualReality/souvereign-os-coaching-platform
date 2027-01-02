// Von der Anfrage in eigenen Worten bis zum Kalender. Reine Funktionen: kein Netz, kein Speicher, kein Import.
// Diese Datei ist das Original (coaching-platform, kdb/leser). SOV Web und Arcava haben eine bytegleiche Kopie.
// Die Suchregeln stehen auch in kdb/katalog/anliegen.py. Alle Fassungen laufen gegen dieselben faelle.json.

export type Tageszeit = 'morgens' | 'mittags' | 'abends' | 'egal';
export type Mahlzeit = 'fruehstueck' | 'mittag' | 'abend' | 'snack';
export type Rezept = { titel: string; zutaten: string[]; mahlzeit: Mahlzeit };
export type Auswirkung = {
  id: string; area: string; modul: string | null; art: 'muss' | 'hilft' | 'stoert';
  was: 'mahlzeit' | 'aufgabe' | 'protokoll' | 'pruefen'; titel: string; text: string;
  klasse: 'FORSCHUNG' | 'TRADITION' | 'SELBSTBERICHT' | 'COACH'; quelle: string | null; herkunft: string | null; fundstelle: string | null;
  rezept: Rezept | null; minuten: number | null; protokoll: string | null; tage_pro_woche: number | null; tageszeit: Tageszeit | null;
};
// Was ein Weg oder Protokoll braucht. domains nennt, wofür der Weg die Sache braucht, nicht alles, wozu sie sonst noch taugt. Die Lebensbereiche folgen daraus. Ohne pflicht geht es auch ohne sie.
export type Mittel = { id: string; titel: string; art: MittelArt; domains: string[]; pflicht: boolean; ersatz: string | null };
export type Weg = {
  id: string; titel: string; warum: string; wochen: number;
  protokolle: { protokoll: string; tage_pro_woche: number; tageszeit: Tageszeit }[];
  auswirkungen: Auswirkung[]; nicht_betroffen: string[];
  schonen?: string[]; // Was in dieser Zeit ruhen soll, zum Beispiel knie. Die App prüft damit laufende Ziele.
  gewohnheiten?: { id: string; gehoert_zu: string; titel: string; mal_pro_woche: number; zaehlt_wenn: string }[]; // Zum Abhaken, vor allem für Notion.
  mittel?: Mittel[]; // Was an keinem Protokoll des Wegs steht.
  sprache?: Sprachkarte[]; // Rollen zur Auswahl, die erste ist der Vorschlag.
};
// Wer man für den Weg ist und welche Wörter dazu passen. Vorschlag vom 01.01.2027, noch nicht bestätigt. Mantra und Klang nur auf Wunsch, ohne Aussage über eine Wirkung.
export type Sprachkarte = { id: string; rolle: string; satz: string; benutzen: string[]; weglassen: string[]; mantra: { titel: string; herkunft: string } | null; klang: { titel: string; herkunft: string } | null };
export type Quelle = { id: string; titel: string; typ: string; kennung: { art: 'doi' | 'pmid' | 'url'; wert: string }; jahr: number | null; lizenz: string; nutzung: string };
export type Anliegen = {
  id: string; titel: string; tradition: string | null; area: string; modul: string; stichworte: string[];
  kurz: string; abklaeren: string; heilkunde_bezug: boolean; hinweis: string | null;
  quellen: Quelle[]; aussagen: { text: string; quelle_id: string; fundstelle: string }[]; wege: Weg[];
  version: string; status: 'entwurf' | 'geprueft' | 'zurueckgezogen';
};
export type Ungeprueft = { id: string; titel: string; stichworte: string[]; tradition: string | null; grund: string };
export type AnliegenDatei = {
  schema: 'anliegen.v1'; version: string; notfall: Notfall[];
  vorsicht: { stichworte: string[]; text: string }; anliegen: Anliegen[]; ungeprueft?: Ungeprueft[];
};
// Was die App von einem Protokoll wissen muss. gesperrt nennt den Grund, null heißt frei.
export type ProtokollInfo = { id: string; titel: string; area: string; dauer_min: number; gesperrt: string | null; mittel?: Mittel[] };

export const AREAS = ['BODY', 'MIND', 'RHYTHM', 'RELATIONSHIPS', 'HOME', 'WORK', 'FINANCE', 'ADMIN', 'SPIRIT'];
// Arten von Ressourcen: Vorschlag vom 01.01.2027, noch nicht bestätigt.
export const MITTEL_ART = {
  geraet: 'Geräte und Hilfsmittel',
  vorrat: 'Essen und Vorräte',
  mobilitaet: 'Mobilität',
  draussen: 'Umgebung draußen',
  mensch: 'Menschen und Gemeinschaften',
  technik: 'Technik',
  geld: 'Geld und Rücklagen',
  zeit: 'Zeitfenster',
  wissen: 'Können und Wissen',
  unterlagen: 'Unterlagen und Zugänge',
  fachperson: 'Fachleute und Dienste',
  abo: 'Abos und Software',
  raum: 'Räume und Orte',
  kraft: 'Kraft und Gesundheit',
  gewohnheit: 'Laufende Gewohnheiten',
  werk: 'Eigene Werke',
} as const;
export type MittelArt = keyof typeof MITTEL_ART;
// Die 27 Domains der KDB mit Lebensbereich und deutschem Namen. Ein Test vergleicht sie mit katalog.json.
export const DOMAINS: Record<string, { area: string; name: string }> = {
  AUTHORITIES_TAX_ENTITLEMENTS: { area: 'ADMIN', name: 'Ämter, Steuern, Ansprüche' },
  CONTRACTS_INSURANCE_LEGAL_AFFAIRS: { area: 'ADMIN', name: 'Verträge, Versicherungen, Recht' },
  RECORDS_IDENTITY_SERVICE_ADMINISTRATION: { area: 'ADMIN', name: 'Unterlagen, Ausweise, Konten' },
  MOVEMENT_PHYSICAL_CAPACITY: { area: 'BODY', name: 'Bewegung und Kraft' },
  NUTRITION_METABOLISM: { area: 'BODY', name: 'Ernährung' },
  PHYSIOLOGICAL_REGULATION_RECOVERY: { area: 'BODY', name: 'Erholung des Körpers' },
  PREVENTIVE_CLINICAL_CARE: { area: 'BODY', name: 'Vorsorge und Behandlung' },
  CASH_FLOW_LIQUIDITY: { area: 'FINANCE', name: 'Geld im Alltag' },
  INCOME_OBLIGATIONS_FINANCIAL_RESILIENCE: { area: 'FINANCE', name: 'Einkommen und Verpflichtungen' },
  SAVING_INVESTING_WEALTH: { area: 'FINANCE', name: 'Sparen und Vermögen' },
  HOUSEHOLD_OPERATIONS_PHYSICAL_RESOURCES: { area: 'HOME', name: 'Haushalt und Dinge' },
  LIVING_SPACES_HABITABILITY_FIXED_INFRASTRUCTURE: { area: 'HOME', name: 'Wohnräume' },
  MOBILITY_ACCESS_MATERIAL_LOGISTICS: { area: 'HOME', name: 'Wege und Transport' },
  COGNITION_LEARNING: { area: 'MIND', name: 'Denken und Lernen' },
  CREATIVE_EXPRESSION_PLAY: { area: 'MIND', name: 'Kreativität und Spiel' },
  EMOTIONAL_PROCESSING_PSYCHOLOGICAL_INTEGRATION: { area: 'MIND', name: 'Gefühle' },
  NERVOUS_SYSTEM_SELF_REGULATION: { area: 'MIND', name: 'Innere Ruhe' },
  FAMILY_PARENTING: { area: 'RELATIONSHIPS', name: 'Familie und Kinder' },
  FRIENDSHIP_COMMUNITY: { area: 'RELATIONSHIPS', name: 'Freunde und Gemeinschaft' },
  ROMANTIC_PARTNERSHIP_INTIMACY: { area: 'RELATIONSHIPS', name: 'Partnerschaft' },
  SLEEP_CIRCADIAN_TEMPORAL_ORGANIZATION: { area: 'RHYTHM', name: 'Schlaf und Tagesrhythmus' },
  TIME_ALLOCATION_COMMITMENTS_RECURRING_PRACTICES: { area: 'RHYTHM', name: 'Zeit und feste Gewohnheiten' },
  IDENTITY_VALUES_MEANING: { area: 'SPIRIT', name: 'Werte und Sinn' },
  WORLDVIEW_TRANSCENDENCE: { area: 'SPIRIT', name: 'Weltbild und Glaube' },
  PROFESSIONAL_CAPABILITY_PRACTICE: { area: 'WORK', name: 'Können im Beruf' },
  PROFESSIONAL_PRESENCE_OFFERINGS: { area: 'WORK', name: 'Auftritt und Angebote' },
  WORK_DIRECTION_ENGAGEMENT: { area: 'WORK', name: 'Richtung in der Arbeit' },
};
export const areasVon = (domains: string[]) => AREAS.filter((a) => domains.some((d) => DOMAINS[d]?.area === a));
export const MAHLZEIT: Record<Mahlzeit, string> = { fruehstueck: 'Frühstück', mittag: 'Mittagessen', abend: 'Abendessen', snack: 'Snack' };
// Wochentage zählen wie im Kalender des iPhone: 1 ist Sonntag.
export const TAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const ICS_TAGE = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const VERTEILT: Record<number, number[]> = { 1: [3], 2: [2, 5], 3: [2, 4, 6], 4: [2, 3, 5, 6], 5: [2, 3, 4, 5, 6], 6: [2, 3, 4, 5, 6, 7], 7: [1, 2, 3, 4, 5, 6, 7] };
export const UHRZEIT: Record<Tageszeit, string> = { morgens: '08:00', mittags: '12:30', abends: '20:00', egal: '10:00' };
export const tageFuer = (proWoche: number) => [...VERTEILT[Math.min(7, Math.max(1, Math.round(proWoche)))]];

// Suche

const KURZ = 5; // Kürzere Stichworte zählen nur als ganzes Wort.
const UMLAUT: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };
export function normal(text: string): string {
  return text.normalize('NFKC').replace(/\p{Cf}/gu, '').toLowerCase().replace(/[äöüß]/g, (z) => UMLAUT[z])
    .normalize('NFD').replace(/\p{Mn}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
function passende(text: string, stichworte: string[]): string[] {
  return stichworte.map(normal).filter((w) => w && ` ${text} `.includes(` ${w}${w.length < KURZ ? ' ' : ''}`));
}
function rang(text: string, liste: { id: string; stichworte: string[] }[]): string[] {
  const laengstes = (w: string[]) => Math.max(...w.map((x) => x.length));
  return liste.map((e) => ({ id: e.id, w: passende(text, e.stichworte) })).filter((e) => e.w.length)
    .sort((a, b) => b.w.length - a.w.length || laengstes(b.w) - laengstes(a.w) || (a.id < b.id ? -1 : 1)).map((e) => e.id);
}
// Ein Mensch in Not beugt und stellt Wörter um. Darum zählen hier auch Wortgruppen, lieber einmal zu oft.
export type Notfall = { id: string; stichworte: string[]; muster?: string[][]; ausnahmen?: string[]; text: string };
const FENSTER = 10; // So viele Wörter darf eine Gruppe höchstens umspannen. „~4“ am Ende der Gruppe setzt vier, „~4>“ verlangt dazu die Reihenfolge.
/** Steht immer da, wenn die Suche nichts findet. Keine Liste kennt jeden Satz. */
export const HILFE = 'Ist es dringend, ruf 112 an. Zum Reden ist die TelefonSeelsorge Tag und Nacht kostenlos da: 0800 111 0 111.';
const wieMuster = (wort: string, stelle: string) => stelle.split('|').some((s) => (s.endsWith('*') ? wort.startsWith(s.slice(0, -1)) : wort === s));
export function istNotfall(text: string, n: Notfall): boolean {
  // Ausnahmen sind feste Redewendungen wie „tot müde“. Sie werden vorher durch einen Platzhalter ersetzt.
  const rest = (n.ausnahmen ?? []).map(normal).filter(Boolean).reduce((t, a) => t.replaceAll(` ${a} `, ' - '), ` ${text} `).trim();
  if (passende(rest, n.stichworte).length) return true;
  const worte = rest.split(' ');
  return (n.muster ?? []).some((m) => {
    const regel = m.find((s) => s.startsWith('~')) ?? '', stellen = m.filter((s) => !s.startsWith('~')), fenster = parseInt(regel.slice(1), 10) || FENSTER;
    return worte.some((_, i) => {
      let ab = 0;
      const teil = worte.slice(i, i + fenster);
      return stellen.every((stelle) => {
        const wo = teil.findIndex((w, j) => j >= ab && wieMuster(w, stelle));
        if (regel.endsWith('>')) ab = wo + 1;
        return wo >= 0;
      });
    });
  });
}
/** Export und App zusammen: Was die App kennt, fällt nie weg, auch wenn der Export weniger nennt. */
export function mitNotfall(app: Notfall[], andere: Notfall[]): Notfall[] {
  return [...app.map((n) => {
    const x = andere.find((y) => y.id === n.id), muster = new Map([...(n.muster ?? []), ...(x?.muster ?? [])].map((m) => [m.join(' '), m]));
    if (!x) return n;
    const { ausnahmen: _, ...rest } = x; // Ausnahmen schwächen die Erkennung, darum zählen nur die der App.
    return { ...rest, stichworte: [...new Set([...n.stichworte, ...x.stichworte])], muster: [...muster.values()], ...(n.ausnahmen ? { ausnahmen: n.ausnahmen } : {}) };
  }), ...andere.filter((x) => !app.some((n) => n.id === x.id))];
}
export type Fund = { notfall: string[]; vorsicht: boolean; treffer: string[]; gesperrt: string[] };

/** Notfall geht vor. Passt mehreres, ist die Liste eine Rückfrage an den Menschen, keine Diagnose. */
export function suche(daten: AnliegenDatei, anfrage: string, protokolle: { id: string; titel: string }[] = []): Fund {
  const text = normal(anfrage);
  const notfall = daten.notfall.filter((n) => istNotfall(text, n)).map((n) => n.id);
  if (notfall.length) return { notfall, vorsicht: false, treffer: [], gesperrt: [] };
  let treffer = rang(text, daten.anliegen.filter((a) => a.status !== 'zurueckgezogen'));
  if (!treffer.length) {
    const lang = text.split(' ').filter((w) => w.length >= KURZ);
    treffer = protokolle.filter((p) => normal(p.titel).split(' ').some((t) => t.length >= KURZ && lang.some((w) => t.startsWith(w) || w.startsWith(t))))
      .map((p) => `protokoll:${p.id}`).sort();
  }
  return { notfall: [], vorsicht: passende(text, daten.vorsicht.stichworte).length > 0, treffer, gesperrt: rang(text, daten.ungeprueft ?? []) };
}

/** Findet die Suche nur ein Protokoll, wird daraus ein Weg ohne geprüfte Auswirkungen. Der Zeitrahmen ist ein Startwert. */
export function wegAusProtokoll(p: ProtokollInfo): Weg {
  return { id: `protokoll-${p.id}`, titel: p.titel, warum: 'Die KDB kennt dieses Protokoll, aber noch keinen ausgearbeiteten Weg.', wochen: 2, protokolle: [{ protokoll: p.id, tage_pro_woche: 3, tageszeit: 'egal' }], auswirkungen: [], nicht_betroffen: [] };
}

// Zeit und Mittel: Passt ein Weg zu dem, was jemand hat?

/** Eigene Mittel des Wegs und die seiner Protokolle, jede Sache einmal. Pflicht gewinnt. */
export function mittelVon(weg: Pick<Weg, 'protokolle' | 'mittel'>, protokolle: ProtokollInfo[]): Mittel[] {
  const r = new Map<string, Mittel>();
  for (const m of [...(weg.mittel ?? []), ...weg.protokolle.flatMap((p) => protokolle.find((x) => x.id === p.protokoll)?.mittel ?? [])]) {
    const da = r.get(m.id);
    if (!da || (m.pflicht && !da.pflicht)) r.set(m.id, m);
  }
  return [...r.values()];
}
export const minutenProWoche = (weg: Pick<Weg, 'protokolle'>, protokolle: ProtokollInfo[]) => weg.protokolle.reduce((s, p) => s + p.tage_pro_woche * (protokolle.find((x) => x.id === p.protokoll)?.dauer_min ?? 0), 0);
// hat nennt je Kennung ja oder nein. Was fehlt, ist unbekannt und wird gefragt, nie geraten. freie_minuten je Woche, null heißt unbekannt.
export type Vorrat = { hat: Record<string, boolean>; freie_minuten: number | null };
export type Abgleich = { minuten: number; zeit: 'passt' | 'zu_wenig' | 'offen'; fehlt: Mittel[]; ersetzt: Mittel[]; offen: Mittel[]; stand: 'passt' | 'passt_nicht' | 'offen' };
export function abgleich(weg: Pick<Weg, 'protokolle' | 'mittel'>, protokolle: ProtokollInfo[], vorrat: Vorrat): Abgleich {
  const minuten = minutenProWoche(weg, protokolle), noetig = mittelVon(weg, protokolle).filter((m) => m.pflicht);
  const ohne = noetig.filter((m) => vorrat.hat[m.id] === false), offen = noetig.filter((m) => vorrat.hat[m.id] === undefined);
  const zeit = vorrat.freie_minuten === null ? 'offen' : minuten > vorrat.freie_minuten ? 'zu_wenig' : 'passt', fehlt = ohne.filter((m) => !m.ersatz);
  return { minuten, zeit, fehlt, ersetzt: ohne.filter((m) => m.ersatz), offen, stand: fehlt.length || zeit === 'zu_wenig' ? 'passt_nicht' : offen.length || zeit === 'offen' ? 'offen' : 'passt' };
}
/** Was passt, steht vorn, danach Offenes, zuletzt was gerade nicht geht. Sonst gilt die Reihenfolge der KDB. */
export function nachPassung<T extends Pick<Weg, 'protokolle' | 'mittel'>>(wege: T[], protokolle: ProtokollInfo[], vorrat: Vorrat): { weg: T; abgleich: Abgleich }[] {
  const rang = { passt: 0, offen: 1, passt_nicht: 2 };
  return wege.map((weg) => ({ weg, abgleich: abgleich(weg, protokolle, vorrat) })).sort((a, b) => rang[a.abgleich.stand] - rang[b.abgleich.stand]);
}

// Plan und Auswirkungen

export type PlanTermin = { protokoll: string; tage: number[]; uhrzeit: string };
export type Plan = { start: string; wochen: number; termine: PlanTermin[] };
export type Bestand = {
  gerichte: { tag: number; mahlzeit: Mahlzeit; titel: string }[]; // Essensplan, ein Gericht je Wochentag und Mahlzeit
  termine: { titel: string; tage: number[]; uhrzeit: string; minuten: number }[];
  freie_minuten: number | null; // je Woche, null heißt unbekannt
};
export type Zeile = {
  id: string; area: string; art: 'muss' | 'hilft' | 'stoert'; was: Auswirkung['was']; titel: string; text: string;
  vorher: string | null; nachher: string | null; waehlbar: boolean; vorgewaehlt: boolean; warnung: string | null;
  auswirkung: string | null; tag: number | null; mahlzeit: Mahlzeit | null; termin: PlanTermin | null;
};
export type Bereich = { area: string; stand: 'betroffen' | 'nicht_betroffen' | 'ungeprueft'; zeilen: Zeile[]; folgen: string[] };

export function planStart(weg: Weg, start: string): Plan {
  return { start, wochen: weg.wochen, termine: weg.protokolle.map((p) => ({ protokoll: p.protokoll, tage: tageFuer(p.tage_pro_woche), uhrzeit: UHRZEIT[p.tageszeit] })) };
}
const DATUM = /^\d{4}-\d{2}-\d{2}$/, ZEIT = /^([01]\d|2[0-3]):[0-5]\d$/;
export function datumGueltig(d: string) { const t = new Date(`${d}T12:00:00Z`); return DATUM.test(d) && !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d; }
export function planFehler(plan: Plan): string | null {
  if (!datumGueltig(plan.start)) return 'Bitte ein gültiges Startdatum wählen.';
  if (!Number.isInteger(plan.wochen) || plan.wochen < 1 || plan.wochen > 12) return 'Bitte 1 bis 12 Wochen wählen.';
  if (plan.termine.some((t) => !t.tage.length || t.tage.some((x) => !Number.isInteger(x) || x < 1 || x > 7))) return 'Bitte mindestens einen Wochentag wählen.';
  if (plan.termine.some((t) => !ZEIT.test(t.uhrzeit))) return 'Bitte eine Uhrzeit wählen.';
  return null;
}
export function tagNach(datum: string, tage: number) { const d = new Date(`${datum}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + tage); return d.toISOString().slice(0, 10); }
export const wochentag = (datum: string) => new Date(`${datum}T12:00:00Z`).getUTCDay() + 1;
/** Letzter Tag des Zeitrahmens, einschließlich. */
export const planEnde = (plan: { start: string; wochen: number }) => tagNach(plan.start, plan.wochen * 7 - 1);
const minuten = (zeit: string) => Number(zeit.slice(0, 2)) * 60 + Number(zeit.slice(3, 5));
export const tageText = (tage: number[]) => [2, 3, 4, 5, 6, 7, 1].filter((t) => tage.includes(t)).map((t) => TAGE[t - 1]).join(', ');

function zusammenstoss(t: PlanTermin, dauer: number, termine: Bestand['termine']): string | null {
  const a = minuten(t.uhrzeit);
  const x = termine.find((b) => b.tage.some((tag) => t.tage.includes(tag)) && minuten(b.uhrzeit) < a + dauer && a < minuten(b.uhrzeit) + b.minuten);
  return x ? `Zur selben Zeit liegt schon: ${x.titel}.` : null;
}

/** Prüft alle neun Bereiche. Geändert wird hier nichts. */
export function auswirkungen(weg: Weg, plan: Plan, protokolle: ProtokollInfo[], bestand: Bestand): Bereich[] {
  const info = new Map(protokolle.map((p) => [p.id, p]));
  const zeilen: Zeile[] = [], belegt = [...bestand.termine];
  const protokollZeile = (t: PlanTermin, rest: Pick<Zeile, 'id' | 'art' | 'titel' | 'text' | 'auswirkung'>, area?: string) => {
    const p = info.get(t.protokoll), sperre = !p ? 'Dieses Protokoll fehlt in der App.' : p.gesperrt;
    const dauer = p?.dauer_min ?? 0;
    zeilen.push({ ...rest, area: area ?? p?.area ?? 'RHYTHM', was: 'protokoll', vorher: null, nachher: `${tageText(t.tage)}, ${t.uhrzeit} Uhr, ${dauer} Minuten`,
      waehlbar: !sperre, vorgewaehlt: !sperre && rest.art === 'muss', warnung: sperre ?? zusammenstoss(t, dauer, belegt), tag: null, mahlzeit: null, termin: t });
    belegt.push({ titel: p?.titel ?? t.protokoll, tage: t.tage, uhrzeit: t.uhrzeit, minuten: dauer });
  };
  for (const t of plan.termine) protokollZeile(t, { id: `protokoll:${t.protokoll}`, art: 'muss', titel: info.get(t.protokoll)?.titel ?? t.protokoll, text: weg.warum, auswirkung: null });
  const belegteMahlzeit = new Set<string>(); // je Tag und Mahlzeit, ein Frühstück ersetzt nie ein Abendessen
  const gericht = new Map(bestand.gerichte.map((g) => [`${g.tag}:${g.mahlzeit}`, g.titel]));
  for (const c of weg.auswirkungen) {
    const basis = { area: c.area, art: c.art, was: c.was, text: c.text, auswirkung: c.id, tag: null, mahlzeit: null, termin: null };
    if (c.was === 'protokoll' && c.protokoll) {
      const haupt = plan.termine[0];
      protokollZeile({ protokoll: c.protokoll, tage: tageFuer(c.tage_pro_woche ?? 1), uhrzeit: nachTermin(c, haupt, info) }, { id: `auswirkung:${c.id}`, art: c.art, titel: c.titel, text: c.text, auswirkung: c.id }, c.area);
    } else if (c.was === 'mahlzeit' && c.rezept) {
      // Erst freie Tage, dann die übrigen. So wird so wenig wie möglich ersetzt.
      const { mahlzeit, titel } = c.rezept, platz = (t: number) => `${t}:${mahlzeit}`;
      const reihe = [2, 4, 6, 3, 5, 7, 1].filter((t) => !belegteMahlzeit.has(platz(t))).sort((a, b) => Number(gericht.has(platz(a))) - Number(gericht.has(platz(b))));
      for (const tag of reihe.slice(0, c.tage_pro_woche ?? 1).sort((a, b) => ((a + 5) % 7) - ((b + 5) % 7))) {
        belegteMahlzeit.add(platz(tag));
        zeilen.push({ ...basis, id: `auswirkung:${c.id}:${tag}`, titel: `${TAGE[tag - 1]}, ${MAHLZEIT[mahlzeit]}: ${titel}`, vorher: gericht.get(platz(tag)) ?? null, nachher: titel, waehlbar: true, vorgewaehlt: c.art === 'muss', warnung: null, tag, mahlzeit });
      }
    } else {
      const aendert = c.was === 'aufgabe' && c.art !== 'stoert';
      zeilen.push({ ...basis, id: `auswirkung:${c.id}`, titel: c.titel, vorher: null, nachher: aendert ? `Aufgabe, ${c.minuten} Minuten` : null, waehlbar: aendert, vorgewaehlt: aendert && c.art === 'muss', warnung: null });
    }
  }
  const wochen = plan.termine.reduce((s, t) => s + t.tage.length * (info.get(t.protokoll)?.dauer_min ?? 0), 0);
  const folgen: Record<string, string[]> = {
    RHYTHM: [`Der Weg braucht ${wochen} Minuten pro Woche.`, ...(bestand.freie_minuten !== null && wochen > bestand.freie_minuten ? [`Frei sind noch ${Math.max(0, Math.round(bestand.freie_minuten))} Minuten. Das passt nicht ganz.`] : [])],
    ...(belegteMahlzeit.size ? { HOME: ['Die Einkaufsliste folgt dem Essensplan.'] } : {}),
  };
  // Ein Bereich, in dem der Weg etwas Nötiges braucht, ist betroffen, auch wenn sich dort sonst nichts ändert.
  const noetig = mittelVon(weg, protokolle).filter((m) => m.pflicht);
  for (const area of AREAS) {
    const hier = noetig.filter((m) => areasVon(m.domains).includes(area)).map((m) => m.titel);
    if (hier.length) (folgen[area] ??= []).push(`Dafür brauchst du: ${hier.join(', ')}.`);
  }
  return AREAS.map((area) => {
    const z = zeilen.filter((x) => x.area === area), f = folgen[area] ?? [];
    return { area, zeilen: z, folgen: f, stand: z.length || f.length ? 'betroffen' : weg.nicht_betroffen.includes(area) ? 'nicht_betroffen' : 'ungeprueft' };
  });
}
/** Ein begleitendes Protokoll zur selben Tageszeit beginnt direkt nach dem Hauptprotokoll. */
function nachTermin(c: Auswirkung, haupt: PlanTermin | undefined, info: Map<string, ProtokollInfo>): string {
  const zeit = UHRZEIT[c.tageszeit ?? 'egal'];
  if (!haupt) return zeit;
  const ende = minuten(haupt.uhrzeit) + (info.get(haupt.protokoll)?.dauer_min ?? 0), a = minuten(zeit);
  if (ende > 23 * 60 + 30 || a >= ende || a + 60 <= minuten(haupt.uhrzeit)) return zeit;
  return `${String(Math.floor(ende / 60)).padStart(2, '0')}:${String(ende % 60).padStart(2, '0')}`;
}

/** Das Wort des Tages aus der Sprachkarte, an jedem Tag das nächste. In allen Apps dasselbe. */
export const wortAm = (karte: Pick<Sprachkarte, 'benutzen'>, datum: string) => karte.benutzen[Math.round(Date.parse(`${datum}T00:00:00Z`) / 86_400_000) % karte.benutzen.length];

/** Was fehlt dem Weg, wenn diese Zeilen nicht angehakt sind? */
export const fehlendeTeile = (bereiche: Bereich[], ids: string[]) => bereiche.flatMap((b) => b.zeilen).filter((z) => z.art === 'muss' && !ids.includes(z.id)).map((z) => z.titel);

export type Serie = { protokoll: string; titel: string; area: string; tage: number[]; uhrzeit: string; minuten: number; start: string; ende: string };
export type Uebernahme = {
  serien: Serie[]; aufgaben: { id: string; titel: string; area: string; minuten: number }[];
  mahlzeiten: { tag: number; rezept: Rezept; vorher: string | null }[];
};
/** Nur Angehaktes wird übernommen. Unbekannte oder gesperrte Kennungen zählen nicht. */
export function uebernahme(weg: Weg, plan: Plan, protokolle: ProtokollInfo[], bestand: Bestand, ids: string[]): Uebernahme {
  const r: Uebernahme = { serien: [], aufgaben: [], mahlzeiten: [] };
  for (const z of auswirkungen(weg, plan, protokolle, bestand).flatMap((b) => b.zeilen)) {
    if (!z.waehlbar || !ids.includes(z.id)) continue;
    const c = weg.auswirkungen.find((x) => x.id === z.auswirkung);
    if (z.was === 'protokoll') {
      const t = z.termin!, p = protokolle.find((x) => x.id === t.protokoll)!;
      r.serien.push({ protokoll: p.id, titel: p.titel, area: p.area, tage: t.tage, uhrzeit: t.uhrzeit, minuten: p.dauer_min, start: plan.start, ende: planEnde(plan) });
    } else if (z.was === 'aufgabe') r.aufgaben.push({ id: c!.id, titel: c!.titel, area: c!.area, minuten: c!.minuten! });
    else if (z.was === 'mahlzeit') r.mahlzeiten.push({ tag: z.tag!, rezept: c!.rezept!, vorher: z.vorher });
  }
  r.serien.sort((a, b) => a.uhrzeit.localeCompare(b.uhrzeit));
  return r;
}

/** Der Einkauf folgt dem Essensplan: jede Zutat einmal, in der Reihenfolge der Gerichte. */
export function einkauf(gerichte: Rezept[]): string[] {
  const gesehen = new Map<string, string>();
  for (const z of gerichte.flatMap((g) => g.zutaten)) if (z.trim() && !gesehen.has(normal(z))) gesehen.set(normal(z), z.trim());
  return [...gesehen.values()];
}
export function einkaufAenderung(vorher: Rezept[], nachher: Rezept[]) {
  const a = einkauf(vorher), b = einkauf(nachher), hat = (l: string[], z: string) => l.some((x) => normal(x) === normal(z));
  return { neu: b.filter((z) => !hat(a, z)), weg: a.filter((z) => !hat(b, z)) };
}

export const serienAm = (serien: Serie[], datum: string) => serien.filter((s) => datum >= s.start && datum <= s.ende && s.tage.includes(wochentag(datum))).sort((a, b) => a.uhrzeit.localeCompare(b.uhrzeit));

// Kalenderdatei nach RFC 5545, Ortszeit ohne Zeitzone: 8 Uhr bleibt 8 Uhr, egal wo.

const icsText = (t: string) => t.replace(/[\\;,]/g, (z) => `\\${z}`).replace(/\r?\n/g, '\\n');
function falte(zeile: string): string {
  const teile: string[] = [];
  let teil = '', laenge = 0;
  for (const z of zeile) {
    const b = new TextEncoder().encode(z).length;
    if (laenge + b > (teile.length ? 74 : 75)) { teile.push(teil); teil = ''; laenge = 0; }
    teil += z; laenge += b;
  }
  return [...teile, teil].join('\r\n ');
}
/** stempel ist die Zeit der Erstellung in UTC, zum Beispiel aus new Date(). kennung hält die Termine beim erneuten Import zusammen. */
export function kalenderdatei(serien: Serie[], kennung: string, stempel: Date): string {
  const kompakt = (datum: string, zeit: string) => `${datum.replaceAll('-', '')}T${zeit.replace(':', '')}00`;
  const dtstamp = `${stempel.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
  const termine = serien.flatMap((s) => {
    let erster = s.start;
    while (!s.tage.includes(wochentag(erster))) erster = tagNach(erster, 1);
    if (erster > s.ende) return [];
    return ['BEGIN:VEVENT', `UID:${kennung}-${s.protokoll}@kdb`, `DTSTAMP:${dtstamp}`, `DTSTART:${kompakt(erster, s.uhrzeit)}`, `DURATION:PT${s.minuten}M`,
      `RRULE:FREQ=WEEKLY;BYDAY=${[...s.tage].sort((a, b) => a - b).map((t) => ICS_TAGE[t - 1]).join(',')};UNTIL=${kompakt(s.ende, '23:59')}`, `SUMMARY:${icsText(s.titel)}`, 'END:VEVENT'];
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//KDB//Anliegen//DE', 'CALSCALE:GREGORIAN', ...termine, 'END:VCALENDAR', ''].map(falte).join('\r\n');
}
