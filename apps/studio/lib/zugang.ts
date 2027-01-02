import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

// Konten, Anmeldungen und einmalige Links (ARC-C43). Liegt in einer eigenen Datei neben der Ablage, damit keine
// Sicherung und kein Export der Klientendaten Kennwörter enthält. Gespeichert werden nur Prüfwerte, nie Kennwort, Link oder Cookie.

export type Rolle = "coach" | "admin";
export type Konto = { id: string; name: string; email: string; rollen: Rolle[]; kennwort: string | null; aktiv: boolean; created_at: string };
export type Sitzung = { hash: string; art: "konto" | "klient"; id: string; geraet: string; created_at: string; ablauf: string };
/** zweck kennwort: Konto legt sein Kennwort fest. klient: meldet einen Klienten auf einem Gerät an. */
export type Einmallink = { hash: string; zweck: "kennwort" | "klient"; id: string; ablauf: string };
export type Zugang = { konten: Konto[]; sitzungen: Sitzung[]; links: Einmallink[]; versuche: Record<string, { anzahl: number; bis: string }> };

export const TAGE = { konto: 14, klient: 90, link: 7 } as const;
export const KENNWORT_MIN = 10;
export const VERSUCHE_MAX = 5;
const SPERRE_MIN = 15;

const spaeter = (jetzt: Date, minuten: number) => new Date(jetzt.getTime() + minuten * 60_000).toISOString();
const tage = (n: number) => n * 24 * 60;
export const pruefwert = (geheim: string) => createHash("sha256").update(geheim).digest("hex");
export const neuesGeheimnis = () => randomBytes(32).toString("base64url");
export const emailForm = (e: string) => e.trim().toLowerCase();

export function kennwortPruefwert(kennwort: string): string {
  const salz = randomBytes(16);
  return salz.toString("hex") + ":" + scryptSync(kennwort.normalize("NFKC"), salz, 64).toString("hex");
}
export function kennwortStimmt(kennwort: string, gespeichert: string | null): boolean {
  // Auch ohne Konto wird gerechnet, damit die Antwortzeit nicht verrät, welche Adressen es gibt.
  const [salz, soll] = (gespeichert ?? "00".repeat(16) + ":" + "00".repeat(64)).split(":");
  const ist = scryptSync(kennwort.normalize("NFKC"), Buffer.from(salz, "hex"), 64);
  return timingSafeEqual(ist, Buffer.from(soll, "hex")) && gespeichert !== null;
}

/** Meldet an oder sagt, warum nicht. Nach fünf Fehlversuchen ist die Adresse eine Viertelstunde gesperrt. */
export function meldeAn(z: Zugang, email: string, kennwort: string, jetzt: Date): { konto: Konto } | { fehler: "falsch" | "gesperrt" } {
  const k = pruefwert(emailForm(email)), v = z.versuche[k];
  for (const [x, w] of Object.entries(z.versuche)) if (w.bis < jetzt.toISOString()) delete z.versuche[x];
  if (v && v.anzahl >= VERSUCHE_MAX && v.bis > jetzt.toISOString()) return { fehler: "gesperrt" };
  const konto = z.konten.find(x => x.email === emailForm(email) && x.aktiv);
  if (kennwortStimmt(kennwort, konto?.kennwort ?? null) && konto) { delete z.versuche[k]; return { konto }; }
  z.versuche[k] = { anzahl: (z.versuche[k]?.anzahl ?? 0) + 1, bis: spaeter(jetzt, SPERRE_MIN) };
  return { fehler: "falsch" };
}

/** Neue Anmeldung. Zurück kommt das Geheimnis für das Cookie, gespeichert wird nur sein Prüfwert. */
export function oeffneSitzung(z: Zugang, art: Sitzung["art"], id: string, geraet: string, jetzt: Date): string {
  const geheim = neuesGeheimnis();
  z.sitzungen = z.sitzungen.filter(s => s.ablauf > jetzt.toISOString());
  z.sitzungen.push({ hash: pruefwert(geheim), art, id, geraet, created_at: jetzt.toISOString(), ablauf: spaeter(jetzt, tage(TAGE[art])) });
  return geheim;
}

export function findeSitzung(z: Zugang, art: Sitzung["art"], geheim: string | undefined, jetzt: Date): Sitzung | undefined {
  if (!geheim) return undefined;
  const h = pruefwert(geheim), s = z.sitzungen.find(x => x.hash === h && x.art === art && x.ablauf > jetzt.toISOString());
  return s && (art === "klient" || z.konten.some(k => k.id === s.id && k.aktiv)) ? s : undefined;
}

/** Ein neuer Link macht den vorigen ungültig. */
export function erzeugeLink(z: Zugang, zweck: Einmallink["zweck"], id: string, jetzt: Date): string {
  const geheim = neuesGeheimnis();
  z.links = z.links.filter(l => l.ablauf > jetzt.toISOString() && !(l.zweck === zweck && l.id === id));
  z.links.push({ hash: pruefwert(geheim), zweck, id, ablauf: spaeter(jetzt, tage(TAGE.link)) });
  return geheim;
}
export const findeLink = (z: Zugang, zweck: Einmallink["zweck"], geheim: string, jetzt: Date) =>
  z.links.find(l => l.zweck === zweck && l.hash === pruefwert(geheim) && l.ablauf > jetzt.toISOString());

/** Löst den Link ein. Beim zweiten Mal gibt es ihn nicht mehr. */
export function loeseLinkEin(z: Zugang, zweck: Einmallink["zweck"], geheim: string, jetzt: Date): string | null {
  const l = findeLink(z, zweck, geheim, jetzt);
  if (!l) return null;
  z.links = z.links.filter(x => x !== l);
  return l.id;
}

/** Ein neues Kennwort beendet alle Anmeldungen dieses Kontos. */
export function setzeKennwort(z: Zugang, kontoId: string, kennwort: string) {
  const k = z.konten.find(x => x.id === kontoId);
  if (!k) return;
  k.kennwort = kennwortPruefwert(kennwort);
  z.sitzungen = z.sitzungen.filter(s => s.art !== "konto" || s.id !== kontoId);
}

/** Es muss immer jemand da sein, der verwalten kann. */
export const letzteVerwaltung = (z: Zugang, kontoId: string) => !z.konten.some(k => k.id !== kontoId && k.aktiv && k.kennwort && k.rollen.includes("admin"));

const ablage = process.env.ARCAVA_STUDIO_DATA ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "store.json");
export const ZUGANG_DATEI = ablage.replace(/\.json$/, "") + ".zugang.json";

export async function liesZugang(): Promise<Zugang> {
  const leer: Zugang = { konten: [], sitzungen: [], links: [], versuche: {} };
  try {
    return { ...leer, ...(JSON.parse(await fs.readFile(ZUGANG_DATEI, "utf8")) as Partial<Zugang>) };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return leer;
    throw e;
  }
}

let reihe: Promise<unknown> = Promise.resolve();
export function schreibZugang<T>(change: (z: Zugang) => T): Promise<T> {
  const lauf = reihe.then(async () => {
    const z = await liesZugang();
    const r = change(z);
    await fs.mkdir(path.dirname(ZUGANG_DATEI), { recursive: true });
    const tmp = ZUGANG_DATEI + "." + process.pid + ".tmp";
    await fs.writeFile(tmp, JSON.stringify(z, null, 2), { mode: 0o600 });
    await fs.rename(tmp, ZUGANG_DATEI);
    return r;
  });
  reihe = lauf.catch(() => undefined);
  return lauf;
}
