// Zwei kurze Fenster am Tag mit höchstens drei Fragen (Doc 109, P32 Punkt 1). Reine Regeln ohne Datenzugriff.
// Dies ist die einzige Stelle, die entscheidet, was gefragt wird. Eine neue Funktion meldet sich in QUELLEN an und fragt nie selbst.
// Krisenhilfe, Gegenanzeigen und Sicherheitsfragen laufen nicht hier durch. Sie zählen nicht ins Budget und entfallen nie.
//
// Lesarten ohne Vorgabe:
// - Morgens gilt von 4 bis 12 Uhr, abends von 17 bis 24 Uhr, in der Zeitzone des Klienten.
// - Was an mindestens zehn der letzten vierzehn Tage von selbst läuft, wird abends nicht mehr abgefragt.
// - Ein Klient im Alarm bekommt keine Fragen zu Zielen, nur zum Tag und zum Zustand.
import { serienAm } from "./anliegen.ts";
import { plusTage, rhythmusFuer, tagVon, type Zeit } from "./rhythmus.ts";
import { rueckfrage, type Reiz } from "./reize.ts";
import { MAX_PUNKTE, punktText, type Punkt } from "./vorbereitung.ts";
import type { KdbAnfrage } from "./anfrage";
import type { KlientZiel } from "./gespraech";
import type { MeldungWahl } from "./meldung";
import type { Program, Step, StepCompletion } from "./store";

export const HOECHSTENS = 3;
export type Fenster = "morgens" | "abends";
export const FENSTER_NAMEN: Record<Fenster, string> = { morgens: "morgens", abends: "abends" };
export const WAHL = [{ v: "beide", l: "Morgens und abends" }, { v: "morgens", l: "Nur morgens" }, { v: "abends", l: "Nur abends" }, { v: "keins", l: "Gar nicht" }] as const;
export type Wahl = (typeof WAHL)[number]["v"];

/** Nur für den Klienten. stumm sind Fragen, die er nicht mehr sehen will. Der Coach erfährt davon nichts. */
export type FensterWahl = { client_id: string; fenster: Wahl; stumm: string[]; erinnerung: { was: string; um: string } | null; /** Die gesammelte Meldung. Fehlt, solange der Klient nichts geändert hat. */ meldung?: MeldungWahl };
/** frage ist die Kennung, text der Wortlaut zum Zeitpunkt der Antwort. wert leer heißt: übergangen. */
export type FensterAntwort = { id: string; client_id: string; tag: string; fenster: Fenster; frage: string; text: string; wert: string; am: string };
export type CoachFrage = { id: string; client_id: string; text: string; fenster: Fenster; art: "satz" | "janein"; created_at: string; beendet_am: string | null };
export const MAX_COACHFRAGEN = 3;
export const GENUG = "genug", ERINNERUNG = "erinnerung", MELDUNG = "meldung";
/** Vermerke, dass etwas gesehen wurde. Sie zählen nicht als Frage. */
export const istVermerk = (frage: string) => frage === ERINNERUNG || frage === MELDUNG;
export const istCoachfrage = (frage: string) => frage.startsWith("coach:");

/** Reihenfolge, wenn es eng wird. Sicherheit steht davor und läuft nicht über dieses Budget. */
export const RANG = { vorbereitung: 1, getan: 2, zustand: 3, coach: 4, grund: 5 } as const;
export type Option = { v: string; l: string };
export type Kandidat = {
  /** Eindeutig je Tag und Fenster. */
  frage: string; rang: number; fenster: Fenster[]; text: string; hinweis?: string;
  art: "wahl" | "mehrfach" | "satz"; optionen: Option[]; sicht: "privat" | "coach" | "wie_sonst";
  /** Eine freiwillige Angabe auf derselben Karte. Sie zählt nicht als eigene Frage. */
  zusatz?: { text: string; optionen: Option[] };
};

export type Lage = {
  fenster: Fenster; tag: string; zeit: Zeit; alarm: boolean;
  journeys: { program: Program; faellig: Step[] }[]; completions: StepCompletion[];
  anfragen: KdbAnfrage[]; ziele: KlientZiel[]; coachfragen: CoachFrage[]; antworten: FensterAntwort[]; reize: Reiz[];
  /** Vorbereitung für morgen (abends) oder für heute (morgens), schon ohne Erledigtes und Gesperrtes. */ vorzubereiten?: Punkt[];
};

