// Programme über Wochen als Vorlage für eine Journey. Reine Funktionen: kein Netz, kein Speicher.
// Original in coaching-platform, kdb/leser. Etappen, Minuten und Kette rechnet der Export, hier wird nur gelesen.
// nachProfil steht auch in kdb/katalog/programme.py, beide laufen gegen programme-faelle.json. Die Suche nach einem Satz steht in auskunft.ts.

export type Etappe = {
  id: string; titel: string; wochen: number; ziel: string; weiter_wenn: string; sonst: string; minuten_pro_woche: number;
  schritte: { auf: string; mal_pro_woche: number | null; tageszeit: string | null; warum: string; einmal?: true }[];
  protokolle: { protokoll: string; mal_pro_woche: number; tageszeit: 'morgens' | 'mittags' | 'nachmittags' | 'abends' | 'egal'; einmal: boolean }[]; // Wege sind hier schon aufgelöst.
};
export type Programm = {
  id: string; titel: string; typ: 'problem' | 'wissen'; phase: 'S' | 'O' | 'W'; stichworte: string[]; area: string; modul: string; subdomain: string | null;
  kurz: string; profil: string[]; endzustand: string; reihenfolge: string; etappen: Etappe[]; an_schweren_tagen: { protokoll: string; text: string }; danach: string;
  heilkunde_bezug: boolean; hinweis: string | null; version: string; status: 'entwurf' | 'geprueft' | 'zurueckgezogen';
  wochen: number; kette: { area: string; domain: string; modul: string; subdomain: string | null };
};
export type ProgrammDatei = { schema: 'programme.v1'; version: string; programme: Programm[]; ungeprueft: { id: string; titel: string; stichworte: string[]; area: string; grund: string }[] };

/** Einstieg über Sätze, in denen sich jemand wiedererkennt. Mehr Sätze zuerst, sonst die Kennung. Keine Punktzahl, keine Diagnose. */
export function nachProfil(programme: Pick<Programm, 'id' | 'profil' | 'status'>[], angetippt: string[]): { programm: string; saetze: string[] }[] {
  return programme.filter((p) => p.status !== 'zurueckgezogen').map((p) => ({ programm: p.id, saetze: p.profil.filter((s) => angetippt.includes(s)) }))
    .filter((x) => x.saetze.length).sort((a, b) => b.saetze.length - a.saetze.length || (a.programm < b.programm ? -1 : 1));
}
