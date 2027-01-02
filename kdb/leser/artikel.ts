// Wissensartikel je Modul, mit Quelle je Aussage (KDB-C06). Reine Funktionen: kein Netz, kein Speicher.
// Original in coaching-platform, kdb/leser. artikelZu steht auch in kdb/katalog/artikel.py, beide laufen gegen artikel-faelle.json. Die Suche nach einem Satz steht in auskunft.ts.

export type Aussage = { text: string; herkunft: 'forschung' | 'tradition' | 'erfahrung'; quelle_id: string; fundstelle: string; gegenbeleg?: true; claim_kennung?: string };
export type Artikel = {
  id: string; titel: string; stichworte: string[]; area: string; modul: string; subdomain: string | null; kurz: string;
  abschnitte: { titel: string; aussagen: Aussage[] }[]; offen: string; // offen: was nicht geklärt ist. Gehört immer mit auf die Seite.
  ausprobieren: { auf: string; warum: string }[]; // protokoll:<id>, weg:<id> oder programm:<id>. Ob es für diesen Menschen gesperrt ist, prüft die App wie sonst.
  quellen: { id: string; titel: string; typ: string; kennung: { art: 'doi' | 'pmid' | 'url'; wert: string }; jahr: number | null; lizenz: string; nutzung: string; interessenkonflikt?: string }[];
  heilkunde_bezug: boolean; hinweis: string | null; version: string; status: 'entwurf' | 'geprueft' | 'zurueckgezogen'; lesedauer_min: number;
};
export type ArtikelDatei = { schema: 'artikel.v1'; version: string; artikel: Artikel[]; ungeprueft: { id: string; titel: string; stichworte: string[]; area: string; grund: string }[] };

/** Zum Nachlesen an einem Protokoll, Weg oder Programm: erst Artikel, die darauf verweisen, dann die aus dem Modul. Heilkunde bleibt zu. */
export function artikelZu(artikel: Pick<Artikel, 'id' | 'modul' | 'status' | 'heilkunde_bezug' | 'ausprobieren'>[], auf: string[] = [], modul: string | null = null): string[] {
  const frei = artikel.filter((a) => a.status !== 'zurueckgezogen' && !a.heilkunde_bezug).sort((a, b) => (a.id < b.id ? -1 : 1));
  const direkt = frei.filter((a) => a.ausprobieren.some((x) => auf.includes(x.auf))).map((a) => a.id);
  return [...direkt, ...frei.filter((a) => a.modul === modul && !direkt.includes(a.id)).map((a) => a.id)];
}
