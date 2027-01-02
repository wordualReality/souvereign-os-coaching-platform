// Am Vortag vorbereiten und einen Wenn-dann-Satz bereithalten (Doc 108, P29 Punkt 1). Reine Regeln ohne Datenzugriff.
//
// Lesarten ohne Vorgabe:
// - Nur tägliche Schritte haben einen festen Tag. Alle anderen erscheinen am Vorabend, solange sie in dieser Woche noch offen sind.
// - Was vorbereitet ist, bleibt es, bis der Schritt an einem späteren Tag gemacht wurde. Die gepackte Tasche wird nicht jeden Abend abgefragt.
// - Was der Klient anpasst oder abhakt, sieht nur er.
import { tagVon, type Zeit } from "./rhythmus.ts";
import type { Program, Step, StepCompletion } from "./store";

export const VORLAUF = [{ v: "vorabend", l: "Am Vorabend" }, { v: "gleicher_tag", l: "Am selben Tag" }, { v: "tage_vorher", l: "Mehrere Tage vorher" }] as const;
export type Vorlauf = (typeof VORLAUF)[number]["v"];
/** Gleich aufgebaut wie vorbereitung in der KDB (protokolle.v1_1), nur mit freiwilliger Dauer. */
export type Vorbereitung = { schritte: string[]; dauer_min: number | null; vorlauf: Vorlauf; tage: number | null };
export type WennDann = { wenn: string; dann: string };
/** Fassung des Klienten. null heißt: wie vom Coach. Leere schritte heißen: ohne Vorbereitung. */
export type SchrittAnpassung = { client_id: string; program_id: string; step_id: string; vorbereitung: string[] | null; wenn_dann: WennDann | null; am: string };
export type Vorbereitet = { id: string; client_id: string; program_id: string; step_id: string; am: string };
export const MAX_ZEILEN = 3, MAX_PUNKTE = 3;

export const leseZeilen = (roh: string) => roh.split("\n").map(z => z.trim().slice(0, 160)).filter(Boolean).slice(0, MAX_ZEILEN);
export function leseVorbereitung(roh: { zeilen: string; vorlauf: string; minuten: string }, vorher?: Vorbereitung | null): Vorbereitung | null {
  const schritte = leseZeilen(roh.zeilen), min = Math.round(Number(roh.minuten)), vorlauf = VORLAUF.find(x => x.v === roh.vorlauf)?.v ?? "vorabend";
  return schritte.length ? { schritte, dauer_min: min > 0 ? min : null, vorlauf, tage: vorlauf === "tage_vorher" ? vorher?.tage ?? null : null } : null;
}
/** Ein halber Satz ist keiner. „Wenn“ und „dann“ stehen schon davor und werden nicht doppelt gespeichert. */
export function leseWennDann(wenn: string, dann: string): WennDann | null {
  const w = wenn.trim().replace(/^wenn\s+/i, "").replace(/[,.]+$/, "").slice(0, 160), d = dann.trim().replace(/^dann\s+/i, "").replace(/\.+$/, "").slice(0, 160);
  return w && d ? { wenn: w, dann: d } : null;
}
export const satz = (x: WennDann) => "Wenn " + x.wenn + ", dann " + x.dann + ".";
export const wannText = (v: Pick<Vorbereitung, "vorlauf" | "tage">) => (v.vorlauf === "gleicher_tag" ? "am selben Tag" : v.vorlauf === "vorabend" ? "am Vorabend" : v.tage ? (v.tage === 1 ? "einen Tag vorher" : v.tage + " Tage vorher") : "mehrere Tage vorher");

/** Was für diesen Klienten gilt: seine Fassung, sonst die des Coaches. */
export function fuerSchritt(st: Pick<Step, "vorbereitung" | "wenn_dann">, eigen: SchrittAnpassung | undefined): { vorbereitung: Vorbereitung | null; wennDann: WennDann | null } {
  const vom = st.vorbereitung ?? null, z = eigen?.vorbereitung;
  return { vorbereitung: z ? (z.length ? { ...(vom ?? { dauer_min: null, vorlauf: "vorabend", tage: null }), schritte: z } : null) : vom, wennDann: eigen?.wenn_dann ?? st.wenn_dann ?? null };
}
export const anpassungFuer = (alle: SchrittAnpassung[], clientId: string, programId: string, stepId: string) => alle.find(x => x.client_id === clientId && x.program_id === programId && x.step_id === stepId);

export function istVorbereitet(v: Pick<Vorbereitung, "vorlauf">, haken: Vorbereitet[], abschluesse: StepCompletion[], zeit: Zeit): boolean {
  const am = haken.map(h => tagVon(h.am, zeit.zone)).sort().at(-1);
  if (!am) return false;
  return v.vorlauf === "gleicher_tag" ? am === tagVon(zeit.jetzt, zeit.zone) : !abschluesse.some(c => tagVon(c.completed_at, zeit.zone) > am);
}

export type Punkt = { programId: string; stepId: string; titel: string; v: Vorbereitung };
/** Was vor den genannten Schritten noch zu tun ist, in Schrittfolge. */
export function offenePunkte(dran: { program: Program; faellig: Step[] }[], wann: "vorher" | "gleicher_tag", x: { clientId: string; anpassungen: SchrittAnpassung[]; vorbereitet: Vorbereitet[]; completions: StepCompletion[]; zeit: Zeit }): Punkt[] {
  return dran.flatMap(({ program, faellig }) => faellig.flatMap(st => {
    const v = fuerSchritt(st, anpassungFuer(x.anpassungen, x.clientId, program.id, st.id)).vorbereitung, passt = (y: { client_id: string; program_id: string; step_id: string }) => y.client_id === x.clientId && y.program_id === program.id && y.step_id === st.id;
    return v && (v.vorlauf === "gleicher_tag") === (wann === "gleicher_tag") && !istVorbereitet(v, x.vorbereitet.filter(passt), x.completions.filter(passt), x.zeit) ? [{ programId: program.id, stepId: st.id, titel: st.title, v }] : [];
  }));
}
const ende = (z: string) => (/[.!?]$/.test(z) ? z : z + ".");
export const punktText = (p: Punkt) => p.v.schritte.map(ende).join(" ") + " Für „" + p.titel + "“" + (p.v.vorlauf === "tage_vorher" ? ", am besten " + wannText(p.v) : "") + (p.v.dauer_min ? ", " + p.v.dauer_min + " Min" : "");
