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
  /** null, wenn die Journey keine sichtbare Gliederung hat. */
  phaseTitle: string | null;
};

export type PhasenStand = "geschafft" | "jetzt" | "spaeter";
export type PhaseFortschritt = { phase: Phase; steps: Step[]; count: number; stand: PhasenStand };

export type ErledigterSchritt = {
  stepId: string;
  title: string;
  completed_at: string;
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

/** Erster offener Schritt über alle zugewiesenen Programme, in Zuweisungs- und Schrittfolge. */
export function naechsteAktion(zugewiesen: Zugewiesen[], completions: StepCompletion[], clientId: string): NaechsteAktion | null {
  for (const { program } of zugewiesen) {
    const done = erledigtIds(completions, clientId, program.id);
    const step = program.steps.find(st => !done.has(st.id));
    if (step) {
      return {
        programId: program.id,
        programTitle: program.title,
        stepId: step.id,
        title: step.title,
        minutes: step.minutes,
        body: step.body,
        cadence: step.cadence,
        phaseTitle: hatGliederung(program) ? program.phases.find(p => p.id === step.phase_id)?.title ?? null : null,
      };
    }
  }
  return null;
}

export function hatSchritte(zugewiesen: Zugewiesen[]): boolean {
  return zugewiesen.some(x => x.program.steps.length > 0);
}

export function erledigteSchritte(program: Program, completions: StepCompletion[], clientId: string): ErledigterSchritt[] {
  const byId = new Map(program.steps.map(s => [s.id, s]));
  return completions
    .filter(c => c.client_id === clientId && c.program_id === program.id && byId.has(c.step_id))
    .map(c => ({
      stepId: c.step_id,
      title: byId.get(c.step_id)!.title,
      completed_at: c.completed_at,
      rating: c.rating ?? null,
    }))
    .sort((a, b) => b.completed_at.localeCompare(a.completed_at));
}

export function programmFortschritt(program: Program, completions: StepCompletion[], clientId: string): ProgrammFortschritt {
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
    meilensteine: meilensteineFuer(percent),
    erledigt: erledigteSchritte(program, completions, clientId),
    phasen: hatGliederung(program) ? phasenFuer(program, done) : [],
  };
}

export function fortschrittFuerKlient(zugewiesen: Zugewiesen[], completions: StepCompletion[], clientId: string): ProgrammFortschritt[] {
  return zugewiesen.map(({ program }) => programmFortschritt(program, completions, clientId));
}
