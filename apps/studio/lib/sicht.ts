import { PROBLEME } from "./katalog.ts";
import { PROFIL_PROBLEME } from "./profile.ts";
import type { FensterAntwort } from "./fenster";
import type { Assessment, CoachProfil, Store } from "./store";

// Wer darf was sehen und ändern (ARC-C43, ARC-C54, ARC-C56). Reine Regeln ohne Datenzugriff.
// sichtFuer schneidet aus der Ablage heraus, was die angemeldete Person betrifft. vereine setzt danach alles wieder zusammen.
// Was in der Sicht fehlt, kann keine Seite zeigen und keine Aktion ändern. Neue Seiten sind dadurch ohne eigene Prüfung geschützt.

export type Wer = { art: "coach"; id: string } | { art: "klient"; id: string };

/** Haupt-Coach und Vertretung je Klient. bis ist der letzte Tag der Vertretung (JJJJ-MM-TT) oder null. */
export type Betreuung = { client_id: string; coach: string; vertretung: { coach: string; bis: string | null }[] };

/** Alles, was an einem Klienten hängt. Eine neue Liste mit client_id gehört hierher, der Test prüft das. */
export const JE_KLIENT = ["assignments", "step_completions", "steps_nicht_geteilt", "step_reflections", "session_preps", "messages",
  "onboarding_sessions", "acute_uses", "assessments", "coach_notes", "kdb_anfragen", "essen", "sov_importe", "einstufungen", "stand_einwaende", "messgroessen", "messwerte", "freie_zeit", "lernwahlen", "fenster_wahl", "fenster_antworten", "fenster_fragen", "reize", "reiz_wahl", "betreuung_entscheidungen", "schritt_anpassungen", "vorbereitet", "muster", "woche_erledigt"] as const;
type Zeile = { client_id: string };

/** Ohne Eintrag gehört ein Klient dem ersten Konto. So bleiben Ablagen von vor der Anmeldung lesbar. */
export const betreuungVon = (s: Pick<Store, "betreuung">, clientId: string, erstes: string): Betreuung =>
  s.betreuung.find(b => b.client_id === clientId) ?? { client_id: clientId, coach: erstes, vertretung: [] };

export function betreut(b: Betreuung, coachId: string, tag: string): boolean {
  return b.coach === coachId || b.vertretung.some(v => v.coach === coachId && (v.bis === null || v.bis >= tag));
}

export const besitzerVon = (s: Pick<Store, "journey_besitzer">, journeyId: string, erstes: string) => s.journey_besitzer[journeyId] ?? erstes;

export function profilVon(s: Pick<Store, "coach_profile" | "coach_profile_weitere">, coachId: string, erstes: string): CoachProfil | null {
  return coachId === erstes ? s.coach_profile : s.coach_profile_weitere[coachId] ?? null;
}

/** Gehört dem Coach. Von einer Einstufung liest der Klient die Stufe, nie den Grund und nicht den Namen (P26 Punkt 5). */
const NUR_COACH = new Set<string>(["coach_notes", "einstufungen", "betreuung_entscheidungen", "woche_erledigt"]);

type Rahmen = { wer: Wer; erstes: string; tag: string; /** Beim Ändern fehlt auch ein Assessment, dessen Freigabe der Klient zurückgezogen hat. */ schreiben?: boolean };

export const ohneFreigabe = (a: Assessment) => Boolean(a.freigabe_widerrufen) || a.e0?.einwilligung === false;
export const hatEinwilligung = (a: Assessment | undefined) => Boolean(a) && a!.e0?.einwilligung !== false;
/** Nach einem Widerruf der Einwilligung bekommt der Coach davon nichts mehr. Nachrichten und vereinbarte Ziele bleiben. */
const AUSWERTUNG = new Set(["step_completions", "step_reflections", "session_preps", "acute_uses", "sov_importe", "messgroessen", "messwerte", "fenster_antworten", "reize", "stand_einwaende", "muster"]);
export type Sicht = { daten: Store; fremdeJourneys: Set<string> };

/** Zeilen eines betreuten Klienten, die der Coach trotzdem nicht bekommt: private Reflexionen und nicht übergebene Gesprächsseiten. */
const privat = (liste: string, z: object, schreiben?: boolean) =>
  (schreiben && (liste === "sov_importe" || (liste === "assessments" && ohneFreigabe(z as Assessment)))) || (liste === "step_reflections" && (z as { visibility: string }).visibility !== "coach") || (liste === "session_preps" && (z as { status: string }).status === "entwurf")
  || (liste === "messgroessen" && !(z as { geteilt: boolean }).geteilt) || liste === "freie_zeit" || liste === "fenster_wahl" || liste === "reiz_wahl" || liste === "schritt_anpassungen" || liste === "vorbereitet"
  // Ob es nicht geteilte Einträge gibt, erfährt der Coach auch nicht.
  || ((liste === "reize" || liste === "muster") && !(z as { geteilt: boolean }).geteilt)
  // Nur Antworten auf seine eigenen Fragen. Übergangenes sieht der Coach nicht, sonst läse er daraus, wann jemand die App öffnet.
  || (liste === "fenster_antworten" && (!(z as FensterAntwort).frage?.startsWith("coach:") || !(z as FensterAntwort).wert));

