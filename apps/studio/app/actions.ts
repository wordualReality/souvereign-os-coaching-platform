"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AREAS, newId, newToken, now, write, type AreaKey, type Rating } from "@/lib/store";
import { youtubeId } from "@/lib/youtube";
import * as K from "@/lib/katalog";
import { emptyAssessment, SCHRITTE, type Assessment, type Ziel } from "@/lib/store";


const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function createClient(form: FormData) {
  const name = text(form, "name");
  if (!name) return;
  const id = newId();
  await write(s => {
    s.clients.push({ id, name, email: text(form, "email"), goal: text(form, "goal"),
      access_token: newToken(), created_at: now() });
  });
  redirect("/coach/clients/" + id);
}

export async function createProgram(form: FormData) {
  const title = text(form, "title");
  if (!title) return;
  const id = newId();
  await write(s => {
    s.programs.push({ id, title, description: text(form, "description"), steps: [], created_at: now() });
  });
  redirect("/coach/programs/" + id);
}

export async function addStep(form: FormData) {
  const programId = text(form, "program_id");
  const title = text(form, "title");
  if (!title) return;
  const url = text(form, "video_url");
  const minutes = Number(text(form, "minutes"));
  await write(s => {
    const p = s.programs.find(x => x.id === programId);
    if (!p) throw new Error("Programm nicht gefunden");
    p.steps.push({ id: newId(), title, body: text(form, "body"),
      video_url: url && youtubeId(url) ? url : url || null,
      minutes: Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : null });
  });
  revalidatePath("/coach/programs/" + programId);
}

export async function removeStep(form: FormData) {
  const programId = text(form, "program_id");
  const stepId = text(form, "step_id");
  await write(s => {
    const p = s.programs.find(x => x.id === programId);
    if (p) p.steps = p.steps.filter(st => st.id !== stepId);
  });
  revalidatePath("/coach/programs/" + programId);
}

export async function assignProgram(form: FormData) {
  const clientId = text(form, "client_id");
  const programId = text(form, "program_id");
  if (!programId) return;
  await write(s => {
    if (!s.clients.some(c => c.id === clientId) || !s.programs.some(p => p.id === programId)) return;
    if (s.assignments.some(a => a.client_id === clientId && a.program_id === programId)) return;
    s.assignments.push({ id: newId(), client_id: clientId, program_id: programId, assigned_at: now() });
  });
  revalidatePath("/coach/clients/" + clientId);
}

export async function sendCoachMessage(form: FormData) {
  const clientId = text(form, "client_id");
  const body = text(form, "body");
  if (!body) return;
  await write(s => {
    s.messages.push({ id: newId(), client_id: clientId, author: "coach", body, sent_at: now() });
  });
  revalidatePath("/coach/clients/" + clientId);
}

// Klientenseite: Zugriff nur über den persönlichen Link-Token.
export async function toggleStep(form: FormData) {
  const token = text(form, "token");
  const programId = text(form, "program_id");
  const stepId = text(form, "step_id");
  await write(s => {
    const c = s.clients.find(x => x.access_token === token);
    if (!c || !s.assignments.some(a => a.client_id === c.id && a.program_id === programId)) return;
    const i = s.step_completions.findIndex(x => x.client_id === c.id && x.program_id === programId && x.step_id === stepId);
    if (i >= 0) s.step_completions.splice(i, 1);
    else s.step_completions.push({ client_id: c.id, program_id: programId, step_id: stepId,
      completed_at: now(), note: text(form, "note") });
  });
  revalidatePath("/k/" + token);
}

export async function sendClientMessage(form: FormData) {
  const token = text(form, "token");
  const body = text(form, "body");
  if (!body) return;
  await write(s => {
    const c = s.clients.find(x => x.access_token === token);
    if (!c) return;
    s.messages.push({ id: newId(), client_id: c.id, author: "client", body, sent_at: now() });
  });
  revalidatePath("/k/" + token);
}

const clamp = (v: unknown, lo: number, hi: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
};

