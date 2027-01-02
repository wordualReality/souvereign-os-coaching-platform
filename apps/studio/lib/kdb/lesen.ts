// Liest den Export der KDB-Werkstatt. Nur lesen, nie schreiben. Jede Datei zählt erst nach der Prüfsumme im Manifest.
// Freigegeben wird in der Werkstatt. Diese Datei prüft die Freigabe nach und schaltet selbst nichts frei.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { mitNotfall, type Anliegen, type AnliegenDatei, type Mittel, type ProtokollInfo, type Quelle } from "../anliegen.ts";
import type { Einsatz } from "../alternativen.ts";
import type { SkillDatei } from "../skills.ts";
import type { Vorbereitung } from "../vorbereitung.ts";
import type { StufenDatei } from "../stufen.ts";
import notfall from "./notfall.json" with { type: "json" };

export type KdbProtokoll = ProtokollInfo & { schritte: string[]; gegenanzeige: string | null; hinweis: string | null; quelle: string | null; gegenanzeige_offen: boolean; status: string; heilkunde_bezug: boolean; /** Wofür es sich im Moment eignet (P18). Fehlt bei älteren Exporten. betreuung ist nur für Coaches. */ einsatz?: Einsatz; /** Was vorher zu tun ist und was danach oft schwerfällt (P27). Freiwillig. */ vorbereitung?: Vorbereitung; danach_schwer?: string[] };
export type Kdb = { daten: AnliegenDatei; protokolle: KdbProtokoll[]; fehler: string[]; /** Kennungen zurückgezogener Protokolle und Anliegen (ARC-NEU-11). */ zurueckgezogen: string[]; /** Stufen und Grundpfeiler (P24). null bei Exporten ohne diese Datei. */ stufen: StufenDatei | null; /** Skills mit Methoden (P15). null bei Exporten ohne diese Datei. */ skills: SkillDatei | null };

type Freigabe = { status: string; geprueft_von?: string | null; fachfreigabe_von?: string | null; fachfreigabe_am?: string | null; hinweis?: string | null; heilkunde_bezug?: boolean };
type RohProtokoll = Freigabe & { id: string; titel: string; area: string; modul: string | null; dauer_min: number; schritte: string[]; gegenanzeige: string | null; quelle: string | null; quellen?: Quelle[]; mittel?: Mittel[]; einsatz?: Einsatz; vorbereitung?: Vorbereitung; danach_schwer?: string[] };
type Katalog = { domains: { key: string; area: string; heikel?: boolean }[]; module: { key: string; domain: string }[] };

export const BERATUNGSSATZ = "Ersetzt keine Beratung durch eine Fachperson.";
const leer = (t: string | null | undefined) => !(t ?? "").trim();

/** Ohne Modul zählt die ganze Area, ohne Katalog gilt alles als heikel. */
function heikel(k: Katalog | null, ort: { area: string; modul: string | null }): boolean {
  if (!k) return true;
  const domain = k.module.find(m => m.key === ort.modul)?.domain;
  const treffer = k.domains.filter(d => (domain ? d.key === domain : d.area === ort.area));
  return !treffer.length || treffer.some(d => d.heikel !== false);
}

/** Grund, warum ein Eintrag zu bleibt, oder null. */
export function sperrgrund(e: Freigabe, istHeikel: boolean, darfHeilkunde: boolean): string | null {
  if (e.status === "zurueckgezogen") return "In der KDB zurückgezogen.";
  if (e.status !== "geprueft" || leer(e.geprueft_von)) return "In der KDB noch nicht freigegeben.";
  if (e.heilkunde_bezug && !darfHeilkunde) return "Heilkunde. Nur mit einer Heilkunde-Fachrichtung im Coach-Profil.";
  if (!istHeikel && !e.heilkunde_bezug) return null;
  if (leer(e.fachfreigabe_von) || leer(e.fachfreigabe_am)) return "Heikler Bereich, die Fachfreigabe fehlt.";
  if (e.fachfreigabe_von!.trim().toLowerCase() === e.geprueft_von!.trim().toLowerCase()) return "Heikler Bereich, die Fachfreigabe braucht eine zweite Person.";
  return (e.hinweis ?? "").includes(BERATUNGSSATZ) ? null : "Heikler Bereich, der Beratungssatz fehlt.";
}

/** ARCAVA_KDB zeigt auf den Ordner mit manifest.json. Ohne Angabe gilt der Export im selben Repository. */
const ordner = () => process.env.ARCAVA_KDB ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "..", "..", "kdb", "katalog", "ausgabe");

