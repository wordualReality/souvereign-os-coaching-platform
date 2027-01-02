"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { schliesseSchrittAb } from "@/lib/abschluss";
import { setzeHaken } from "@/lib/anfrage";
import { ERINNERUNG, GENUG, MELDUNG, leseAntwort, leseUhr, MAX_COACHFRAGEN, standardWahl, WAHL, type FensterWahl } from "@/lib/fenster";
import { fensterFuer } from "@/lib/fensterlage";
import { abschluesseFuer } from "@/lib/fortschritt";
import { notfallIn } from "@/lib/kdb/erst";
import { fensterDer, TOENE } from "@/lib/meldung";
import { meldungWahlFuer } from "@/lib/meldunglage";
import { aus, BEWERTUNG, ERFUELLT } from "@/lib/reize";
import { rhythmusFuer, tagVon } from "@/lib/rhythmus";
import { newId, now, programInVersion, zeitFuer, type Rating, type Store } from "@/lib/store";
import { coachSchreibt, klientLies, klientSchreibt } from "@/lib/zugriff";

const text = (f: FormData, k: string, laenge = 300) => String(f.get(k) ?? "").trim().slice(0, laenge);
const daheim = (token: string) => "/k/" + encodeURIComponent(token);
const fertig = (token: string) => revalidatePath("/k/" + token, "layout");

function bewerte(s: Store, clientId: string, programId: string, stepId: string, rating: Rating) {
  const a = s.assignments.find(x => x.client_id === clientId && x.program_id === programId), st = a && programInVersion(s, programId, a.version)?.steps.find(x => x.id === stepId);
  const letzter = st && rhythmusFuer(st.cadence, abschluesseFuer(s.step_completions, clientId, programId, stepId), zeitFuer(s, clientId), st.pro_woche).letzter;
  if (letzter) letzter.rating = rating;
}

/** Antwort, „heute nicht“ oder „Reicht für heute“. Angenommen wird nur, was gerade gefragt ist. */
export async function beantworte(form: FormData) {
  const token = text(form, "token", 200), frage = text(form, "frage", 200), was = text(form, "was"), werte = form.getAll("wert").map(String);
  if (was === "antwort" && werte[0]) {
    // Notfallworte gehen vor: Hilfe steht sofort da, gespeichert wird nichts.
    await klientLies(token);
    const not = await notfallIn(werte[0]);
    if (not.length) redirect(daheim(token) + "?hilfe=" + not.join(","));
  }
  await klientSchreibt(token, s => {
    const c = s.clients[0], f = fensterFuer(s, c.id), k = f?.fragen.find(x => x.frage === frage);
    if (!f || !k) return;
    const merke = (id: string, wortlaut: string, wert: string) => s.fenster_antworten.push({ id: newId(), client_id: c.id, tag: f.lage.tag, fenster: f.lage.fenster, frage: id, text: wortlaut, wert, am: now() });
    if (was === "genug") return merke(GENUG, "", "");
    if (was === "nie") { const w = wahlFuer(s, c.id); w.stumm.push(k.frage); return merke(k.frage, k.text, ""); }
    if (was === "heute_nicht") return merke(k.frage, k.text, "");
    const wert = leseAntwort(k, werte);
    if (wert === null) return;
    // Was schon einen eigenen Platz hat, wird dort gespeichert und hier nur als beantwortet vermerkt.
    if (k.frage === "getan") for (const v of wert.split(",")) {
      const [art, a, b] = v.split(":");
      if (art === "s") schliesseSchrittAb(s, c.id, a, b);
      if (art === "t") setzeHaken(s.kdb_anfragen.find(x => x.id === a && x.client_id === c.id), b, f.lage.tag, true, now());
    }
    if (k.frage === "vorbereitung") for (const v of wert.split(",")) { const [art, a, b] = v.split(":"); if (art === "v") s.vorbereitet.push({ id: newId(), client_id: c.id, program_id: a, step_id: b, am: now() }); }
    if (k.frage.startsWith("war:")) { const [, p, st] = k.frage.split(":"); bewerte(s, c.id, p, st, wert as Rating); }
    if (k.frage.startsWith("reiz:")) { const r = s.reize.find(x => "reiz:" + x.id === k.frage && x.client_id === c.id); if (r) { r.erfuellt = aus(ERFUELLT, wert); r.bewertung = aus(BEWERTUNG, text(form, "zusatz")); } }
    merke(k.frage, k.text, k.sicht === "wie_sonst" || k.frage === "vorbereitung" ? "" : wert);
  });
  fertig(token);
  redirect(daheim(token) + (frage === "zustand" && werte[0] === "1" ? "?schwer=1" : "") + "#kurz");
}

