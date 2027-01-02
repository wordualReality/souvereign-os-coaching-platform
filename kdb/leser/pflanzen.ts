// Pflanzen nach Saison und Region, dazu Lehren aus Ayurveda und TCM (KDB-C30). Reine Funktionen: kein Netz, kein Speicher.
// Original in coaching-platform, kdb/leser. saisonal steht auch in kdb/katalog/pflanzen.py, beide laufen gegen pflanzen-faelle.json.

export type Herkunft = 'forschung' | 'tradition' | 'erfahrung'; // Evidenzklasse. Tradition und Erfahrung immer als solche zeigen.
type Beleg = { herkunft: Herkunft; quelle_id: string; fundstelle: string };
export type Angabe = Beleg & { text: string };
export type Saison = Beleg & { region: string; art: 'saison' | 'lager'; teil: string | null; monate: number[] };
type Freigabe = {
  quellen: { id: string; titel: string; typ: string; kennung: { art: 'doi' | 'pmid' | 'url'; wert: string }; jahr: number | null; lizenz: string; nutzung: string; interessenkonflikt?: string }[];
  heilkunde_bezug: boolean; hinweis: string; version: string; status: 'entwurf' | 'geprueft' | 'zurueckgezogen'; // hinweis gehört immer mit auf die Seite
};
export type Pflanze = Freigabe & {
  id: string; titel: string; botanisch: string; art: 'gemuese' | 'obst' | 'huelsenfrucht' | 'gewuerz' | 'wildpflanze'; stichworte: string[]; area: string; modul: string;
  teile: string[]; saison: Saison[]; fundort: Angabe | null; verwechslung: (Beleg & { mit: string; botanisch: string; giftig: boolean; unterschied: string })[];
  zubereitung: Angabe[]; vorsicht: Angabe[]; tradition: (Angabe & { lehre: string })[]; offen: string;
};
export type Lehre = Freigabe & { id: string; lehre: 'ayurveda' | 'tcm'; titel: string; stichworte: string[]; area: string; modul: string; kurz: string; aussagen: Angabe[]; grenze: Angabe }; // grenze nie weglassen
export type PflanzenDatei = { schema: 'pflanzen.v1'; version: string; pflanzen: Pflanze[]; lehren: Lehre[]; ungeprueft: { id: string; titel: string; stichworte: string[]; area: string; grund: string }[] };

export type Treffer = { id: string; teile: string[] }; // teile leer: die Angabe gilt für die ganze Pflanze
export type Monatsliste = { saison: Treffer[]; lager: Treffer[]; sammeln: Treffer[] };

/** Was in diesem Monat (1 bis 12) in der Region Saison hat und was aus dem Lager kommt. Fehlt der Landesteil, gilt das Land.
 *  gesperrt: Kennungen, die die App für diesen Menschen ausschließt. Wildpflanzen stehen getrennt, damit keine App sie als Einkauf zeigt. */
export function saisonal(pflanzen: Pick<Pflanze, 'id' | 'art' | 'saison' | 'status' | 'heilkunde_bezug'>[], monat: number, region = 'DE', gesperrt: string[] = []): Monatsliste {
  const r: Monatsliste = { saison: [], lager: [], sammeln: [] };
  for (const p of [...pflanzen].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (p.status === 'zurueckgezogen' || p.heilkunde_bezug || gesperrt.includes(p.id)) continue;
    const teil = p.saison.filter((s) => s.region === region);
    const jetzt = (teil.length ? teil : p.saison.filter((s) => s.region === region.split('-')[0])).filter((s) => s.monate.includes(monat));
    for (const art of ['saison', 'lager'] as const) {
      const treffer = jetzt.filter((s) => s.art === art);
      // Was gerade geerntet wird, steht nicht noch einmal unter Lager.
      if (!treffer.length || (art === 'lager' && jetzt.some((s) => s.art === 'saison'))) continue;
      const ganz = treffer.some((s) => s.teil === null);
      r[p.art === 'wildpflanze' ? 'sammeln' : art].push({ id: p.id, teile: ganz ? [] : treffer.map((s) => s.teil as string) });
    }
  }
  return r;
}
