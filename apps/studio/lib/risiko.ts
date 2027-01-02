// Reine Leseregeln für das Coach-Dashboard (ARC-C09, ARC-C21 einfache Fassung).
// Der aktuelle Zeitpunkt kommt als Parameter, damit die Regeln prüfbar sind.
// Die Zahlen sind eine Lesart von PRODUKTBAU. Der Bauplan nennt keine Schwellen.

/** Tage ohne Aktivität trotz offener Schritte, ab denen ein Hinweis erscheint. */
export const TAGE_OHNE_AKTIVITAET = 7;

/** Ein wöchentlicher Schritt darf Montag und dann erst Sonntag der Folgewoche gemacht werden. Erst danach gilt er als ausgelassen. */
export const WOECHENTLICH_KULANZ_TAGE = 14;

/** Wie viele zuletzt bewertete Schritte für den Hinweis zu „zu viel“ zählen. */
export const LETZTE_BEWERTETE_SCHRITTE = 3;

/** So viele Bewertungen „zu viel“ unter den letzten bewerteten Schritten lösen den Hinweis aus. */
export const ZU_VIEL_SCHWELLE = 2;

/** Fenster in Tagen für gehäufte Akut-Nutzungen. */
export const AKUT_FENSTER_TAGE = 7;

/** So viele Akut-Nutzungen im Fenster lösen den Hinweis aus. */
export const AKUT_ANZAHL_SCHWELLE = 3;

const MS_PRO_TAG = 24 * 60 * 60 * 1000;

export type FilterWert = "alle" | "braucht" | "assessment" | "phase-s";

/** Nur Dringendes (Doc 109, P32 Punkt 4). Alles andere steht in der Wochenübersicht, siehe auffaellig.ts. */
export type GrundArt = "krise" | "akut" | "termin" | "risiko";

export type Grund = {
  art: GrundArt;
  text: string;
  /** Nur bei einem Krisenhinweis: Er bleibt stehen, bis der Coach ihn abhakt. */
  schluessel?: string;
};

export type RisikoKlient = { id: string; created_at: string };

export type RisikoZuweisung = { client_id: string; program_id: string; version?: number; assigned_at: string };

export type RisikoSchritt = { id: string; cadence?: string };

export type RisikoProgramm = { id: string; steps: RisikoSchritt[] };

export type RisikoVersion = { journey_id: string; version: number; steps: RisikoSchritt[] };

export type RisikoAbschluss = {
  client_id: string;
  program_id: string;
  step_id: string;
  completed_at: string;
  rating?: string | null;
};

export type RisikoNachricht = { client_id: string; author: string; sent_at: string; krise?: boolean };

export type RisikoAkut = { client_id: string; started_at: string; seen_by_coach: boolean };

export type RisikoAssessment = {
  client_id: string;
  status: string;
  completed_at?: string | null;
  coach?: Record<string, { phase?: string }>;
  e0?: { widerrufen_am?: string | null };
};

export type RisikoDaten = {
  clients: RisikoKlient[];
  assignments: RisikoZuweisung[];
  programs: RisikoProgramm[];
  journey_versions?: RisikoVersion[];
  step_completions: RisikoAbschluss[];
  /** Nicht geteilte Schritte sind für den Coach weder offen noch erledigt. */
  steps_nicht_geteilt?: { client_id: string; program_id: string; step_id: string }[];
  messages: RisikoNachricht[];
  acute_uses: RisikoAkut[];
  assessments: RisikoAssessment[];
  kdb_anfragen?: { id: string; client_id: string; von: string; status: string }[];
  /** Kommen schon beschnitten an: nur geteilte Reflexionen und übergebene Seiten. */
  step_reflections?: { id: string; client_id: string; krise?: boolean; step_title: string }[];
  session_preps?: { id: string; client_id: string; status: string; updated_at: string; naechstes_am: string; krise?: string | null }[];
  woche_erledigt?: { client_id: string; schluessel: string }[];
};

const FILTER_ERLAUBT = new Set<FilterWert>(["alle", "braucht", "assessment", "phase-s"]);

