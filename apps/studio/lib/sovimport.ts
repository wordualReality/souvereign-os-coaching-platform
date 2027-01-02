import { AREAS, type AreaKey } from "./katalog.ts";
import { THEMEN } from "./gegenanzeige.ts";

// Stand aus der SOV-App übernehmen (ARC-C07, ARC-C65, SOV-C29, PK-8). Reine Regeln ohne Datenzugriff.
// Gelesen wird die Datei, die SOV unter „Stand an Coach geben“ erstellt: Format sov.einstieg.v3 (AlarmExport in Alarm.swift).
// Behalten wird nur, was hier ausdrücklich aufgezählt ist. Profiltext, Dosha-Antworten, Testwerte und Körperzonen kommen nie in die Ablage.

export const SOV_FORMAT = "sov.einstieg.v3";
export const SOV_MAX_ZEICHEN = 500_000;

export type SovBereich = {
  probleme: { titel: string; schritt: string }[];
  ziele: { titel: string; warum: string; horizont: string; minuten: number; entscheidung: string }[];
  wege: { titel: string; wochen: number; erledigt: number; tests: number }[];
  laeuft_gut: boolean;
  /** Mit Ja beantwortete Themen der Gesundheitsfragen, nur bei Körper. null heißt: nicht mitgegeben. */
  gesundheit: string[] | null;
};
export type SovStand = { exportiert_am: string; absicht: string; belastung: number | null; bereiche: Partial<Record<AreaKey, SovBereich>> };
/** Gespeicherter Import. geteilt und allgemein steuert der Klient. Nicht Geteiltes sieht nur er selbst. */
export type SovImport = SovStand & { client_id: string; importiert_am: string; geteilt: AreaKey[]; allgemein: boolean };

const ABSICHT: Record<string, string> = { ziele: "Ziele erreichen", baseline: "Zurück auf die eigene Baseline", alarm: "Raus aus dem Alarmmodus", halten: "Den Stand halten" };
export const absichtText = (a: string) => ABSICHT[a] ?? "";

type Roh = Record<string, unknown>;
const istObjekt = (x: unknown): x is Roh => typeof x === "object" && x !== null && !Array.isArray(x);
const liste = (x: unknown) => (Array.isArray(x) ? x.filter(istObjekt).slice(0, 50) : []);
const text = (x: unknown, max = 200) => (typeof x === "string" ? x.trim().slice(0, max) : "");
const zahl = (x: unknown, max: number) => (typeof x === "number" && Number.isFinite(x) ? Math.max(0, Math.min(max, Math.round(x))) : 0);
const bereich = (x: unknown) => AREAS.find(a => a.key === (typeof x === "string" ? x.toLowerCase() : ""))?.key;

export const FEHLER = {
  datei: "Diese Datei kann ich nicht lesen. Nimm in SOV unter Coach „Stand an Coach geben“ und lade die Datei SOV-Einstieg.json hoch.",
  version: "Diese Datei stammt aus einer anderen SOV-Version. Aktualisiere SOV und erstelle sie neu.",
  freigabe: "In SOV ist die Freigabe für Coaches aus. Schalte sie dort ein und erstelle die Datei neu.",
  leer: "In SOV ist kein Lebensbereich freigegeben. Wähle dort aus, was dein Coach sehen darf, und erstelle die Datei neu.",
} as const;

/** Liest die Datei. Was in SOV nicht freigegeben ist, fällt weg, auch wenn es in der Datei steht. */
export function liesSov(roh: string): { stand: SovStand } | { fehler: string } {
  if (roh.length > SOV_MAX_ZEICHEN) return { fehler: FEHLER.datei };
  let d: unknown;
  try { d = JSON.parse(roh); } catch { return { fehler: FEHLER.datei }; }
  if (!istObjekt(d) || typeof d.format !== "string" || !d.format.startsWith("sov.einstieg.")) return { fehler: FEHLER.datei };
  if (d.format !== SOV_FORMAT) return { fehler: FEHLER.version };
  if (d.coach_freigabe !== true) return { fehler: FEHLER.freigabe };
  const frei = new Set((Array.isArray(d.geteilte_areas) ? d.geteilte_areas : []).map(bereich).filter(x => x !== undefined));
  if (!frei.size) return { fehler: FEHLER.leer };
  const bereiche: Partial<Record<AreaKey, SovBereich>> = {};
  for (const k of frei) bereiche[k] = { probleme: [], ziele: [], wege: [], laeuft_gut: false, gesundheit: null };
  const in_ = (x: Roh) => { const k = bereich(x.area); return k ? bereiche[k] : undefined; };
  for (const p of liste(d.probleme)) if (text(p.titel)) in_(p)?.probleme.push({ titel: text(p.titel), schritt: text(p.wochenschritt) });
  for (const z of liste(d.ziele)) if (text(z.titel)) in_(z)?.ziele.push({ titel: text(z.titel), warum: text(z.warum, 400), horizont: text(z.horizont, 20), minuten: zahl(z.minuten_pro_woche, 3000), entscheidung: text(z.entscheidung, 20) });
  for (const w of liste(d.zielwege)) if (text(w.titel)) in_(w)?.wege.push({ titel: text(w.titel), wochen: zahl(w.wochen, 520), erledigt: zahl(w.erledigt, 100_000), tests: liste(w.tests).length });
  for (const a of Array.isArray(d.laeuft_gut) ? d.laeuft_gut : []) { const k = bereich(a); if (k && bereiche[k]) bereiche[k].laeuft_gut = true; }
  const g = d.gesundheitsfragen;
  if (bereiche.body && istObjekt(g)) bereiche.body.gesundheit = THEMEN.filter(t => g[t.key] === true).map(t => t.key);
  const am = text(d.exportiert_am, 40);
  return { stand: { exportiert_am: Number.isNaN(Date.parse(am)) ? "" : new Date(am).toISOString(), absicht: absichtText(text(d.absicht, 20)) ? text(d.absicht, 20) : "",
    belastung: typeof d.belastung === "number" ? zahl(d.belastung, 10) : null, bereiche } };
}

/** Speichert den Stand. Ein neuer ersetzt den alten, geteilt wird nur, was der Klient jetzt auswählt. */
export function uebernimmSov(alle: SovImport[], clientId: string, stand: SovStand, auswahl: string[], allgemein: boolean, zeit: string): SovImport[] {
  const geteilt = AREAS.map(a => a.key).filter(k => stand.bereiche[k] && auswahl.includes(k));
  return [...alle.filter(x => x.client_id !== clientId), { ...stand, client_id: clientId, importiert_am: zeit, geteilt, allgemein }];
}

/** Was der Coach bekommt: nur geteilte Bereiche. Ist nichts geteilt, bekommt er gar nichts, auch nicht das Datum. */
export function sovFuerCoach(x: SovImport): SovImport | null {
  if (!x.geteilt.length && !x.allgemein) return null;
  return { ...x, bereiche: Object.fromEntries(Object.entries(x.bereiche).filter(([k]) => x.geteilt.includes(k as AreaKey))),
    absicht: x.allgemein ? x.absicht : "", belastung: x.allgemein ? x.belastung : null };
}

export const bereichLeer = (b: SovBereich) => !b.probleme.length && !b.ziele.length && !b.wege.length && !b.laeuft_gut && !b.gesundheit?.length;
