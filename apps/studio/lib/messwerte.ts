import type { Assignment } from "./store";

// Messwerte je Ziel oder Weg (Doc 103, P14). Reine Regeln ohne Datenzugriff.
// Der Klient trägt ein und gibt jede Messgröße einzeln frei. Ein Bestwert wird nie gespeichert, sondern aus den Werten berechnet.
// Deshalb stellt jede Korrektur ihn von selbst richtig. Verglichen wird nur mit den eigenen Werten.

export const RICHTUNGEN = [
  { v: "mehr", l: "Mehr ist besser" },
  { v: "weniger", l: "Weniger ist besser" },
  { v: "keine", l: "Nur festhalten, ohne Wertung" },
] as const;
export type Richtung = (typeof RICHTUNGEN)[number]["v"];

export type Bezug = { art: "ziel" | "journey"; id: string } | null;
export type Messgroesse = { id: string; client_id: string; name: string; einheit: string; richtung: Richtung; bezug: Bezug; /** Nur dann sieht der Coach Name und Werte. */ geteilt: boolean; created_at: string };
/** am ist der Tag der Messung (JJJJ-MM-TT), eingetragen_am die Reihenfolge an einem Tag. */
export type Messwert = { id: string; client_id: string; groesse_id: string; wert: number; am: string; eingetragen_am: string };

/** Wie lange jemand die Luft anhält, soll nie ein Wettbewerb werden. */
export const istAtemHalten = (name: string) => /(luft|atem).{0,12}(an)?h[aä]lt|haltezeit|bolt/i.test(name);
export const richtungFuer = (name: string, roh: string): Richtung => (istAtemHalten(name) ? "keine" : RICHTUNGEN.find(r => r.v === roh)?.v ?? "keine");
export const ATEM_HINWEIS = "Halte die Luft nur an, solange es angenehm ist. Länger ist hier kein Ziel.";

/** „72,5“ und „72.5“. Alles andere ist kein Wert. */
export function leseWert(roh: string): number | null {
  const t = roh.trim().replace(",", ".");
  const n = /^-?\d{1,7}(\.\d{1,3})?$/.test(t) ? Number(t) : NaN;
  return Number.isFinite(n) ? n : null;
}
export const zeigeWert = (n: number, einheit: string) => n.toLocaleString("de-DE", { maximumFractionDigits: 3 }) + (einheit ? " " + einheit : "");
export const zeigeTag = (tag: string) => tag.slice(8, 10) + "." + tag.slice(5, 7) + "." + tag.slice(0, 4);
/** Nicht in der Zukunft und ein echtes Datum. */
export const leseTag = (roh: string, heute: string) => (/^\d{4}-\d{2}-\d{2}$/.test(roh) && roh <= heute && new Date(roh + "T00:00:00Z").toISOString().slice(0, 10) === roh ? roh : null);

export const werteVon = (werte: Messwert[], g: Pick<Messgroesse, "id">) =>
  werte.filter(w => w.groesse_id === g.id).sort((a, b) => a.am.localeCompare(b.am) || a.eingetragen_am.localeCompare(b.eingetragen_am));

export type Bestwert = { wert: number; am: string; vorher: { wert: number; am: string } };

/** Jedes Mal, wenn ein Wert den bisher besten übertraf, älteste zuerst. Der erste Wert ist noch kein Bestwert, es gibt nichts zu vergleichen. */
export function bestwerte(g: Pick<Messgroesse, "id" | "richtung">, werte: Messwert[]): Bestwert[] {
  if (g.richtung === "keine") return [];
  const alle = werteVon(werte, g), liste: Bestwert[] = [];
  let bisher = alle[0];
  for (const w of alle.slice(1)) {
    if (!(g.richtung === "mehr" ? w.wert > bisher.wert : w.wert < bisher.wert)) continue;
    liste.push({ wert: w.wert, am: w.am, vorher: { wert: bisher.wert, am: bisher.am } });
    bisher = w;
  }
  return liste;
}
export const bestwert = (g: Pick<Messgroesse, "id" | "richtung">, werte: Messwert[]) => bestwerte(g, werte).at(-1) ?? null;

/** Nur was es beim Klienten wirklich gibt. */
export function leseBezug(roh: string, ziele: { id: string }[], zuweisungen: Pick<Assignment, "program_id">[]): Bezug {
  const [art, id] = [roh.slice(0, roh.indexOf(":")), roh.slice(roh.indexOf(":") + 1)];
  if (art === "ziel" && ziele.some(z => z.id === id)) return { art, id };
  if (art === "journey" && zuweisungen.some(z => z.program_id === id)) return { art, id };
  return null;
}
