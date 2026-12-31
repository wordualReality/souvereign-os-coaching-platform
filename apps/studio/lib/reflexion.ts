import type { Message, StepReflection } from "./store";

// Reflexion je Schritt (ARC-C25, ARC-C54) und Nachricht mit Schrittbezug (ARC-C62).
// Reine Regeln ohne Datenzugriff. Die Coach-Seiten lesen Reflexionen nur über geteilteReflexionen.

export type Sichtbarkeit = "privat" | "coach";

/** Alles außer dem ausdrücklichen Teilen bleibt privat. */
export function leseSichtbarkeit(roh: unknown): Sichtbarkeit {
  return roh === "coach" ? "coach" : "privat";
}

const neuesteZuerst = (a: StepReflection, b: StepReflection) => b.created_at.localeCompare(a.created_at);

/** Für den Klienten selbst: alle eigenen Einträge, auch zu Schritten, die es in seiner Version nicht mehr gibt. */
export function eigeneReflexionen(alle: StepReflection[], clientId: string): StepReflection[] {
  return alle.filter(r => r.client_id === clientId).sort(neuesteZuerst);
}

/** Einzige Sicht des Coaches. Dass es private Einträge gibt, erfährt er nicht. */
export function geteilteReflexionen(alle: StepReflection[], clientId: string): StepReflection[] {
  return eigeneReflexionen(alle, clientId).filter(r => r.visibility === "coach");
}

export function zuSchritt<T extends StepReflection>(liste: T[], programId: string, stepId: string): T[] {
  return liste.filter(r => r.program_id === programId && r.step_id === stepId);
}

export function nachrichtenZuSchritt(messages: Message[], clientId: string, programId: string, stepId: string): Message[] {
  return messages.filter(m => m.client_id === clientId && m.step?.program_id === programId && m.step.step_id === stepId);
}