export async function kdbLesen(darfHeilkunde: boolean, dir = ordner()): Promise<Kdb> {
  const fehler: string[] = [];
  // Die Notfallworte liegen in der App, damit sie auch ohne KDB gelten.
  const daten: AnliegenDatei = { schema: "anliegen.v1", version: "0", ...notfall, anliegen: [], ungeprueft: [] };
  const hole = async (name: string) => readFile(path.join(/*turbopackIgnore: true*/ dir, name), "utf8").catch(() => null);
  let dateien: Record<string, { sha256: string }> = {};
  try {
    const m = JSON.parse((await hole("manifest.json")) ?? "");
    if (m.schema === "manifest.v1") dateien = m.dateien;
  } catch { /* gleicher Hinweis wie ohne Datei */ }
  if (!Object.keys(dateien).length) return { daten, protokolle: [], zurueckgezogen: [], stufen: null, skills: null, fehler: ["Die KDB ist gerade nicht erreichbar."] };
  const lade = async <T>(name: string, schema: string): Promise<T | null> => {
    const text = await hole(name);
    if (!dateien[name] || text === null) { fehler.push(name + " fehlt in der KDB."); return null; }
    if (createHash("sha256").update(text).digest("hex") !== dateien[name].sha256) { fehler.push(name + ": Die Prüfsumme stimmt nicht."); return null; }
    try {
      const d = JSON.parse(text);
      if (d.schema === schema) return d as T;
    } catch { /* unten */ }
    fehler.push(name + " hat ein unbekanntes Format.");
    return null;
  };
  const katalog = await lade<Katalog>("katalog.json", "katalog.v1");
  const roh = await lade<{ protokolle: RohProtokoll[] }>("protokolle.v1_1.json", "protokolle.v1_1");
  const belege = await lade<{ belege: { protokoll: string }[] }>("belege.json", "belege.v1");
  const protokolle = (roh?.protokolle ?? []).map(p => ({
    id: p.id, titel: p.titel, area: p.area, dauer_min: p.dauer_min, ...(p.mittel?.length ? { mittel: p.mittel } : {}), gesperrt: sperrgrund(p, heikel(katalog, p), darfHeilkunde),
    schritte: p.schritte, gegenanzeige: p.gegenanzeige, hinweis: p.hinweis ?? null, quelle: p.quelle,
    status: p.status, heilkunde_bezug: p.heilkunde_bezug === true, ...(p.einsatz ? { einsatz: p.einsatz } : {}), ...(p.vorbereitung ? { vorbereitung: p.vorbereitung } : {}), ...(p.danach_schwer?.length ? { danach_schwer: p.danach_schwer } : {}),
    gegenanzeige_offen: !belege?.belege.some(b => b.protokoll === p.id),
  }));
  const export_ = await lade<AnliegenDatei>("anliegen.json", "anliegen.v1");
  if (export_) {
    const grund = (a: Anliegen) => sperrgrund(a, heikel(katalog, a) || a.wege.some(w => w.auswirkungen.some(c => heikel(katalog, c))), darfHeilkunde);
    daten.version = export_.version;
    daten.notfall = mitNotfall(daten.notfall, export_.notfall);
    daten.vorsicht = { text: export_.vorsicht.text, stichworte: [...new Set([...daten.vorsicht.stichworte, ...export_.vorsicht.stichworte])] };
    const aktiv = export_.anliegen.filter(a => a.status !== "zurueckgezogen");
    daten.anliegen = aktiv.filter(a => !grund(a));
    daten.ungeprueft = [...(export_.ungeprueft ?? []), ...aktiv.filter(grund).map(a => ({ id: a.id, titel: a.titel, stichworte: a.stichworte, tradition: a.tradition, grund: grund(a)! }))];
  }
  const roheStufen = dateien["stufen.json"] ? await lade<StufenDatei>("stufen.json", "stufen.v1") : null;
  // Nur freigegebene Einträge. Ein Grundpfeiler, dessen Eintrag noch Entwurf ist, erscheint nirgends.
  const eintraege = roheStufen?.eintraege.filter(e => e.status === "geprueft" && (darfHeilkunde || !e.heilkunde_bezug)) ?? [];
  const stufen = roheStufen && { eintraege, bereiche: roheStufen.bereiche.map(b => ({ ...b, grundpfeiler: b.grundpfeiler.filter(g => eintraege.some(e => e.auf === g.auf)) })) };
  const skills = dateien["skills.json"] ? await lade<SkillDatei>("skills.json", "skills.v1") : null;
  if (skills) {
    // Eine Methode zählt nur, wenn alle ihre Techniken frei sind. Ohne freie Methode steht der Skill unter „gesperrt“.
    const frei = (id: string) => protokolle.some(p => p.id === id && !p.gesperrt);
    const geprueft = skills.skills.filter(x => x.status !== "zurueckgezogen").map(x => {
      const methoden = x.methoden.filter(m => m.techniken.every(t => frei(t.protokoll)));
      return { x: { ...x, methoden, methoden_offen: [...new Set([...x.methoden_offen, ...x.methoden.filter(m => !methoden.includes(m)).map(m => m.titel)])] },
        grund: sperrgrund(x as unknown as Freigabe, heikel(katalog, x) || x.methoden.some(m => m.techniken.some(t => { const p = roh?.protokolle.find(q => q.id === t.protokoll); return !p || heikel(katalog, p); })), darfHeilkunde) ?? (methoden.length ? null : "Die Protokolle dazu sind noch nicht freigegeben.") };
    });
    skills.skills = geprueft.filter(g => !g.grund).map(g => g.x);
    skills.ungeprueft = [...skills.ungeprueft, ...geprueft.filter(g => g.grund).map(({ x, grund }) => ({ id: x.id, titel: x.titel, stichworte: x.stichworte, art: x.art, area: x.area, grund: grund! }))];
    skills.ablaeufe = (skills.ablaeufe ?? []).filter(a => !sperrgrund(a as unknown as Freigabe, heikel(katalog, a), darfHeilkunde));
  }
  const weg = (l: { id: string; status: string }[] | undefined) => (l ?? []).filter(x => x.status === "zurueckgezogen").map(x => x.id);
  return { daten, protokolle, fehler, stufen, skills, zurueckgezogen: [...weg(roh?.protokolle), ...weg(export_?.anliegen)] };
}
