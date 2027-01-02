import { AKUT_ATEM, ersetzeAltenAtemschritt } from "./akut.ts";
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID, randomBytes } from "node:crypto";
import * as K from "./katalog";
import type { MusterAntwort } from "./muster";
import type { WocheErledigt } from "./auffaellig";
import type { SchrittAnpassung, Vorbereitet, Vorbereitung, WennDann } from "./vorbereitung";
import type { Essen, KdbAnfrage, KdbLuecke } from "./anfrage";
import type { CoachFrage, FensterAntwort, FensterWahl } from "./fenster";
import type { Reiz, ReizWahl } from "./reize";
import type { Entscheidung } from "./reizbild";
import type { Lernangebot, Lernwahl } from "./lernen";
import { gueltigeZone, type Zeit } from "./rhythmus";
import { ersterStand } from "./wochen";
import type { NichtGeteilt } from "./teilen";
import type { ZurueckgezogenesMaterial } from "./material";
import type { Betreuung } from "./sicht";
import type { Einstufung, StandEinwand, StandAntwort, Stufe } from "./stand";
import type { Messgroesse, Messwert } from "./messwerte";
import type { FreieZeit } from "./draussen";
import type { SovImport } from "./sovimport";
import type { KdbBezug } from "./gegenanzeige";
import { leeresPersonProfile, type Fachrichtung, type PersonProfile } from "./profile";

// Namen folgen dem Arcava-Schema (database/migrations/001): client_profiles,
// journeys/journey_steps, assignments, step_completions, messages.
// Ab ARC-C13 zusätzlich journey_drafts, journey_phases und journey_versions.

/** Wie oft der Klient einen Schritt macht. */
export const KADENZEN = [
  { v: "einmalig", l: "einmalig" },
  { v: "taeglich", l: "täglich" },
  { v: "mehrmals_woche", l: "mehrmals pro Woche" },
  { v: "woechentlich", l: "einmal pro Woche" },
] as const;
export type Kadenz = (typeof KADENZEN)[number]["v"];
export const kadenzText = (k: Kadenz, proWoche?: number | null) => (k === "mehrmals_woche" && proWoche ? "an " + proWoche + " Tagen pro Woche" : null) ?? KADENZEN.find(x => x.v === k)?.l ?? "einmalig";

export type Step = {
  id: string;
  title: string;
  body: string;
  video_url: string | null;
  minutes: number | null;
  phase_id: string;
  cadence: Kadenz;
  /** Nur bei „mehrmals pro Woche“: an wie vielen Tagen. Setzt der Coach, sonst gilt MEHRMALS_TAGE. */
  pro_woche?: number | null;
  /** Was der Klient am Ende tun oder festhalten soll (ARC-C25). */
  aufgabe?: string;
  /** Lebensbereich, für den Verlauf je Bereich (ARC-C26). */
  area?: K.AreaKey | "";
  /** Wo der Schritt stattfindet. Nur damit tauscht die App bei nassem Wetter (Doc 103, P14). */
  ort?: "draussen" | "drinnen" | "";
  /** Was vorher zu tun ist, und was der Klient tut, wenn etwas dazwischenkommt (Doc 108, P29). */
  vorbereitung?: Vorbereitung | null;
  wenn_dann?: WennDann | null;
  /** Steht nur an Schritten, die aus der KDB eingefügt wurden. Kopie vom Zeitpunkt des Einfügens. */
  kdb?: KdbBezug;
};

export type Phase = { id: string; title: string; goal: string };

/** Inhalt einer Journey. steps ist flach und nach Phasen sortiert, damit Klientenseite und Dashboard ohne Phasen auskommen. */
export type JourneyInhalt = {
  title: string; description: string; phases: Phase[]; steps: Step[];
  /** Optionales Zeitbudget des Coaches in Minuten pro Woche. Fehlt in Ablagen vor dem 30.12.2026. */
  budget_min_woche?: number | null;
};

