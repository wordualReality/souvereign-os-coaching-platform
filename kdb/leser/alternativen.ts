// Etwas Passendes statt des Reizes: Bedürfnis, Energie und Zeit hinein, höchstens drei Protokolle heraus. Reine Funktionen: kein Netz, kein Speicher, kein Import.
// Original in coaching-platform, kdb/leser. Dieselben Regeln stehen in kdb/katalog/alternativen.py, beide laufen gegen alternativen-faelle.json.

export type Beduerfnis = 'anregung' | 'ablenkung' | 'beruhigung' | 'belohnung' | 'verbindung' | 'ausruhen' | 'naehrung';
export type Wirkung = 'aktivierend' | 'beruhigend' | 'erdend' | 'naehrend' | 'verbindend' | 'klaerend';
// Nur für Coaches. Klienten sehen das nicht.
export type Betreuung = { worum: string; fragen: string[]; erster_schritt: string; woran: string; abgeben: string; quelle_id: string; fundstelle: string };
export type Einsatz = {
  beduerfnis: Beduerfnis[]; bereitschaft_min: number; wirkung: Wirkung[]; akut_tauglich: boolean;
  sozial: ('allein' | 'zu_zweit' | 'gruppe')[]; ort: 'drinnen' | 'draussen' | 'ueberall'; nur_im_weg: boolean; betreuung: Betreuung | null;
  stichworte?: string[]; // Für die Auskunft: Sätze, zu denen das Protokoll von sich aus passt.
};
// Aus protokolle.v1_1.json. Ältere Exporte haben kein einsatz, dann gibt es keine Alternative.
export type Kandidat = { id: string; dauer_min: number; status: string; heilkunde_bezug: boolean; einsatz?: Einsatz };
export type Lage = {
  beduerfnis: Beduerfnis;
  energie: number | null; // 1 bis 5 aus dem Check-in. Ohne Angabe wie 2, lieber zu sanft als zu viel.
  minuten: number | null;
  gesperrt: string[]; // Alles, was die App für diesen Menschen sperrt: Gegenanzeigen, nicht geprüft, Heilkunde.
  im_weg?: string[]; // Protokolle des gewählten Wegs.
  geholfen?: Record<string, number>; // Wie oft es diesem Menschen geholfen hat.
  sicher?: string[]; // Protokolle mit beantworteten Sicherheitsfragen.
};

/** Ein Treffer im Körpercheck geht vor. HALT ist ein Selbstcheck, keine belegte Methode. */
export const KOERPERCHECK: Record<string, Beduerfnis> = { hungrig: 'naehrung', durstig: 'naehrung', wuetend: 'beruhigung', einsam: 'verbindung', muede: 'ausruhen' };
const HOECHSTENS = 3, ENERGIE_UNBEKANNT = 2;

function passt(p: Kandidat, l: Lage): boolean {
  const e = p.einsatz, energie = l.energie || ENERGIE_UNBEKANNT;
  if (!e || !e.beduerfnis.length || !e.wirkung.length || p.status === 'zurueckgezogen' || p.heilkunde_bezug) return false;
  if (l.gesperrt.includes(p.id) || !e.akut_tauglich || !e.beduerfnis.includes(l.beduerfnis)) return false;
  if (e.bereitschaft_min > energie || (energie <= 2 && e.wirkung.includes('aktivierend'))) return false;
  if (l.minuten !== null && p.dauer_min > l.minuten) return false;
  return !e.nur_im_weg || (l.beduerfnis === 'anregung' && !!l.im_weg?.includes(p.id) && !!l.sicher?.includes(p.id));
}
/** Kennungen, das Beste zuerst. Leer heißt: nichts Passendes. Dann sagt die App das und merkt die Lücke für die KDB vor. */
export function alternativen(protokolle: Kandidat[], lage: Lage): string[] {
  const schluessel = (p: Kandidat) => [lage.im_weg?.includes(p.id) ? 0 : 1, -(lage.geholfen?.[p.id] ?? 0),
    lage.beduerfnis === 'anregung' && !p.einsatz!.wirkung.includes('aktivierend') ? 1 : 0, p.einsatz!.beduerfnis.length, p.dauer_min];
  return protokolle.filter((p) => passt(p, lage)).sort((a, b) => {
    const x = schluessel(a), y = schluessel(b), i = x.findIndex((w, nr) => w !== y[nr]);
    return i < 0 ? (a.id < b.id ? -1 : 1) : x[i] - y[i];
  }).slice(0, HOECHSTENS).map((p) => p.id);
}
