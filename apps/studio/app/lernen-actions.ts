"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AREAS } from "@/lib/katalog";
import { kdbSchritt } from "@/lib/kdb/schritt";
import { kdbLesen } from "@/lib/kdb/lesen";
import { entwurfAus, kartenFuer, LEER, leseEigene, offeneWahl, skillFuer, sucheLernen, waehle, type Lernangebot } from "@/lib/lernen";
import { darfHeilkunde } from "@/lib/profile";
import { newId, now, type Step, type Store } from "@/lib/store";
import { coachLies, coachSchreibt, klientSchreibt } from "@/lib/zugriff";

const text = (f: FormData, k: string, laenge = 2000) => String(f.get(k) ?? "").trim().slice(0, laenge);
const kdbFuer = (s: Store) => kdbLesen(darfHeilkunde(s.coach_profile?.fachrichtungen ?? []));
const seite = (mehr = "", anker = "") => "/coach/lernen" + mehr + (anker && "#" + anker);

/** Das Angebot hängt am Profil des Coaches. Ohne Profil passiert nichts, die Seite schickt ihn vorher dorthin. */
const aendere = (tu: (l: Lernangebot, s: Store) => void) => coachSchreibt(s => {
  if (!s.coach_profile) return;
  const l = structuredClone(s.coach_profile.lernen ?? LEER);
  tu(l, s);
  s.coach_profile.lernen = l;
});

export async function setzeAngebot(form: FormData) {
  const id = text(form, "skill", 80), skill = (await kdbFuer(await coachLies())).skills?.skills.find(x => x.id === id);
  if (!skill) redirect(seite("?weg=1"));
  const an = form.getAll("methode").map(String).filter(m => skill.methoden.some(x => x.id === m));
  await aendere(l => { if (an.length) l.an[id] = an; else delete l.an[id]; });
  redirect(seite("?gespeichert=" + id, "skill-" + id));
}

/** Zu einem Skill aus der KDB oder zu einem eigenen Thema. */
export async function speichereMethode(form: FormData) {
  const s = await coachLies(), skills = (await kdbFuer(s)).skills, thema = text(form, "thema", 120), area = AREAS.find(a => a.key === text(form, "area"))?.key;
  const neuesThema = thema && area ? { id: "eigen-" + newId(), titel: thema, area } : null;
  const skill = neuesThema?.id ?? text(form, "skill", 80), alt = text(form, "id", 80);
  const bekannt = Boolean(neuesThema) || Boolean(skillFuer(skills, s.coach_profile?.lernen ?? LEER, skill));
  const m = leseEigene(k => text(form, k), s.coach_profile?.lernen?.eigene.some(x => x.id === alt) ? alt : "eigen-" + newId(), skill);
  if (!m || !bekannt) redirect(seite("?fehler=1", "eigene"));
  await aendere(l => {
    if (neuesThema) l.themen.push(neuesThema);
    const i = l.eigene.findIndex(x => x.id === m.id);
    if (i >= 0) l.eigene[i] = m; else l.eigene.push(m);
  });
  redirect(seite("?gespeichert=" + skill, "skill-" + skill));
}

/** Laufende Journeys und offene Auswahlen behalten ihre Kopie. */
export async function entferneMethode(form: FormData) {
  const id = text(form, "id", 80);
  await aendere(l => {
    l.eigene = l.eigene.filter(m => m.id !== id);
    l.themen = l.themen.filter(t => l.eigene.some(m => m.skill === t.id));
  });
  redirect(seite("?entfernt=1"));
}

export async function merkeLernLuecke(form: FormData) {
  const thema = text(form, "thema", 120);
  if (thema && !sucheLernen((await kdbLesen(false)).daten, null, thema).notfall.length) await coachSchreibt(s => { if (!s.kdb_luecken.some(l => l.text === thema)) s.kdb_luecken.push({ id: newId(), text: thema, created_at: now() }); });
  redirect(seite("?luecke=1"));
}

const klientPfad = (id: string, mehr = "") => "/coach/clients/" + id + "?tab=journey" + mehr + "#lernen";