/** Journey in ihrer neuesten veröffentlichten Version. Entwürfe stehen nie hier, deshalb ist alles in programs zuweisbar. */
export type Program = JourneyInhalt & { id: string; created_at: string; version: number; /** Ordnet die Journey ein (ARC-NEU-06) und gilt für alle Versionen. Ohne Angabe „noch nicht eingeordnet“. */ stufe?: Stufe | null };

/** Veröffentlichte Version. Wird angelegt und danach nie geändert. */
export type JourneyVersion = JourneyInhalt & { journey_id: string; version: number; published_at: string };

/** Höchstens ein Entwurf je Journey. IDs von Phasen und Schritten bleiben beim Bearbeiten gleich, daran hängt der Fortschritt. */
export type JourneyDraft = JourneyInhalt & {
  journey_id: string;
  base_version: number | null;
  /** Nur vor der ersten Veröffentlichung, danach steht sie an der Journey. */
  stufe?: Stufe | null;
  cloned_from: { journey_id: string; version: number; title: string } | null;
  created_at: string;
  updated_at: string;
};

export type Client = {
  id: string;
  name: string;
  email: string;
  goal: string;
  access_token: string;
  created_at: string;
  /** Aufnahme (ARC-NEU-23). Die Schritte ergeben sich aus diesen Angaben, deshalb geht es nach jeder Pause dort weiter. */
  einladung_am?: string; erster_login_am?: string;
  vereinbarung?: { stand: "liegt_vor" | "nicht_noetig"; am: string; notiz: string };
};

export type Assignment = {
  id: string;
  client_id: string;
  program_id: string;
  /** Version, mit der dieser Klient arbeitet. Ändert sich nur, wenn der Coach umstellt. */
  version: number;
  assigned_at: string;
  /** Welche Version ab wann galt, älteste zuerst (Doc 106, P22). Ergänzt normalisiereJourneys bei älteren Ablagen, ohne etwas zu schätzen. */
  wechsel?: { version: number; am: string }[];
};

/** Ein Abschluss. Wiederkehrende Schritte haben je Zeitraum (Tag oder Woche) einen eigenen, frühere bleiben stehen. */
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
  /** Schrittbezug (ARC-C62). Der Titel steht mit drin, damit er auch nach einer neuen Version stimmt. */
  step?: { program_id: string; step_id: string; title: string } | null;
  /** Beim Senden standen Notfallworte darin (Doc 109, P32 Punkt 4). Der Coach sieht sofort einen Krisenhinweis. */
  krise?: boolean;
};

/** Seite „Zum Mitbringen“ für das Gespräch. entwurf sieht nur der Klient, ab geteilt auch der Coach. */
export type SessionPrep = {
  id: string;
  client_id: string;
  status: "entwurf" | "geteilt" | "abgeschlossen";
  stolz: string; haengt: string; /** „Was kam dir zuletzt dazwischen?“ Fehlt auf Seiten vor dem 02.01.2027. */ dazwischen?: string; versucht: string; klaeren: string; nicht_sprechen: string;
  programm: "" | "leicht" | "passend" | "zu_viel" | "weiss_nicht";
  vereinbart: string; naechster_schritt: string;
  /** Datum JJJJ-MM-TT oder leer. */
  naechstes_am: string;
  created_at: string; updated_at: string; shared_at: string | null;
  /** Zeitpunkt, zu dem zuletzt neue Notfallworte gespeichert wurden. */
  krise?: string | null;
};

/** Reflexion des Klienten zu einem Schritt (ARC-C25). privat ist Standard, der Coach sieht nur „coach“ (ARC-C54). */
export type StepReflection = {
  id: string;
  client_id: string;
  program_id: string;
  step_id: string;
  step_title: string;
  body: string;
  visibility: "privat" | "coach";
  created_at: string;
  updated_at: string;
  krise?: boolean;
};