/** Unbekannter oder fehlender Filter zeigt alle. */
export function leseFilter(roh: string | string[] | undefined): FilterWert {
  const wert = Array.isArray(roh) ? roh[0] : roh;
  if (wert && FILTER_ERLAUBT.has(wert as FilterWert)) return wert as FilterWert;
  return "alle";
}

export function ganzeTageSeit(jetzt: Date, iso: string): number {
  const start = new Date(iso).getTime();
  if (!Number.isFinite(start)) return 0;
  return Math.max(0, Math.floor((jetzt.getTime() - start) / MS_PRO_TAG));
}

function zeit(iso: string): number {
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : 0;
}

function aktivitaeten(daten: RisikoDaten, clientId: string): string[] {
  const zeiten: string[] = [];
  for (const c of daten.step_completions) if (c.client_id === clientId) zeiten.push(c.completed_at);
  for (const m of daten.messages) if (m.client_id === clientId && m.author === "client") zeiten.push(m.sent_at);
  for (const u of daten.acute_uses) if (u.client_id === clientId) zeiten.push(u.started_at);
  return zeiten;
}

/** Letzte Aktivität, sonst das früheste Zuweisungsdatum. Ohne Zuweisung kein Ersatzdatum. */
export function letzteAktivitaetIso(daten: RisikoDaten, clientId: string): string | null {
  const acts = aktivitaeten(daten, clientId);
  if (acts.length) return acts.reduce((a, b) => (zeit(a) >= zeit(b) ? a : b));
  const zuweisungen = daten.assignments.filter(a => a.client_id === clientId).map(a => a.assigned_at);
  if (zuweisungen.length) return zuweisungen.reduce((a, b) => (zeit(a) <= zeit(b) ? a : b));
  return null;
}

/** Offen ist, was noch nie gemacht wurde, und jeder Schritt, der in seinem Rhythmus wieder dran wäre. */
export function hatOffeneSchritte(daten: RisikoDaten, clientId: string, jetzt: Date): boolean {
  for (const z of daten.assignments.filter(a => a.client_id === clientId)) {
    // Es zählt die Version, mit der der Klient arbeitet, nicht die neueste.
    const programm = daten.journey_versions?.find(v => v.journey_id === z.program_id && v.version === z.version)
      ?? daten.programs.find(p => p.id === z.program_id);
    if (!programm) continue;
    const zuletzt = new Map<string, string>();
    for (const c of daten.step_completions) {
      if (c.client_id !== clientId || c.program_id !== z.program_id) continue;
      const bisher = zuletzt.get(c.step_id);
      if (!bisher || zeit(c.completed_at) > zeit(bisher)) zuletzt.set(c.step_id, c.completed_at);
    }
    if (programm.steps.some(s => {
      if (daten.steps_nicht_geteilt?.some(x => x.client_id === clientId && x.program_id === z.program_id && x.step_id === s.id)) return false;
      const letzter = zuletzt.get(s.id);
      if (!letzter) return true;
      const tage = ganzeTageSeit(jetzt, letzter);
      return s.cadence === "woechentlich" ? tage >= WOECHENTLICH_KULANZ_TAGE : s.cadence === "taeglich" || s.cadence === "mehrmals_woche" ? tage >= 1 : false;
    })) return true;
  }
  return false;
}

export function letzteBewerteteSchritte(daten: RisikoDaten, clientId: string): RisikoAbschluss[] {
  return daten.step_completions
    .filter(c => c.client_id === clientId && (c.rating === "leicht" || c.rating === "passend" || c.rating === "zu_viel"))
    .sort((a, b) => zeit(a.completed_at) - zeit(b.completed_at))
    .slice(-LETZTE_BEWERTETE_SCHRITTE);
}

export function akutImFenster(daten: RisikoDaten, clientId: string, jetzt: Date): RisikoAkut[] {
  const von = jetzt.getTime() - AKUT_FENSTER_TAGE * MS_PRO_TAG;
  return daten.acute_uses.filter(u => u.client_id === clientId && zeit(u.started_at) >= von);
}

