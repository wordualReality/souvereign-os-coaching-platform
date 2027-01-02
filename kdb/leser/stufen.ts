// Stufen je Lebensbereich und der nächste Schritt (P24). Reine Funktionen: kein Netz, kein Speicher, kein Import.
// Original in coaching-platform, kdb/leser. Dieselben Regeln stehen in kdb/katalog/stufen.py, beide laufen gegen stufen-faelle.json.

export type Stufe = 'einstieg' | 'mittel' | 'fortgeschritten';
export type Phase = 'stabilisieren' | 'ordnen' | 'wachsen';
// protokoll:<id>, weg:<Kennung aus wege.json> oder methode:<skill>/<methode> aus skills.json.
export type Grundpfeiler = { auf: string; kurz: string; test: string; rang: 1 | 2 | 3; massstab: { tage: number; von: number } };
export type Eintrag = {
  auf: string; stufe: Stufe; baut_auf: { auf: string; art: 'muss' | 'hilft'; titel: string }[];
  titel: string; area: string; status: string; heilkunde_bezug: boolean; protokolle: string[];
};
export type StufenDatei = { bereiche: { area: string; grundpfeiler: Grundpfeiler[] }[]; eintraege: Eintrag[] };
export type Lage = {
  bereiche: { area: string; stand: Stufe; phase: Phase | null }[]; // Die gewählten Bereiche, der wichtigste zuerst.
  traegt: string[]; // Grundpfeiler, die tragen: gerechnet mit traegt() oder „Das läuft bei mir“.
  laufend: string[]; geschafft: string[]; abgelehnt: string[]; // Verweise wie oben.
  gesperrt: string[]; // Kennungen der Protokolle, die die App für diesen Menschen sperrt.
};
export type Auskunft = { vorschlag: Pick<Eintrag, 'auf' | 'titel' | 'area' | 'stufe'> | null; grund: string };

export const STUFEN: Stufe[] = ['einstieg', 'mittel', 'fortgeschritten'];
export const NAMEN: Record<Stufe, string> = { einstieg: 'Grundlage', mittel: 'Vertiefung', fortgeschritten: 'Fortgeschritten' };
const BEREICHE: Record<string, string> = { BODY: 'Körper', MIND: 'Geist', SPIRIT: 'Sinn', RELATIONSHIPS: 'Beziehungen', WORK: 'Arbeit', HOME: 'Zuhause', FINANCE: 'Finanzen', ADMIN: 'Verwaltung', RHYTHM: 'Rhythmus' };
const istUebung = (auf: string) => auf.startsWith('protokoll:');
const pfeilerVon = (d: StufenDatei, area: string) => d.bereiche.find((b) => b.area === area)?.grundpfeiler ?? [];

/** tage: an wie vielen der letzten massstab.von Tage es gemacht wurde. Startwert zum Ausprobieren, keine belegte Grenze. */
export const traegt = (g: Grundpfeiler, tage: number): boolean => tage >= g.massstab.tage;

/** Erreichtes bleibt: Die gespeicherte Stufe sinkt hier nie. */
export function stand(d: StufenDatei, b: Lage['bereiche'][number], l: Lage): Stufe {
  const pfeiler = pfeilerVon(d, b.area);
  let r = STUFEN.indexOf(b.stand);
  if (r === 0 && pfeiler.length && pfeiler.every((g) => l.traegt.includes(g.auf))) r = 1;
  if (r === 1 && d.eintraege.some((e) => e.area === b.area && e.stufe === 'mittel' && !istUebung(e.auf) && l.geschafft.includes(e.auf))) r = 2;
  return STUFEN[r];
}
const frei = (e: Eintrag | undefined, l: Lage): e is Eintrag => !!e && e.status !== 'zurueckgezogen' && !e.heilkunde_bezug && !e.protokolle.some((p) => l.gesperrt.includes(p))
  && ![l.laufend, l.geschafft, l.traegt, l.abgelehnt].some((x) => x.includes(e.auf));
