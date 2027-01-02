// Profile nach Doc 75A v1.2 Abschnitt P. Feste, versionierte Zuordnungstabelle [D0321] [D0261].
// P1 Coach-Profil (Arcava) grenzt KDB-Familien, Module und Vertiefungsfragen ein [D0433] [D0419] [D0483].
// P2 Personenprofil wählt Problemkacheln und Vertiefungen [D0118] [D0080] [D0155] [D0607].
import type { AreaKey } from "./katalog";

export const PROFIL_VERSION = "profil-tabelle-2026-12-25.1";

export type Fachrichtung = "heilpraktiker" | "ernaehrung" | "personal_trainer" | "yoga" | "tcm" | "ayurveda" | "atemarbeit" | "psychologie" | "life_coach" | "spirituell" | "sonstiges";

export type FachFrage = { id: string; frage: string; art: "text" | "wahl" | "mehr"; optionen?: string[]; heilkunde?: boolean };
export type FachDef = {
  v: Fachrichtung; l: string; icon: string;
  heilkunde: boolean; // [ERG, rechtlich prüfen] Heilkundebezug nur für zugelassene Coaches
  areas: AreaKey[]; // Schwerpunkt-Areas, die übrigen bleiben sichtbar
  familien: string[]; // KDB-Protokollfamilien, die der Coach vergeben kann
  fragen: FachFrage[]; // Vertiefungsfragen an Klienten
};

