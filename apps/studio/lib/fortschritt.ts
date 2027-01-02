import { istWiederkehrend, rhythmusFuer, type Zeit } from "./rhythmus.ts";
import type { Kadenz, Phase, Program, Rating, Step, StepCompletion } from "./store";

export const MEILENSTEINE = [25, 50, 75, 100] as const;

export type Zugewiesen = { program: Program };

export type NaechsteAktion = {
  programId: string;
  programTitle: string;
  stepId: string;
  title: string;
  minutes: number | null;
  body: string;
  cadence: Kadenz;
  pro_woche?: number | null;
  /** null, wenn die Journey keine sichtbare Gliederung hat. */
  phaseTitle: string | null;
};

export type PhasenStand = "geschafft" | "jetzt" | "spaeter";
export type PhaseFortschritt = { phase: Phase; steps: Step[]; count: number; stand: PhasenStand };

export type ErledigterSchritt = {
  stepId: string;
  title: string;
  completed_at: string;
  /** Verschiedene Tage, an denen der Schritt gemacht wurde. */
  tage: number;
  rating: Rating | null;
};

export type Meilenstein = { percent: number; erreicht: boolean };

export type ProgrammFortschritt = {
  programId: string;
  title: string;
  count: number;
  total: number;
  percent: number;
  ohneSchritte: boolean;
  wiederkehrend: boolean;
  meilensteine: Meilenstein[];
  erledigt: ErledigterSchritt[];
  /** Leer, wenn die Journey keine sichtbare Gliederung hat. */
  phasen: PhaseFortschritt[];
};

const erledigtIds = (completions: StepCompletion[], clientId: string, programId: string) =>
  new Set(completions.filter(c => c.client_id === clientId && c.program_id === programId).map(c => c.step_id));

/** Anteil erledigter Schritte, 0 wenn das Programm keine Schritte hat. */
export function anteilErledigt(count: number, total: number): number {
  return total ? Math.round((count / total) * 100) : 0;
}

export function meilensteineFuer(percent: number): Meilenstein[] {
  return MEILENSTEINE.map(p => ({ percent: p, erreicht: percent >= p }));
}

/** Alte Programme haben genau eine automatische Phase ohne Aussage. Die sieht der Klient nicht. */
export function hatGliederung(program: Program): boolean {
  return program.phases.length > 1 || program.phases.some(p => p.goal !== "" || p.title !== "Phase 1");
}

/** Phasen mit Schritten und Stand. „jetzt“ ist die erste Phase mit offenem Schritt, passend zur nächsten Aktion. */
export function phasenFuer(program: Program, done: Set<string>): PhaseFortschritt[] {
  let jetztVergeben = false;
  return program.phases.map(phase => {
    const steps = program.steps.filter(st => st.phase_id === phase.id);
    const count = steps.filter(st => done.has(st.id)).length;
    const offen = count < steps.length;
    const stand: PhasenStand = !offen ? "geschafft" : jetztVergeben ? "spaeter" : "jetzt";
    if (offen) jetztVergeben = true;
    return { phase, steps, count, stand };
  }).filter(p => p.steps.length > 0);
}

export const abschluesseFuer = (completions: StepCompletion[], clientId: string, programId: string, stepId: string) =>
  completions.filter(c => c.client_id === clientId && c.program_id === programId && c.step_id === stepId);

/**
 * Erster fälliger Schritt einer Journey in Schrittfolge. Wiederkehrende Schritte aus erreichten Phasen kommen jeden Tag oder
 * jede Woche zurück. Spätere Phasen beginnen erst, wenn in den früheren jeder Schritt einmal gemacht ist.
 */
export const faelligerSchritt = (program: Program, completions: StepCompletion[], clientId: string, zeit: Zeit): Step | undefined => faelligeSchritte(program, completions, clientId, zeit)[0];

/** Alle Schritte einer Journey, die jetzt dran sind, in Schrittfolge. */
export function faelligeSchritte(program: Program, completions: StepCompletion[], clientId: string, zeit: Zeit): Step[] {
  const spaeter = new Set(phasenFuer(program, erledigtIds(completions, clientId, program.id)).filter(p => p.stand === "spaeter").map(p => p.phase.id));
  return program.steps.filter(st => !spaeter.has(st.phase_id)
    && rhythmusFuer(st.cadence, abschluesseFuer(completions, clientId, program.id, st.id), zeit, st.pro_woche).faellig);
}

export const alsAktion = (program: Program, step: Step): NaechsteAktion => ({
  programId: program.id,
  programTitle: program.title,
  stepId: step.id,
  title: step.title,
  minutes: step.minutes,
  body: step.body,
  cadence: step.cadence,
  pro_woche: step.pro_woche,
  phaseTitle: hatGliederung(program) ? program.phases.find(p => p.id === step.phase_id)?.title ?? null : null,
});

/** Erster fälliger Schritt über alle zugewiesenen Programme, in Zuweisungsfolge. */
export function naechsteAktion(zugewiesen: Zugewiesen[], completions: StepCompletion[], clientId: string, zeit: Zeit): NaechsteAktion | null {
  for (const { program } of zugewiesen) {
    const step = faelligerSchritt(program, completions, clientId, zeit);
    if (step) return alsAktion(program, step);
  }
  return null;
}

export function hatSchritte(zugewiesen: Zugewiesen[]): boolean {
  return zugewiesen.some(x => x.program.steps.length > 0);
}

export function hatWiederkehrende(zugewiesen: Zugewiesen[]): boolean {
  return zugewiesen.some(x => x.program.steps.some(st => istWiederkehrend(st.cadence)));
}

/** Eine Zeile je Schritt mit dem letzten Abschluss, der zuletzt gemachte zuerst. */
export function erledigteSchritte(program: Program, completions: StepCompletion[], clientId: string, zeit: Zeit): ErledigterSchritt[] {
  return program.steps
    .flatMap(st => {
      const { letzter, tage } = rhythmusFuer(st.cadence, abschluesseFuer(completions, clientId, program.id, st.id), zeit);
      return letzter ? [{ stepId: st.id, title: st.title, completed_at: letzter.completed_at, tage, rating: letzter.rating ?? null }] : [];
    })
    .sort((a, b) => b.completed_at.localeCompare(a.completed_at));
}

export function programmFortschritt(program: Program, completions: StepCompletion[], clientId: string, zeit: Zeit): ProgrammFortschritt {
  const done = erledigtIds(completions, clientId, program.id);
  const total = program.steps.length;
  const count = program.steps.filter(s => done.has(s.id)).length;
  const percent = anteilErledigt(count, total);
  return {
    programId: program.id,
    title: program.title,
    count,
    total,
    percent,
    ohneSchritte: total === 0,
    wiederkehrend: hatWiederkehrende([{ program }]),
    meilensteine: meilensteineFuer(percent),
    erledigt: erledigteSchritte(program, completions, clientId, zeit),
    phasen: hatGliederung(program) ? phasenFuer(program, done) : [],
  };
}

export function fortschrittFuerKlient(zugewiesen: Zugewiesen[], completions: StepCompletion[], clientId: string, zeit: Zeit): ProgrammFortschritt[] {
  return zugewiesen.map(({ program }) => programmFortschritt(program, completions, clientId, zeit));
}