const fehlt = (e: Eintrag, l: Lage, art: 'muss' | 'hilft') => e.baut_auf.filter((v) => v.art === art && !l.geschafft.includes(v.auf) && !l.traegt.includes(v.auf));

/** Höchstens ein Vorschlag mit Grund. Wie oft gefragt wird, regelt die App: höchstens einmal je Woche. */
export function naechster(d: StufenDatei, l: Lage): Auskunft {
  const nach = new Map(d.eintraege.map((e) => [e.auf, e]));
  const pfeiler: [number, number, string, string][] = [], wege: [number, number, string, string][] = [];
  let gesucht = false;
  l.bereiche.forEach((b, nr) => {
    const name = BEREICHE[b.area], s = stand(d, b, l);
    const offen = s === 'einstieg' ? pfeilerVon(d, b.area).filter((g) => !l.traegt.includes(g.auf)) : [];
    const gut = offen.filter((g) => frei(nach.get(g.auf), l)), laeuft = offen.some((g) => l.laufend.includes(g.auf));
    for (const g of gut) pfeiler.push([g.rang, nr, g.auf, `${g.kurz} trägt im Bereich ${name} noch nicht. Darauf baut vieles andere auf.`]);
    gesucht ||= offen.length > 0 && !laeuft;
    if (b.phase === 'stabilisieren' || gut.length || laeuft) return;
    gesucht = true;
    for (const e of d.eintraege) {
      if (e.area !== b.area || e.stufe !== s || istUebung(e.auf) || !frei(e, l)) continue;
      let satz = s === 'einstieg' ? `Das ist ein Anfang im Bereich ${name}.` : `Dein Fundament im Bereich ${name} trägt. Das ist ein Weg der Stufe ${NAMEN[s]}.`;
      let ziel: Eintrag | undefined = e;
      const gesehen = new Set<string>();
      for (let muss = fehlt(e, l, 'muss'); ziel && muss.length; muss = ziel ? fehlt(ziel, l, 'muss') : []) {
        gesehen.add(ziel.auf);
        satz = `Das kommt vor „${ziel.titel}“, damit es sicher gelingt.`;
        const v: Eintrag | undefined = nach.get(muss[0].auf);
        ziel = v && !gesehen.has(v.auf) && frei(v, l) ? v : undefined;
      }
      if (ziel && STUFEN.indexOf(ziel.stufe) <= STUFEN.indexOf(s)) wege.push([fehlt(ziel, l, 'hilft').length, nr, ziel.auf, satz]);
    }
  });
  const beste = (pfeiler.length ? pfeiler : wege).sort((a, b) => a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : a[3] < b[3] ? -1 : 1))[0];
  if (!beste) return { vorschlag: null, grund: gesucht ? 'Dazu gibt es in der Wissensdatenbank noch nichts Freigegebenes.' : 'Gerade kommt nichts Neues dazu. Bleib bei dem, was läuft.' };
  const { auf, titel, area, stufe } = nach.get(beste[2])!;
  return { vorschlag: { auf, titel, area, stufe }, grund: beste[3] };
}
/** Was vorher tragen sollte, für „Empfohlen, wenn …“. Leer heißt: passt jetzt. Eine Empfehlung, nie eine Sperre. */
export function empfohlenWenn(d: StufenDatei, auf: string, l: Lage): string[] {
  const e = d.eintraege.find((x) => x.auf === auf), b = l.bereiche.find((x) => x.area === e?.area);
  if (!e) return [];
  const r = [...fehlt(e, l, 'muss'), ...fehlt(e, l, 'hilft')].map((v) => v.titel), s = b && stand(d, b, l);
  if (s && STUFEN.indexOf(e.stufe) > STUFEN.indexOf(s))
    r.unshift(...(s === 'einstieg' ? pfeilerVon(d, e.area).filter((g) => !l.traegt.includes(g.auf)).map((g) => g.kurz) : ['Ein Weg der Stufe Vertiefung']));
  return [...new Set(r)];
}
