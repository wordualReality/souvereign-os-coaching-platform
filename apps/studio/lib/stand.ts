import { AREAS, BASELINE_KACHELN, type AreaKey } from "./katalog.ts";
import { tagVon, type Zeit } from "./rhythmus.ts";
import { NAMEN, STUFEN, traegt as genug, type Grundpfeiler, type Stufe, type StufenDatei } from "./stufen.ts";
import type { Assessment, Program, Store, StepCompletion } from "./store";

// Stufe je Journey und Stand je Lebensbereich (Doc 107, P26, ARC-NEU-06). Reine Regeln ohne Datenzugriff.
// Empfehlen statt sperren: Nichts hier hält eine Zuweisung auf. Die Stufe ist getrennt von der Phase (S, O, W) und von der Menge.

export { NAMEN as STUFEN_NAMEN, STUFEN, type Stufe };
export const leseStufe = (roh: unknown): Stufe | null => STUFEN.find(x => x === roh) ?? null;
export const areaName = (k: AreaKey) => AREAS.find(x => x.key === k)?.label ?? k;

/** Eine Einstufung durch den Coach. Einträge kommen dazu und werden nie geändert, der neueste gilt. */
export type Einstufung = { id: string; client_id: string; area: AreaKey; stufe: Stufe; am: string; von: string; grund: string };

/** Antwort im Assessment je Bereich. laeuft nennt Grundpfeiler aus der KDB, die von selbst laufen. */
export type StandAntwort = { stufe: Stufe; laeuft: string[] };

export const STAND_FRAGE: { v: Stufe; l: string }[] = [
  { v: "einstieg", l: "Ich fange gerade an" }, { v: "mittel", l: "Die Grundlagen laufen" }, { v: "fortgeschritten", l: "Ich bin schon weiter" },
];

const HALTEN: Record<string, AreaKey> = { Schlaf: "rhythm", Sport: "body", "Ernährung": "body", Arbeit: "work", Beziehungen: "relationships", Finanzen: "finance", Praxis: "spirit", Ordnung: "home" };
/** Nur Bereiche, um die es dem Menschen gerade geht, höchstens drei. Im Alarm keine Frage nach Stufen. */
export function gefragteBereiche(a: Pick<Assessment, "ausgangslage" | "zweig_ziel" | "zweig_baseline" | "zweig_halten">): AreaKey[] {
  const alle = a.ausgangslage === "ziel" ? [a.zweig_ziel.text ? a.zweig_ziel.area : ""]
    : a.ausgangslage === "baseline" ? a.zweig_baseline.besser.map(v => BASELINE_KACHELN.find(x => x.v === v)?.area ?? "")
    : a.ausgangslage === "halten" ? a.zweig_halten.gut.map(v => HALTEN[v] ?? "") : [];
  return [...new Set(alle)].filter((x): x is AreaKey => x !== "").slice(0, 3);
}

/** Ohne eigene Wahl der Stufe ergibt sie sich aus den Kacheln: Laufen alle Grundpfeiler, ist das Fundament da. */
export function antwortAus(stufe: Stufe | null, laeuft: string[], pfeiler: Grundpfeiler[]): StandAntwort | null {
  const gueltig = laeuft.filter(x => pfeiler.some(p => p.auf === x));
  if (!stufe && !gueltig.length) return null;
  return { stufe: stufe ?? (gueltig.length === pfeiler.length ? "mittel" : "einstieg"), laeuft: gueltig };
}

export type Stand = { stufe: Stufe; herkunft: "assessment" | "coach"; am: string; von: string; grund: string };
/** Der Coach geht vor, sonst gilt die Antwort im Assessment. Ohne beides ist der Stand offen. */
export function standFuer(s: Pick<Store, "einstufungen" | "assessments">, clientId: string, area: AreaKey): Stand | null {
  const e = verlaufFuer(s, clientId, area)[0];
  if (e) return { stufe: e.stufe, herkunft: "coach", am: e.am, von: e.von, grund: e.grund };
  const a = s.assessments.find(x => x.client_id === clientId), antwort = a?.stand?.[area];
  return a && antwort ? { stufe: antwort.stufe, herkunft: "assessment", am: a.completed_at ?? a.updated_at, von: "", grund: "" } : null;
}