const wahlFuer = (s: Store, clientId: string): FensterWahl => {
  let w = s.fenster_wahl.find(x => x.client_id === clientId);
  if (!w) s.fenster_wahl.push(w = standardWahl(clientId));
  return w;
};

export async function speichereFensterWahl(form: FormData) {
  const token = text(form, "token", 200), fenster = WAHL.find(w => w.v === text(form, "fenster"))?.v, was = text(form, "was_brauchst", 120), um = leseUhr(text(form, "um"));
  const ton = TOENE.find(x => x.v === text(form, "ton"))?.v, meldungUm = leseUhr(text(form, "meldung_um")), tags = (u: string) => u >= "07:00" && u < "22:00";
  await klientSchreibt(token, s => {
    const w = wahlFuer(s, s.clients[0].id);
    if (fenster) w.fenster = fenster;
    w.erinnerung = was && um && tags(um) ? { was, um } : null;
    const bisher = meldungWahlFuer(s, s.clients[0].id);
    if (ton) w.meldung = { an: form.get("meldung") === "an", um: meldungUm && tags(meldungUm) ? meldungUm : bisher.um, ton };
  });
  fertig(token);
  redirect(daheim(token) + "/fragen?ok=" + (was && !um ? "zeit" : (um && !tags(um)) || (meldungUm && !tags(meldungUm)) ? "nacht" : "1"));
}

export async function wiederFragen(form: FormData) {
  const token = text(form, "token", 200), frage = text(form, "frage", 200);
  await klientSchreibt(token, s => { const w = wahlFuer(s, s.clients[0].id); w.stumm = w.stumm.filter(x => x !== frage); });
  fertig(token);
}

/** „Gesehen“ an der eigenen Erinnerung oder an der gesammelten Meldung. Danach kommt sie heute nicht mehr. */
export async function erinnerungGesehen(form: FormData) {
  const token = text(form, "token", 200), frage = text(form, "art") === MELDUNG ? MELDUNG : ERINNERUNG;
  await klientSchreibt(token, s => {
    const c = s.clients[0], z = zeitFuer(s, c.id);
    s.fenster_antworten.push({ id: newId(), client_id: c.id, tag: tagVon(z.jetzt, z.zone), fenster: frage === MELDUNG ? fensterDer(meldungWahlFuer(s, c.id)) : "morgens", frage, text: "", wert: "", am: now() });
  });
  fertig(token);
}

export async function loescheAntwort(form: FormData) {
  const token = text(form, "token", 200), id = text(form, "id");
  // Der leere Eintrag bleibt, damit dieselbe Frage heute nicht noch einmal kommt.
  await klientSchreibt(token, s => { const a = s.fenster_antworten.find(x => x.id === id); if (a) a.wert = ""; }, true);
  fertig(token);
}

/** Der Coach schlägt Fragen vor. Ob sie Platz haben, entscheidet das Budget. */
export async function schlageFrageVor(form: FormData) {
  const clientId = text(form, "client_id"), frage = text(form, "text", 160), fenster = text(form, "fenster") === "abends" ? "abends" as const : "morgens" as const, art = text(form, "art") === "satz" ? "satz" as const : "janein" as const;
  if (frage) await coachSchreibt(s => {
    const offen = s.fenster_fragen.filter(f => f.client_id === clientId && !f.beendet_am);
    if (!s.clients.some(c => c.id === clientId) || offen.length >= MAX_COACHFRAGEN || offen.some(f => f.text === frage && f.fenster === fenster)) return;
    s.fenster_fragen.push({ id: newId(), client_id: clientId, text: frage, fenster, art, created_at: now(), beendet_am: null });
  });
  revalidatePath("/coach/clients/" + clientId);
}
export async function beendeFrage(form: FormData) {
  const clientId = text(form, "client_id"), id = text(form, "id");
  await coachSchreibt(s => { const f = s.fenster_fragen.find(x => x.id === id && x.client_id === clientId); if (f) f.beendet_am = now(); });
  revalidatePath("/coach/clients/" + clientId);
}
