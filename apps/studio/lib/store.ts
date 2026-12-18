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
  acute_protocols: AcuteProtocol[];
  acute_uses: AcuteUse[];
};

/** Akut-Protokoll, optional mit Verweis auf ein KDB-Protokoll (kdb_ref). */
export type AcuteProtocol = {
  id: string;
  title: string;
  when: string;
  steps: string[];
  video_url: string | null;
  kdb_ref: string | null;
};

export type AcuteUse = {
  id: string;
  client_id: string;
  protocol_id: string;
  started_at: string;
  before: number;
  after: number | null;
  note: string;
  seen_by_coach: boolean;
};

export const DEFAULT_PROTOCOLS: AcuteProtocol[] = [
  { id: "akut-atem", title: "Wenn alles zu viel wird", when: "Druck, Unruhe, Gedankenkreisen",
    steps: ["Stell beide Füße auf den Boden und spür den Kontakt.",
      "Atme 4 Sekunden ein, halte 4, atme 6 Sekunden aus. Fünfmal.",
      "Nenne leise 5 Dinge, die du siehst, 4 die du hörst, 3 die du spürst.",
      "Schreib einen Satz: Was ist jetzt der nächste kleine Schritt?"],
    video_url: null, kdb_ref: null },
  { id: "akut-abend", title: "Ich komme abends nicht runter", when: "Spät noch wach, Bildschirm, Grübeln",
    steps: ["Leg das Handy außer Reichweite.", "Dimm das Licht und trink ein Glas Wasser.",
      "Schreib drei Dinge auf, die heute erledigt sind, und eins für morgen.",
      "Lies 10 Minuten etwas auf Papier."],
    video_url: null, kdb_ref: null },
];

const file = process.env.ARCAVA_STUDIO_DATA ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "store.json");
const empty: Store = { clients: [], programs: [], assignments: [], step_completions: [], messages: [], onboarding_sessions: [], acute_protocols: DEFAULT_PROTOCOLS, acute_uses: [] };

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
