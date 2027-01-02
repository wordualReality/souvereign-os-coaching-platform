"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { emailForm, erzeugeLink, KENNWORT_MIN, letzteVerwaltung, loeseLinkEin, meldeAn, oeffneSitzung, pruefwert, schreibZugang, setzeKennwort, type Rolle } from "@/lib/zugang";
import { aendereBetreuung, COACH_COOKIE, coachLies, coachSchreibt, klientCookie, klientLies, klientZuId, kontoNoetig, merkeErstenLogin, setzeCookie, verwaltungNoetig } from "@/lib/zugriff";

const text = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
/** Das Kennwort wird nicht gekürzt und nicht beschnitten, nur begrenzt. */
const kennwortAus = (f: FormData) => String(f.get("kennwort") ?? "").slice(0, 500);

export type Meldung = { fehler?: string; link?: string; name?: string } | null;
const ZU_KURZ = "Das Kennwort braucht mindestens " + KENNWORT_MIN + " Zeichen.";

async function adresse(pfad: string) {
  const h = await headers();
  return (h.get("x-forwarded-proto") ?? "http") + "://" + (h.get("host") ?? "localhost:3100") + pfad;
}

/** Nur so viel, dass der Klient sein Gerät wiedererkennt. */
async function geraet(): Promise<string> {
  const ua = (await headers()).get("user-agent") ?? "";
  const was = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Macintosh/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Gerät";
  const womit = /Edg\//.test(ua) ? "Edge" : /Firefox/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "";
  return was + (womit ? ", " + womit : "");
}

// Konten

/** Erstes Konto. Geht nur, solange es keins gibt, und nie im WLAN-Betrieb, damit niemand im Netz schneller ist. */
export async function richteEin(_v: Meldung, form: FormData): Promise<Meldung> {
  const name = text(form, "name"), email = emailForm(text(form, "email")), kennwort = kennwortAus(form), g = await geraet();
  if (process.env.ARCAVA_NETZ === "1") return { fehler: "Das erste Konto legst du am Rechner an: Starte das Studio dort mit npm start." };
  if (!name || !email) return { fehler: "Name und E-Mail fehlen noch." };
  if (kennwort.length < KENNWORT_MIN) return { fehler: ZU_KURZ };
  const geheim = await schreibZugang(z => {
    if (z.konten.length) return null;
    const id = crypto.randomUUID();
    z.konten.push({ id, name, email, rollen: ["admin", "coach"], kennwort: null, aktiv: true, created_at: new Date().toISOString() });
    setzeKennwort(z, id, kennwort);
    return oeffneSitzung(z, "konto", id, g, new Date());
  });
  if (!geheim) return { fehler: "Es gibt schon ein Konto. Lade die Seite neu und melde dich an." };
  await setzeCookie(COACH_COOKIE, geheim, "konto");
  redirect("/coach");
}

export async function anmelden(_v: Meldung, form: FormData): Promise<Meldung> {
  const g = await geraet();
  const r = await schreibZugang(z => {
    const e = meldeAn(z, text(form, "email"), kennwortAus(form), new Date());
    return "konto" in e ? { geheim: oeffneSitzung(z, "konto", e.konto.id, g, new Date()) } : e;
  });
  if ("fehler" in r) return { fehler: r.fehler === "gesperrt" ? "Zu viele Versuche. Warte eine Viertelstunde und versuch es dann noch einmal." : "E-Mail oder Kennwort stimmt nicht." };
  await setzeCookie(COACH_COOKIE, r.geheim, "konto");
  redirect("/coach");
}

export async function abmelden() {
  const c = await cookies(), geheim = c.get(COACH_COOKIE)?.value;
  if (geheim) await schreibZugang(z => { z.sitzungen = z.sitzungen.filter(s => s.hash !== pruefwert(geheim)); });
  c.delete(COACH_COOKIE);
  redirect("/anmelden");
}

export async function legeKennwortFest(_v: Meldung, form: FormData): Promise<Meldung> {
  const kennwort = kennwortAus(form), code = text(form, "code"), g = await geraet();
  if (kennwort.length < KENNWORT_MIN) return { fehler: ZU_KURZ };
  const geheim = await schreibZugang(z => {
    const id = loeseLinkEin(z, "kennwort", code, new Date());
    if (!id || !z.konten.some(k => k.id === id && k.aktiv)) return null;
    setzeKennwort(z, id, kennwort);
    return oeffneSitzung(z, "konto", id, g, new Date());
  });
  if (!geheim) return { fehler: "Dieser Link gilt nicht mehr. Lass dir von der Verwaltung einen neuen geben." };
  await setzeCookie(COACH_COOKIE, geheim, "konto");
  redirect("/coach");
}

export async function ladeKontoEin(_v: Meldung, form: FormData): Promise<Meldung> {
  await verwaltungNoetig();
  const name = text(form, "name"), email = emailForm(text(form, "email"));
  const rollen = (["coach", "admin"] as Rolle[]).filter(r => form.getAll("rolle").includes(r));
  if (!name || !email) return { fehler: "Name und E-Mail fehlen noch." };
  if (!rollen.length) return { fehler: "Wähl mindestens eine Aufgabe aus." };
  const code = await schreibZugang(z => {
    if (z.konten.some(k => k.email === email)) return null;
    const id = crypto.randomUUID();
    z.konten.push({ id, name, email, rollen, kennwort: null, aktiv: true, created_at: new Date().toISOString() });
    return erzeugeLink(z, "kennwort", id, new Date());
  });
  if (!code) return { fehler: "Diese E-Mail hat schon ein Konto." };
  revalidatePath("/coach/team");
  return { link: await adresse("/anmelden/kennwort/" + code), name };
}