export const FACHRICHTUNGEN: FachDef[] = [
  { v: "heilpraktiker", l: "Heilpraktiker", icon: "✚", heilkunde: true, areas: ["body", "rhythm", "mind"], familien: ["Phytotherapie", "Ausleitung und Verdauung", "Schlaf", "Atem"], fragen: [
    { id: "hp_beschwerden", frage: "Welche Beschwerden hast du, seit wann?", art: "text", heilkunde: true },
    { id: "hp_medikamente", frage: "Welche Medikamente oder Nahrungsergänzung nimmst du?", art: "text", heilkunde: true },
    { id: "hp_befunde", frage: "Gibt es ärztliche Befunde oder Diagnosen, die wir kennen sollten?", art: "text", heilkunde: true },
  ] },
  { v: "ernaehrung", l: "Ernährungsberatung", icon: "◒", heilkunde: false, areas: ["body", "home", "rhythm"], familien: ["Ernährung", "Mahlzeitenrhythmus", "Verdauung"], fragen: [
    { id: "er_form", frage: "Wie isst du?", art: "wahl", optionen: ["alles", "vegetarisch", "vegan", "Low Carb", "Fasten", "unregelmäßig"] },
    { id: "er_mahlzeiten", frage: "Wie viele Mahlzeiten am Tag?", art: "wahl", optionen: ["1", "2", "3", "mehr als 3"] },
    { id: "er_unvertraeglich", frage: "Unverträglichkeiten oder Allergien?", art: "text" },
    { id: "er_cravings", frage: "Wann hast du Heißhunger, und worauf?", art: "text" },
  ] },
  { v: "personal_trainer", l: "Personal Trainer", icon: "▲", heilkunde: false, areas: ["body", "rhythm"], familien: ["Kraft", "Ausdauer", "Mobilität", "Regeneration"], fragen: [
    { id: "pt_erfahrung", frage: "Wie viel Trainingserfahrung hast du?", art: "wahl", optionen: ["keine", "unter 1 Jahr", "1 bis 3 Jahre", "mehr als 3 Jahre"] },
    { id: "pt_frequenz", frage: "Wie oft trainierst du gerade pro Woche?", art: "wahl", optionen: ["0", "1", "2 bis 3", "4 oder mehr"] },
    { id: "pt_verletzung", frage: "Verletzungen oder Einschränkungen?", art: "text" },
    { id: "pt_equipment", frage: "Was hast du zur Verfügung?", art: "mehr", optionen: ["Studio", "Klimmzugstange", "Hanteln", "Matte", "draußen", "nichts"] },
  ] },
  { v: "yoga", l: "Yoga", icon: "☯", heilkunde: false, areas: ["body", "mind", "spirit"], familien: ["Asana", "Pranayama", "Meditation", "Entspannung"], fragen: [
    { id: "yo_praxis", frage: "Deine Yoga-Erfahrung", art: "wahl", optionen: ["keine", "gelegentlich", "regelmäßig", "unterrichte selbst"] },
    { id: "yo_stil", frage: "Was suchst du?", art: "mehr", optionen: ["Kraft", "Beweglichkeit", "Ruhe", "Atem", "Spiritualität"] },
    { id: "yo_grenzen", frage: "Was darfst du körperlich nicht?", art: "text" },
  ] },
  { v: "tcm", l: "TCM", icon: "☵", heilkunde: true, areas: ["body", "rhythm", "mind"], familien: ["Akupressur", "Qigong", "Ernährung nach TCM", "Organuhr"], fragen: [
    { id: "tcm_temp", frage: "Ist dir eher warm oder eher kalt?", art: "wahl", optionen: ["eher kalt", "wechselnd", "eher warm"] },
    { id: "tcm_aufwachen", frage: "Wachst du nachts zu einer bestimmten Uhrzeit auf?", art: "wahl", optionen: ["nein", "23 bis 1 Uhr", "1 bis 3 Uhr", "3 bis 5 Uhr"] },
    { id: "tcm_selbstbericht", frage: "Was fällt dir an Zunge, Puls oder Verdauung auf? (Selbstbericht, keine Diagnose)", art: "text", heilkunde: true },
  ] },
  { v: "ayurveda", l: "Ayurveda", icon: "✺", heilkunde: false, areas: ["body", "rhythm", "home"], familien: ["Dinacharya", "Ernährung nach Dosha", "Kräuter", "Abhyanga"], fragen: [
    { id: "ay_routine", frage: "Was machst du morgens als Erstes?", art: "text" },
    { id: "ay_jahreszeit", frage: "In welcher Jahreszeit geht es dir am schlechtesten?", art: "wahl", optionen: ["Frühling", "Sommer", "Herbst", "Winter"] },
  ] },
  { v: "atemarbeit", l: "Atemarbeit", icon: "≈", heilkunde: false, areas: ["mind", "body", "rhythm"], familien: ["Atem beruhigend", "Atem aktivierend", "Kälte"], fragen: [
    { id: "at_erfahrung", frage: "Welche Atemarbeit kennst du?", art: "mehr", optionen: ["keine", "Box-Atmung", "Wim Hof", "Pranayama", "Buteyko"] },
    { id: "at_warnzeichen", frage: "Gab es bei intensiver Atmung oder Kälte schon Warnzeichen (Schwindel, Kribbeln, Ohnmacht)?", art: "text" },
    { id: "at_anhalten", frage: "Wie lange kannst du nach dem Ausatmen die Luft anhalten (Sekunden)? Nur falls du es schon weißt, bitte nicht extra ausprobieren.", art: "text" },
  ] },
  { v: "psychologie", l: "Psychologie oder Psychotherapie", icon: "✦", heilkunde: true, areas: ["mind", "relationships", "rhythm"], familien: ["Regulation", "Gedankenarbeit", "Ressourcen", "Beziehungsmuster"], fragen: [
    { id: "ps_haeufigkeit_schlaf", frage: "An wie vielen der letzten 14 Tage hast du schlecht geschlafen?", art: "wahl", optionen: ["0 bis 2", "3 bis 6", "7 bis 11", "fast jeden"] },
    { id: "ps_haeufigkeit_freude", frage: "An wie vielen der letzten 14 Tage hattest du an nichts Freude?", art: "wahl", optionen: ["0 bis 2", "3 bis 6", "7 bis 11", "fast jeden"] },
    { id: "ps_vorbehandlung", frage: "Warst du schon in Therapie oder bist es gerade?", art: "text", heilkunde: true },
  ] },
  { v: "life_coach", l: "Life Coach", icon: "◎", heilkunde: false, areas: ["work", "relationships", "finance", "admin"], familien: ["Zielarbeit", "Wochenplanung", "Gewohnheiten", "Entscheidungen"], fragen: [
    { id: "lc_entscheidung", frage: "Welche Entscheidung schiebst du gerade vor dir her?", art: "text" },
    { id: "lc_werte", frage: "Was ist dir am wichtigsten?", art: "mehr", optionen: ["Freiheit", "Sicherheit", "Familie", "Erfolg", "Gesundheit", "Sinn"] },
  ] },
  { v: "spirituell", l: "Spirituelle Begleitung", icon: "☼", heilkunde: false, areas: ["spirit", "mind"], familien: ["Meditation", "Kontemplation", "Rituale", "Natur"], fragen: [
    { id: "sp_praxis", frage: "Welche Praxis hast du, und wie fühlst du dich danach?", art: "text" },
    { id: "sp_erfahrung", frage: "Gibt es Erfahrungen, die du noch nicht einordnen konntest?", art: "text" },
  ] },
  { v: "sonstiges", l: "Sonstiges", icon: "…", heilkunde: false, areas: [], familien: ["Akut", "Grundrhythmus"], fragen: [] },
];