export function sichtFuer(s: Store, { wer, erstes, tag, schreiben }: Rahmen): Sicht {
  const coach = wer.art === "coach";
  const clients = s.clients.filter(c => (coach ? betreut(betreuungVon(s, c.id, erstes), wer.id, tag) : c.id === wer.id));
  const ids = new Set(clients.map(c => c.id));
  const daten: Store = { ...s, clients };
  const widerrufen = new Set(s.assessments.filter(a => a.e0?.widerrufen_am).map(a => a.client_id));
  // Ein Wert allein sagt schon etwas. Er geht nur mit, wenn seine Messgröße freigegeben ist.
  const gemessen = new Set((s.messgroessen ?? []).filter(g => g.geteilt).map(g => g.id));
  const verdeckt = (k: string, z: Zeile) => privat(k, z, schreiben) || (k === "messwerte" && !gemessen.has((z as Zeile & { groesse_id: string }).groesse_id));
  for (const k of JE_KLIENT) {
    const zeilen = (s[k] as Zeile[]).filter(z => ids.has(z.client_id) && !(coach ? verdeckt(k, z) || (AUSWERTUNG.has(k) && widerrufen.has(z.client_id)) : NUR_COACH.has(k)));
    (daten as unknown as Record<string, unknown>)[k] = zeilen;
  }
  // Kopien und nur beim Lesen: Beim Ändern fehlen sie ganz, sonst kämen sie doppelt in die Ablage zurück.
  if (!coach && !schreiben) daten.einstufungen = s.einstufungen.filter(x => ids.has(x.client_id)).map(x => ({ ...x, grund: "", von: "" }));
  const journeys = new Set<string>([...daten.assignments.map(a => a.program_id), ...daten.step_completions.map(c => c.program_id)]);
  const eigene = (id: string) => coach && besitzerVon(s, id, erstes) === wer.id;
  const sieht = (id: string) => eigene(id) || journeys.has(id);
  const fremdeJourneys = new Set<string>();
  // Fremde Journeys gehen als Kopie hinaus. Eine Änderung daran kommt nie in der Ablage an.
  const nimm = <T extends object>(liste: T[], id: (x: T) => string) => liste.filter(x => sieht(id(x))).map(x => {
    if (eigene(id(x))) return x;
    fremdeJourneys.add(id(x));
    return structuredClone(x);
  });
  daten.programs = nimm(s.programs, p => p.id);
  daten.journey_versions = nimm(s.journey_versions, v => v.journey_id);
  daten.journey_drafts = s.journey_drafts.filter(d => eigene(d.journey_id));
  const zustaendig = coach ? wer.id : betreuungVon(s, wer.id, erstes).coach;
  daten.coach_profile = profilVon(s, zustaendig, erstes);
  daten.coach_profile_weitere = {};
  daten.betreuung = clients.map(c => betreuungVon(s, c.id, erstes));
  // Ausgeschrieben nur für sichtbare Journeys, damit die Seite „nur lesen“ zeigen kann.
  daten.journey_besitzer = coach ? Object.fromEntries([...daten.programs.map(p => p.id), ...daten.journey_drafts.map(d => d.journey_id)].map(id => [id, besitzerVon(s, id, erstes)])) : {};
  return { daten, fremdeJourneys };
}