export type Store = {
  clients: Client[];
  programs: Program[];
  journey_versions: JourneyVersion[];
  journey_drafts: JourneyDraft[];
  assignments: Assignment[];
  step_completions: StepCompletion[];
  /** Schritte, deren Fortschritt der Klient nicht mit dem Coach teilt. Fehlt in Ablagen vor dem 01.01.2027. */
  steps_nicht_geteilt: NichtGeteilt[];
  /** Links, die der Coach zurückgezogen hat. Fehlt in Ablagen vor dem 01.01.2027. */
  material_zurueckgezogen: ZurueckgezogenesMaterial[];
  step_reflections: StepReflection[];
  session_preps: SessionPrep[];
  messages: Message[];
  onboarding_sessions: OnboardingSession[];
  acute_protocols: AcuteProtocol[];
  acute_uses: AcuteUse[];
  assessments: Assessment[];
  coach_notes: CoachNote[];
  /** Profil des ersten Kontos. Weitere Coaches stehen nach Konto in coach_profile_weitere. */
  coach_profile: CoachProfil | null;
  coach_profile_weitere: Record<string, CoachProfil>;
  /** Haupt-Coach und Vertretung (ARC-C56). Ohne Eintrag betreut das erste Konto. */
  betreuung: Betreuung[];
  /** Journey nach Konto. Ohne Eintrag gehört sie dem ersten Konto. */
  journey_besitzer: Record<string, string>;
  kdb_anfragen: KdbAnfrage[];
  essen: Essen[];
  kdb_luecken: KdbLuecke[];
  /** Stand je Lebensbereich, gesetzt vom Coach (Doc 107). Fehlt in Ablagen vor dem 02.01.2027. */
  einstufungen: Einstufung[];
  stand_einwaende: StandEinwand[];
  /** Messgrößen und Werte trägt der Klient ein (Doc 103). Fehlen in Ablagen vor dem 02.01.2027. */
  messgroessen: Messgroesse[];
  /** Angebotene Methoden je Klient und seine Wahl (Doc 104, P17). Fehlt in Ablagen vor dem 02.01.2027. */
  lernwahlen: Lernwahl[];
  /** Kurze Fenster morgens und abends (Doc 109, P32). Fehlen in Ablagen vor dem 02.01.2027. */
  fenster_wahl: FensterWahl[];
  fenster_antworten: FensterAntwort[];
  fenster_fragen: CoachFrage[];
  messwerte: Messwert[];
  /** Reize und Gewohnheiten (Doc 105, P20). Privat, bis der Klient sie freigibt. Fehlen in Ablagen vor dem 03.01.2027. */
  reize: Reiz[];
  reiz_wahl: ReizWahl[];
  /** Was der Coach mit Vorschlägen zur Betreuung gemacht hat. Der Klient sieht das nie. */
  betreuung_entscheidungen: Entscheidung[];
  /** Eigene Fassung und Haken zur Vorbereitung sieht nur der Klient, ein Muster erst nach seiner Freigabe (Doc 108, P29). Fehlen in Ablagen vor dem 02.01.2027. */
  schritt_anpassungen: SchrittAnpassung[];
  vorbereitet: Vorbereitet[];
  muster: MusterAntwort[];
  /** Was der Coach in „Diese Woche“ oder bei einem Krisenhinweis abgehakt hat. Der Klient sieht das nie. Fehlt in Ablagen vor dem 03.01.2027. */
  woche_erledigt: WocheErledigt[];
  /** Höchstens eine Angabe je Klient, nur für ihn selbst. */
  freie_zeit: FreieZeit[];
  /** Stand aus der SOV-App, höchstens einer je Klient. */
  sov_importe: SovImport[];
};