/**
 * Zielgruppen im Coach-Profil. Nur die Beispiele aus dem Archiv, Doc 75A v1.2 Abschnitt P1 [D0045] [D0006] [D0565]:
 * "Männer nach Trennung oder Burnout, Regulation, spirituelle Themen, Trauma". Alles Weitere schreibt der Coach selbst
 * in das Feld "Zielgruppe in eigenen Worten". Am 19.12.2026 standen hier fünf erfundene Einträge ohne Beleg
 * (Sportler, Eltern, Jugendliche, Führungskräfte, Handwerk und Schicht), sie sind entfernt.
 */
export const ZIELGRUPPEN = ["Männer nach Trennung", "Männer nach Burnout", "Regulation", "spirituelle Themen", "Trauma"] as const;
/** Auswahlliste plus das, was ein Coach früher schon gespeichert hat, damit beim Speichern nichts verloren geht. */
export function zielgruppenFuer(gespeichert: string[] = []) { return [...new Set<string>([...ZIELGRUPPEN, ...gespeichert])]; }

/** Basis für alle Coaches: Akut-Protokolle und Grundrhythmus sind immer freigeschaltet (Safety vor Fachrichtung) [D0337]. */
export const BASIS_FAMILIEN = ["Akut", "Grundrhythmus"];

export function fachDefs(f: Fachrichtung[]) { return FACHRICHTUNGEN.filter(x => f.includes(x.v)); }
export function darfHeilkunde(f: Fachrichtung[]) { return fachDefs(f).some(x => x.heilkunde); }
export function familienFuer(f: Fachrichtung[]) { return [...new Set([...BASIS_FAMILIEN, ...fachDefs(f).flatMap(x => x.familien)])]; }
/** Vertiefungsfragen für Klienten. Ohne Heilkunde-Zulassung entfallen Fragen mit Heilkundebezug. */
export function fachFragenFuer(f: Fachrichtung[]) {
  const h = darfHeilkunde(f);
  return fachDefs(f).flatMap(x => x.fragen.map(q => ({ ...q, fach: x.l }))).filter(q => !q.heilkunde || h);
}

// P2 Personenprofil nach Vertrag v1 (project-files/produktbau/KATALOG_PROFILE_VERTRAG_v1.md), gemeinsam mit SOV.
export type LifePhase = "school" | "apprenticeship" | "university" | "office_fixed" | "shift_physical" | "self_employed" | "transition" | "parent_care" | "retired";
export type PersonProfile = {
  version: 1; self_description: string | null; suggested_by: "rule" | "llm" | "manual"; confirmed_at: string | null;
  life_phase: LifePhase[]; work_days: string[]; work_model: "fixed" | "shift" | "flexible" | "none" | "";
  age_range: string; day_place: "screen" | "on_feet" | "mixed" | ""; free_windows: string[];
  household: "alone" | "partner" | "children" | "children_part_time" | ""; life_event: "separation" | "burnout" | "new_start" | "none" | null;
};
export const leeresPersonProfile = (): PersonProfile => ({ version: 1, self_description: null, suggested_by: "manual", confirmed_at: null, life_phase: [], work_days: [], work_model: "", age_range: "", day_place: "", free_windows: [], household: "", life_event: null });

