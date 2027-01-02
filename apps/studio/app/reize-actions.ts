"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { suche } from "@/lib/anliegen";
import { kdbLesen } from "@/lib/kdb/lesen";
import { kdbSchritt } from "@/lib/kdb/schritt";
import { darfHeilkunde } from "@/lib/profile";
import { aus, bedName, BEDUERFNISSE, BEWERTUNG, ERFUELLT, KOERPER, leseZahl, neuerReiz, NICHTS, TROTZDEM, type Reiz } from "@/lib/reize";
import { angeboteJetzt } from "@/lib/reizlage";
import { inhaltKopie, newId, now, type Store } from "@/lib/store";
import { coachLies, coachNoetig, coachSchreibt, klientLies, klientSchreibt } from "@/lib/zugriff";

const text = (f: FormData, k: string, laenge = 200) => String(f.get(k) ?? "").trim().slice(0, laenge);
const daheim = (token: string) => "/k/" + encodeURIComponent(token);
const seite = (token: string, mehr = "") => daheim(token) + "/reize" + mehr;
const fertig = (token: string) => revalidatePath("/k/" + token, "layout");
const finde = (s: Store, id: string) => s.reize.find(r => r.id === id && r.client_id === s.clients[0].id);

/** Notfallworte gehen vor: Hilfe steht sofort da, gespeichert wird nichts. */
async function erstHilfe(token: string, ...texte: string[]) {
  const t = texte.filter(Boolean).join(" ");
  if (!t) return;
  await klientLies(token);
  const not = suche((await kdbLesen(false)).daten, t).notfall;
  if (not.length) redirect(daheim(token) + "?hilfe=" + not.join(","));
}
const freigabe = (s: Store) => { const w = s.reiz_wahl[0]; return { geteilt: w?.teilen ?? false, notiz_geteilt: Boolean(w?.teilen && w.notizen) }; };

/** Ein Tipp auf das Bedürfnis legt den Eintrag an. Alles andere ist freiwillig. */
export async function halteInne(form: FormData) {
  const token = text(form, "token"), name = text(form, "eigener", 60) || text(form, "name", 60), beduerfnis = aus(BEDUERFNISSE, text(form, "beduerfnis")), id = newId();
  await erstHilfe(token, name);
  if (!beduerfnis) redirect(seite(token));
  await klientSchreibt(token, s => { s.reize.push(neuerReiz({ id, client_id: s.clients[0].id, am: now(), name, beduerfnis, energie: leseZahl(text(form, "energie"), 1, 5), staerke: leseZahl(text(form, "staerke"), 1, 10), ...freigabe(s) })); });
  fertig(token);
  redirect(seite(token, "?id=" + id));
}

export async function koerperCheck(form: FormData) {
  const token = text(form, "token"), id = text(form, "id"), koerper = aus(KOERPER, text(form, "koerper")) ?? NICHTS, kdb = await kdbLesen(false);
  await klientSchreibt(token, s => {
    const r = finde(s, id);
    if (!r || r.gewaehlt) return;
    r.koerper = koerper;
    r.angebote = angeboteJetzt(s, r.client_id, kdb.protokolle, r);
    r.luecke = !r.angebote.length;
  });
  fertig(token);
  redirect(seite(token, "?id=" + id));
}

export async function entscheide(form: FormData) {
  const token = text(form, "token"), id = text(form, "id"), wahl = text(form, "wahl");
  await klientSchreibt(token, s => { const r = finde(s, id); if (r && (wahl === TROTZDEM || r.angebote.some(a => a.id === wahl))) r.gewaehlt = wahl; });
  fertig(token);
  redirect(seite(token, "?id=" + id));
}

const bewertet = (form: FormData): Partial<Reiz> => ({ erfuellt: aus(ERFUELLT, text(form, "erfuellt")), bewertung: aus(BEWERTUNG, text(form, "bewertung")), nachher: leseZahl(text(form, "nachher"), 1, 10), notiz: text(form, "notiz", 500) });
export async function bewerteReiz(form: FormData) {
  const token = text(form, "token"), id = text(form, "id");
  await erstHilfe(token, text(form, "notiz", 500));
  await klientSchreibt(token, s => { const r = finde(s, id); if (r) Object.assign(r, bewertet(form)); });
  fertig(token);
  redirect(seite(token, "?ok=1"));
}

/** Nur im Rückblick, ohne den Schritt davor. Ein Gedankengang hat kein Bedürfnis. */
export async function trageNach(form: FormData) {
  const token = text(form, "token"), art = text(form, "art") === "gedanke" ? "gedanke" as const : "reiz" as const, name = text(form, "name", 120), beduerfnis = art === "reiz" ? aus(BEDUERFNISSE, text(form, "beduerfnis")) : null;
  await erstHilfe(token, name, text(form, "notiz", 500));
  if (!name || (art === "reiz" && !beduerfnis)) redirect(seite(token, "?fehler=1#nachtrag"));
  await klientSchreibt(token, s => { s.reize.push(neuerReiz({ id: newId(), client_id: s.clients[0].id, am: now(), art, name, beduerfnis, koerper: NICHTS, gewaehlt: art === "reiz" ? TROTZDEM : null, ...bewertet(form), ...freigabe(s) })); });
  fertig(token);
  redirect(seite(token, "?ok=1"));
}

