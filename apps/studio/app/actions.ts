"use server";

import { akutAuswahl } from "@/lib/akut";
import { leseVorbereitung, leseWennDann } from "@/lib/vorbereitung";
import { kdbSchritt } from "@/lib/kdb/schritt";
import { schliesseSchrittAb } from "@/lib/abschluss";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AREAS, inhaltKopie, KADENZEN, newId, newToken, now, programInVersion, schritteSortiert, zeitFuer,
  type AreaKey, type JourneyDraft, type JourneyInhalt, type Kadenz, type Phase, type Rating, type Step, type Store } from "@/lib/store";
import { coachLies, coachNoetig, coachSchreibt, klientLies, klientSchreibt } from "@/lib/zugriff";
import { pruefeJourney } from "@/lib/journey";
import { eintragId } from "@/lib/eingabe";
import { NACH_FELDER, NICHT_SPRECHEN, offeneSeite, VOR_FELDER, wendeGespraechAn, type GespraechErgebnis } from "@/lib/gespraech";
import { leseBudget } from "@/lib/zeitbudget";
import { antwortAus, gefragteBereiche, leseStufe, pfeilerFuer } from "@/lib/stand";
import { leseSichtbarkeit } from "@/lib/reflexion";
import { setzeTeilen } from "@/lib/teilen";
import { gibMaterialFrei, rueckzugFuer, zieheMaterialZurueck } from "@/lib/material";
import { gleich, type SpeicherErgebnis, type Werte } from "@/lib/merkzettel";
import { rhythmusFuer } from "@/lib/rhythmus";
import { abschluesseFuer } from "@/lib/fortschritt";
import { notfallIn } from "@/lib/kdb/erst";
import * as K from "@/lib/katalog";
import * as KDB from "@/lib/kdb/konstitution";
import * as P from "@/lib/profile";
import { doppelteFuer } from "@/lib/doppelt";
import { hatEinwilligung } from "@/lib/sicht";
import { abgleichFuer, hatTreffer } from "@/lib/gegenanzeige";
import { kdbLesen, type KdbProtokoll } from "@/lib/kdb/lesen";
import { gueltigeZone } from "@/lib/rhythmus";
import { liesSov, uebernimmSov, type SovStand } from "@/lib/sovimport";
import { emptyAssessment, schritteFuer, SCHRITTE, type Assessment, type Ziel } from "@/lib/store";


const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export type AnlegenErgebnis = { doppelt: { id: string; name: string; grund: string }[]; eingabe: { name: string; email: string; goal: string } } | null;

/** Legt einen Klienten an. Gibt es die Person bei diesem Coach schon, entscheidet der Coach (ARC-NEU-15). */
export async function createClient(_vorher: AnlegenErgebnis, form: FormData): Promise<AnlegenErgebnis> {
  const eingabe = { name: text(form, "name"), email: text(form, "email"), goal: text(form, "goal") }, { name } = eingabe;
  if (!name) return null;
  const id = newId();
  const doppelt = await coachSchreibt(s => {
    const da = form.get("trotzdem") === "1" ? [] : doppelteFuer(s.clients, eingabe);
    if (da.length) return da;
    s.clients.push({ id, name, email: text(form, "email"), goal: text(form, "goal"),
      access_token: newToken(), created_at: now() });
    return [];
  });
  if (doppelt.length) return { doppelt, eingabe };
  redirect("/coach/clients/" + id);
}

// ---------------------------------------------------------------------------
// Journey-Builder (ARC-C13): Bearbeitet wird immer der Entwurf, veröffentlichte Versionen bleiben unverändert.
// ---------------------------------------------------------------------------

const journeyPfad = (id: string) => "/coach/programs/" + id;

/** Neue Journey als Entwurf mit einer ersten Phase, damit der Coach sofort Schritte anlegen kann. */
export async function createProgram(form: FormData) {
  const title = text(form, "title");
  if (!title) return;
  const id = newId();
  await coachSchreibt(s => {
    s.journey_drafts.push({ journey_id: id, base_version: null, cloned_from: null, title, description: text(form, "description"),
      phases: [{ id: newId(), title: "Phase 1", goal: "" }], steps: [], created_at: now(), updated_at: now() });
  });
  redirect(journeyPfad(id));
}

/**
 * Gemeinsamer Weg für jede Änderung am Entwurf. Ohne Entwurf passiert nichts, eine Version ist so nicht erreichbar.
 * Meldet false, wenn es den Entwurf oder die Stelle darin nicht mehr gibt, damit die Eingabe im Browser liegen bleibt.
 */
async function aendereEntwurf(form: FormData, change: (d: JourneyDraft) => boolean | void): Promise<boolean> {
  const id = text(form, "program_id");
  const ok = await coachSchreibt(s => {
    const d = s.journey_drafts.find(x => x.journey_id === id);
    if (!d || change(d) === false) return false;
    d.steps = schritteSortiert(d);
    d.updated_at = now();
    return true;
  });
  revalidatePath(journeyPfad(id));
  return ok;
}

/** Stände auf dem Server, von denen der Browser ausgeht. null ohne Angabe, etwa wenn das Formular ohne Skripte abgeschickt wird. */
function liesBasis(form: FormData): Werte[] | null {
  try {
    const b: unknown = JSON.parse(text(form, "basis"));
    return Array.isArray(b) && b.length > 0 && b.every(x => x !== null && typeof x === "object") ? b as Werte[] : null;
  } catch {
    return null;
  }
}

/**
 * Speichert eine Stelle im Entwurf nur, wenn dort noch steht, wovon der Browser ausgeht. Sonst bleibt alles, wie es ist, und der
 * Browser bekommt den neuen Stand. So überschreiben sich zwei Fenster nicht. werte liest die Stelle so, wie das Formular sie zeigt.
 */
async function speichereStelle<T>(form: FormData, finde: (d: JourneyDraft) => T | undefined, werte: (x: T) => Werte,
  change: (x: T, d: JourneyDraft) => boolean | void): Promise<SpeicherErgebnis> {
  const basis = liesBasis(form);
  let ergebnis: SpeicherErgebnis = { status: "fehlt" };
  await aendereEntwurf(form, d => {
    const x = finde(d);
    if (!x) return false;
    const steht = werte(x);
    const gesendet = Object.fromEntries(Object.keys(steht).map(k => [k, text(form, k)]));
    if (basis && !gleich(steht, gesendet) && !basis.some(b => gleich(b, steht))) { ergebnis = { status: "konflikt", server: steht }; return false; }
    if (change(x, d) === false) return false;
    ergebnis = { status: "ok", server: werte(x) };
  });
  return ergebnis;
}

/** Kennung aus dem Browser. Kommt dieselbe Eingabe ein zweites Mal, weil die Antwort verloren ging, entsteht nichts doppelt. */
const neueKennung = (form: FormData) => { const id = text(form, "neu_id"); return /^[0-9a-f-]{16,64}$/.test(id) ? id : newId(); };

function legeAn<T extends { id: string }>(liste: T[], neu: T) {
  if (!liste.some(x => x.id === neu.id)) liste.push(neu);
}

const angelegt = (ok: boolean): SpeicherErgebnis => ({ status: ok ? "ok" : "fehlt" });

export async function saveJourneyDraft(form: FormData) {
  return speichereStelle(form, d => d, d => ({ title: d.title, description: d.description }),
    d => { d.title = text(form, "title"); d.description = text(form, "description"); });
}

/** Optionales Zeitbudget in Minuten pro Woche. Leer löscht es, eine Überschreitung sperrt nichts. */
export async function saveZeitbudget(form: FormData) {
  return speichereStelle(form, d => d, d => ({ budget_min_woche: d.budget_min_woche == null ? "" : String(d.budget_min_woche) }),
    d => { d.budget_min_woche = leseBudget(text(form, "budget_min_woche")); });
}

export async function addPhase(form: FormData) {
  return angelegt(await aendereEntwurf(form, d => { legeAn(d.phases, { id: neueKennung(form), title: text(form, "phase_title"), goal: text(form, "goal") }); }));
}

export async function savePhase(form: FormData) {
  return speichereStelle(form, d => d.phases.find(x => x.id === text(form, "phase_id")), ph => ({ phase_title: ph.title, goal: ph.goal }),
    ph => { ph.title = text(form, "phase_title"); ph.goal = text(form, "goal"); });
}

/** Entfernt die Phase samt ihren Schritten aus dem Entwurf. Veröffentlichte Versionen behalten beides. */
export async function removePhase(form: FormData) {
  const phaseId = text(form, "phase_id");
  await aendereEntwurf(form, d => { d.phases = d.phases.filter(x => x.id !== phaseId); });
}

