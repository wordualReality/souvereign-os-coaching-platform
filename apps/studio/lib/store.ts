import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID, randomBytes } from "node:crypto";
import * as K from "./katalog";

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
  assessments: Assessment[];
  coach_notes: CoachNote[];
};

/** Assessment nach Methode 05 und Doc 75 v2.0 (ARC-C01 bis C06, C54, C65). */
export type AreaAntwort = {
  g1: string; g2: string; g3: string; g4: string; g5: string;
  selbstphase: "" | "alarm" | "stabil" | "wachstum";
  last: number | null;
  impulse: Record<string, string>;
  teilen: boolean;
  beantwortet: boolean;
};
export type CoachArea = { phase: "" | "S" | "O" | "W"; begruendung: string; vision_3j: string };
export type Ziel = {
  id: string; area: K.AreaKey; ziel: string; warum: string; horizont: "akut" | "quartal" | "vision";
  domain: string; module: string; voraussetzung: string; unterstuetzung: string; konflikt: string;
  zeit_pro_woche_min: number; entscheidung: "aktiv" | "spaeter" | "verworfen";
  status_tag: "USER_REPORTED" | "VERIFIED" | "UNKNOWN"; created_at: string;
};
export type Assessment = {
  client_id: string;
  katalog_version: string;
  status: "in_arbeit" | "abgeschlossen" | "freigegeben";
  schritt: number;
  started_at: string; updated_at: string; completed_at: string | null; freigegeben_at: string | null;
  journey_program_id: string | null;
  e0: { rolle: string; einwilligung: boolean; gesundheitsdaten: boolean; teilen_standard: boolean };
  e1: { wohnort: string; zeitzone: string; kaelte: string; hitze: string };
  e2: {
    zustand: Record<string, number>; zustand_satz: string; ausgangslage: string; ueberleben: string;
    stressoren: string[]; schlaf_bett: string; schlaf_auf: string; schlaf_qualitaet: number | null;
    beschwerden: string; warnzeichen: string; behandlung: string;
  };
  areas: Record<K.AreaKey, AreaAntwort>;
  e4: { wochenzeit_min: number | null; non_negotiables: string; praeferenzen: string; veraenderungstyp: string };
  coach: Record<K.AreaKey, CoachArea>;
  ziele: Ziel[];
};
export type CoachNote = { id: string; client_id: string; body: string; created_at: string };

export function emptyAssessment(clientId: string): Assessment {
  const t = new Date().toISOString();
  const areas = Object.fromEntries(K.AREAS.map(a => [a.key, { g1: "", g2: "", g3: "", g4: "", g5: "", selbstphase: "", last: null, impulse: {}, teilen: true, beantwortet: false }])) as Record<K.AreaKey, AreaAntwort>;
  const coach = Object.fromEntries(K.AREAS.map(a => [a.key, { phase: "", begruendung: "", vision_3j: "" }])) as Record<K.AreaKey, CoachArea>;
  return {
    client_id: clientId, katalog_version: K.KATALOG_VERSION, status: "in_arbeit", schritt: 0,
    started_at: t, updated_at: t, completed_at: null, freigegeben_at: null, journey_program_id: null,
    e0: { rolle: "", einwilligung: false, gesundheitsdaten: false, teilen_standard: true },
    e1: { wohnort: "", zeitzone: "Europe/Berlin", kaelte: "", hitze: "" },
    e2: { zustand: {}, zustand_satz: "", ausgangslage: "", ueberleben: "", stressoren: [], schlaf_bett: "", schlaf_auf: "", schlaf_qualitaet: null, beschwerden: "", warnzeichen: "", behandlung: "" },
    areas, e4: { wochenzeit_min: null, non_negotiables: "", praeferenzen: "", veraenderungstyp: "" },
    coach, ziele: [],
  };
}

/** Schrittfolge des Klienten-Durchlaufs. */
export const SCHRITTE: string[] = ["e0", "e1", "e2a", "e2b", ...K.AREAS.map(a => "area:" + a.key), "e4", "fertig"];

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
const empty: Store = { clients: [], programs: [], assignments: [], step_completions: [], messages: [], onboarding_sessions: [], acute_protocols: DEFAULT_PROTOCOLS, acute_uses: [], assessments: [], coach_notes: [] };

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