/** Zurücknehmen geht immer, auch ohne Einwilligung. Wer allgemein aufhört zu teilen, nimmt alles Bisherige mit zurück. */
export async function teileReize(form: FormData) {
  const token = text(form, "token"), was = text(form, "was"), id = text(form, "id"), an = text(form, "an") === "1";
  await klientSchreibt(token, s => {
    const c = s.clients[0].id, meine = s.reize.filter(r => r.client_id === c);
    let w = s.reiz_wahl.find(x => x.client_id === c);
    if (!w) s.reiz_wahl.push(w = { client_id: c, teilen: false, notizen: false });
    if (was === "neue") { w.teilen = an; if (!an) { w.notizen = false; for (const r of meine) r.geteilt = r.notiz_geteilt = false; } }
    if (was === "notizen") { w.notizen = an && w.teilen; if (!an) for (const r of meine) r.notiz_geteilt = false; }
    if (was === "bisherige" && an) for (const r of meine) r.geteilt = true;
    const r = meine.find(x => x.id === id);
    if (r && was === "eintrag") { r.geteilt = an; if (!an) r.notiz_geteilt = false; }
    if (r && was === "notiz") r.notiz_geteilt = an && r.geteilt;
  }, !an);
  fertig(token);
}
export async function loescheReiz(form: FormData) {
  const token = text(form, "token"), id = text(form, "id");
  await klientSchreibt(token, s => { s.reize = s.reize.filter(r => r.id !== id); }, true);
  fertig(token);
  redirect(seite(token));
}

// Coach: Vorschläge zur Betreuung

const pfad = (clientId: string) => "/coach/clients/" + encodeURIComponent(clientId) + "/gewohnheiten";
export async function entscheideVorschlag(form: FormData) {
  const clientId = text(form, "client_id"), auf = text(form, "auf"), titel = text(form, "titel"), was = text(form, "was");
  await coachSchreibt(s => {
    if (!auf || !s.clients.some(c => c.id === clientId)) return;
    s.betreuung_entscheidungen = s.betreuung_entscheidungen.filter(e => !(e.client_id === clientId && e.auf === auf));
    if (was === "gemerkt" || was === "verworfen") s.betreuung_entscheidungen.push({ id: newId(), client_id: clientId, auf, titel, entscheidung: was, am: now(), stufe: text(form, "stufe") === "1" });
  });
  revalidatePath(pfad(clientId));
}

/** Kommt als Schritt in einen Entwurf. Beim Klienten ändert sich nichts, bis der Coach veröffentlicht und zuweist. */
export async function uebernimmVorschlag(form: FormData) {
  const clientId = text(form, "client_id"), auf = text(form, "auf"), ziel = text(form, "journey"), { konto } = await coachNoetig(), sicht = await coachLies();
  const p = (await kdbLesen(darfHeilkunde(sicht.coach_profile?.fachrichtungen ?? []))).protokolle.find(x => "protokoll:" + x.id === auf && !x.gesperrt);
  if (!p) redirect(pfad(clientId) + "?weg=1");
  const neu = newId(), schrittId = newId();
  const id = await coachSchreibt(s => {
    if (!s.clients.some(c => c.id === clientId)) return null;
    const kopf = s.programs.find(x => x.id === ziel && s.journey_besitzer[x.id] === konto.id);
    let d = kopf && s.journey_drafts.find(x => x.journey_id === ziel);
    if (!d) {
      const rahmen = { cloned_from: null, created_at: now(), updated_at: now() };
      d = kopf ? { journey_id: kopf.id, base_version: kopf.version, ...inhaltKopie(kopf), ...rahmen } : { journey_id: neu, base_version: null, title: p.titel, description: "", phases: [{ id: newId(), title: "Phase 1", goal: "" }], steps: [], ...rahmen };
      s.journey_drafts.push(d);
    }
    // Ohne Phase gäbe es keinen Platz für den Schritt.
    if (!d.phases.length) d.phases.push({ id: newId(), title: "Phase 1", goal: "" });
    if (!d.steps.some(st => st.kdb?.id === p.id)) d.steps.push({ id: schrittId, phase_id: d.phases.at(-1)!.id, cadence: "mehrmals_woche", aufgabe: "", ...kdbSchritt(p) });
    d.updated_at = now();
    s.betreuung_entscheidungen = [...s.betreuung_entscheidungen.filter(e => !(e.client_id === clientId && e.auf === auf)), { id: newId(), client_id: clientId, auf, titel: p.titel, entscheidung: "uebernommen", am: now(), stufe: text(form, "stufe") === "1" }];
    return d.journey_id;
  });
  redirect(id ? "/coach/programs/" + id : pfad(clientId));
}

/** Ohne Namen und ohne Eintrag, nur das Bedürfnis. */
export async function merkeReizLuecke(form: FormData) {
  const b = aus(BEDUERFNISSE, text(form, "beduerfnis")), clientId = text(form, "client_id");
  if (b) await coachSchreibt(s => { const t = "Etwas Passendes für das Bedürfnis " + bedName(b); if (!s.kdb_luecken.some(l => l.text === t)) s.kdb_luecken.push({ id: newId(), text: t, created_at: now() }); });
  redirect(pfad(clientId) + "?luecke=1");
}