const tausche = <T>(liste: T[], i: number, j: number) => { [liste[i], liste[j]] = [liste[j], liste[i]]; };

export async function movePhase(form: FormData) {
  await aendereEntwurf(form, d => {
    const i = d.phases.findIndex(x => x.id === text(form, "phase_id"));
    const j = i + (text(form, "richtung") === "hoch" ? -1 : 1);
    if (i >= 0 && j >= 0 && j < d.phases.length) tausche(d.phases, i, j);
  });
}

const ORTE = ["draussen", "drinnen"] as const;
const bereichAus = (form: FormData) => K.AREAS.find(a => a.key === text(form, "area"))?.key ?? "";

function schrittFelder(form: FormData, phases: Phase[], vorher?: Step): Omit<Step, "id" | "kdb"> | null {
  const phaseId = text(form, "phase_id");
  if (!phases.some(x => x.id === phaseId)) return null;
  const minutes = Number(text(form, "minutes"));
  const cadence = text(form, "cadence") as Kadenz, mal = Number(text(form, "pro_woche"));
  return { title: text(form, "title"), body: text(form, "body"), video_url: text(form, "video_url") || null, phase_id: phaseId,
    minutes: Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : null,
    cadence: KADENZEN.some(k => k.v === cadence) ? cadence : "einmalig",
    pro_woche: Number.isInteger(mal) && mal >= 2 && mal <= 6 ? mal : null,
    aufgabe: text(form, "aufgabe"), area: bereichAus(form), ort: ORTE.find(o => o === text(form, "ort")) ?? "",
    vorbereitung: leseVorbereitung({ zeilen: text(form, "vorbereitung"), vorlauf: text(form, "vorlauf"), minuten: text(form, "vorbereitung_min") }, vorher?.vorbereitung), wenn_dann: leseWennDann(text(form, "wenn"), text(form, "dann")) };
}

export async function addStep(form: FormData) {
  if (!text(form, "title")) return angelegt(false);
  return angelegt(await aendereEntwurf(form, d => {
    const felder = schrittFelder(form, d.phases);
    if (!felder) return false;
    legeAn(d.steps, { id: neueKennung(form), ...felder });
  }));
}

const schrittWerte = (st: Step): Werte => ({ title: st.title, body: st.body, video_url: st.video_url ?? "", cadence: st.cadence, pro_woche: st.pro_woche ? String(st.pro_woche) : "",
  minutes: st.minutes === null ? "" : String(st.minutes), phase_id: st.phase_id, aufgabe: st.aufgabe ?? "", area: st.area ?? "", ort: st.ort ?? "",
  vorbereitung: st.vorbereitung?.schritte.join("\n") ?? "", vorlauf: st.vorbereitung?.vorlauf ?? "vorabend", vorbereitung_min: st.vorbereitung?.dauer_min ? String(st.vorbereitung.dauer_min) : "", wenn: st.wenn_dann?.wenn ?? "", dann: st.wenn_dann?.dann ?? "" });

export async function saveStep(form: FormData) {
  return speichereStelle(form, d => d.steps.find(x => x.id === text(form, "step_id")), schrittWerte, (st, d) => {
    const felder = schrittFelder(form, d.phases, st);
    if (!felder) return false;
    Object.assign(st, felder);
  });
}

/** Tauscht einen KDB-Schritt gegen einen anderen (ARC-NEU-31). Platz und Kadenz bleiben, die Kennung ist neu, damit der Fortschritt des alten nicht beim neuen zählt. */
export async function ersetzeKdbStep(form: FormData) {
  const programId = text(form, "program_id"), stepId = text(form, "step_id"), neu = newId();
  const p = (await kdbLesen(P.darfHeilkunde((await coachLies()).coach_profile?.fachrichtungen ?? []))).protokolle.find(x => x.id === text(form, "protokoll") && !x.gesperrt);
  if (p) await aendereEntwurf(form, d => {
    const i = d.steps.findIndex(x => x.id === stepId);
    if (i < 0 || !d.steps[i].kdb) return false;
    d.steps[i] = { id: neu, phase_id: d.steps[i].phase_id, cadence: d.steps[i].cadence, pro_woche: d.steps[i].pro_woche ?? null, ort: d.steps[i].ort ?? "", aufgabe: "", ...kdbSchritt(p) };
  });
  redirect(journeyPfad(programId) + "#schritt-" + (p ? neu : stepId));
}

/** Holt die Vorbereitung aus der KDB an einen Schritt, der noch keine hat (Doc 108, P29). Danach ist sie frei änderbar. */
export async function holeVorbereitung(form: FormData) {
  const stepId = text(form, "step_id"), kdb = (await kdbLesen(P.darfHeilkunde((await coachLies()).coach_profile?.fachrichtungen ?? []))).protokolle;
  await aendereEntwurf(form, d => {
    const st = d.steps.find(x => x.id === stepId), v = kdb.find(p => p.id === st?.kdb?.id && !p.gesperrt)?.vorbereitung;
    if (!st || !v || st.vorbereitung) return false;
    st.vorbereitung = structuredClone(v);
  });
  redirect(journeyPfad(text(form, "program_id")) + "#schritt-" + stepId);
}

/** Fügt ein freigegebenes KDB-Protokoll als Schritt ein (ARC-C55). Gesperrtes lässt sich auch mit einer selbst gebauten Anfrage nicht wählen. */
export async function addKdbStep(form: FormData) {
  const phaseId = text(form, "phase_id"), programId = text(form, "program_id");
  const p = (await kdbLesen(P.darfHeilkunde((await coachLies()).coach_profile?.fachrichtungen ?? []))).protokolle.find(x => x.id === text(form, "protokoll") && !x.gesperrt);
  if (p) await aendereEntwurf(form, d => {
    if (!d.phases.some(x => x.id === phaseId)) return false;
    d.steps.push({ id: newId(), phase_id: phaseId, ...kdbSchritt(p), cadence: "taeglich", aufgabe: "" });
  });
  redirect(journeyPfad(programId) + "#phase-" + phaseId);
}

export async function removeStep(form: FormData) {
  const stepId = text(form, "step_id");
  await aendereEntwurf(form, d => { d.steps = d.steps.filter(st => st.id !== stepId); });
}

/** Verschiebt innerhalb der Phase. Die Phase selbst wechselt der Coach im Schritt. */
export async function moveStep(form: FormData) {
  await aendereEntwurf(form, d => {
    const i = d.steps.findIndex(x => x.id === text(form, "step_id"));
    const j = i + (text(form, "richtung") === "hoch" ? -1 : 1);
    if (i >= 0 && d.steps[j]?.phase_id === d.steps[i].phase_id) tausche(d.steps, i, j);
  });
}

/** Bearbeiten einer veröffentlichten Journey: neuer Entwurf auf Basis der neuesten Version. */
export async function startDraft(form: FormData) {
  const id = text(form, "program_id");
  await coachSchreibt(s => {
    const p = s.programs.find(x => x.id === id);
    if (!p || s.journey_drafts.some(x => x.journey_id === id)) return;
    s.journey_drafts.push({ journey_id: id, base_version: p.version, cloned_from: null, ...inhaltKopie(p), created_at: now(), updated_at: now() });
  });
  redirect(journeyPfad(id));
}

export async function discardDraft(form: FormData) {
  const id = text(form, "program_id");
  const bleibt = await coachSchreibt(s => {
    s.journey_drafts = s.journey_drafts.filter(x => x.journey_id !== id);
    return s.programs.some(p => p.id === id);
  });
  redirect(bleibt ? journeyPfad(id) : "/coach/programs");
}

function legeVersionAn(s: Store, id: string, version: number, inhalt: JourneyInhalt) {
  s.journey_versions.push({ journey_id: id, version, published_at: now(), ...inhaltKopie(inhalt) });
}

/** Ordnet eine eigene Journey ein. Das ändert keine Schritte, deshalb braucht es keine neue Version. */
export async function setzeJourneyStufe(form: FormData) {
  const id = text(form, "program_id"), stufe = leseStufe(text(form, "stufe"));
  await coachSchreibt(s => {
    const ziel = s.programs.find(p => p.id === id) ?? s.journey_drafts.find(d => d.journey_id === id);
    if (ziel) ziel.stufe = stufe;
  });
  revalidatePath(journeyPfad(id));
}

