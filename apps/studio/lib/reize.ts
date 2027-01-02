// Reize und Gewohnheiten (Doc 105, P20): vorher kurz innehalten, etwas Passendes sehen, hinterher bewerten. Reine Regeln ohne Datenzugriff.
// Die Auswahl der Alternativen kommt aus lib/alternativen.ts, einer bytegleichen Kopie aus der KDB. Hier entsteht keine zweite Logik.
//
// Lesarten ohne Vorgabe:
// - Ein Treffer im Körpercheck bestimmt, was gezeigt wird. Das angetippte Bedürfnis bleibt gespeichert, wie es war.
// - Wer „müde“ antippt, gilt für die Auswahl als erschöpft, auch wenn er vorher mehr Energie angegeben hat.
// - Hält eine Übung die Luft an, erscheint sie hier nie. Dafür braucht es die Sicherheitsfragen mit dem Coach.
import { haeltAtemAn } from "./akut.ts";
import { alternativen, KOERPERCHECK, type Beduerfnis, type Einsatz } from "./alternativen.ts";
import type { Kandidat as Frage } from "./fenster";

export type { Beduerfnis };
export const BEDUERFNISSE: { v: Beduerfnis; l: string; h: string }[] = [
  { v: "anregung", l: "Anregung", h: "Mir ist langweilig" }, { v: "ablenkung", l: "Ablenkung", h: "Ich will weg von etwas" }, { v: "beruhigung", l: "Beruhigung", h: "Runterkommen, mich erden" },
  { v: "belohnung", l: "Belohnung", h: "Ich habe es mir verdient" }, { v: "verbindung", l: "Verbindung", h: "Kontakt zu anderen" }, { v: "ausruhen", l: "Ausruhen", h: "Ich kann nicht mehr" },
];
export const bedName = (b: Beduerfnis) => (b === "naehrung" ? "Nahrung" : BEDUERFNISSE.find(x => x.v === b)!.l);
export const REIZE = ["Handy", "Serien", "Süßes", "Kaffee", "Spiele", "Einkaufen"] as const;
export const KOERPER = [
  { v: "hungrig", l: "Hungrig", rat: "Iss erst etwas." }, { v: "durstig", l: "Durstig", rat: "Trink erst etwas." }, { v: "wuetend", l: "Wütend", rat: "Nimm dir erst einen Moment für dich." },
  { v: "einsam", l: "Einsam", rat: "Ruf erst jemanden an oder schreib jemandem, der dir guttut." }, { v: "muede", l: "Müde", rat: "Ruh dich erst aus. Ein paar Minuten zählen schon." },
] as const;
export const NICHTS = "nichts", TROTZDEM = "trotzdem";
export const ERFUELLT = [{ v: "ja", l: "Ja" }, { v: "teils", l: "Teils" }, { v: "nein", l: "Nein" }] as const;
export const BEWERTUNG = [{ v: "konsumiert", l: "konsumiert" }, { v: "kreiert", l: "kreiert" }, { v: "erholt", l: "erholt" }] as const;
export type Erfuellt = (typeof ERFUELLT)[number]["v"];
export type Bewertung = (typeof BEWERTUNG)[number]["v"];

export type Reiz = {
  id: string; client_id: string; am: string; art: "reiz" | "gedanke"; name: string;
  beduerfnis: Beduerfnis | null; /** Kennung aus KOERPER, „nichts“ oder null, solange nicht gefragt. */ koerper: string | null;
  /** 1 bis 5, freiwillig. */ energie: number | null; /** Drang von 1 bis 10, freiwillig. */ staerke: number | null; nachher: number | null;
  /** Was gezeigt wurde. Kopie, damit der Eintrag lesbar bleibt, wenn sich die KDB ändert. */
  angebote: { id: string; titel: string }[]; /** Kennung des Angebots, „trotzdem“ oder null, solange offen. */ gewaehlt: string | null;
  /** Die KDB hatte nichts Passendes. */ luecke: boolean;
  erfuellt: Erfuellt | null; bewertung: Bewertung | null; notiz: string; geteilt: boolean; notiz_geteilt: boolean;
};
/** Was für neue Einträge gilt. Ohne Eintrag ist alles privat. Der Coach sieht diese Einstellung nicht. */
export type ReizWahl = { client_id: string; teilen: boolean; notizen: boolean };
export const neuerReiz = (x: Pick<Reiz, "id" | "client_id" | "am"> & Partial<Reiz>): Reiz => ({ art: "reiz", name: "", beduerfnis: null, koerper: null, energie: null, staerke: null, nachher: null, angebote: [], gewaehlt: null, luecke: false, erfuellt: null, bewertung: null, notiz: "", geteilt: false, notiz_geteilt: false, ...x });

/** Was der Coach von einem geteilten Eintrag bekommt. Die Notiz ist getrennt freigegeben. */
export const reizFuerCoach = (r: Reiz): Reiz => (r.notiz_geteilt ? r : { ...r, notiz: "" });

