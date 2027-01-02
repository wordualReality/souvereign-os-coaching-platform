import type { AcuteProtocol, JourneyDraft, JourneyVersion, Program } from "./store";
import { youtubeId } from "./youtube.ts";

// Material zurückziehen (ARC-NEU-02, zweiter Teil). Reine Regeln ohne Datenzugriff.
// Veröffentlichte Versionen bleiben unverändert. Der Rückzug gilt je Link und damit überall, wo er vorkommt, auch in alten Versionen.

/** Vom Coach zurückgezogener Link. grund liest der Klient, er darf leer sein. */
export type ZurueckgezogenesMaterial = { schluessel: string; url: string; grund: string; seit: string };

/** Verschiedene Schreibweisen desselben Links ergeben denselben Schlüssel, sonst bliebe eine davon sichtbar. */
export function materialSchluessel(url: string | null | undefined): string {
  const roh = (url ?? "").trim();
  if (!roh) return "";
  const yt = youtubeId(roh);
  if (yt) return "youtube:" + yt;
  try {
    const u = new URL(roh);
    return "link:" + u.hostname.toLowerCase().replace(/^www\./, "") + (u.port ? ":" + u.port : "") + u.pathname.replace(/\/+$/, "") + u.search;
  } catch {
    return "link:" + roh;
  }
}

/** Der Rückzug zu diesem Link oder undefined, wenn er weiter gilt. */
export function rueckzugFuer(liste: ZurueckgezogenesMaterial[], url: string | null | undefined) {
  const k = materialSchluessel(url);
  return k ? liste.find(x => x.schluessel === k) : undefined;
}

/** Zieht zurück. Ein zweites Mal ändert nur den Grund, nicht den Zeitpunkt. */
export function zieheMaterialZurueck(liste: ZurueckgezogenesMaterial[], url: string, grund: string, zeit: string) {
  const schluessel = materialSchluessel(url);
  if (!schluessel) return;
  const da = liste.find(x => x.schluessel === schluessel);
  if (da) da.grund = grund;
  else liste.push({ schluessel, url, grund, seit: zeit });
}

export const gibMaterialFrei = (liste: ZurueckgezogenesMaterial[], url: string) => liste.filter(x => x.schluessel !== materialSchluessel(url));

export type MaterialZeile = { schluessel: string; url: string; orte: string[]; klienten: number; rueckzug?: ZurueckgezogenesMaterial };

type Ablage = {
  programs: Program[]; journey_versions: JourneyVersion[]; journey_drafts: JourneyDraft[]; acute_protocols: AcuteProtocol[];
  assignments: { client_id: string; program_id: string; version: number }[]; clients: { id: string }[];
  material_zurueckgezogen: ZurueckgezogenesMaterial[];
};

/** Jedes Material einmal, mit allen Stellen und der Zahl der Klienten, die es über ihre Journey oder den Akut-Knopf erreichen. */
export function materialZeilen(s: Ablage): MaterialZeile[] {
  const zeilen = new Map<string, { url: string; orte: Set<string>; klienten: Set<string> }>();
  const merke = (url: string | null, ort: string, klienten: string[]) => {
    const k = materialSchluessel(url);
    if (!k || !url) return;
    const z = zeilen.get(k) ?? { url, orte: new Set<string>(), klienten: new Set<string>() };
    z.orte.add(ort);
    klienten.forEach(x => z.klienten.add(x));
    zeilen.set(k, z);
  };
  for (const v of s.journey_versions) {
    const wer = s.assignments.filter(a => a.program_id === v.journey_id && a.version === v.version).map(a => a.client_id);
    for (const st of v.steps) merke(st.video_url, v.title + ": " + st.title, wer);
  }
  for (const d of s.journey_drafts) for (const st of d.steps) merke(st.video_url, (d.title || "Ohne Titel") + " (Entwurf): " + (st.title || "Ohne Titel"), []);
  for (const p of s.acute_protocols) merke(p.video_url, "Akut: " + p.title, s.clients.map(c => c.id));
  for (const r of s.material_zurueckgezogen) if (!zeilen.has(r.schluessel)) zeilen.set(r.schluessel, { url: r.url, orte: new Set(), klienten: new Set() });
  return [...zeilen].map(([schluessel, z]) => ({ schluessel, url: z.url, orte: [...z.orte], klienten: z.klienten.size, rueckzug: rueckzugFuer(s.material_zurueckgezogen, z.url) }));
}