/** Stand je Bereich mit einem Tipp (P26 Punkt 2). Jede Änderung ist ein neuer Eintrag mit Datum und Namen. */
export async function setzeStand(form: FormData) {
  const clientId = text(form, "client_id"), stufe = leseStufe(text(form, "stufe")), area = K.AREAS.find(a => a.key === text(form, "area"))?.key, grund = text(form, "grund").slice(0, 500);
  const { konto } = await coachNoetig();
  if (!stufe || !area) return;
  await coachSchreibt(s => {
    if (!s.clients.some(c => c.id === clientId)) return;
    const letzte = s.einstufungen.filter(x => x.client_id === clientId && x.area === area).at(-1);
    if (letzte?.stufe === stufe && (!grund || letzte.grund === grund)) return;
    s.einstufungen.push({ id: newId(), client_id: clientId, area, stufe, am: now(), von: konto.name, grund });
  });
  revalidatePath("/coach/clients/" + clientId);
}

export async function einwandGesehen(form: FormData) {
  const clientId = text(form, "client_id"), id = text(form, "id");
  await coachSchreibt(s => { const e = s.stand_einwaende.find(x => x.id === id && x.client_id === clientId); if (e) e.gesehen_am ??= now(); });
  revalidatePath("/coach/clients/" + clientId);
}

/** Prüft den Entwurf und legt daraus die nächste Version an. Bei Befunden bleibt alles, wie es ist. */
export async function publishDraft(form: FormData) {
  const id = text(form, "program_id"), sicht = await coachLies(), entwurf = sicht.journey_drafts.find(x => x.journey_id === id);
  const treffer = entwurf && sicht.assignments.some(a => a.program_id === id && hatTreffer(abgleichFuer(sicht, a.client_id, entwurf.steps)));
  const quelleWeg = new Set(entwurf?.steps.some(st => st.kdb) ? (await kdbLesen(true)).zurueckgezogen : []);
  const ergebnis = await coachSchreibt(s => {
    const d = s.journey_drafts.find(x => x.journey_id === id);
    if (!d) return "ohne_entwurf";
    if (pruefeJourney(d, url => Boolean(rueckzugFuer(s.material_zurueckgezogen, url)), id => quelleWeg.has(id)).length) return "befunde";
    if (treffer && form.get("geprueft") !== "1") return "gegenanzeigen";
    const kopf = s.programs.find(p => p.id === id);
    const version = (kopf?.version ?? 0) + 1;
    legeVersionAn(s, id, version, d);
    if (kopf) Object.assign(kopf, inhaltKopie(d), { version });
    else s.programs.push({ id, created_at: d.created_at, version, stufe: d.stufe ?? null, ...inhaltKopie(d) });
    s.journey_drafts = s.journey_drafts.filter(x => x.journey_id !== id);
    return "ok";
  });
  redirect(journeyPfad(id) + (ergebnis === "befunde" ? "?pruefung=1#pruefung" : ergebnis === "gegenanzeigen" ? "?gegen=1#gegenanzeigen" : ergebnis === "ok" ? "?veroeffentlicht=1" : ""));
}

/** Vorlage klonen: eigener Entwurf mit neuen IDs, ohne Verbindung zu Klienten und Fortschritt der Vorlage. */
export async function cloneProgram(form: FormData) {
  const quelle = text(form, "program_id");
  const id = newId();
  const ok = await coachSchreibt(s => {
    const v = s.journey_versions.find(x => x.journey_id === quelle && x.version === Number(text(form, "version")));
    if (!v) return false;
    const phasen = new Map(v.phases.map(ph => [ph.id, newId()]));
    s.journey_drafts.push({ journey_id: id, base_version: null, cloned_from: { journey_id: quelle, version: v.version, title: v.title },
      stufe: s.programs.find(p => p.id === quelle)?.stufe ?? null,
      title: "Kopie von " + v.title, description: v.description, budget_min_woche: v.budget_min_woche ?? null,
      phases: v.phases.map(ph => ({ ...ph, id: phasen.get(ph.id)! })),
      steps: v.steps.map(st => ({ ...st, id: newId(), phase_id: phasen.get(st.phase_id)! })),
      created_at: now(), updated_at: now() });
    return true;
  });
  redirect(ok ? journeyPfad(id) : "/coach/programs");
}

/** Passt eine Gegenanzeige zu Angaben des Klienten, sieht der Coach sie erst und bestätigt dann bewusst (ARC-C55). */
async function haltBeiTreffer(form: FormData, clientId: string, programId: string) {
  if (form.get("geprueft") === "1") return;
  const s = await coachLies(), p = s.programs.find(x => x.id === programId);
  if (p && hatTreffer(abgleichFuer(s, clientId, p.steps))) redirect("/coach/clients/" + clientId + "?tab=journey&gegen=" + encodeURIComponent(programId) + "#gegenanzeigen");
}

/** Coach stellt einen Klienten auf die neueste Version um. Erledigte Schritte bleiben, weil Journey- und Schritt-IDs gleich sind. */
export async function upgradeAssignment(form: FormData) {
  const programId = text(form, "program_id"), clientId = text(form, "client_id");
  await haltBeiTreffer(form, clientId, programId);
  await coachSchreibt(s => {
    const p = s.programs.find(x => x.id === programId);
    const a = s.assignments.find(x => x.client_id === clientId && x.program_id === programId);
    if (!p || !a || a.version === p.version) return;
    a.version = p.version;
    a.wechsel = [...(a.wechsel ?? []), { version: p.version, am: now() }];
  });
  if (form.get("geprueft") === "1") redirect("/coach/clients/" + clientId + "?tab=journey");
  revalidatePath(journeyPfad(programId));
}

const abJetzt = (version: number) => { const am = now(); return { assigned_at: am, wechsel: [{ version, am }] }; };

export async function assignProgram(form: FormData) {
  const clientId = text(form, "client_id");
  const programId = text(form, "program_id");
  if (!programId) return;
  await haltBeiTreffer(form, clientId, programId);
  await coachSchreibt(s => {
    const p = s.programs.find(x => x.id === programId);
    if (!p || !s.clients.some(c => c.id === clientId)) return;
    if (s.assignments.some(a => a.client_id === clientId && a.program_id === programId)) return;
    s.assignments.push({ id: newId(), client_id: clientId, program_id: programId, version: p.version, ...abJetzt(p.version) });
  });
  if (form.get("geprueft") === "1") redirect("/coach/clients/" + clientId + "?tab=journey");
  revalidatePath("/coach/clients/" + clientId);
}

/** Schritt aus der Version dieses Klienten. Fremde oder unbekannte Schritte ergeben keinen Bezug. */
function schrittBezug(s: Store, clientId: string, form: FormData) {
  const programId = text(form, "program_id");
  const a = s.assignments.find(x => x.client_id === clientId && x.program_id === programId);
  const st = a && programInVersion(s, programId, a.version)?.steps.find(x => x.id === text(form, "step_id"));
  return st ? { program_id: programId, step_id: st.id, title: st.title } : null;
}

export async function sendCoachMessage(form: FormData) {
  const clientId = text(form, "client_id");
  const body = text(form, "body");
  if (!body) return;
  await coachSchreibt(s => {
    const id = eintragId(s.messages, clientId, text(form, "eingabe_id"), body, newId());
    if (!id || !s.clients.some(c => c.id === clientId)) return;
    s.messages.push({ id, client_id: clientId, author: "coach", body, sent_at: now(), step: schrittBezug(s, clientId, form) });
  });
  revalidatePath("/coach/clients/" + clientId);
}

// Klientenseite: Zugriff nur über den persönlichen Link-Token.
/**
 * Setzt den gewünschten Zustand (done 1 oder 0) statt umzuschalten. Zweimal dasselbe schicken ändert nichts.
 * Gilt für den laufenden Zeitraum des Schritts: heute, diese Woche oder überhaupt. Zurückgenommen wird nur genau der Abschluss,
 * den die Seite gezeigt hat (abschluss), und nur im laufenden Zeitraum. Eine Seite von gestern löscht so nichts.
 */
export async function setStepDone(form: FormData) {
  const token = text(form, "token");
  const programId = text(form, "program_id");
  const stepId = text(form, "step_id");
  const done = text(form, "done");
  if (done !== "1" && done !== "0") return;
  await klientSchreibt(token, s => {
    const c = s.clients.find(x => x.access_token === token);
    if (!c) return;
    if (done === "1") return schliesseSchrittAb(s, c.id, programId, stepId, text(form, "note"));
    const a = s.assignments.find(x => x.client_id === c.id && x.program_id === programId);
    const st = a && programInVersion(s, programId, a.version)?.steps.find(x => x.id === stepId);
    if (!a || !st) return;
    const weg = rhythmusFuer(st.cadence, abschluesseFuer(s.step_completions, c.id, programId, stepId), zeitFuer(s, c.id), st.pro_woche).ruecknehmbar;
    if (weg && weg.completed_at === text(form, "abschluss")) s.step_completions = s.step_completions.filter(x => x !== weg);
  });
  revalidatePath("/k/" + token);
}