/** null, solange unter den zuletzt bewerteten Schritten zu wenige zu viel waren. stand ist die jüngste Bewertung. */
export function bewertetZuViel(daten: RisikoDaten, clientId: string): { n: number; von: number; stand: string } | null {
  const bewertet = letzteBewerteteSchritte(daten, clientId), n = bewertet.filter(c => c.rating === "zu_viel").length;
  return n >= ZU_VIEL_SCHWELLE ? { n, von: bewertet.length, stand: bewertet.at(-1)!.completed_at } : null;
}

/** Texte an den Coach mit Notfallworten, die er noch nicht abgehakt hat. Beim Speichern erkannt, siehe krise in store.ts. */
function krisen(daten: RisikoDaten, clientId: string): Grund[] {
  const meine = <T extends { client_id: string }>(l: T[] | undefined) => (l ?? []).filter(x => x.client_id === clientId);
  return [
    ...meine(daten.messages).filter(m => m.krise && m.author === "client").map(m => ({ wo: "in einer Nachricht", schluessel: "krise:nachricht:" + m.sent_at })),
    ...meine(daten.step_reflections).filter(r => r.krise).map(r => ({ wo: "in einer geteilten Reflexion zu „" + r.step_title + "“", schluessel: "krise:reflexion:" + r.id })),
    ...meine(daten.session_preps).filter(p => p.krise).map(p => ({ wo: "auf der Seite für euer Gespräch", schluessel: "krise:gespraech:" + p.id + ":" + p.krise })),
  ].filter(k => !meine(daten.woche_erledigt).some(x => x.schluessel === k.schluessel))
    .map(k => ({ art: "krise" as const, text: "Notfallworte " + k.wo + ". Ruf jetzt an.", schluessel: k.schluessel }));
}

/** Nur was heute sein muss: Krisenhinweis, ungesehene Akut-Nutzung, gehäufte Akut-Nutzung, Termin am selben Tag. */
export function gruendeHeute(daten: RisikoDaten, clientId: string, jetzt: Date): Grund[] {
  const gruende: Grund[] = krisen(daten, clientId);
  const heute = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(jetzt);
  const termin = daten.session_preps?.some(p => p.client_id === clientId && p.status !== "entwurf" && p.naechstes_am === heute);
  const akutNeu = daten.acute_uses.some(u => u.client_id === clientId && !u.seen_by_coach), akut = akutImFenster(daten, clientId, jetzt).length;
  // Nach einem Widerruf bekommt der Coach keine Auswertung mehr, auch keine aus Akut-Nutzungen.
  if (!daten.assessments.find(a => a.client_id === clientId)?.e0?.widerrufen_am) {
    if (akutNeu) gruende.push({ art: "akut", text: "Akut genutzt, noch nicht gesehen" });
    if (akut >= AKUT_ANZAHL_SCHWELLE) gruende.push({ art: "risiko", text: akut + " Akut-Nutzungen in den letzten " + AKUT_FENSTER_TAGE + " Tagen" });
    if (termin) gruende.push({ art: "termin", text: "Heute ist euer Gespräch" });
  }
  return gruende;
}

export function brauchtDichHeute(daten: RisikoDaten, clientId: string, jetzt: Date): boolean {
  return gruendeHeute(daten, clientId, jetzt).length > 0;
}

/** Assessment offen: noch nicht begonnen oder noch in Arbeit. */
export function assessmentOffen(daten: RisikoDaten, clientId: string): boolean {
  const assessment = daten.assessments.find(a => a.client_id === clientId);
  return !assessment || assessment.status === "in_arbeit";
}

/** Phase S: mindestens ein Bereich steht laut Coach auf S. */
export function phaseS(daten: RisikoDaten, clientId: string): boolean {
  const assessment = daten.assessments.find(a => a.client_id === clientId);
  if (!assessment?.coach) return false;
  return Object.values(assessment.coach).some(bereich => bereich?.phase === "S");
}

export function passtFilter(daten: RisikoDaten, clientId: string, filter: FilterWert, jetzt: Date): boolean {
  if (filter === "braucht") return brauchtDichHeute(daten, clientId, jetzt);
  if (filter === "assessment") return assessmentOffen(daten, clientId);
  if (filter === "phase-s") return phaseS(daten, clientId);
  return true;
}