/** katalog.json Abschnitt "profile", Version 1. Areas bleiben gleich, das Profil sortiert und filtert nur. */
export const KATALOG_PROFILE = {
  version: 1,
  life_phases: [
    { id: "school", label: "Schule", icon: "✎", keywords: ["schüler", "schule", "klasse", "abitur"], problem_tiles_first: ["pruefungsstress"], default_windows: ["evening"] },
    { id: "apprenticeship", label: "Ausbildung", icon: "⚙", keywords: ["ausbildung", "azubi", "lehre"], problem_tiles_first: ["pruefungsstress"], default_windows: ["evening"] },
    { id: "university", label: "Studium", icon: "⌂", keywords: ["studium", "studier", "uni", "hochschule"], problem_tiles_first: ["pruefungsstress"], default_windows: ["morning", "evening"] },
    { id: "office_fixed", label: "Büro, 9 bis 17 Uhr", icon: "▭", keywords: ["büro", "buero", "office", "9 to 5", "9 bis 5", "angestellt", "entwickler", "berater"], problem_tiles_first: ["sitzen_ruecken", "kein_feierabend"], default_windows: ["morning", "evening"] },
    { id: "shift_physical", label: "Schicht oder körperliche Arbeit", icon: "⚒", keywords: ["schicht", "handwerk", "baustelle", "pflege", "lager", "elektriker", "tischler", "maler"], problem_tiles_first: ["schichtwechsel", "koerper_verschleiss"], default_windows: ["varies"] },
    { id: "self_employed", label: "selbstständig", icon: "◆", keywords: ["selbstständig", "selbststaendig", "freelance", "freiberuf", "eigene firma", "gründer"], problem_tiles_first: ["kein_feierabend", "sitzen_ruecken"], default_windows: ["varies"] },
    { id: "transition", label: "im Übergang oder ohne Arbeit", icon: "↝", keywords: ["arbeitslos", "jobsuche", "ohne job", "weiterbildung", "übergang"], problem_tiles_first: ["tag_ohne_struktur"], default_windows: ["morning", "midday"] },
    { id: "parent_care", label: "Eltern oder Pflege im Vordergrund", icon: "∞", keywords: ["mutter", "vater", "kinder", "elternzeit", "pflege meiner"], problem_tiles_first: ["keine_zeit_fuer_mich"], default_windows: ["evening"] },
    { id: "retired", label: "Rente", icon: "☀", keywords: ["rente", "rentner", "pension"], problem_tiles_first: ["tag_ohne_struktur"], default_windows: ["morning", "midday"] },
  ] as { id: LifePhase; label: string; icon: string; keywords: string[]; problem_tiles_first: string[]; default_windows: string[] }[],
  modifiers: [
    { field: "life_event", value: "burnout", problem_tiles_first: ["erschoepft", "unruhe"], protocol_exclude_tags: ["high_intensity"] },
    { field: "life_event", value: "separation", problem_tiles_first: ["allein", "kind_umgang"], protocol_exclude_tags: [] },
  ],
};
export const LEBENSPHASEN = KATALOG_PROFILE.life_phases;
export const WORK_MODEL = [{ v: "fixed", l: "feste Zeiten" }, { v: "shift", l: "Schicht" }, { v: "flexible", l: "flexibel" }, { v: "none", l: "keine Arbeit" }] as const;
export const AGE_RANGE = [{ v: "u18", l: "unter 18" }, { v: "18_25", l: "18 bis 25" }, { v: "26_35", l: "26 bis 35" }, { v: "36_45", l: "36 bis 45" }, { v: "46_55", l: "46 bis 55" }, { v: "56_65", l: "56 bis 65" }, { v: "66_plus", l: "66 plus" }] as const;
export const DAY_PLACE = [{ v: "screen", l: "am Bildschirm" }, { v: "on_feet", l: "auf den Beinen" }, { v: "mixed", l: "gemischt" }] as const;
export const FREE_WINDOWS = [{ v: "morning", l: "morgens" }, { v: "midday", l: "mittags" }, { v: "evening", l: "abends" }, { v: "varies", l: "wechselt" }] as const;
export const HOUSEHOLD = [{ v: "alone", l: "allein" }, { v: "partner", l: "mit Partner" }, { v: "children", l: "mit Kindern" }, { v: "children_part_time", l: "Kinder zeitweise" }] as const;
export const LIFE_EVENT = [{ v: "none", l: "nichts Besonderes" }, { v: "separation", l: "Trennung" }, { v: "burnout", l: "Burnout" }, { v: "new_start", l: "Neuanfang" }] as const;
export const WORK_DAYS = [{ v: "mon", l: "Mo" }, { v: "tue", l: "Di" }, { v: "wed", l: "Mi" }, { v: "thu", l: "Do" }, { v: "fri", l: "Fr" }, { v: "sat", l: "Sa" }, { v: "sun", l: "So" }] as const;