/** P1 Coach-Profil (Doc 75A v1.2): Fachrichtung grenzt KDB-Familien, Module und Vertiefungsfragen ein. */
export type CoachProfil = {
  name: string; praxis: string; fachrichtungen: Fachrichtung[]; zielgruppen: string[]; zielgruppe_text: string;
  methoden: string; tabellen_version: string; updated_at: string;
  /** Abgewählte Fragen aus der Fragenbank und eigene Fragen (ARC-NEU-21). Entfernte eigene bleiben mit weg stehen, damit alte Antworten ihren Text behalten. */
  fragen_aus?: string[];
  /** Welche Methoden der Coach anbietet und welche er selbst ergänzt. */
  lernen?: Lernangebot;
  eigene_fragen?: { id: string; frage: string; weg?: boolean }[];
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
  /** Zeitpunkt, zu dem der Klient die ganze Freigabe zurückgezogen hat. */
  freigabe_widerrufen?: string | null;
  /** Was schon von selbst läuft, je gefragtem Bereich (Doc 107). */
  stand?: Partial<Record<K.AreaKey, StandAntwort>>;
  e0: { rolle: string; einwilligung: boolean; gesundheitsdaten: boolean; teilen_standard: boolean; /** Einwilligung nach dem Einstieg widerrufen (ARC-NEU-37). */ widerrufen_am?: string | null };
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
  // Einstieg nach Doc 75A v1.1
  ausgangslage: K.Ausgangslage | "";
  belastung: number | null;
  alarm_angeboten: boolean;
  feld: { energie: number; angenehm: number } | null;
  koerper_signal: string[];
  koerper_karte: string[];
  wetter_erlaubt: boolean | null;
  prakriti: Record<string, "vata" | "pitta" | "kapha">;
  vikriti: Record<string, number>;
  zweig_ziel: { text: string; area: K.AreaKey | ""; einheit: string; wochen: number | null; start: string; ziel: string; tage: number | null };
  zweig_baseline: { besser: string[]; wann: string; getragen: string[]; notiz: string };
  zweig_alarm: { probleme: string[]; top: string[]; erleichterung: Record<string, string> };
  zweig_halten: { gut: string[]; non_negotiables: string; fruehwarn: string[] };
  muster: Record<string, string>;
  vollversion: boolean;
  schritt_key: string;
  person_profile: PersonProfile;
  profil_vorschlag_gezeigt: boolean;
  fach: Record<string, string>;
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
    ...einstiegLeer(),
  };
}

export function einstiegLeer() {
  return {
    ausgangslage: "" as const, belastung: null, alarm_angeboten: false, feld: null, koerper_signal: [], koerper_karte: [],
    wetter_erlaubt: null, prakriti: {}, vikriti: {},
    zweig_ziel: { text: "", area: "" as const, einheit: "", wochen: null, start: "", ziel: "", tage: null },
    zweig_baseline: { besser: [], wann: "", getragen: [], notiz: "" },
    zweig_alarm: { probleme: [], top: [], erleichterung: {} },
    zweig_halten: { gut: [], non_negotiables: "", fruehwarn: [] },
    muster: {}, vollversion: false, schritt_key: "e0",
    person_profile: leeresPersonProfile(), profil_vorschlag_gezeigt: false,
    fach: {},
  };
}

/** Ältere Datensätze bekommen die neuen Felder, ohne dass etwas verloren geht. */
export function normalisiere(a: Assessment): Assessment {
  const leer = einstiegLeer();
  for (const [k, v] of Object.entries(leer)) if ((a as Record<string, unknown>)[k] === undefined) (a as Record<string, unknown>)[k] = v;
  return a;
}

export { schritteFuer } from "./einstieg";

/** Schrittfolge der Vollversion (Doc 75 v2.0), Stand Bauschritt 1. Gilt weiter als Teil von schritteFuer. */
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
      AKUT_ATEM,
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
const empty: Store = { clients: [], programs: [], journey_versions: [], journey_drafts: [], assignments: [], step_completions: [], steps_nicht_geteilt: [], material_zurueckgezogen: [], step_reflections: [], session_preps: [], messages: [], onboarding_sessions: [], acute_protocols: DEFAULT_PROTOCOLS, acute_uses: [], assessments: [], coach_notes: [], coach_profile: null, coach_profile_weitere: {}, betreuung: [], journey_besitzer: {}, kdb_anfragen: [], essen: [], kdb_luecken: [], sov_importe: [], einstufungen: [], stand_einwaende: [], messgroessen: [], messwerte: [], freie_zeit: [], lernwahlen: [], fenster_wahl: [], fenster_antworten: [], fenster_fragen: [], reize: [], reiz_wahl: [], betreuung_entscheidungen: [], schritt_anpassungen: [], vorbereitet: [], muster: [], woche_erledigt: [] };