/** Fortschritt eines Schritts mit dem Coach teilen (1) oder nicht (0), ARC-NEU-02. Nur über den Klientenlink, der Coach kann es nicht ändern. */
export async function setStepSharing(form: FormData) {
  const token = text(form, "token");
  const programId = text(form, "program_id");
  const stepId = text(form, "step_id");
  const teilen = text(form, "teilen");
  if (teilen !== "1" && teilen !== "0") return;
  await klientSchreibt(token, s => {
    const c = s.clients.find(x => x.access_token === token);
    if (!c) return;
    const a = s.assignments.find(x => x.client_id === c.id && x.program_id === programId);
    const bekannt = (a && programInVersion(s, programId, a.version)?.steps.some(x => x.id === stepId)) || abschluesseFuer(s.step_completions, c.id, programId, stepId).length > 0;
    if (bekannt) setzeTeilen(s, c.id, programId, stepId, teilen === "1", now());
  }, true);
  revalidatePath("/k/" + token, "layout");
}

// Freigaben des Klienten (ARC-C54, ARC-C65): gelten ab dem nächsten Aufruf des Coaches.

/** Ein Lebensbereich, die Gesundheitsangaben oder der ganze Fragebogen. */
export async function setzeFreigabe(form: FormData) {
  const token = text(form, "token"), was = text(form, "was"), an = form.get("an") === "1";
  await klientSchreibt(token, s => {
    const a = s.assessments[0];
    if (!a) return;
    if (was === "alles") a.freigabe_widerrufen = an ? null : now();
    else if (was === "gesundheit") a.e0.gesundheitsdaten = an;
    else if (Object.hasOwn(a.areas, was)) a.areas[was as K.AreaKey].teilen = an;
  }, true);
  revalidatePath("/k/" + token + "/teilen");
}

/** Der Klient pflegt seine Angaben selbst (ARC-C24). Name und Anliegen ändert der Coach. */
export async function speichereEigeneAngaben(form: FormData) {
  const token = text(form, "token"), email = text(form, "email").slice(0, 200), zone = text(form, "zeitzone");
  await klientSchreibt(token, s => {
    s.clients[0].email = email;
    const a = s.assessments[0];
    if (a) { a.e1.wohnort = text(form, "wohnort").slice(0, 200); if (form.has("wetter")) a.wetter_erlaubt = text(form, "wetter") === "ja"; if (gueltigeZone(zone) === zone) a.e1.zeitzone = zone; }
  });
  redirect("/k/" + token + "/profil?ok=1");
}

export type SovErgebnis = { fehler?: string; stand?: SovStand; datei?: string; fertig?: boolean } | null;

/** Erst Vorschau, dann Auswahl. Gespeichert wird nichts, bevor der Klient bestätigt. */
export async function importiereSov(_vorher: SovErgebnis, form: FormData): Promise<SovErgebnis> {
  const token = text(form, "token"), f = form.get("datei");
  await klientLies(token);
  const roh = f instanceof File ? (f.size > 500_000 ? "" : await f.text()) : String(f ?? "");
  const r = liesSov(roh);
  if ("fehler" in r) return r;
  if (form.get("bestaetigt") !== "1") return { stand: r.stand, datei: roh };
  await klientSchreibt(token, s => { s.sov_importe = uebernimmSov(s.sov_importe, s.clients[0].id, r.stand, form.getAll("bereich").map(String), form.get("allgemein") === "1", now()); });
  revalidatePath("/k/" + token + "/teilen");
  return { fertig: true };
}

export async function setzeSovTeilen(form: FormData) {
  const token = text(form, "token"), was = text(form, "was"), an = form.get("an") === "1";
  await klientSchreibt(token, s => {
    const x = s.sov_importe[0];
    if (!x) return;
    if (was === "loeschen") s.sov_importe = [];
    else if (was === "allgemein") x.allgemein = an;
    else if (Object.hasOwn(x.bereiche, was)) x.geteilt = an ? [...new Set([...x.geteilt, was as K.AreaKey])] : x.geteilt.filter(k => k !== was);
  }, true);
  revalidatePath("/k/" + token + "/teilen");
}

export async function sendClientMessage(form: FormData) {
  const token = text(form, "token");
  const body = text(form, "body");
  if (!body) return;
  const ein = hatEinwilligung((await klientLies(token)).assessments[0]), not = await notfallIn(body);
  // Ohne Einwilligung wird nichts gespeichert. Die Hilfe kommt trotzdem zuerst.
  if (!ein) zeigeHilfe(token, not);
  await klientSchreibt(token, s => {
    const c = s.clients.find(x => x.access_token === token);
    const id = c && eintragId(s.messages, c.id, text(form, "eingabe_id"), body, newId());
    if (!id) return;
    s.messages.push({ id, client_id: c.id, author: "client", body, sent_at: now(), step: schrittBezug(s, c.id, form), ...(not.length ? { krise: true } : {}) });
  });
  revalidatePath("/k/" + token);
  zeigeHilfe(token, not, "nachricht");
}

/** Texte an den Coach und eigene Notizen werden gespeichert. Stehen Notfallworte darin, kommt die Hilfe zusätzlich und sofort. */
function zeigeHilfe(token: string, not: string[], da?: "nachricht" | "reflexion") {
  if (not.length) redirect("/k/" + encodeURIComponent(token) + "?hilfe=" + not.join(",") + (da ? "&da=" + da : ""));
}

// Reflexion je Schritt (ARC-C25, ARC-C54). Nur der Klient legt an, ändert und löscht.
export async function addReflection(form: FormData) {
  const token = text(form, "token");
  const body = text(form, "body");
  if (!body) return;
  const ein = hatEinwilligung((await klientLies(token)).assessments[0]), not = await notfallIn(body);
  // Ohne Einwilligung wird nichts gespeichert. Die Hilfe kommt trotzdem zuerst.
  if (!ein) zeigeHilfe(token, not);
  await klientSchreibt(token, s => {
    const c = s.clients.find(x => x.access_token === token);
    const st = c && schrittBezug(s, c.id, form);
    const id = st && eintragId(s.step_reflections, c.id, text(form, "eingabe_id"), body, newId());
    if (!id) return;
    s.step_reflections.push({ id, client_id: c.id, program_id: st.program_id, step_id: st.step_id, step_title: st.title, body,
      visibility: leseSichtbarkeit(form.get("visibility")), created_at: now(), updated_at: now(), ...(not.length ? { krise: true } : {}) });
  });
  revalidatePath("/k/" + token);
  zeigeHilfe(token, not, "reflexion");
}

async function aendereReflexion(form: FormData, change: (s: Store, i: number) => void) {
  const token = text(form, "token");
  await klientSchreibt(token, s => {
    const c = s.clients.find(x => x.access_token === token);
    const i = c ? s.step_reflections.findIndex(r => r.id === text(form, "reflection_id") && r.client_id === c.id) : -1;
    if (i >= 0) change(s, i);
  }, true);
  revalidatePath("/k/" + token + "/reflexionen");
}

export async function setReflectionVisibility(form: FormData) {
  await aendereReflexion(form, (s, i) => { Object.assign(s.step_reflections[i], { visibility: leseSichtbarkeit(form.get("visibility")), updated_at: now() }); });
}

export async function deleteReflection(form: FormData) {
  await aendereReflexion(form, (s, i) => { s.step_reflections.splice(i, 1); });
}