/** Regel-Vorschlag aus dem Satz über keywords (K1 ohne LLM, [D0358]). Ein LLM würde dieselben Felder vorbefüllen. */
export function profilVorschlag(satz: string): Partial<PersonProfile> {
  const s = " " + satz.toLowerCase() + " ";
  const hat = (...w: string[]) => w.some(x => s.includes(x));
  const life_phase = KATALOG_PROFILE.life_phases.filter(p => p.keywords.some(k => s.includes(k))).map(p => p.id).slice(0, 2);
  const work_model = hat("schicht") ? "shift" : hat("selbstständig", "freelance", "homeoffice") ? "flexible" : hat("9 bis 5", "9 to 5", "büro", "feste zeiten") ? "fixed" : hat("arbeitslos", "ohne job", "rente") ? "none" : undefined;
  const household = hat("kinder", "kind ", "tochter", "sohn") ? "children" : hat("partner", "frau ", "mann ", "freundin", "freund ") ? "partner" : hat("allein") ? "alone" : undefined;
  const day_place = hat("büro", "computer", "bildschirm", "entwickler") ? "screen" : hat("baustelle", "handwerk", "pflege", "lager", "elektriker") ? "on_feet" : undefined;
  const life_event = hat("trennung", "getrennt", "scheidung") ? "separation" : hat("burnout", "ausgebrannt") ? "burnout" : hat("neuanfang", "neu anfangen", "umzug") ? "new_start" : undefined;
  const out: Partial<PersonProfile> = { life_phase: life_phase as LifePhase[] };
  if (work_model) out.work_model = work_model as PersonProfile["work_model"];
  if (household) out.household = household as PersonProfile["household"];
  if (day_place) out.day_place = day_place as PersonProfile["day_place"];
  if (life_event) out.life_event = life_event as PersonProfile["life_event"];
  return out;
}

/** Problemkacheln, die das Profil vorzieht: life_phase und modifiers. */
export function problemeZuerst(pp: PersonProfile): string[] {
  const a = KATALOG_PROFILE.life_phases.filter(p => pp.life_phase.includes(p.id)).flatMap(p => p.problem_tiles_first);
  const m = KATALOG_PROFILE.modifiers.filter(x => x.field === "life_event" && x.value === pp.life_event).flatMap(x => x.problem_tiles_first);
  return [...new Set([...a, ...m])];
}

/** Problemkacheln je Lebensphase, zusätzlich zur allgemeinen Liste (Doc 75A v1.2 P2 Wirkung). */
export const PROFIL_PROBLEME: { id: string; area: AreaKey; l: string; icon: string; fuer: LifePhase[]; erleichterung: string[] }[] = [
  { id: "pruefungsstress", area: "mind", l: "Prüfungsstress", icon: "✎", fuer: ["school", "apprenticeship", "university"], erleichterung: ["Lernplan für eine Woche", "nach 45 Min Pause", "Handy beim Lernen weg"] },
  { id: "sitzen_ruecken", area: "body", l: "sitze zu viel, Rücken", icon: "▭", fuer: ["office_fixed", "self_employed"], erleichterung: ["jede Stunde aufstehen", "10 Min Mobilität am Morgen", "Gehen in der Mittagspause"] },
  { id: "schichtwechsel", area: "rhythm", l: "Schichtwechsel bringt Schlaf durcheinander", icon: "⚒", fuer: ["shift_physical"], erleichterung: ["Schlafzeit je Schicht festlegen", "Abdunkeln nach Nachtschicht", "kein Kaffee 6 Std vor Schlaf"] },
  { id: "koerper_verschleiss", area: "body", l: "Körper ist nach der Arbeit kaputt", icon: "⚒", fuer: ["shift_physical"], erleichterung: ["5 Min Dehnen nach der Arbeit", "warmes Bad oder Dusche", "Pausen bewusst nehmen"] },
  { id: "kein_feierabend", area: "work", l: "kein Feierabend", icon: "◆", fuer: ["self_employed", "office_fixed"], erleichterung: ["feste Endzeit an 3 Tagen", "Laptop abends zu", "Wochenplanung am Montag"] },
  { id: "keine_zeit_fuer_mich", area: "rhythm", l: "keine Zeit für mich", icon: "∞", fuer: ["parent_care"], erleichterung: ["15 Min am Tag nur für mich", "Betreuung für einen Abend", "früher schlafen statt Handy"] },
  { id: "tag_ohne_struktur", area: "rhythm", l: "Tag ohne Struktur", icon: "↝", fuer: ["transition", "retired"], erleichterung: ["feste Aufstehzeit", "ein Termin am Vormittag", "Wochenplan an der Wand"] },
];

/** Fragen, die Klienten dieses Coaches bekommen: Fragenbank ohne Abgewähltes, dazu eigene (ARC-NEU-21). */
export function fragenVon(p: { fachrichtungen: Fachrichtung[]; fragen_aus?: string[]; eigene_fragen?: { id: string; frage: string; weg?: boolean }[] } | null): (FachFrage & { fach: string })[] {
  if (!p) return [];
  return [...fachFragenFuer(p.fachrichtungen).filter(q => !p.fragen_aus?.includes(q.id)), ...(p.eigene_fragen ?? []).filter(q => !q.weg).map(q => ({ id: q.id, frage: q.frage, art: "text" as const, fach: "Eigene" }))];
}