/** Eine angehakte Methode ist festgelegt, mehrere stehen zur Wahl. Es gilt immer nur, was der Coach anbietet. */
export async function bieteAn(form: FormData) {
  const clientId = text(form, "client_id", 80), skillId = text(form, "skill", 80), roh = text(form, "minuten", 6), zahl = Math.round(Number(roh));
  const minuten = roh && Number.isFinite(zahl) && zahl > 0 ? zahl : null, s = await coachLies(), l = s.coach_profile?.lernen ?? LEER, skills = (await kdbFuer(s)).skills;
  const skill = skillFuer(skills, l, skillId), stufe = skill?.stufen.find(x => x.id === text(form, "stufe", 80)) ?? skill?.stufen[0] ?? null;
  const an = new Set(form.getAll("methode").map(String)), karten = kartenFuer(skills, l, skillId, stufe?.id ?? null, minuten).filter(k => an.has(k.id));
  if (!skill || !karten.length) redirect(klientPfad(clientId, "&lernen=" + encodeURIComponent(skillId) + "&lernfehler=1"));
  const zeit = now(), fest = karten.length === 1;
  await coachSchreibt(st => {
    if (!st.clients.some(c => c.id === clientId)) return;
    for (const w of offeneWahl(st.lernwahlen, clientId)) if (w.skill === skillId) w.beendet_am = zeit;
    st.lernwahlen.push({ id: newId(), client_id: clientId, skill: skillId, titel: skill.titel, area: skill.area.toLowerCase(), kurz: skill.kurz, abklaeren: skill.abklaeren, hinweis: skill.hinweis,
      stufe: stufe && { id: stufe.id, titel: stufe.titel }, minuten, karten, gewaehlt: fest ? karten[0].id : null, gewaehlt_von: fest ? "coach" : null, gewaehlt_am: fest ? zeit : null, journey_id: null, created_at: zeit, beendet_am: null });
  });
  redirect(klientPfad(clientId));
}

export async function beendeWahl(form: FormData) {
  const clientId = text(form, "client_id", 80), id = text(form, "wahl_id", 80);
  await coachSchreibt(s => { const w = s.lernwahlen.find(x => x.id === id && x.client_id === clientId); if (w) w.beendet_am = now(); });
  redirect(klientPfad(clientId));
}

/** Aus der Wahl wird ein Journey-Entwurf im Builder. Die Sperren der KDB gelten zum Zeitpunkt des Anlegens noch einmal. */
export async function legeLernEntwurfAn(form: FormData) {
  const clientId = text(form, "client_id", 80), wahlId = text(form, "wahl_id", 80), s = await coachLies(), kdb = await kdbFuer(s);
  const wahl = s.lernwahlen.find(x => x.id === wahlId && x.client_id === clientId && !x.beendet_am), e = wahl && entwurfAus(kdb.skills, s.coach_profile?.lernen ?? LEER, wahl);
  const frei = (id: string) => kdb.protokolle.find(p => p.id === id && !p.gesperrt);
  if (!wahl || !e || e.schritte.some(x => x.protokoll && !frei(x.protokoll))) redirect(klientPfad(clientId, "&lernfehler=2"));
  const phasen = e.phasen.map(p => ({ id: newId(), title: p.titel, goal: p.ziel })), area = AREAS.find(a => a.key === wahl.area)?.key ?? "";
  const steps = e.schritte.map((x): Step => {
    const p = x.protokoll ? frei(x.protokoll) : null;
    return { id: newId(), phase_id: phasen[x.phase].id, cadence: x.tage >= 7 ? "taeglich" : x.tage <= 1 ? "woechentlich" : "mehrmals_woche", pro_woche: x.tage > 1 && x.tage < 7 ? x.tage : null, aufgabe: "",
      ...(p ? kdbSchritt(p) : { title: x.titel, body: x.anleitung, video_url: null, minutes: x.minuten, area }) };
  });
  const id = newId();
  const ziel = await coachSchreibt(st => {
    const w = st.lernwahlen.find(x => x.id === wahlId && x.client_id === clientId);
    if (!w || w.beendet_am) return null;
    // Zweimal getippt ergibt keinen zweiten Entwurf.
    if (w.journey_id && [...st.programs.map(p => p.id), ...st.journey_drafts.map(d => d.journey_id)].includes(w.journey_id)) return w.journey_id;
    st.journey_drafts.push({ journey_id: id, base_version: null, cloned_from: null, title: e.titel, description: e.beschreibung, phases: phasen, steps, budget_min_woche: w.minuten, created_at: now(), updated_at: now() });
    w.journey_id = id;
    return id;
  });
  redirect(ziel ? "/coach/programs/" + ziel : klientPfad(clientId, "&lernfehler=2"));
}

/** Klient: eine der angebotenen Methoden. Änderbar, bis der Coach daraus eine Journey gemacht hat. */
export async function waehleMethode(form: FormData) {
  const token = text(form, "token", 200);
  const ok = await klientSchreibt(token, s => waehle(s.lernwahlen.find(w => w.id === text(form, "wahl_id", 80)), text(form, "methode", 80), "client", now()));
  revalidatePath("/k/[token]", "layout");
  redirect("/k/" + encodeURIComponent(token) + "/lernen?" + (ok ? "gewaehlt=1" : "fehler=1"));
}
