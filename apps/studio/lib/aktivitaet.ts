import type { AcuteUse, Assessment, Assignment, JourneyVersion, Message, Program, SessionPrep, StepCompletion, StepReflection } from "./store";
import { areaName, STUFEN_NAMEN, verlaufFuer, type Einstufung } from "./stand.ts";
import { uebergebeneSeiten } from "./gespraech.ts";
import { geteilteReflexionen } from "./reflexion.ts";

// Reiter Aktivität beim Coach (ARC-C10, ARC-C11): was ein Klient wann getan hat, neueste zuerst.

export const AKTIVITAET_ARTEN = [
  { v: "schritt", l: "Schritte" },
  { v: "reflexion", l: "Reflexionen" },
  { v: "nachricht", l: "Nachrichten" },
  { v: "akut", l: "Akut" },
  { v: "rahmen", l: "Rahmen und Gespräche" },
] as const;
export type AktivitaetArt = (typeof AKTIVITAET_ARTEN)[number]["v"];

/** ton „achtung“ markiert, was der Coach zuerst lesen sollte. */
export type Eintrag = { art: AktivitaetArt; zeit: string; titel: string; text: string; ton: "normal" | "achtung" };

export type AktivitaetDaten = {
  programs: Program[]; journey_versions: JourneyVersion[]; assignments: Assignment[]; step_completions: StepCompletion[];
  messages: Message[]; acute_uses: AcuteUse[]; acute_protocols: { id: string; title: string }[];
  assessments: Assessment[]; step_reflections: StepReflection[]; session_preps: SessionPrep[]; einstufungen?: Einstufung[];
};

const BEWERTUNG: Record<string, string> = { leicht: "leicht", passend: "passend", zu_viel: "zu viel" };

export function leseArt(roh: string | string[] | undefined): AktivitaetArt | null {
  const wert = Array.isArray(roh) ? roh[0] : roh;
  return AKTIVITAET_ARTEN.find(a => a.v === wert)?.v ?? null;
}

/** Titel aus der neuesten Version, in der es den Schritt gibt. So bleibt die Zeitleiste lesbar, wenn er später entfernt wurde. */
export function schrittTitel(daten: Pick<AktivitaetDaten, "programs" | "journey_versions">, programId: string, stepId: string): string {
  const versionen = daten.journey_versions.filter(v => v.journey_id === programId).sort((a, b) => b.version - a.version);
  for (const x of [...daten.programs.filter(p => p.id === programId), ...versionen]) {
    const st = x.steps.find(s => s.id === stepId);
    if (st) return st.title;
  }
  return "Schritt nicht mehr vorhanden";
}

export function aktivitaetFuer(daten: AktivitaetDaten, clientId: string, art: AktivitaetArt | null = null): Eintrag[] {
  const e: Eintrag[] = [];
  const meine = <T extends { client_id: string }>(liste: T[]) => liste.filter(x => x.client_id === clientId);
  for (const c of meine(daten.step_completions)) {
    e.push({ art: "schritt", zeit: c.completed_at, titel: "Erledigt: " + schrittTitel(daten, c.program_id, c.step_id),
      text: c.rating ? "Bewertet als " + BEWERTUNG[c.rating] : "", ton: c.rating === "zu_viel" ? "achtung" : "normal" });
  }
  for (const r of geteilteReflexionen(daten.step_reflections, clientId)) {
    e.push({ art: "reflexion", zeit: r.created_at, titel: "Reflexion zu: " + r.step_title, text: r.body, ton: "normal" });
  }
  for (const m of meine(daten.messages)) {
    e.push({ art: "nachricht", zeit: m.sent_at, titel: (m.author === "client" ? "Nachricht vom Klienten" : "Nachricht von dir") + (m.step ? " zu: " + m.step.title : ""), text: m.body, ton: "normal" });
  }
  for (const p of uebergebeneSeiten(daten.session_preps, clientId)) {
    e.push({ art: "rahmen", zeit: p.shared_at!, titel: "Seite für das Gespräch übergeben", text: p.klaeren ? "Möchte klären: " + p.klaeren : "", ton: "normal" });
  }
  for (const u of meine(daten.acute_uses)) {
    const titel = daten.acute_protocols.find(p => p.id === u.protocol_id)?.title ?? "Protokoll";
    e.push({ art: "akut", zeit: u.started_at, titel: "Akut: " + titel,
      text: "Stärke " + u.before + (u.after === null ? ", nicht beendet" : " vorher, " + u.after + " nachher") + (u.note ? "\n" + u.note : ""), ton: "achtung" });
  }
  for (const z of meine(daten.assignments)) {
    const p = daten.programs.find(x => x.id === z.program_id);
    e.push({ art: "rahmen", zeit: z.assigned_at, titel: "Journey zugewiesen: " + (p?.title ?? "nicht mehr vorhanden"), text: "", ton: "normal" });
  }
  for (const x of verlaufFuer({ einstufungen: daten.einstufungen ?? [] }, clientId)) {
    e.push({ art: "rahmen", zeit: x.am, titel: "Stand " + areaName(x.area) + ": " + STUFEN_NAMEN[x.stufe], text: "Gesetzt von " + x.von + (x.grund ? "\n" + x.grund : ""), ton: "normal" });
  }
  for (const a of meine(daten.assessments)) {
    if (a.completed_at) e.push({ art: "rahmen", zeit: a.completed_at, titel: "Assessment abgeschickt", text: "", ton: "normal" });
    if (a.freigegeben_at) e.push({ art: "rahmen", zeit: a.freigegeben_at, titel: "Assessment von dir freigegeben", text: "", ton: "normal" });
  }
  return e.filter(x => !art || x.art === art).sort((a, b) => b.zeit.localeCompare(a.zeit));
}

/** Gruppiert nach Kalendertag in Berlin, Reihenfolge bleibt. */
export function nachTagen(eintraege: Eintrag[], zone = "Europe/Berlin"): { tag: string; eintraege: Eintrag[] }[] {
  const tage: { tag: string; eintraege: Eintrag[] }[] = [];
  for (const x of eintraege) {
    const tag = new Date(x.zeit).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: zone });
    const letzter = tage.at(-1);
    if (letzter?.tag === tag) letzter.eintraege.push(x); else tage.push({ tag, eintraege: [x] });
  }
  return tage;
}
