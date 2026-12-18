import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID, randomBytes } from "node:crypto";

// Namen folgen dem Arcava-Schema (database/migrations/001): client_profiles,
// journeys/journey_steps, assignments, step_completions, messages.

export type Step = {
  id: string;
  title: string;
  body: string;
  video_url: string | null;
  minutes: number | null;
};

export type Program = {
  id: string;
  title: string;
  description: string;
  steps: Step[];
  created_at: string;
};

export type Client = {
  id: string;
  name: string;
  email: string;
  goal: string;
  access_token: string;
  created_at: string;
};

export type Assignment = {
  id: string;
  client_id: string;
  program_id: string;
  assigned_at: string;
};

export type StepCompletion = {
  client_id: string;
  program_id: string;
  step_id: string;
  completed_at: string;
  note: string;
  rating?: Rating | null;
  active_minutes?: number | null;
};

export type Rating = "leicht" | "passend" | "zu_viel";

export const AREAS = [
  { key: "finance", label: "Finanzen" },
  { key: "admin", label: "Alltag und Pflichten" },
  { key: "body", label: "Körper und Gesundheit" },
  { key: "mind", label: "Kopf und Gefühle" },
  { key: "relationships", label: "Beziehungen" },
  { key: "rhythm", label: "Tagesrhythmus und Schlaf" },
  { key: "spirit", label: "Sinn und Spiritualität" },
  { key: "home", label: "Zuhause" },
  { key: "work", label: "Arbeit" },
] as const;

export type AreaKey = (typeof AREAS)[number]["key"];

export type AreaAnswer = { key: AreaKey; satisfaction: number; load: number; note: string };

/** Entspricht project_b.onboarding_sessions. */
export type OnboardingSession = {
  client_id: string;
  completed_at: string;
  wish: string;
  areas: AreaAnswer[];
  focus_areas: AreaKey[];
  daily_minutes: number;
  best_time: string;
  support_style: string;
};

/** Phase je Bereich: S = stabilisieren (Alarm), W = wachsen. */
export function areaPhase(a: AreaAnswer): "S" | "W" {
  return a.satisfaction <= 3 || a.load >= 4 ? "S" : "W";
}

export type Message = {
  id: string;
  client_id: string;
  author: "coach" | "client";
  body: string;
  sent_at: string;
};

export type Store = {
  clients: Client[];
  programs: Program[];
  assignments: Assignment[];
  step_completions: StepCompletion[];
  messages: Message[];
  onboarding_sessions: OnboardingSession[];
};

const file = process.env.ARCAVA_STUDIO_DATA ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "store.json");
const empty: Store = { clients: [], programs: [], assignments: [], step_completions: [], messages: [], onboarding_sessions: [] };

let queue: Promise<unknown> = Promise.resolve();

export async function read(): Promise<Store> {
  try {
    const raw = await fs.readFile(file, "utf8");
    return { ...empty, ...(JSON.parse(raw) as Partial<Store>) };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return structuredClone(empty);
    throw error;
  }
}

/** Serialisierte Schreibzugriffe, atomar per temp-Datei + rename. */
export function write<T>(change: (store: Store) => T): Promise<T> {
  const run = queue.then(async () => {
    const store = await read();
    const result = change(store);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = file + "." + process.pid + ".tmp";
    await fs.writeFile(tmp, JSON.stringify(store, null, 2));
    await fs.rename(tmp, file);
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

export const newId = () => randomUUID();
export const newToken = () => randomBytes(12).toString("base64url");
export const now = () => new Date().toISOString();

export function progressFor(store: Store, clientId: string, program: Program) {
  const done = new Set(
    store.step_completions
      .filter(c => c.client_id === clientId && c.program_id === program.id)
      .map(c => c.step_id),
  );
  const total = program.steps.length;
  const count = program.steps.filter(s => done.has(s.id)).length;
  return { done, count, total, percent: total ? Math.round((count / total) * 100) : 0 };
}

export function assignedPrograms(store: Store, clientId: string) {
  return store.assignments
    .filter(a => a.client_id === clientId)
    .map(a => ({ assignment: a, program: store.programs.find(p => p.id === a.program_id) }))
    .filter((x): x is { assignment: Assignment; program: Program } => Boolean(x.program));
}