/** So liest es der Klient. Nie der Grund, nie ein Vergleich. */
export const KLIENT_WORTE: Record<Stufe, string> = { einstieg: "Hier legst du gerade das Fundament.", mittel: "Die Grundlagen tragen dich schon.", fortgeschritten: "Das gehört zu deinen Stärken." };
/** „Das sehe ich anders“. Es ändert die Einstufung nicht, der Coach liest es und entscheidet. */
export type StandEinwand = { id: string; client_id: string; area: AreaKey; stufe: Stufe; text: string; am: string; gesehen_am: string | null };
/** Offen, bis der Coach ihn gesehen oder danach neu eingestuft hat. */
export function offenerEinwand(s: Pick<Store, "stand_einwaende" | "einstufungen">, clientId: string, area: AreaKey): StandEinwand | null {
  const e = s.stand_einwaende.filter(x => x.client_id === clientId && x.area === area).at(-1);
  return e && !e.gesehen_am && !((verlaufFuer(s, clientId, area)[0]?.am ?? "") > e.am) ? e : null;
}

/** Neueste zuerst. Bei gleicher Zeit zählt der spätere Eintrag. */
export const verlaufFuer = (s: Pick<Store, "einstufungen">, clientId: string, area?: AreaKey): Einstufung[] =>
  s.einstufungen.filter(x => x.client_id === clientId && (!area || x.area === area)).reverse().sort((a, b) => b.am.localeCompare(a.am));

/** Der Bereich steht in der KDB groß, in Arcava klein. */
export const pfeilerFuer = (d: StufenDatei | null, area: AreaKey): Grundpfeiler[] => d?.bereiche.find(b => b.area === area.toUpperCase())?.grundpfeiler ?? [];

/** Grundpfeiler, die noch nicht tragen: weder gesagt noch an genug Tagen gemacht. Ab der Stufe Vertiefung gilt das Fundament als da. */
export function offenePfeiler(s: Pick<Store, "einstufungen" | "assessments">, d: StufenDatei | null, clientId: string, area: AreaKey, programme: Program[], completions: StepCompletion[], zeit: Zeit): Grundpfeiler[] {
  const stand = standFuer(s, clientId, area);
  if (stand && stand.stufe !== "einstieg") return [];
  const laeuft = s.assessments.find(x => x.client_id === clientId)?.stand?.[area]?.laeuft ?? [];
  const tage = (p: Grundpfeiler) => {
    const von = tagVon(new Date(zeit.jetzt.getTime() - (p.massstab.von - 1) * 864e5).toISOString(), zeit.zone);
    const ids = new Set(programme.flatMap(x => x.steps.filter(st => "protokoll:" + st.kdb?.id === p.auf).map(st => x.id + "/" + st.id)));
    return new Set(completions.filter(c => c.client_id === clientId && ids.has(c.program_id + "/" + c.step_id)).map(c => tagVon(c.completed_at, zeit.zone)).filter(t => t >= von)).size;
  };
  return pfeilerFuer(d, area).filter(p => !laeuft.includes(p.auf) && !genug(p, tage(p)));
}

/** Hinweis beim Zuweisen (P26 Punkt 3) oder null, wenn nichts dagegen spricht. Er sperrt nichts. */
export function hinweisFuer(journey: Pick<Program, "stufe" | "steps">, vorname: string, stand: (k: AreaKey) => Stand | null, offen: (k: AreaKey) => Grundpfeiler[]): string | null {
  const ziel = journey.stufe ? STUFEN.indexOf(journey.stufe) : 0;
  if (ziel <= 0) return null;
  const bereiche = AREAS.filter(a => journey.steps.some(st => st.area === a.key));
  if (!bereiche.length) return "Die Journey nennt keinen Lebensbereich. Deshalb gibt es keinen Abgleich mit dem Stand.";
  const saetze = bereiche.flatMap(b => {
    const st = stand(b.key), pf = offen(b.key);
    if (st && STUFEN.indexOf(st.stufe) >= ziel) return [];
    if (pf.length) return [b.label + ": " + pf.map(p => "„" + p.kurz + "“").join(", ") + (pf.length === 1 ? " trägt" : " tragen") + " noch nicht."];
    return [st ? b.label + ": " + vorname + " steht bei " + NAMEN[st.stufe] + "." : b.label + ": Der Stand ist noch offen."];
  });
  return saetze.length ? "Die Journey ist für die Stufe " + NAMEN[journey.stufe!] + " gedacht. " + saetze.join(" ") : null;
}
