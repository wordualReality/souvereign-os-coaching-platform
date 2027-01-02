import type { MusterAntwort } from "./muster";
import type { Program, Step, StepCompletion, StepReflection } from "./store";

// Fortschritt je Schritt teilen und widerrufen (ARC-NEU-02, ARC-C54). Reine Regeln ohne Datenzugriff.
// Standard ist geteilt. Gespeichert wird nur der Widerruf. Coach-Seiten lesen die Ablage immer durch coachSicht.

/** Widerruf des Klienten für einen Schritt. Er gilt für alles Bisherige und für alles, was danach dazukommt. */
export type NichtGeteilt = { client_id: string; program_id: string; step_id: string; seit: string };

type Ablage = { step_completions: StepCompletion[]; step_reflections: StepReflection[]; steps_nicht_geteilt: NichtGeteilt[] };

export const istGeteilt = (liste: NichtGeteilt[], clientId: string, programId: string, stepId: string) =>
  !liste.some(x => x.client_id === clientId && x.program_id === programId && x.step_id === stepId);

/** Die Ablage, wie der Coach sie sehen darf: ohne Abschlüsse und Bewertungen aus nicht geteilten Schritten. */
export function coachSicht<T extends Pick<Ablage, "step_completions" | "steps_nicht_geteilt"> & { muster?: MusterAntwort[] }>(s: T): T {
  // Ein Muster nennt zwei Vorhaben. Teilt der Klient eines davon nicht mehr, ist auch das Muster weg.
  const frei = (clientId: string, k: string) => { const [art, p, st] = k.split(":"); return art !== "s" || istGeteilt(s.steps_nicht_geteilt, clientId, p, st); };
  return { ...s, ...(s.muster ? { muster: s.muster.filter(m => frei(m.client_id, m.x) && frei(m.client_id, m.y)) } : {}), step_completions: s.step_completions.filter(c => istGeteilt(s.steps_nicht_geteilt, c.client_id, c.program_id, c.step_id)) };
}

/** Nur geteilte Schritte zählen beim Coach. Sonst sähe ein nicht geteilter Schritt dort wie ein offener aus. */
export function nurGeteilte(liste: NichtGeteilt[], clientId: string, program: Program): Program {
  return { ...program, steps: program.steps.filter(st => istGeteilt(liste, clientId, program.id, st.id)) };
}

/**
 * Setzt den gewünschten Zustand. Zweimal dasselbe schicken ändert nichts.
 * Beim Widerruf werden auch die geteilten Reflexionen zu diesem Schritt privat. Teilt der Klient den Fortschritt später wieder,
 * bleiben sie privat, bis er sie einzeln teilt. Nachrichten bleiben, sie gingen ausdrücklich an den Coach.
 */
export function setzeTeilen(s: Ablage, clientId: string, programId: string, stepId: string, teilen: boolean, zeit: string) {
  const da = istGeteilt(s.steps_nicht_geteilt, clientId, programId, stepId);
  if (teilen === da) return;
  if (teilen) {
    s.steps_nicht_geteilt = s.steps_nicht_geteilt.filter(x => istGeteilt([x], clientId, programId, stepId));
    return;
  }
  s.steps_nicht_geteilt.push({ client_id: clientId, program_id: programId, step_id: stepId, seit: zeit });
  for (const r of s.step_reflections) {
    if (r.client_id === clientId && r.program_id === programId && r.step_id === stepId && r.visibility === "coach") Object.assign(r, { visibility: "privat", updated_at: zeit });
  }
}

export type TeilenZeile = { programId: string; programTitle: string; stepId: string; title: string; geteilt: boolean; gemacht: boolean; frueher: boolean };

/** Alle Schritte, von denen der Coach etwas sieht oder sehen könnte: die der aktuellen Version und frühere, zu denen es Abschlüsse gibt. */
export function teilenZeilen(s: Ablage, clientId: string, programme: Program[], frueherTitel: (programId: string, stepId: string) => { programTitle: string; title: string }): TeilenZeile[] {
  const meine = s.step_completions.filter(c => c.client_id === clientId);
  const gemacht = (programId: string, stepId: string) => meine.some(c => c.program_id === programId && c.step_id === stepId);
  const zeile = (programId: string, programTitle: string, st: Pick<Step, "id" | "title">, frueher: boolean): TeilenZeile =>
    ({ programId, programTitle, stepId: st.id, title: st.title, geteilt: istGeteilt(s.steps_nicht_geteilt, clientId, programId, st.id), gemacht: gemacht(programId, st.id), frueher });
  const jetzt = programme.flatMap(p => p.steps.map(st => zeile(p.id, p.title, st, false)));
  const bekannt = new Set(jetzt.map(z => z.programId + "/" + z.stepId));
  for (const c of meine) {
    if (bekannt.has(c.program_id + "/" + c.step_id)) continue;
    bekannt.add(c.program_id + "/" + c.step_id);
    const { programTitle, title } = frueherTitel(c.program_id, c.step_id);
    jetzt.push(zeile(c.program_id, programTitle, { id: c.step_id, title }, true));
  }
  return jetzt;
}