export async function neuerKennwortLink(_v: Meldung, form: FormData): Promise<Meldung> {
  await verwaltungNoetig();
  const id = text(form, "konto_id");
  const r = await schreibZugang(z => {
    const k = z.konten.find(x => x.id === id && x.aktiv);
    return k ? { code: erzeugeLink(z, "kennwort", id, new Date()), name: k.name } : null;
  });
  return r ? { link: await adresse("/anmelden/kennwort/" + r.code), name: r.name } : { fehler: "Dieses Konto gibt es nicht mehr oder es ist gesperrt." };
}

/** Sperren beendet sofort alle Anmeldungen. Klienten und Journeys bleiben und lassen sich neu zuordnen. */
export async function setzeKontoAktiv(form: FormData) {
  await verwaltungNoetig();
  const id = text(form, "konto_id"), aktiv = form.get("aktiv") === "1";
  const ok = await schreibZugang(z => {
    const k = z.konten.find(x => x.id === id);
    if (!k || (!aktiv && letzteVerwaltung(z, id))) return false;
    k.aktiv = aktiv;
    if (!aktiv) { z.sitzungen = z.sitzungen.filter(s => s.art !== "konto" || s.id !== id); z.links = z.links.filter(l => l.zweck !== "kennwort" || l.id !== id); }
    return true;
  });
  redirect("/coach/team" + (ok ? "" : "?fehler=letzte"));
}

// Zuordnung

export async function setzeHauptCoach(form: FormData) {
  await verwaltungNoetig();
  await aendereBetreuung(text(form, "client_id"), (b, coaches) => { const k = text(form, "coach"); if (coaches.has(k)) b.coach = k; });
  redirect("/coach/team");
}

export async function setzeVertretung(form: FormData) {
  const id = text(form, "client_id"), coach = text(form, "coach"), bis = text(form, "bis");
  await aendereBetreuung(id, (b, coaches) => {
    b.vertretung = b.vertretung.filter(v => v.coach !== coach);
    if (form.get("weg") !== "1" && coaches.has(coach)) b.vertretung.push({ coach, bis: /^\d{4}-\d{2}-\d{2}$/.test(bis) ? bis : null });
  });
  revalidatePath("/coach/clients/" + id);
}

// Klient

const klientLink = async (clientId: string) => adresse("/anmelden/klient/" + await schreibZugang(z => erzeugeLink(z, "klient", clientId, new Date())));

/** Der Coach erstellt den Link und verschickt ihn selbst. Er gilt einmal und sieben Tage. */
export async function erstelleKlientLink(_v: Meldung, form: FormData): Promise<Meldung> {
  const id = text(form, "client_id"), c = (await coachLies()).clients.find(x => x.id === id);
  if (c) await coachSchreibt(s => { const x = s.clients.find(y => y.id === id); if (x) x.einladung_am = new Date().toISOString(); });
  return c ? { link: await klientLink(c.id), name: c.name } : { fehler: "Diesen Klienten betreust du nicht." };
}

/** Löst den Link ein. Erst der Knopf verbraucht ihn, eine Linkvorschau im Messenger nicht. */
export async function klientMeldetAn(form: FormData) {
  const code = text(form, "code"), g = await geraet();
  const r = await schreibZugang(z => {
    const id = loeseLinkEin(z, "klient", code, new Date());
    return id ? { id, geheim: oeffneSitzung(z, "klient", id, g, new Date()) } : null;
  });
  const c = r && await klientZuId(r.id);
  if (!r || !c) redirect("/anmelden/klient?alt=1");
  await merkeErstenLogin(c.id, new Date().toISOString());
  await setzeCookie(klientCookie(c.access_token), r.geheim, "klient");
  redirect("/k/" + c.access_token);
}

export async function linkFuerZweitesGeraet(_v: Meldung, form: FormData): Promise<Meldung> {
  return { link: await klientLink((await klientLies(text(form, "token"))).clients[0].id) };
}

/** Meldet ein Gerät ab. geraet ist die Kennung aus der Liste oder „alle“. */
export async function meldeGeraetAb(form: FormData) {
  const token = text(form, "token"), welches = text(form, "geraet"), c = (await klientLies(token)).clients[0];
  const hier = (await cookies()).get(klientCookie(token))?.value ?? "";
  await schreibZugang(z => {
    z.sitzungen = z.sitzungen.filter(s => s.art !== "klient" || s.id !== c.id || (welches !== "alle" && s.hash.slice(0, 16) !== welches));
    if (welches === "alle") z.links = z.links.filter(l => l.zweck !== "klient" || l.id !== c.id);
  });
  if (welches === "alle" || pruefwert(hier).slice(0, 16) === welches) { (await cookies()).delete(klientCookie(token)); redirect("/anmelden/klient?ab=1"); }
  revalidatePath("/k/" + token + "/geraete");
}