export async function rateStep(form: FormData) {
  const token = text(form, "token");
  const rating = text(form, "rating") as Rating;
  if (!["leicht", "passend", "zu_viel"].includes(rating)) return;
  await write(s => {
    const c = s.clients.find(x => x.access_token === token);
    const comp = c && s.step_completions.find(x => x.client_id === c.id
      && x.program_id === text(form, "program_id") && x.step_id === text(form, "step_id"));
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
  await write(s => {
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
  await write(s => { s.onboarding_sessions = s.onboarding_sessions.filter(o => o.client_id !== clientId); });
  revalidatePath("/coach/clients/" + clientId);
}

export async function saveProtocol(form: FormData) {
  const title = text(form, "title");
  if (!title) return;
  const id = text(form, "id") || newId();
  const steps = text(form, "steps").split("\n").map(x => x.trim()).filter(Boolean);
  await write(s => {
    const p = { id, title, when: text(form, "when"), steps, video_url: text(form, "video_url") || null,
      kdb_ref: text(form, "kdb_ref") || null };
    const i = s.acute_protocols.findIndex(x => x.id === id);
    if (i >= 0) s.acute_protocols[i] = p; else s.acute_protocols.push(p);
  });
  revalidatePath("/coach/akut");
}

export async function deleteProtocol(form: FormData) {
  const id = text(form, "id");
  await write(s => { s.acute_protocols = s.acute_protocols.filter(p => p.id !== id); });
  revalidatePath("/coach/akut");
}

export async function startAcute(form: FormData) {
  const token = text(form, "token");
  const protocolId = text(form, "protocol_id");
  const id = newId();
  const ok = await write(s => {
    const c = s.clients.find(x => x.access_token === token);
    if (!c || !s.acute_protocols.some(p => p.id === protocolId)) return false;
    s.acute_uses.push({ id, client_id: c.id, protocol_id: protocolId, started_at: now(),
      before: clamp(form.get("before"), 0, 10), after: null, note: "", seen_by_coach: false });
    return true;
  });
  if (ok) redirect("/k/" + token + "/akut?use=" + id);
}

export async function finishAcute(form: FormData) {
  const token = text(form, "token");
  const useId = text(form, "use_id");
  await write(s => {
    const c = s.clients.find(x => x.access_token === token);
    const u = c && s.acute_uses.find(x => x.id === useId && x.client_id === c.id);
    if (u) { u.after = clamp(form.get("after"), 0, 10); u.note = text(form, "note"); }
  });
  redirect("/k/" + token + "/akut?use=" + useId + "&fertig=1");
}

export async function markAcuteSeen(form: FormData) {
  const clientId = text(form, "client_id");
  await write(s => { s.acute_uses.forEach(u => { if (u.client_id === clientId) u.seen_by_coach = true; }); });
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

/** Speichert einen Schritt des Klienten-Durchlaufs und geht weiter. Jeder Schritt wird sofort gesichert (fortsetzbar). */
export async function saveAssessmentStep(form: FormData) {
  const token = text(form, "token");
  const schritt = Number(text(form, "schritt"));
  const richtung = text(form, "richtung"); // weiter | zurueck | abschicken
  const key = SCHRITTE[schritt];
  let fehler = "";
  const ok = await write(s => {
    const c = s.clients.find(x => x.access_token === token);
    if (!c || !key) return false;
    const a = assessmentFor(s, c.id);
    if (a.status !== "in_arbeit") return true;
    if (key === "e0") {
      a.e0 = { rolle: text(form, "rolle"), einwilligung: form.get("einwilligung") === "on",
        gesundheitsdaten: form.get("gesundheitsdaten") === "on", teilen_standard: form.get("teilen_standard") === "on" };
      if (!a.e0.einwilligung && richtung !== "zurueck") { fehler = "einwilligung"; return true; }
      for (const ar of K.AREAS) if (!a.areas[ar.key].beantwortet) a.areas[ar.key].teilen = a.e0.teilen_standard;
    } else if (key === "e1") {
      a.e1 = { wohnort: text(form, "wohnort"), zeitzone: text(form, "zeitzone") || "Europe/Berlin",
        kaelte: text(form, "kaelte"), hitze: text(form, "hitze") };
    } else if (key === "e2a") {
      const z: Record<string, number> = {};
      for (const q of K.ZUSTAND) { const v = num(form, "z_" + q.id, 0, q.stufen.length - 1); if (v !== null) z[q.id] = v; }
      a.e2.zustand = z;
      a.e2.zustand_satz = text(form, "zustand_satz");
      a.e2.ausgangslage = text(form, "ausgangslage");
      a.e2.ueberleben = text(form, "ueberleben");
      a.e2.stressoren = form.getAll("stressoren").map(String).filter(x => (K.STRESSOREN as readonly string[]).includes(x));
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
      const def = K.AREAS.find(x => x.key === ak)!;
      const t = a.areas[ak];
      t.g1 = text(form, "g1"); t.g2 = text(form, "g2"); t.g3 = text(form, "g3"); t.g4 = text(form, "g4"); t.g5 = text(form, "g5");
      const sp = text(form, "selbstphase");
      t.selbstphase = sp === "alarm" || sp === "stabil" || sp === "wachstum" ? sp : "";
      t.impulse = Object.fromEntries(def.impulse.map(i => [i.id, text(form, "i_" + i.id)]).filter(([, v]) => v));
      t.teilen = form.get("teilen") === "on";
      t.beantwortet = Boolean(t.g1 || t.g2 || t.g3 || t.g4 || t.g5 || t.selbstphase);
    } else if (key === "e4") {
      a.e4 = { wochenzeit_min: num(form, "wochenzeit_min", 0, 3000), non_negotiables: text(form, "non_negotiables"),
        praeferenzen: text(form, "praeferenzen"), veraenderungstyp: text(form, "veraenderungstyp") };
    }
    if (richtung === "abschicken" && key === "fertig") {
      a.status = "abgeschlossen"; a.completed_at = now();
    } else {
      a.schritt = Math.max(0, Math.min(SCHRITTE.length - 1, schritt + (richtung === "zurueck" ? -1 : 1)));
    }
    a.updated_at = now();
    return true;
  });
  if (!ok) return;
  revalidatePath("/k/" + token);
  if (fehler) redirect("/k/" + token + "/assessment?s=" + schritt + "&fehler=" + fehler);
  redirect("/k/" + token + (richtung === "abschicken" ? "" : "/assessment"));
}

/** Klient springt gezielt zu einem Schritt (Übersicht im Durchlauf). */
export async function gotoAssessmentStep(form: FormData) {
  const token = text(form, "token");
  const schritt = Number(text(form, "schritt"));
  await write(s => {
    const c = s.clients.find(x => x.access_token === token);
    const a = c && s.assessments.find(x => x.client_id === c.id);
    if (a && a.status === "in_arbeit" && schritt >= 0 && schritt < SCHRITTE.length) {
      if (schritt === 0 || a.e0.einwilligung) a.schritt = schritt;
    }
  });
  redirect("/k/" + token + "/assessment");
}

/** Coach: Phase S/O/W, Begründung und Vision je Area (ARC-C03). */
export async function saveCoachArea(form: FormData) {
  const clientId = text(form, "client_id");
  const ak = text(form, "area") as K.AreaKey;
  await write(s => {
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
  const fehler = await write(s => {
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
  await write(s => {
    const a = s.assessments.find(x => x.client_id === clientId);
    const c = s.clients.find(x => x.id === clientId);
    if (!a || !c || a.status === "in_arbeit") { fehler = "status"; return; }
    const aktiv = a.ziele.filter(z => z.entscheidung === "aktiv");
    if (!aktiv.length) { fehler = "keineziele"; return; }
    const kap = Math.floor((a.e4.wochenzeit_min ?? 0) * (1 - K.KAPAZITAET_PUFFER));
    const last = aktiv.reduce((n, z) => n + z.zeit_pro_woche_min, 0);
    if (last > kap) { fehler = "kapazitaet"; return; }
    const order = (z: Ziel) => (a.coach[z.area].phase === "S" ? 0 : a.coach[z.area].phase === "O" ? 1 : 2) * 10 + K.AREAS.findIndex(x => x.key === z.area);
    const steps = [...aktiv].sort((x, y) => order(x) - order(y)).map(z => ({
      id: newId(), title: z.ziel,
      body: [K.AREAS.find(x => x.key === z.area)!.label + " · Phase " + (a.coach[z.area].phase || "offen"), z.warum && "Warum: " + z.warum, z.unterstuetzung && "Unterstützung: " + z.unterstuetzung].filter(Boolean).join("\n"),
      video_url: null, minutes: z.zeit_pro_woche_min ? Math.max(1, Math.round(z.zeit_pro_woche_min / 7)) : null,
    }));
    s.programs.push({ id: pid, title: "Journey v1 für " + c.name.split(" ")[0], description: "Aus dem Assessment vom " + new Date(a.completed_at ?? now()).toLocaleDateString("de-DE") + ", freigegeben vom Coach.", steps, created_at: now() });
    s.assignments.push({ id: newId(), client_id: clientId, program_id: pid, assigned_at: now() });
    a.status = "freigegeben"; a.freigegeben_at = now(); a.journey_program_id = pid; a.updated_at = now();
  });
  redirect("/coach/clients/" + clientId + "?tab=" + (fehler ? "ziele&fehler=" + fehler : "journey"));
}

/** Coach öffnet das Assessment erneut für den Klienten (keine Daten werden gelöscht). */
export async function reopenAssessment(form: FormData) {
  const clientId = text(form, "client_id");
  await write(s => {
    const a = s.assessments.find(x => x.client_id === clientId);
    if (a && a.status === "abgeschlossen") { a.status = "in_arbeit"; a.schritt = SCHRITTE.length - 1; a.updated_at = now(); }
  });
  revalidatePath("/coach/clients/" + clientId);
}

/** Private Coach-Notizen (ARC-C12). */
export async function addCoachNote(form: FormData) {
  const clientId = text(form, "client_id");
  const body = text(form, "body");
  if (!body) return;
  await write(s => { s.coach_notes.push({ id: newId(), client_id: clientId, body, created_at: now() }); });
  redirect("/coach/clients/" + clientId + "?tab=notizen");
}
