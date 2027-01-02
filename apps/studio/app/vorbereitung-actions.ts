"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { notfallIn } from "@/lib/kdb/erst";
import { musterFuer, type Muster } from "@/lib/muster";
import { assignedPrograms, newId, now, zeitFuer, type Store } from "@/lib/store";
import { leseWennDann, leseZeilen } from "@/lib/vorbereitung";
import { klientLies, klientSchreibt } from "@/lib/zugriff";

const text = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const fertig = (token: string) => revalidatePath("/k/" + token, "layout");
const schrittDa = (s: Store, programId: string, stepId: string) => assignedPrograms(s, s.clients[0].id).some(x => x.program.id === programId && x.program.steps.some(st => st.id === stepId));

/** „Vorbereitet“ am Schritt. Zurücknehmen löscht alle Haken zu diesem Schritt. */
export async function hakeVorbereitung(form: FormData) {
  const token = text(form, "token"), program_id = text(form, "program_id"), step_id = text(form, "step_id"), an = text(form, "an") === "1";
  await klientSchreibt(token, s => {
    if (!schrittDa(s, program_id, step_id)) return;
    const client_id = s.clients[0].id;
    if (an) s.vorbereitet.push({ id: newId(), client_id, program_id, step_id, am: now() });
    else s.vorbereitet = s.vorbereitet.filter(x => x.program_id !== program_id || x.step_id !== step_id);
  });
  fertig(token);
}

/** Eigene Fassung von Vorbereitung und Satz. Notfallworte gehen vor, dann wird nichts gespeichert. */
export async function passeAn(form: FormData) {
  const token = text(form, "token"), program_id = text(form, "program_id"), step_id = text(form, "step_id"), zurueck = text(form, "was") === "zurueck";
  const roh = text(form, "vorbereitung", 600), wenn = text(form, "wenn"), dann = text(form, "dann");
  await klientLies(token);
  const not = zurueck ? [] : await notfallIn(roh, wenn, dann);
  if (not.length) redirect("/k/" + encodeURIComponent(token) + "?hilfe=" + not.join(","));
  await klientSchreibt(token, s => {
    if (!schrittDa(s, program_id, step_id)) return;
    const client_id = s.clients[0].id;
    s.schritt_anpassungen = s.schritt_anpassungen.filter(x => x.program_id !== program_id || x.step_id !== step_id);
    if (!zurueck) s.schritt_anpassungen.push({ client_id, program_id, step_id, vorbereitung: leseZeilen(roh), wenn_dann: leseWennDann(wenn, dann), am: now() });
  });
  fertig(token);
}

/** „Stimmt“, „Stimmt nicht“, teilen und nicht mehr teilen. Die Zahlen rechnet der Server, das Formular nennt nur das Paar. */
export async function antworteMuster(form: FormData) {
  const token = text(form, "token"), x = text(form, "x"), y = text(form, "y"), was = text(form, "was");
  await klientSchreibt(token, s => {
    const c = s.clients[0], alt = s.muster.find(m => m.x === x && m.y === y);
    const jetzt: Muster | undefined = musterFuer({ clientId: c.id, assignments: s.assignments, versionen: s.journey_versions, completions: s.step_completions, anfragen: s.kdb_anfragen, antworten: s.fenster_antworten, zeit: zeitFuer(s, c.id) }).find(m => m.x === x && m.y === y);
    if (was === "privat") { if (alt) alt.geteilt = false; return; }
    if (!jetzt) return;
    const neu = { ...jetzt, id: alt?.id ?? newId(), client_id: c.id, antwort: was === "nein" ? "nein" as const : "stimmt" as const, geteilt: was === "teilen", am: now() };
    if (alt) Object.assign(alt, neu); else s.muster.push(neu);
  });
  fertig(token);
}