/** Seite „Zum Mitbringen“: speichern, übergeben, zurücknehmen oder nach dem Gespräch abschließen. Gibt nicht gespeicherten Text zurück. */
export async function saveSessionPrep(vorher: GespraechErgebnis | null, form: FormData): Promise<GespraechErgebnis | null> {
  const token = text(form, "token");
  const wert = (k: string) => (form.has(k) ? text(form, k) : null);
  // Geprüft wird, was neu dazukam. Sonst käme die Hilfe bei jedem weiteren Speichern derselben Seite.
  const sicht = await klientLies(token), bisher = offeneSeite(sicht.session_preps, sicht.clients[0]?.id);
  const not = await notfallIn(...[...VOR_FELDER, NICHT_SPRECHEN, ...NACH_FELDER].map(f => wert(f.k) ?? "").filter((v, i, l) => v && !Object.values(bisher ?? {}).includes(v) && l.indexOf(v) === i));
  const zeit = now();
  const ergebnis = await klientSchreibt(token, s => {
    const c = s.clients.find(x => x.access_token === token);
    if (!c) return null;
    const vorige = offeneSeite(s.session_preps, c.id)?.id, neu = newId();
    const e = wendeGespraechAn(s.session_preps, c.id, { id: wert("prep_id"), stand: wert("prep_stand"), aktion: text(form, "aktion"), wert }, zeit, neu);
    const seite = not.length && !e.meldung.startsWith("konflikt") ? s.session_preps.find(p => p.id === (vorige ?? neu)) : undefined;
    if (seite) seite.krise = zeit;
    return e;
  });
  if (!ergebnis) return null;
  if (not.length) ergebnis.hilfe = (await kdbLesen(false)).daten.notfall.filter(n => not.includes(n.id));
  revalidatePath("/k/" + token, "layout");
  // Früher nicht gespeicherter Text bleibt stehen, bis der Klient ihn ausblendet.
  const alt = (vorher?.reste ?? []).filter(r => !ergebnis.reste.some(x => x.l === r.l && x.v === r.v));
  return { ...ergebnis, reste: [...alt, ...ergebnis.reste] };
}

const clamp = (v: unknown, lo: number, hi: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
};

export async function rateStep(form: FormData) {
  const token = text(form, "token");
  const rating = text(form, "rating") as Rating;
  if (!["leicht", "passend", "zu_viel"].includes(rating)) return;
  await klientSchreibt(token, s => {
    const c = s.clients.find(x => x.access_token === token);
    // Bewertet wird genau der Abschluss, den die Seite gezeigt hat. Andere Tage behalten ihre Bewertung.
    const comp = c && abschluesseFuer(s.step_completions, c.id, text(form, "program_id"), text(form, "step_id"))
      .find(x => x.completed_at === text(form, "abschluss"));
    if (comp) comp.rating = rating;
  });
  revalidatePath("/k/" + token);
}

export async function completeOnboarding(form: FormData) {
  const token = text(form, "token");
  const areas = AREAS.map(a => ({
    key: a.key,
    satisfaction: clamp(form.get("sat_" + a.key), 1, 10),
    load: clamp(form.get("load_" + a.key), 1, 5),
    note: text(form, "note_" + a.key),
  }));
  const keys = new Set<string>(AREAS.map(a => a.key));
  const focus = form.getAll("focus").map(String).filter(k => keys.has(k)).slice(0, 3) as AreaKey[];
  await klientSchreibt(token, s => {
    const c = s.clients.find(x => x.access_token === token);
    if (!c) return;
    s.onboarding_sessions = s.onboarding_sessions.filter(o => o.client_id !== c.id);
    s.onboarding_sessions.push({ client_id: c.id, completed_at: now(), wish: text(form, "wish"),
      areas, focus_areas: focus, daily_minutes: clamp(form.get("daily_minutes"), 5, 240),
      best_time: text(form, "best_time"), support_style: text(form, "support_style") });
  });
  redirect("/k/" + token);
}

export async function resetOnboarding(form: FormData) {
  const clientId = text(form, "client_id");
  await coachSchreibt(s => { s.onboarding_sessions = s.onboarding_sessions.filter(o => o.client_id !== clientId); });
  revalidatePath("/coach/clients/" + clientId);
}

export async function saveProtocol(form: FormData) {
  const title = text(form, "title");
  if (!title) return;
  const id = text(form, "id") || newId();
  const steps = text(form, "steps").split("\n").map(x => x.trim()).filter(Boolean);
  await coachSchreibt(s => {
    const p = { id, title, when: text(form, "when"), steps, video_url: text(form, "video_url") || null,
      kdb_ref: text(form, "kdb_ref") || null };
    const i = s.acute_protocols.findIndex(x => x.id === id);
    if (i >= 0) s.acute_protocols[i] = p; else s.acute_protocols.push(p);
  });
  revalidatePath("/coach/akut");
}

export async function deleteProtocol(form: FormData) {
  const id = text(form, "id");
  await coachSchreibt(s => { s.acute_protocols = s.acute_protocols.filter(p => p.id !== id); });
  revalidatePath("/coach/akut");
}

/** Material zurückziehen (ARC-NEU-02). Versionen bleiben unverändert, der Klient bekommt den Link nicht mehr. */
export async function zieheMaterial(form: FormData) {
  await coachSchreibt(s => zieheMaterialZurueck(s.material_zurueckgezogen, text(form, "url"), text(form, "grund").slice(0, 200), now()));
  revalidatePath("/", "layout");
}

export async function gibMaterialWiederFrei(form: FormData) {
  await coachSchreibt(s => { s.material_zurueckgezogen = gibMaterialFrei(s.material_zurueckgezogen, text(form, "url")); });
  revalidatePath("/", "layout");
}

export async function startAcute(form: FormData) {
  const token = text(form, "token");
  const protocolId = text(form, "protocol_id");
  // Hilfe gibt es immer. Ohne Einwilligung zeigt die Seite die Schritte, ohne etwas zu speichern.
  if (!hatEinwilligung((await klientLies(token)).assessments[0])) redirect("/k/" + token + "/akut?zeig=" + encodeURIComponent(protocolId));
  const id = newId();
  const ok = await klientSchreibt(token, s => {
    const c = s.clients.find(x => x.access_token === token);
    if (!c || !akutAuswahl(s.acute_protocols).some(p => p.id === protocolId)) return false;
    s.acute_uses.push({ id, client_id: c.id, protocol_id: protocolId, started_at: now(),
      before: clamp(form.get("before"), 0, 10), after: null, note: "", seen_by_coach: false });
    return true;
  });
  if (ok) redirect("/k/" + token + "/akut?use=" + id);
}

export async function finishAcute(form: FormData) {
  const token = text(form, "token");
  const useId = text(form, "use_id");
  await klientSchreibt(token, s => {
    const c = s.clients.find(x => x.access_token === token);
    const u = c && s.acute_uses.find(x => x.id === useId && x.client_id === c.id);
    if (u) { u.after = clamp(form.get("after"), 0, 10); u.note = text(form, "note"); }
  });
  redirect("/k/" + token + "/akut?use=" + useId + "&fertig=1");
}

export async function markAcuteSeen(form: FormData) {
  const clientId = text(form, "client_id");
  await coachSchreibt(s => { s.acute_uses.forEach(u => { if (u.client_id === clientId) u.seen_by_coach = true; }); });
  revalidatePath("/coach/clients/" + clientId);
}

// ---------------------------------------------------------------------------
// Assessment nach Methode 05 und Doc 75 v2.0 (ARC-C01 bis C06, C54, C65)
// ---------------------------------------------------------------------------

