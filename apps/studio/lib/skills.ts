// Skill wählen, Methoden vergleichen, Weg bekommen. Reine Funktionen: kein Netz, kein Speicher.
// Original in coaching-platform, kdb/leser. Die Wege rechnet der Export, hier wird nur ausgewählt.
// Dieselben Regeln stehen in kdb/katalog/skills.py, beide laufen gegen skills-faelle.json.
import { normal, type Mittel, type Quelle } from './anliegen.ts';

export type Stufe = { id: string; titel: string; test: { frage: string; einheit: string; richtung: 'hoch' | 'runter'; ziel: number } };
export type Beleg = { text: string; klasse: 'FORSCHUNG' | 'TRADITION' | 'ERFAHRUNG'; quelle: string; fundstelle: string };
export type Methode = {
  id: string; titel: string; von: 'kdb' | 'coach'; unterschied: string; passt_fuer: string; nicht_fuer: string; vorsicht: string;
  niveau: 'anfang' | 'mittel' | 'fortgeschritten'; wochen: number; einheiten_pro_woche: number[]; tageszeit: 'morgens' | 'mittags' | 'abends' | 'egal';
  mittel: Mittel[]; techniken: { protokoll: string; stufen: string[] }[]; belege: Beleg[];
};
export type Skill = {
  id: string; titel: string; art: 'skill' | 'leistung'; stichworte: string[]; area: string; domain: string; modul: string;
  kurz: string; abklaeren: string; hinweis: string | null; heilkunde_bezug: boolean; stufen: Stufe[]; quellen: Quelle[];
  methoden: Methode[]; methoden_offen: string[]; keine_zweite: string | null; status: 'entwurf' | 'geprueft' | 'zurueckgezogen';
};
// weg hat die Form eines Wegs aus wege.v1.
export type SkillWeg = { skill: string; methode: string; stufe: string; einheiten_pro_woche: number; minuten_pro_woche: number; weg: Record<string, unknown> };
export type SkillDatei = { schema: 'skills.v1'; version: string; skills: Skill[]; wege: SkillWeg[]; ungeprueft: { id: string; titel: string; stichworte: string[]; art: string; area: string; grund: string }[];
  // Seit P33. Ältere Dateien haben beide Felder nicht.
  ablaeufe?: Ablauf[]; ablaeufe_ungeprueft?: { id: string; titel: string; stichworte: string[] }[] };
// Ein Ablauf führt einmal von der Idee bis zu etwas Fertigem. Die Etappen kommen erst nach dem Versuch und nach einem Ja.
export type Ablauf = {
  id: string; titel: string; stichworte: string[]; area: string; modul: string; kurz: string; mittel: Mittel[];
  versuch: { titel: string; minuten: number; schritte: string[]; mittel: string[]; fertig_wenn: string };
  fruehzeichen: { traegt: string; traegt_nicht: string }; etappen: { id: string; titel: string; tun: string; fertig_wenn: string }[];
  passende_skills: string[]; vorsicht: string; quellen: Quelle[]; belege: Beleg[]; version: string; status: 'entwurf' | 'geprueft' | 'zurueckgezogen';
};

const KURZ = 5; // Kürzere Stichworte zählen nur als ganzes Wort, wie bei den Anliegen.
function rang(text: string, liste: { id: string; stichworte: string[] }[]): string[] {
  const passend = (s: string[]) => s.map(normal).filter((w) => w && ` ${text} `.includes(` ${w}${w.length < KURZ ? ' ' : ''}`));
  const lang = (w: string[]) => Math.max(...w.map((x) => x.length));
  return liste.map((e) => ({ id: e.id, w: passend(e.stichworte) })).filter((e) => e.w.length)
    .sort((a, b) => b.w.length - a.w.length || lang(b.w) - lang(a.w) || (a.id < b.id ? -1 : 1)).map((e) => e.id);
}
/** Sind beide Listen leer, kennt die KDB den Skill nicht. Dann sagt die App das und erfindet keine Methode. */
export function sucheSkill(daten: SkillDatei, anfrage: string): { treffer: string[]; gesperrt: string[] } {
  const text = normal(anfrage);
  return { treffer: rang(text, daten.skills.filter((s) => s.status !== 'zurueckgezogen')), gesperrt: rang(text, daten.ungeprueft) };
}
/** Der größte Weg, der in die Zeit passt. Passt keiner, der kleinste mit passt: false. Ohne Zeitangabe der kleinste. */
export function waehleWeg(daten: SkillDatei, skill: string, methode: string, stufe: string, minuten: number | null): (SkillWeg & { passt: boolean }) | null {
  const wege = daten.wege.filter((w) => w.skill === skill && w.methode === methode && w.stufe === stufe).sort((a, b) => a.minuten_pro_woche - b.minuten_pro_woche);
  if (!wege.length) return null;
  const passend = minuten === null ? [] : wege.filter((w) => w.minuten_pro_woche <= minuten);
  return { ...(passend.at(-1) ?? wege[0]), passt: minuten === null || passend.length > 0 };
}
/** Was ein Klient sieht: nur, was sein Coach anbietet. Eigene Methoden des Coaches stehen dabei und sind immer als coach gekennzeichnet. */
export function angebot(skill: Skill, angeboten: string[], eigene: Omit<Methode, 'von'>[] = []): Methode[] {
  const kdb = skill.methoden.filter((m) => angeboten.includes(m.id));
  const belegt = new Set(skill.methoden.map((m) => m.id));
  return [...kdb, ...eigene.filter((m) => !belegt.has(m.id)).map((m) => ({ ...m, von: 'coach' as const }))];
}
const ZUR_WAHL = ['gestalten', 'bauen'];
/** Ein Satz führt zum Ablauf, zum Skill oder zu beidem. Passt nichts, sagt die App „kenne ich nicht“ und bietet nur zur_wahl an. */
export function sucheIdee(daten: SkillDatei, anfrage: string): { ablaeufe: string[]; skills: string[]; gesperrt: string[]; zur_wahl: string[] } {
  const text = normal(anfrage), frei = (daten.ablaeufe ?? []).filter((a) => a.status !== 'zurueckgezogen');
  const ablaeufe = rang(text, frei), skills = rang(text, daten.skills.filter((s) => s.status !== 'zurueckgezogen'));
  const gesperrt = rang(text, [...(daten.ablaeufe_ungeprueft ?? []), ...daten.ungeprueft]);
  const bekannt = ablaeufe.length + skills.length + gesperrt.length > 0;
  return { ablaeufe, skills, gesperrt, zur_wahl: bekannt ? [] : ZUR_WAHL.filter((i) => frei.some((a) => a.id === i)) };
}