export const ZUSTAND: Option[] = [{ v: "5", l: "Sehr gut" }, { v: "4", l: "Gut" }, { v: "3", l: "Geht so" }, { v: "2", l: "Nicht gut" }, { v: "1", l: "Gar nicht gut" }];
export const GEFUEHL: Option[] = [{ v: "leicht", l: "Leicht" }, { v: "passend", l: "Passend" }, { v: "zu_viel", l: "Zu viel" }];
const JANEIN: Option[] = [{ v: "ja", l: "Ja" }, { v: "teils", l: "Teils" }, { v: "nein", l: "Nein" }];

/** An wie vielen der letzten vierzehn Tage gemacht. Ab zehn trägt es von selbst, wie bei den Grundpfeilern. */
const traegt = (l: Lage, programId: string, stepId: string) => {
  const ab = plusTage(l.tag, -14);
  return new Set(l.completions.filter(c => c.program_id === programId && c.step_id === stepId).map(c => tagVon(c.completed_at, l.zeit.zone)).filter(t => t >= ab && t < l.tag)).size >= 10;
};

/** Höchstens drei Punkte auf einer Karte, ein Haken je Punkt (Doc 108, P29). Ohne Vorhaben keine Karte. */
const vorbereiten = (l: Lage): Kandidat[] => l.vorzubereiten?.length ? [{ frage: "vorbereitung", rang: RANG.vorbereitung, fenster: [l.fenster], text: l.fenster === "abends" ? "Was legst du dir für morgen bereit?" : "Was legst du dir für heute bereit?",
  hinweis: "Mach es am besten gleich und hak es dann ab. Was du nicht brauchst, bleibt offen.", art: "mehrfach", optionen: l.vorzubereiten.slice(0, MAX_PUNKTE).map(p => ({ v: "v:" + p.programId + ":" + p.stepId, l: punktText(p) })), sicht: "privat" }] : [];
/** Eine Frage für alles, was heute dran war. So bleibt es auch bei drei Journeys ein Platz. */
const getan = (l: Lage): Kandidat[] => {
  const schritte = l.journeys.flatMap(({ program, faellig }) => faellig.filter(st => !traegt(l, program.id, st.id)).slice(0, 3).map(st => ({ v: "s:" + program.id + ":" + st.id, l: st.title })));
  const termine = l.anfragen.filter(a => a.status === "uebernommen" && a.uebernommen).flatMap(a => serienAm(a.uebernommen!.serien, l.tag).filter(x => !a.uebernommen!.haken.some(h => h.protokoll === x.protokoll && h.datum === l.tag)).map(x => ({ v: "t:" + a.id + ":" + x.protokoll, l: x.titel })));
  const optionen = [...termine, ...schritte].slice(0, 6);
  return optionen.length ? [{ frage: "getan", rang: RANG.getan, fenster: ["abends"], text: "Was davon war heute dabei?", hinweis: "Tipp an, was passt. Alles andere bleibt einfach offen.", art: "mehrfach", optionen, sicht: "wie_sonst" }] : [];
};
const zustand = (): Kandidat[] => [{ frage: "zustand", rang: RANG.zustand, fenster: ["morgens", "abends"], text: "Wie geht es dir gerade?", art: "wahl", optionen: ZUSTAND, sicht: "privat" }];
const vomCoach = (l: Lage): Kandidat[] => l.coachfragen.filter(f => !f.beendet_am).map(f => ({ frage: "coach:" + f.id, rang: RANG.coach, fenster: [f.fenster], text: f.text, art: f.art === "satz" ? "satz" : "wahl", optionen: f.art === "satz" ? [] : JANEIN, sicht: "coach" }));
const zumReiz = (l: Lage): Kandidat[] => { const f = rueckfrage(l.reize, r => tagVon(r.am, l.zeit.zone), l.tag); return f ? [{ ...f, rang: RANG.grund, fenster: ["abends"] }] : []; };
/** Ein Ziel je Tag, der Reihe nach. */
const zumZiel = (l: Lage): Kandidat[] => {
  if (l.alarm || !l.ziele.length) return [];
  const z = l.ziele[Math.floor(Date.parse(l.tag) / 86_400_000) % l.ziele.length];
  return [{ frage: "ziel:" + z.id, rang: RANG.grund, fenster: ["morgens"], text: "Was hilft dir heute bei „" + z.ziel + "“?", hinweis: "Ein paar Worte reichen.", art: "satz", optionen: [], sicht: "privat" }];
};
const wieWar = (l: Lage): Kandidat[] => {
  for (const { program } of l.journeys) for (const st of program.steps) {
    const r = rhythmusFuer(st.cadence, l.completions.filter(c => c.program_id === program.id && c.step_id === st.id), l.zeit, st.pro_woche);
    if (r.letzter && !r.letzter.rating && tagVon(r.letzter.completed_at, l.zeit.zone) === l.tag)
      return [{ frage: "war:" + program.id + ":" + st.id, rang: RANG.grund, fenster: ["abends"], text: "Wie war „" + st.title + "“?", art: "wahl", optionen: GEFUEHL, sicht: "wie_sonst" }];
  }
  return [];
};