const SUCHT = /alkohol|\bbier|\b(?:rot|wei(?:ß|ss)|gl(?:ü|ue)h|ros[eé])?-?wein(?:s|es|chen)?\b|schnaps|wodka|vodka|whisk|\bsekt\b|\bprosecco|\bgin\b|cocktail|lik(?:ö|oe)r|cannabis|marihuana|haschisch|kiff|\bgras\b|\bjoint|\bweed\b|\bthc\b|kokain|\bkoks|droge|\bpillen?\b|tablette|medikament|schlafmittel|schmerzmittel|beruhigungsmittel|benzo|valium|diazepam|tavor|lorazepam|opioid|opiat|tramadol|tilidin|oxycodon|fentanyl|morphin|heroin|methadon|\bspeed\b|amphetamin|ritalin|ecstasy|\bmdma\b|\blsd\b|ketamin|crystal|\bmeth\b|\bghb\b|lachgas|\bbesaufen|\bbesoffen|betrinken/i;
const RAUCHEN = /zigar|(?<!b)rauch(?!melder)|\bvape|e-?zigar|nikotin|tabak|\bsnus|shisha|\biqos/i;
export type Grenze = "sucht" | "rauchen";
/** Bei Alkohol, Medikamenten und Drogen schlägt die App nichts vor, auch nicht das Weglassen. Ein plötzlicher Entzug kann gefährlich sein. */
export const grenzeVon = (r: Pick<Reiz, "name" | "notiz">): Grenze | null => { const t = r.name + " " + r.notiz; return SUCHT.test(t) ? "sucht" : RAUCHEN.test(t) ? "rauchen" : null; };
/** Nummern am 02.01.2027 auf bioeg.de geprüft, Seite „Beratungsangebote, Sucht“. */
export const HILFE: Record<Grenze, { text: string; name: string; tel: string; anzeige: string; zusatz: string }> = {
  sucht: { text: "Dazu macht die App keine Vorschläge. Hör nicht plötzlich allein auf, das kann gefährlich sein. Sprich mit einer Ärztin, einem Arzt oder einer Beratungsstelle.", name: "Sucht- und Drogen-Hotline", tel: "01806313031", anzeige: "01806 313031", zusatz: "täglich 8 bis 24 Uhr, 0,20 Euro je Anruf" },
  rauchen: { text: "Willst du aufhören, hilft dir eine Beratung besser als diese App.", name: "Beratung zum Rauchstopp", tel: "08008313131", anzeige: "0800 8 313131", zusatz: "kostenlos, Montag bis Donnerstag 10 bis 22 Uhr, sonst 10 bis 18 Uhr" },
};

export type ReizProtokoll = { id: string; titel: string; dauer_min: number; schritte: string[]; gesperrt: string | null; gegenanzeige_offen: boolean; status: string; heilkunde_bezug: boolean; einsatz?: Einsatz };

/** Was dieser Mensch nicht bekommt. trifft sagt, ob eine Gegenanzeige zu seinen Angaben passt. */
export const gesperrteFuer = (alle: ReizProtokoll[], trifft: (id: string) => boolean, auchUnbelegt = false): string[] =>
  alle.filter(p => p.gesperrt || (!auchUnbelegt && p.gegenanzeige_offen) || [p.titel, ...p.schritte].some(haeltAtemAn) || trifft(p.id)).map(p => p.id);

/** Wie oft eine gewählte Alternative diesem Menschen gegeben hat, was er gesucht hat. */
export function geholfen(reize: Reiz[]): Record<string, number> {
  const n: Record<string, number> = {};
  for (const r of reize) if (r.gewaehlt && r.gewaehlt !== TROTZDEM && r.erfuellt === "ja") n[r.gewaehlt] = (n[r.gewaehlt] ?? 0) + 1;
  return n;
}

export function angeboteFuer(alle: ReizProtokoll[], r: Reiz, x: { minuten: number | null; gesperrt: string[]; im_weg: string[]; bisher: Reiz[] }): { id: string; titel: string }[] {
  const b = KOERPERCHECK[r.koerper ?? ""] ?? r.beduerfnis;
  if (!b || grenzeVon(r) === "sucht") return [];
  const energie = r.koerper === "muede" ? Math.min(r.energie ?? 2, 2) : r.energie;
  return alternativen(alle, { beduerfnis: b, energie, minuten: x.minuten || null, gesperrt: x.gesperrt, im_weg: x.im_weg, geholfen: geholfen(x.bisher) }).map(id => ({ id, titel: alle.find(p => p.id === id)!.titel }));
}

/** Höchstens eine Rückfrage am Abend, zum letzten offenen Eintrag des Tages. Unbeantwortet bleibt er offen, nachgefragt wird nicht. */
export function rueckfrage(reize: Reiz[], tagVonReiz: (r: Reiz) => string, tag: string): Omit<Frage, "rang" | "fenster"> | null {
  const r = reize.filter(x => x.art === "reiz" && x.beduerfnis && !x.erfuellt && tagVonReiz(x) === tag).sort((a, b) => b.am.localeCompare(a.am))[0];
  if (!r) return null;
  const was = r.gewaehlt && r.gewaehlt !== TROTZDEM ? r.angebote.find(a => a.id === r.gewaehlt)?.titel : r.name;
  return { frage: "reiz:" + r.id, text: "Du hast heute " + bedName(r.beduerfnis!) + " gesucht" + (was ? " („" + was + "“)" : "") + ". Hast du es bekommen?", hinweis: r.geteilt ? "Diesen Eintrag sieht dein Coach." : "Nur für dich. Dein Coach sieht das nicht.",
    art: "wahl", optionen: [...ERFUELLT], sicht: "wie_sonst", zusatz: { text: "Und im Rückblick eher, wenn du magst:", optionen: [...BEWERTUNG] } };
}
export const leseZahl = (roh: string, von: number, bis: number) => { const n = Number(roh); return roh && Number.isInteger(n) && n >= von && n <= bis ? n : null; };
export const aus = <T extends string>(liste: readonly { v: T }[], roh: string): T | null => liste.find(x => x.v === roh)?.v ?? null;
