import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { heute } from "./anfrage";
import { aendereInSicht, assessmentFuerCoach, betreuungVon, sichtFuer, type Betreuung, hatEinwilligung } from "./sicht";
import { reizFuerCoach } from "./reize";
import { sovFuerCoach } from "./sovimport";
import { emptyAssessment, read, write, type Store } from "./store";
import { findeSitzung, liesZugang, TAGE, type Konto } from "./zugang";

// Einziger Weg von Seiten und Aktionen zur Ablage. tests/zugriff.test.ts prüft, dass niemand read() oder write() direkt benutzt.

export const COACH_COOKIE = "arcava_coach";
/** Je Klient ein eigenes Cookie, damit sich in einem Browser mehrere Test-Klienten nicht gegenseitig abmelden. */
export const klientCookie = (token: string) => "arcava_k_" + token;

export async function setzeCookie(name: string, geheim: string, art: "konto" | "klient") {
  const sicher = (await headers()).get("x-forwarded-proto") === "https";
  (await cookies()).set(name, geheim, { httpOnly: true, sameSite: "lax", secure: sicher, path: "/", maxAge: TAGE[art] * 24 * 60 * 60 });
}

export type Angemeldet = { konto: Konto; erstes: string };

/** Das angemeldete Konto oder null. */
export async function werIstDa(): Promise<Angemeldet | null> {
  const z = await liesZugang();
  const sitzung = findeSitzung(z, "konto", (await cookies()).get(COACH_COOKIE)?.value, new Date());
  const konto = sitzung && z.konten.find(k => k.id === sitzung.id);
  return konto ? { konto, erstes: z.konten[0].id } : null;
}

export async function kontoNoetig(): Promise<Angemeldet> {
  const da = await werIstDa();
  if (!da) redirect("/anmelden");
  return da;
}
export async function verwaltungNoetig(): Promise<Angemeldet> {
  const da = await kontoNoetig();
  if (!da.konto.rollen.includes("admin")) redirect("/kein-zugriff");
  return da;
}
export async function coachNoetig(): Promise<Angemeldet> {
  const da = await kontoNoetig();
  if (!da.konto.rollen.includes("coach")) redirect(da.konto.rollen.includes("admin") ? "/coach/team" : "/kein-zugriff");
  return da;
}

/** Die Ablage, wie dieser Coach sie sehen darf: eigene und vertretene Klienten, ohne Privates und ohne nicht geteilte Bereiche. */
export async function coachLies(): Promise<Store> {
  const { konto, erstes } = await coachNoetig();
  const { daten } = sichtFuer(await read(), { wer: { art: "coach", id: konto.id }, erstes, tag: heute() });
  return { ...daten, reize: daten.reize.map(reizFuerCoach), sov_importe: daten.sov_importe.flatMap(x => sovFuerCoach(x) ?? []), assessments: daten.assessments.map(a => assessmentFuerCoach(a, emptyAssessment)) };
}
export async function coachSchreibt<T>(change: (s: Store) => T): Promise<T> {
  const { konto, erstes } = await coachNoetig();
  return write(s => aendereInSicht(s, { wer: { art: "coach", id: konto.id }, erstes, tag: heute() }, change));
}

/** Wer den Link kennt, ist noch nicht angemeldet. Die Antwort ist für falsche und fremde Links dieselbe. */
async function klientNoetig(token: string): Promise<{ id: string; erstes: string }> {
  const z = await liesZugang();
  const sitzung = /^[\w-]{1,64}$/.test(token) ? findeSitzung(z, "klient", (await cookies()).get(klientCookie(token))?.value, new Date()) : undefined;
  const c = sitzung && (await read()).clients.find(x => x.access_token === token && x.id === sitzung.id);
  if (!c) redirect("/anmelden/klient");
  return { id: c.id, erstes: z.konten[0]?.id ?? "" };
}
export async function klientLies(token: string): Promise<Store> {
  const { id, erstes } = await klientNoetig(token);
  return sichtFuer(await read(), { wer: { art: "klient", id }, erstes, tag: heute() }).daten;
}
/** Ohne Einwilligung wird nichts gespeichert. Ausgenommen sind nur Aktionen, die sie geben oder dem Coach etwas wegnehmen (ARC-NEU-37). */
export async function klientSchreibt<T>(token: string, change: (s: Store) => T, auchOhneEinwilligung = false): Promise<T> {
  const { id, erstes } = await klientNoetig(token);
  if (!auchOhneEinwilligung) {
    const a = (await read()).assessments.find(x => x.client_id === id);
    if (!hatEinwilligung(a)) redirect("/k/" + token + (a?.e0?.widerrufen_am ? "/teilen?einwilligung=fehlt" : "/assessment"));
  }
  return write(s => aendereInSicht(s, { wer: { art: "klient", id }, erstes, tag: heute() }, change));
}

export type TeamKlient = { id: string; name: string; email: string; betreuung: Betreuung };

/** Für die Verwaltung: wer wen betreut. Keine Inhalte, nur Name, E-Mail und Zuordnung. */
export async function teamLies(): Promise<{ da: Angemeldet; konten: Konto[]; klienten: TeamKlient[] }> {
  const da = await verwaltungNoetig(), s = await read();
  return { da, konten: (await liesZugang()).konten, klienten: s.clients.map(c => ({ id: c.id, name: c.name, email: c.email, betreuung: betreuungVon(s, c.id, da.erstes) })) };
}

/** Namen der Konten, die betreuen können. */
export async function coachNamen(): Promise<{ id: string; name: string }[]> {
  await coachNoetig();
  return (await liesZugang()).konten.filter(k => k.aktiv && k.rollen.includes("coach")).map(k => ({ id: k.id, name: k.name }));
}

/** Ändert die Zuordnung. Erlaubt ist das der Verwaltung und dem Haupt-Coach, einer Vertretung nicht. */
export async function aendereBetreuung(clientId: string, change: (b: Betreuung, coaches: Set<string>) => void): Promise<boolean> {
  const { konto, erstes } = await kontoNoetig();
  const coaches = new Set((await liesZugang()).konten.filter(k => k.aktiv && k.rollen.includes("coach")).map(k => k.id));
  return write(s => {
    if (!s.clients.some(c => c.id === clientId)) return false;
    const b = structuredClone(betreuungVon(s, clientId, erstes));
    if (!konto.rollen.includes("admin") && b.coach !== konto.id) return false;
    change(b, coaches);
    b.vertretung = b.vertretung.filter(v => v.coach !== b.coach);
    s.betreuung = [...s.betreuung.filter(x => x.client_id !== clientId), b];
    return true;
  });
}

/** Adresse des Klientenbereichs zu einer Kennung. Nur für das Einlösen eines gültigen Links. */
/** Hält die erste Anmeldung fest, damit der Coach sieht, dass die Einladung angekommen ist. */
export const merkeErstenLogin = (id: string, zeit: string) => write(s => { const c = s.clients.find(x => x.id === id); if (c) c.erster_login_am ??= zeit; });
export const klientZuId = async (id: string) => (await read()).clients.find(c => c.id === id);