const num = (f: FormData, k: string, lo: number, hi: number): number | null => {
  const raw = text(f, k);
  if (raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : null;
};

function assessmentFor(s: { assessments: Assessment[] }, clientId: string): Assessment {
  let a = s.assessments.find(x => x.client_id === clientId);
  if (!a) { a = emptyAssessment(clientId); s.assessments.push(a); }
  return a;
}

const alle = (f: FormData, k: string, erlaubt: readonly string[]) => f.getAll(k).map(String).filter(x => erlaubt.includes(x));

/** Speichert einen Schritt des Klienten-Durchlaufs und geht weiter. Jeder Schritt wird sofort gesichert (fortsetzbar). */
export async function saveAssessmentStep(form: FormData) {
  const token = text(form, "token");
  const key = text(form, "schritt_key");
  const richtung = text(form, "richtung"); // weiter | zurueck | ueberspringen | spaeter | abschicken | vollversion | kurz
  let fehler = "";
  const stufen = key === "stufen" || key.startsWith("area:") ? (await kdbLesen(false)).stufen : null;
  const ok = await klientSchreibt(token, s => {
    const c = s.clients.find(x => x.access_token === token);
    if (!c) return false;
    // Ohne Einwilligung wird nichts gespeichert, auch kein leerer Bogen.
    if (!(key === "e0" ? form.get("einwilligung") === "on" : false) && !s.assessments.find(x => x.client_id === c.id)?.e0.einwilligung) { fehler = "einwilligung"; return true; }
    const a = assessmentFor(s, c.id);
    if (a.status !== "in_arbeit") return true;
    const zurueck = richtung === "zurueck";
    // Nur "Weiter" weist auf Fehlendes hin. Überspringen und Später gehen immer durch.
    const ohneHinweis = zurueck || richtung === "ueberspringen" || richtung === "spaeter";
    const liesStand = (area: K.AreaKey) => {
      const antwort = antwortAus(leseStufe(text(form, "stufe_" + area)), form.getAll("laeuft_" + area).map(String), pfeilerFuer(stufen, area));
      a.stand = { ...a.stand };
      if (antwort) a.stand[area] = antwort; else delete a.stand[area];
    };
    if (key === "e0") {
      a.e0 = { rolle: text(form, "rolle"), einwilligung: form.get("einwilligung") === "on",
        gesundheitsdaten: form.get("gesundheitsdaten") === "on", teilen_standard: form.get("teilen_standard") === "on" };
      if (!a.e0.einwilligung && !zurueck) { fehler = "einwilligung"; return true; }
      for (const ar of K.AREAS) if (!a.areas[ar.key].beantwortet) a.areas[ar.key].teilen = a.e0.teilen_standard;
    } else if (key === "profil") {
      const pp = a.person_profile;
      pp.self_description = text(form, "satz") || null;
      if (richtung === "vorschlag") {
        const v = P.profilVorschlag(pp.self_description ?? "");
        a.person_profile = { ...pp, ...v, life_phase: v.life_phase?.length ? v.life_phase : pp.life_phase, suggested_by: "rule" };
        a.profil_vorschlag_gezeigt = true; a.updated_at = now(); return true;
      }
      const wahl = <T extends string>(k: string, erlaubt: readonly { v: T }[]) => { const x = text(form, k); return erlaubt.some(e => e.v === x) ? x as T : ""; };
      pp.life_phase = alle(form, "life_phase", P.LEBENSPHASEN.map(x => x.id)).slice(0, 2) as P.LifePhase[];
      pp.work_model = wahl("work_model", P.WORK_MODEL);
      pp.age_range = wahl("age_range", P.AGE_RANGE);
      pp.day_place = wahl("day_place", P.DAY_PLACE);
      pp.household = wahl("household", P.HOUSEHOLD);
      const le = wahl("life_event", P.LIFE_EVENT); pp.life_event = le || null;
      pp.free_windows = alle(form, "free_windows", P.FREE_WINDOWS.map(x => x.v));
      pp.work_days = alle(form, "work_days", P.WORK_DAYS.map(x => x.v));
      if (!a.profil_vorschlag_gezeigt) pp.suggested_by = "manual";
      if (!pp.life_phase.length && !ohneHinweis) { fehler = "profil"; return true; }
      if (!zurueck && pp.life_phase.length) pp.confirmed_at = now();
    } else if (key === "fach") {
      for (const q of P.fragenVon(s.coach_profile)) {
        const v = q.art === "mehr" ? form.getAll("f_" + q.id).map(String).join(", ") : text(form, "f_" + q.id);
        if (v) a.fach[q.id] = v; else delete a.fach[q.id];
      }
    } else if (key === "start") {
      const v = text(form, "ausgangslage");
      if (K.AUSGANGSLAGEN.some(x => x.v === v)) a.ausgangslage = v as K.Ausgangslage;
      else if (!ohneHinweis) { fehler = "ausgangslage"; return true; }
      if (a.ausgangslage === "alarm") a.vollversion = false;
    } else if (key === "lage") {
      a.belastung = num(form, "belastung", 0, 10);
      const [fe, fa] = text(form, "feld").split("-").map(Number);
      a.feld = Number.isInteger(fe) && Number.isInteger(fa) && fe >= 0 && fa >= 0 && fe < K.FELD_STUFEN && fa < K.FELD_STUFEN ? { energie: fe, angenehm: fa } : null;
      a.koerper_signal = alle(form, "koerper_signal", K.KOERPER_SIGNAL);
      a.koerper_karte = alle(form, "koerper_karte", K.KOERPER_KARTE);
      a.alarm_angeboten = a.ausgangslage !== "alarm" && (a.belastung ?? 0) >= K.ALARM_SCHWELLE;
    } else if (key === "wechsel_alarm") {
      a.ausgangslage = "alarm"; a.vollversion = false; a.alarm_angeboten = false;
      a.schritt_key = "ort"; a.updated_at = now(); return true;
    } else if (key === "angebot_ablehnen") {
      a.alarm_angeboten = false; a.updated_at = now(); return true;
    } else if (key === "ort") {
      a.e1.wohnort = text(form, "wohnort");
      a.e1.zeitzone = text(form, "zeitzone") || "Europe/Berlin";
      a.e1.kaelte = text(form, "kaelte"); a.e1.hitze = text(form, "hitze");
      const w = text(form, "wetter");
      a.wetter_erlaubt = w === "ja" ? true : w === "nein" ? false : null;
    } else if (key === "dosha_kurz" || key === "dosha_voll") {
      for (const f of KDB.PRAKRITI) {
        if (key === "dosha_kurz" ? !f.kurz : f.kurz) continue;
        const v = text(form, f.id);
        if (v === "vata" || v === "pitta" || v === "kapha") a.prakriti[f.id] = v; else delete a.prakriti[f.id];
      }
      if (key === "dosha_voll") for (const q of KDB.VIKRITI) { const v = num(form, q.id, 0, 3); if (v !== null) a.vikriti[q.id] = v; }
    } else if (key === "zweig_ziel") {
      const area = text(form, "area");
      a.zweig_ziel = { text: text(form, "ziel_text") || text(form, "ziel_beispiel"), area: K.AREAS.some(x => x.key === area) ? area as K.AreaKey : "",
        einheit: text(form, "einheit"), wochen: num(form, "wochen", 1, 104), start: text(form, "start"), ziel: text(form, "zielwert"), tage: num(form, "tage", 1, 7) };
      if (!a.zweig_ziel.text && !ohneHinweis) { fehler = "ziel"; return true; }
    } else if (key === "zweig_baseline") {
      a.zweig_baseline = { besser: alle(form, "besser", K.BASELINE_KACHELN.map(x => x.v)), wann: text(form, "wann"),
        getragen: alle(form, "getragen", K.BASELINE_GETRAGEN), notiz: text(form, "notiz") };
    } else if (key === "probleme") {
      a.zweig_alarm.probleme = alle(form, "problem", [...K.PROBLEME, ...P.PROFIL_PROBLEME].map(x => x.id));
      a.zweig_alarm.top = a.zweig_alarm.top.filter(x => a.zweig_alarm.probleme.includes(x));
      if (!a.zweig_alarm.probleme.length && !ohneHinweis) { fehler = "probleme"; return true; }
    } else if (key === "top3") {
      const top = [1, 2, 3].map(i => text(form, "rang" + i)).filter(x => a.zweig_alarm.probleme.includes(x));
      a.zweig_alarm.top = [...new Set(top)];
      if (!a.zweig_alarm.top.length && !ohneHinweis) { fehler = "top"; return true; }
    } else if (key === "erleichterung") {
      for (const id of a.zweig_alarm.top) { const v = text(form, "e_" + id) || text(form, "eigen_" + id); if (v) a.zweig_alarm.erleichterung[id] = v; }
    } else if (key === "zweig_halten") {
      a.zweig_halten = { gut: alle(form, "gut", K.HALTEN_GUT), non_negotiables: text(form, "non_negotiables"), fruehwarn: alle(form, "fruehwarn", K.FRUEHWARN) };
      if (a.zweig_halten.non_negotiables && !a.e4.non_negotiables) a.e4.non_negotiables = a.zweig_halten.non_negotiables;
    } else if (key === "stufen") {
      if (richtung !== "ueberspringen") gefragteBereiche(a).forEach(liesStand);
    } else if (key === "vertiefen") {
      if (richtung === "vollversion") a.vollversion = true;
      if (richtung === "kurz") a.vollversion = false;
    } else if (key === "e1") {
      a.e1 = { wohnort: text(form, "wohnort"), zeitzone: text(form, "zeitzone") || "Europe/Berlin", kaelte: text(form, "kaelte"), hitze: text(form, "hitze") };
    } else if (key === "e2a") {
      const z: Record<string, number> = {};
      for (const q of K.ZUSTAND) { const v = num(form, "z_" + q.id, 0, q.stufen.length - 1); if (v !== null) z[q.id] = v; }
      a.e2.zustand = z;
      a.e2.zustand_satz = text(form, "zustand_satz");
      a.e2.ausgangslage = text(form, "ausgangslage");
      a.e2.ueberleben = text(form, "ueberleben");
      a.e2.stressoren = alle(form, "stressoren", K.STRESSOREN);
    } else if (key === "e2b") {
      for (const ar of K.AREAS) a.areas[ar.key].last = num(form, "last_" + ar.key, 0, 10);
      a.e2.schlaf_bett = text(form, "schlaf_bett");
      a.e2.schlaf_auf = text(form, "schlaf_auf");
      a.e2.schlaf_qualitaet = num(form, "schlaf_qualitaet", 0, 10);
      if (a.e0.gesundheitsdaten) {
        a.e2.beschwerden = text(form, "beschwerden");
        a.e2.warnzeichen = text(form, "warnzeichen");
        a.e2.behandlung = text(form, "behandlung");
      }
    } else if (key.startsWith("area:")) {
      const ak = key.slice(5) as K.AreaKey;
      const def = K.AREAS.find(x => x.key === ak);
      if (!def) return false;
      const t = a.areas[ak];
      t.g1 = text(form, "g1"); t.g2 = text(form, "g2"); t.g3 = text(form, "g3"); t.g4 = text(form, "g4"); t.g5 = text(form, "g5");
      const sp = text(form, "selbstphase");
      t.selbstphase = sp === "alarm" || sp === "stabil" || sp === "wachstum" ? sp : "";
      t.impulse = Object.fromEntries(def.impulse.map(i => [i.id, text(form, "i_" + i.id)]).filter(([, v]) => v));
      liesStand(ak);
      t.teilen = form.get("teilen") === "on";
      t.beantwortet = Boolean(t.g1 || t.g2 || t.g3 || t.g4 || t.g5 || t.selbstphase);
    } else if (key === "e4") {
      a.e4 = { wochenzeit_min: num(form, "wochenzeit_min", 0, 3000), non_negotiables: text(form, "non_negotiables"),
        praeferenzen: text(form, "praeferenzen"), veraenderungstyp: text(form, "veraenderungstyp") };
    } else if (key === "e5") {
      a.muster = Object.fromEntries(K.MUSTER.map(m => [m.id, text(form, "m_" + m.id)]).filter(([, v]) => v));
    }
    if (richtung === "spaeter") { a.schritt_key = key; a.updated_at = now(); return true; }
    const liste = schritteFuer(a, P.fragenVon(s.coach_profile).length > 0);
    if (richtung === "abschicken" && key === "fertig") {
      a.status = "abgeschlossen"; a.completed_at = now();
      zieleAusZweig(a);
      // Generative Composition, deterministisch: Modul-Vorschlag aus den KDB-Familien des Coach-Profils [D0321] [D0433]
      const fach = P.fachDefs(s.coach_profile?.fachrichtungen ?? []);
      for (const z of a.ziele) if (!z.module) z.module = fach.find(f => f.areas.includes(z.area))?.familien[0] ?? "";
    } else {
      const i = Math.max(0, liste.indexOf(key));
      a.schritt_key = liste[Math.max(0, Math.min(liste.length - 1, i + (zurueck ? -1 : 1)))];
      a.schritt = liste.indexOf(a.schritt_key);
    }
    a.updated_at = now();
    return true;
  }, true);
  if (!ok) return;
  revalidatePath("/k/" + token);
  // Die Auswahl der ersten Seite geht mit zurück, damit ein abgewähltes Teilen nicht still wieder an ist.
  const auswahl = fehler === "einwilligung" && key === "e0" ? "&rolle=" + (text(form, "rolle") === "klient_und_selbst" ? "klient_und_selbst" : "klient") + "&teilen=" + (form.get("teilen_standard") === "on" ? 1 : 0) + "&gesund=" + (form.get("gesundheitsdaten") === "on" ? 1 : 0) : "";
  if (fehler) redirect("/k/" + token + "/assessment?fehler=" + fehler + auswahl);
  redirect("/k/" + token + (richtung === "abschicken" || richtung === "spaeter" ? "" : "/assessment"));
}

/** Aus dem Zweig entstehen Ziel-Kandidaten für den Coach (vorbefüllt, Coach entscheidet). */
function zieleAusZweig(a: Assessment) {
  if (a.ziele.length) return;
  const z = (area: K.AreaKey, ziel: string, warum: string, horizont: Ziel["horizont"], min: number): Ziel => ({
    id: newId(), area, ziel, warum, horizont, domain: "", module: "", voraussetzung: "", unterstuetzung: "", konflikt: "",
    zeit_pro_woche_min: min, entscheidung: "aktiv", status_tag: "USER_REPORTED", created_at: now() });
  if (a.ausgangslage === "alarm") {
    for (const id of a.zweig_alarm.top) {
      const p = [...K.PROBLEME, ...P.PROFIL_PROBLEME].find(x => x.id === id); if (!p) continue;
      a.ziele.push(z(p.area, a.zweig_alarm.erleichterung[id] || "Erleichterung für: " + p.l, p.l, "akut", 35));
    }
  } else if (a.ausgangslage === "ziel" && a.zweig_ziel.text) {
    const g = a.zweig_ziel;
    const mess = g.start || g.ziel ? " von " + (g.start || "?") + " auf " + (g.ziel || "?") + (g.einheit ? " " + g.einheit : "") : "";
    a.ziele.push(z(g.area || "body", g.text + mess + (g.wochen ? " in " + g.wochen + " Wochen" : ""), "Ausgangslage A: Ziel erreichen", "quartal", (g.tage ?? 3) * 20));
  } else if (a.ausgangslage === "baseline") {
    for (const v of a.zweig_baseline.besser.slice(0, 3)) {
      const k = K.BASELINE_KACHELN.find(x => x.v === v)!;
      a.ziele.push(z(k.area, "Zurück zu: " + k.l + (a.zweig_baseline.getragen.length ? " (früher trug: " + a.zweig_baseline.getragen.join(", ") + ")" : ""), "Baseline " + (a.zweig_baseline.wann || ""), "quartal", 70));
    }
  } else if (a.ausgangslage === "halten" && a.zweig_halten.non_negotiables) {
    a.ziele.push(z("rhythm", "Halten: " + a.zweig_halten.non_negotiables, "Frühwarnzeichen: " + a.zweig_halten.fruehwarn.join(", "), "vision", 30));
  }
}

/** Klient springt gezielt zu einem Schritt (Übersicht im Durchlauf). */
export async function gotoAssessmentStep(form: FormData) {
  const token = text(form, "token");
  const key = text(form, "schritt_key");
  await klientSchreibt(token, s => {
    const c = s.clients.find(x => x.access_token === token);
    const a = c && s.assessments.find(x => x.client_id === c.id);
    if (a && a.status === "in_arbeit" && schritteFuer(a, P.fragenVon(s.coach_profile).length > 0).includes(key) && (key === "e0" || a.e0.einwilligung)) a.schritt_key = key;
  }, true);
  redirect("/k/" + token + "/assessment");
}

/** Coach: Phase S/O/W, Begründung und Vision je Area (ARC-C03). */
export async function saveCoachArea(form: FormData) {
  const clientId = text(form, "client_id");
  const ak = text(form, "area") as K.AreaKey;
  await coachSchreibt(s => {
    const a = s.assessments.find(x => x.client_id === clientId);
    if (!a || !a.coach[ak]) return;
    const ph = text(form, "phase");
    a.coach[ak] = { phase: ph === "S" || ph === "O" || ph === "W" ? ph : "", begruendung: text(form, "begruendung"), vision_3j: text(form, "vision_3j") };
    a.updated_at = now();
  });
  revalidatePath("/coach/clients/" + clientId);
}

/** Regeln aus Methode 05: max. 3 aktive Ziele je Area, W-Area nur Minimalziel solange eine S-Area existiert. */
function zielRegelVerstoss(a: Assessment, z: Ziel): string {
  if (z.entscheidung !== "aktiv") return "";
  const aktiv = a.ziele.filter(x => x.area === z.area && x.entscheidung === "aktiv" && x.id !== z.id).length;
  if (aktiv >= K.MAX_AKTIVE_ZIELE_JE_AREA) return "max3";
  const hatS = K.AREAS.some(ar => a.coach[ar.key].phase === "S");
  if (hatS && a.coach[z.area].phase === "W" && z.zeit_pro_woche_min > K.W_MINIMALZIEL_MIN_PRO_TAG * 7) return "wminimal";
  return "";
}

export async function saveZiel(form: FormData) {
  const clientId = text(form, "client_id");
  const id = text(form, "id") || newId();
  const ziel = text(form, "ziel");
  const area = text(form, "area") as K.AreaKey;
  if (!ziel) redirect("/coach/clients/" + clientId + "?tab=ziele&fehler=leer#area-" + area);
  const fehler = await coachSchreibt(s => {
    const a = s.assessments.find(x => x.client_id === clientId);
    if (!a || !a.coach[area]) return "status";
    const ent = text(form, "entscheidung");
    const hz = text(form, "horizont");
    const st = text(form, "status_tag");
    const z: Ziel = {
      id, area, ziel, warum: text(form, "warum"),
      horizont: hz === "akut" || hz === "vision" ? hz : "quartal",
      domain: text(form, "domain"), module: text(form, "module"), voraussetzung: text(form, "voraussetzung"),
      unterstuetzung: text(form, "unterstuetzung"), konflikt: text(form, "konflikt"),
      zeit_pro_woche_min: num(form, "zeit_pro_woche_min", 0, 3000) ?? 0,
      entscheidung: ent === "aktiv" || ent === "verworfen" ? ent : "spaeter",
      status_tag: st === "VERIFIED" || st === "UNKNOWN" ? st : "USER_REPORTED",
      created_at: a.ziele.find(x => x.id === id)?.created_at ?? now(),
    };
    const f = zielRegelVerstoss(a, z);
    if (f) return f;
    const i = a.ziele.findIndex(x => x.id === id);
    if (i >= 0) a.ziele[i] = z; else a.ziele.push(z);
    a.updated_at = now();
    return "";
  });
  revalidatePath("/coach/clients/" + clientId);
  redirect("/coach/clients/" + clientId + "?tab=ziele" + (fehler ? "&fehler=" + fehler : "") + "#area-" + area);
}

/** Coach-Freigabe: erzeugt die erste Journey (Programm) aus den aktiven Zielen und weist sie zu (ARC-C06). */
export async function freigebenAssessment(form: FormData) {
  const clientId = text(form, "client_id");
  const pid = newId();
  let fehler = "";
  await coachSchreibt(s => {
    const a = s.assessments.find(x => x.client_id === clientId);
    const c = s.clients.find(x => x.id === clientId);
    if (!a || !c || a.status === "in_arbeit") { fehler = "status"; return; }
    const aktiv = a.ziele.filter(z => z.entscheidung === "aktiv");
    if (!aktiv.length) { fehler = "keineziele"; return; }
    const kap = Math.floor((a.e4.wochenzeit_min ?? 0) * (1 - K.KAPAZITAET_PUFFER));
    const last = aktiv.reduce((n, z) => n + z.zeit_pro_woche_min, 0);
    if (a.e4.wochenzeit_min !== null && last > kap) { fehler = "kapazitaet"; return; }
    const order = (z: Ziel) => (a.coach[z.area].phase === "S" ? 0 : a.coach[z.area].phase === "O" ? 1 : 2) * 10 + K.AREAS.findIndex(x => x.key === z.area);
    // Im Alarm gilt die Reihenfolge des Klienten (Platz 1 zuerst) [D0152]; sonst S vor O vor W.
    const sortiert = a.ausgangslage === "alarm" ? aktiv : [...aktiv].sort((x, y) => order(x) - order(y));
    // Phasen der Journey folgen der Reihenfolge der Ziele: im Alarm eine Woche, sonst S, O, dann der Rest.
    const phasen: Phase[] = [];
    const phaseFuer = (z: Ziel) => {
      const ph = a.coach[z.area].phase;
      const titel = a.ausgangslage === "alarm" ? "Woche 1" : ph === "S" ? "Stabilisieren" : ph === "O" ? "Ordnen" : sortiert.some(x => !a.coach[x.area].phase) ? "Weitere Ziele" : "Wachsen";
      let p = phasen.find(x => x.title === titel);
      if (!p) { p = { id: newId(), title: titel, goal: "" }; phasen.push(p); }
      return p.id;
    };
    const steps: Step[] = sortiert.map(z => ({
      id: newId(), title: z.ziel, phase_id: phaseFuer(z), cadence: "taeglich", area: z.area,
      body: [K.AREAS.find(x => x.key === z.area)!.label + " · Phase " + (a.coach[z.area].phase || "offen"), z.warum && "Warum: " + z.warum, z.unterstuetzung && "Unterstützung: " + z.unterstuetzung].filter(Boolean).join("\n"),
      video_url: null, minutes: z.zeit_pro_woche_min ? Math.max(1, Math.round(z.zeit_pro_woche_min / 7)) : null,
    }));
    const inhalt: JourneyInhalt = { title: "Journey v1 für " + c.name.split(" ")[0], description: "Aus dem Assessment vom " + new Date(a.completed_at ?? now()).toLocaleDateString("de-DE") + ", freigegeben vom Coach.", phases: phasen, steps };
    const b = s.betreuung.find(x => x.client_id === clientId);
    if (b) s.journey_besitzer[pid] = b.coach;
    s.programs.push({ id: pid, created_at: now(), version: 1, ...inhaltKopie(inhalt) });
    legeVersionAn(s, pid, 1, inhalt);
    s.assignments.push({ id: newId(), client_id: clientId, program_id: pid, version: 1, ...abJetzt(1) });
    a.status = "freigegeben"; a.freigegeben_at = now(); a.journey_program_id = pid; a.updated_at = now();
  });
  redirect("/coach/clients/" + clientId + "?tab=" + (fehler ? "ziele&fehler=" + fehler : "journey"));
}

/** Coach öffnet das Assessment erneut für den Klienten (keine Daten werden gelöscht). */
export async function reopenAssessment(form: FormData) {
  const clientId = text(form, "client_id");
  await coachSchreibt(s => {
    const a = s.assessments.find(x => x.client_id === clientId);
    if (a && a.status === "abgeschlossen") { a.status = "in_arbeit"; a.schritt_key = "fertig"; a.schritt = SCHRITTE.length - 1; a.updated_at = now(); }
  });
  revalidatePath("/coach/clients/" + clientId);
}

/** Private Coach-Notizen (ARC-C12). */
export async function addCoachNote(form: FormData) {
  const clientId = text(form, "client_id");
  const body = text(form, "body");
  if (!body) return;
  await coachSchreibt(s => { s.coach_notes.push({ id: newId(), client_id: clientId, body, created_at: now() }); });
  redirect("/coach/clients/" + clientId + "?tab=notizen");
}

/** Fragenbank: an- und abwählen, eigene ergänzen (ARC-NEU-21). Wirkt bei allen, die den Fragebogen noch ausfüllen. */
export async function speichereFragen(form: FormData) {
  const an = new Set(form.getAll("frage").map(String)), neu = text(form, "eigene").slice(0, 300);
  await coachSchreibt(s => {
    const p = s.coach_profile;
    if (!p) return;
    p.fragen_aus = P.fachFragenFuer(p.fachrichtungen).map(q => q.id).filter(id => !an.has(id));
    p.eigene_fragen = (p.eigene_fragen ?? []).map(q => ({ ...q, weg: !an.has(q.id) }));
    if (neu) p.eigene_fragen.push({ id: "eigen-" + newId(), frage: neu });
    p.updated_at = now();
  });
  redirect("/coach/profil?fragen=1#fragen");
}

/** Vereinbarung bei der Aufnahme (ARC-NEU-23). Arcava hält nur fest, was der Coach angibt, und prüft keinen Vertrag. */
export async function setzeVereinbarung(form: FormData) {
  const id = text(form, "client_id"), stand = text(form, "stand");
  await coachSchreibt(s => {
    const c = s.clients.find(x => x.id === id);
    if (c && (stand === "liegt_vor" || stand === "nicht_noetig")) c.vereinbarung = { stand, am: now(), notiz: text(form, "notiz").slice(0, 200) };
    else if (c && stand === "offen") delete c.vereinbarung;
  });
  revalidatePath("/coach/clients/" + id);
}

/** Einwilligung widerrufen oder wieder geben (ARC-NEU-37). */
export async function setzeEinwilligung(form: FormData) {
  const token = text(form, "token"), an = form.get("an") === "1";
  await klientSchreibt(token, s => {
    const a = s.assessments[0];
    if (!a || a.e0.einwilligung === an) return;
    a.e0.einwilligung = an;
    a.e0.widerrufen_am = an ? null : now();
  }, true);
  revalidatePath("/k/" + token, "layout");
  redirect("/k/" + token + "/teilen");
}

/** P1 Coach-Profil speichern (Doc 75A v1.2). */
export async function saveCoachProfil(form: FormData) {
  const fr = form.getAll("fachrichtung").map(String).filter(x => P.FACHRICHTUNGEN.some(f => f.v === x)) as P.Fachrichtung[];
  if (!fr.length) redirect("/coach/profil?fehler=fach");
  await coachSchreibt(s => {
    s.coach_profile = { ...s.coach_profile, name: text(form, "name"), praxis: text(form, "praxis"), fachrichtungen: fr,
      zielgruppen: form.getAll("zielgruppe").map(String), zielgruppe_text: text(form, "zielgruppe_text"),
      methoden: text(form, "methoden"), tabellen_version: P.PROFIL_VERSION, updated_at: now() };
  });
  redirect("/coach/profil?gespeichert=1");
}