/** Datenablagen ohne Phasen und Versionen: Jedes Programm wird Version 1 mit einer Phase, alle IDs bleiben. Mehrfach anwendbar. */
export function normalisiereJourneys(st: Store): Store {
  for (const p of st.programs) {
    if (!p.phases?.length) p.phases = [{ id: p.id + "-phase-1", title: "Phase 1", goal: "" }];
    for (const x of p.steps) { x.phase_id ??= p.phases[0].id; x.cadence ??= "einmalig"; }
    p.version ??= 1;
    if (!st.journey_versions.some(v => v.journey_id === p.id)) {
      st.journey_versions.push({ journey_id: p.id, version: p.version, published_at: p.created_at, ...inhaltKopie(p) });
    }
  }
  for (const a of st.assignments) {
    a.version ??= 1;
    if (!a.wechsel?.length) a.wechsel = [ersterStand(a, st.journey_versions, now())];
  }
  return st;
}

/** Tiefe Kopie nur des Inhalts, damit Entwurf und Version nie dieselben Objekte teilen. */
export function inhaltKopie(x: JourneyInhalt): JourneyInhalt {
  return structuredClone({ title: x.title, description: x.description, phases: x.phases, steps: x.steps, budget_min_woche: x.budget_min_woche ?? null });
}

/** Schritte in Phasenfolge, innerhalb der Phase in bisheriger Reihenfolge. */
export function schritteSortiert(x: JourneyInhalt): Step[] {
  return x.phases.flatMap(ph => x.steps.filter(st => st.phase_id === ph.id));
}

let queue: Promise<unknown> = Promise.resolve();

export async function read(): Promise<Store> {
  try {
    const raw = await fs.readFile(file, "utf8");
    const st = { ...structuredClone(empty), ...(JSON.parse(raw) as Partial<Store>) };
    st.assessments.forEach(normalisiere);
    normalisiereJourneys(st);
    ersetzeAltenAtemschritt(st.acute_protocols);
    // Vorversion hieß coach_profile, wird übernommen statt verworfen
    const alt = st as Store & { coach_profile?: CoachProfil | null };
    if (!st.coach_profile && alt.coach_profile) st.coach_profile = alt.coach_profile;
    return st;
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

/** Jetzt in der Zeitzone des Klienten. Danach richtet sich, wann ein neuer Tag beginnt. */
export function zeitFuer(store: Store, clientId: string): Zeit {
  return { jetzt: new Date(), zone: gueltigeZone(store.assessments.find(a => a.client_id === clientId)?.e1?.zeitzone) };
}

/** Fortschritt in der Journey: Ein Schritt zählt, sobald er einmal gemacht ist. Ob er heute wieder dran ist, sagt rhythmusFuer. */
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

/** Eine Journey genau in der angegebenen Version. */
export function programInVersion(store: Store, programId: string, version: number): Program | undefined {
  const kopf = store.programs.find(p => p.id === programId);
  const v = store.journey_versions.find(x => x.journey_id === programId && x.version === version);
  return kopf && v ? { id: kopf.id, created_at: kopf.created_at, version: v.version, title: v.title, description: v.description, phases: v.phases, steps: v.steps, stufe: kopf.stufe } : kopf;
}

/** Zugewiesene Journeys in der Version des Klienten, nicht in der neuesten. */
export function assignedPrograms(store: Store, clientId: string) {
  return store.assignments
    .filter(a => a.client_id === clientId)
    .map(a => ({ assignment: a, program: programInVersion(store, a.program_id, a.version) }))
    .filter((x): x is { assignment: Assignment; program: Program } => Boolean(x.program));
}
