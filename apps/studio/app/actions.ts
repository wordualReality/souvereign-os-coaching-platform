"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AREAS, newId, newToken, now, write, type AreaKey, type Rating } from "@/lib/store";
import { youtubeId } from "@/lib/youtube";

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