/** Setzt die geänderte Sicht in die Ablage zurück. Reihenfolge und alles Verborgene bleiben, Fremdes kommt nicht hinein. */
export function vereine(s: Store, vorher: Sicht, gezeigt: Store, { wer, erstes }: Rahmen) {
  const { daten } = vorher;
  const coach = wer.art === "coach";
  const mische = <T extends object>(alle: T[], sah: T[], jetzt: T[], darf: (x: T) => boolean): T[] => {
    const gesehen = new Set(sah), da = new Set(jetzt), alt = new Set(alle);
    return [...alle.filter(x => !gesehen.has(x) || da.has(x)), ...jetzt.filter(x => !alt.has(x) && darf(x))];
  };
  const neueKlienten = coach ? daten.clients.filter(c => !gezeigt.clients.includes(c)) : [];
  const ids = new Set(gezeigt.clients.map(c => c.id).concat(neueKlienten.map(c => c.id)));
  s.clients = mische(s.clients, gezeigt.clients, daten.clients, () => coach);
  for (const c of neueKlienten) s.betreuung.push({ client_id: c.id, coach: wer.id, vertretung: [] });
  for (const k of JE_KLIENT) {
    (s as unknown as Record<string, unknown>)[k] = mische(s[k] as Zeile[], gezeigt[k] as Zeile[], daten[k] as Zeile[], z => ids.has(z.client_id));
  }
  if (!coach) return;
  const bekannt = new Set([...s.programs.map(p => p.id), ...s.journey_drafts.map(d => d.journey_id)]);
  const meins = (id: string) => !vorher.fremdeJourneys.has(id) && (!bekannt.has(id) || besitzerVon(s, id, erstes) === wer.id);
  const ohneKopien = <T extends object>(alle: T[], sah: T[]) => { const a = new Set(alle); return sah.filter(x => a.has(x)); };
  const neu = [...daten.programs.map(p => p.id), ...daten.journey_drafts.map(d => d.journey_id)].filter(id => !bekannt.has(id));
  const journeyDarf = Object.fromEntries([...new Set([...bekannt, ...neu])].map(id => [id, meins(id)]));
  s.programs = mische(s.programs, ohneKopien(s.programs, gezeigt.programs), daten.programs, p => journeyDarf[p.id] && !gezeigt.programs.includes(p));
  s.journey_versions = mische(s.journey_versions, ohneKopien(s.journey_versions, gezeigt.journey_versions), daten.journey_versions, v => journeyDarf[v.journey_id] && !gezeigt.journey_versions.includes(v));
  s.journey_drafts = mische(s.journey_drafts, gezeigt.journey_drafts, daten.journey_drafts, d => journeyDarf[d.journey_id]);
  // Eine Vertretung legt die Journey für den Haupt-Coach an, sonst gehört Neues dem, der es anlegt.
  for (const id of neu) s.journey_besitzer[id] = daten.journey_besitzer[id] ?? wer.id;
  if (wer.id === erstes) s.coach_profile = daten.coach_profile;
  else if (daten.coach_profile) s.coach_profile_weitere[wer.id] = daten.coach_profile;
  // Gilt für die ganze Praxis: zurückgezogenes Material, Akut-Protokolle und die Liste „Fehlt in der KDB“.
  s.material_zurueckgezogen = daten.material_zurueckgezogen;
  s.acute_protocols = daten.acute_protocols;
  s.kdb_luecken = daten.kdb_luecken;
}

/** Führt eine Änderung in der Sicht der angemeldeten Person aus. */
export function aendereInSicht<T>(s: Store, r: Rahmen, change: (daten: Store) => T): T {
  const sicht = sichtFuer(s, { ...r, schreiben: true });
  // Der Stand vor der Änderung, damit sich Entferntes von Verborgenem unterscheiden lässt.
  const gezeigt = { ...sicht.daten } as Store;
  for (const [k, v] of Object.entries(gezeigt)) if (Array.isArray(v)) (gezeigt as unknown as Record<string, unknown>)[k] = [...v];
  const ergebnis = change(sicht.daten);
  vereine(s, sicht, gezeigt, r);
  return ergebnis;
}

/**
 * Was der Coach beim Lesen vom Assessment bekommt. Nicht geteilte Bereiche kommen leer an.
 * Hat der Klient die Einwilligung oder die ganze Freigabe zurückgezogen, bleibt nur der Stand und die Tatsache selbst.
 */
export function assessmentFuerCoach(a: Assessment, leer: (clientId: string) => Assessment): Assessment {
  if (ohneFreigabe(a)) return { ...leer(a.client_id), status: a.status, started_at: a.started_at, updated_at: a.updated_at,
    completed_at: a.completed_at, freigegeben_at: a.freigegeben_at, journey_program_id: a.journey_program_id, freigabe_widerrufen: a.freigabe_widerrufen,
    e0: { ...leer(a.client_id).e0, widerrufen_am: a.e0?.widerrufen_am },
    e1: { ...leer(a.client_id).e1, zeitzone: a.e1?.zeitzone ?? "Europe/Berlin" } };
  const areas = { ...a.areas };
  const stand = Object.fromEntries(Object.entries(a.stand ?? {}).filter(([k]) => areas[k as keyof typeof areas]?.teilen !== false));
  for (const [k, v] of Object.entries(areas)) if (!v.teilen) areas[k as keyof typeof areas] = { ...v, g1: "", g2: "", g3: "", g4: "", g5: "", selbstphase: "", last: null, impulse: {} };
  const frei = (area: string) => areas[area as keyof typeof areas]?.teilen !== false;
  const sichtbar = (id: string) => frei([...PROBLEME, ...PROFIL_PROBLEME].find(p => p.id === id)?.area ?? "");
  const alarm = a.zweig_alarm && { probleme: a.zweig_alarm.probleme.filter(sichtbar), top: a.zweig_alarm.top.filter(sichtbar),
    erleichterung: Object.fromEntries(Object.entries(a.zweig_alarm.erleichterung).filter(([id]) => sichtbar(id))) };
  const ziel = a.zweig_ziel && !frei(a.zweig_ziel.area) ? { ...leer(a.client_id).zweig_ziel } : a.zweig_ziel;
  const e2 = a.e2 && !a.e0?.gesundheitsdaten ? { ...a.e2, beschwerden: "", warnzeichen: "", behandlung: "" } : a.e2;
  return { ...a, areas, stand, e2, zweig_alarm: alarm, zweig_ziel: ziel };
}