/** Anmeldestelle. Wer hier nicht steht, fragt nicht. */
export const QUELLEN: ((l: Lage) => Kandidat[])[] = [vorbereiten, getan, zustand, vomCoach, zumReiz, zumZiel, wieWar];

export const standardWahl = (clientId: string): FensterWahl => ({ client_id: clientId, fenster: "beide", stumm: [], erinnerung: null });
const stunde = (z: Zeit) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: z.zone, hour: "2-digit", hourCycle: "h23" }).format(z.jetzt));
/** Von 22 bis 7 Uhr meldet sich nichts von selbst, auch die eigene Erinnerung nicht. */
export const nachts = (z: Zeit) => stunde(z) >= 22 || stunde(z) < 7;
export function fensterJetzt(z: Zeit, wahl: Wahl): Fenster | null {
  const h = stunde(z), f = h >= 4 && h < 12 ? "morgens" : h >= 17 ? "abends" : null;
  return f && (wahl === "beide" || wahl === f) ? f : null;
}

/** Was jetzt gefragt wird. Beantwortetes und Übergangenes zählt mit, deshalb rückt nie eine vierte Frage nach. */
export function fragenJetzt(l: Lage, stumm: string[] = [], quellen = QUELLEN): Kandidat[] {
  const heute = l.antworten.filter(a => a.tag === l.tag && a.fenster === l.fenster && !istVermerk(a.frage));
  if (heute.some(a => a.frage === GENUG)) return [];
  const weg = new Set([...heute.map(a => a.frage), ...stumm]);
  return quellen.flatMap(q => q(l)).filter(k => k.fenster.includes(l.fenster) && !weg.has(k.frage)).sort((a, b) => a.rang - b.rang).slice(0, Math.max(0, HOECHSTENS - heute.length));
}

/** Nur was angeboten wurde, wird angenommen. null heißt: ungültig. */
export function leseAntwort(k: Kandidat, werte: string[]): string | null {
  if (k.art === "satz") return werte[0]?.trim().slice(0, 300) || null;
  const gut = werte.filter(v => k.optionen.some(o => o.v === v));
  return k.art === "mehrfach" ? gut.join(",") || "nichts" : gut[0] ?? null;
}

/** Zwei Stunden ab der gewählten Zeit, einmal am Tag. Sie fragt, statt zu mahnen. */
export function erinnerungJetzt(w: FensterWahl, z: Zeit, antworten: FensterAntwort[]): string | null {
  if (!w.erinnerung || nachts(z)) return null;
  const tag = tagVon(z.jetzt, z.zone), [h, m] = w.erinnerung.um.split(":").map(Number);
  const [jh, jm] = new Intl.DateTimeFormat("en-GB", { timeZone: z.zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(z.jetzt).split(":").map(Number);
  const seit = jh * 60 + jm - (h * 60 + m);
  return seit >= 0 && seit < 120 && !antworten.some(a => a.tag === tag && a.frage === ERINNERUNG) ? w.erinnerung.was : null;
}
export const leseUhr = (roh: string) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(roh) ? roh : null);

/** Lesbar für Klient und Coach. */
export function antwortText(a: FensterAntwort): string {
  return [...ZUSTAND, ...GEFUEHL, ...JANEIN].find(o => o.v === a.wert)?.l ?? a.wert;
}
