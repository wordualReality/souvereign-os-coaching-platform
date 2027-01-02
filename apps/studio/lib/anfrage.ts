// Von der Anfrage über den Coach bis in den Plan des Klienten (ARC-C15, C30, C55). Regeln ohne Datenzugriff.
import * as A from "./anliegen.ts";
import { MAX_AKTIVE_ZIELE_JE_AREA } from "./katalog.ts";
import type { Mahlzeit, Plan, Quelle, Rezept, Serie, Weg } from "./anliegen.ts";

/** Was der Coach freigibt, liegt als Kopie an der Anfrage. Neue Texte in der KDB ändern keinen laufenden Weg, eine Sperre dort schon (seitherZu). */
export type VorschlagProtokoll = A.ProtokollInfo & { schritte: string[]; gegenanzeige: string | null; hinweis: string | null; quelle: string | null };
export type Vorschlag = {
  titel: string; kurz: string; abklaeren: string; hinweis: string | null; tradition: string | null; quellen: Quelle[];
  weg: Weg; plan: Plan; protokolle: VorschlagProtokoll[]; weggelassen: string[]; nachricht: string; freigegeben_at: string;
  /** Anliegen in der KDB. Fehlt bei Wegen aus einem einzelnen Protokoll und in Ablagen vor dem 02.01.2027. */
  anliegen_id?: string;
};
/** herkunft ist die Anfrage, aus der das Gericht stammt. null heißt: selbst eingetragen. */
export type Gericht = { tag: number; mahlzeit: Mahlzeit; titel: string; zutaten: string[]; herkunft: string | null };
const hier = (a: { tag: number; mahlzeit: Mahlzeit }, b: { tag: number; mahlzeit: Mahlzeit }) => a.tag === b.tag && a.mahlzeit === b.mahlzeit;
export type Uebernommen = {
  am: string; plan: Plan; serien: Serie[]; aufgaben: { id: string; titel: string; area: string; minuten: number; erledigt_at: string | null }[];
  mahlzeiten: { tag: number; mahlzeit: Mahlzeit; titel: string; vorher: Gericht | null }[]; nicht_gewaehlt: string[]; haken: { protokoll: string; datum: string }[];
  /** Ziele, die der Klient für die Dauer dieses Wegs auf später gestellt hat. Beenden holt sie zurück. */
  pausiert?: { id: string; ziel: string }[];
  /** Gewählte Sprachkarte des Wegs. Ohne Eintrag ist sie abgeschaltet. */
  rolle?: string;
};
export type KdbAnfrage = {
  id: string; client_id: string; von: "client" | "coach"; body: string; created_at: string; updated_at: string;
  status: "neu" | "freigegeben" | "abgelehnt" | "uebernommen" | "beendet" | "zurueckgezogen";
  vorsicht: boolean; vorschlag: Vorschlag | null; absage: { von: "client" | "coach"; text: string } | null;
  uebernommen: Uebernommen | null; bewertung: "leicht" | "passend" | "zu_viel" | null; beendet_at: string | null;
  /** Was der Klient zu nötigen Dingen gesagt hat. Der Coach sieht es. */
  mittel?: Record<string, { hat: boolean; am: string }>;
};
/** Der Teil eines Ziels aus dem Assessment, den ein Weg braucht. */
export type LaufendesZiel = { id: string; area: string; ziel: string; entscheidung: "aktiv" | "spaeter" | "verworfen"; zeit_pro_woche_min: number };
export type Essen = { client_id: string; gerichte: Gericht[]; eigenes: { id: string; text: string }[]; erledigt: string[] };
/** Was Coaches suchen und die KDB nicht kennt. Ohne Klient, ohne Anfrage. */
export type KdbLuecke = { id: string; text: string; created_at: string };
export type AnfrageDaten = { kdb_anfragen: KdbAnfrage[]; essen: Essen[] };

export const heute = (jetzt = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(jetzt);
export const fuerKlient = (alle: KdbAnfrage[], clientId: string) => alle.filter(a => a.client_id === clientId).sort((a, b) => b.created_at.localeCompare(a.created_at));
export const laufende = (alle: KdbAnfrage[], clientId: string) => fuerKlient(alle, clientId).filter(a => a.status === "uebernommen" && a.uebernommen);
export const abgelaufen = (a: KdbAnfrage, datum: string) => a.status === "uebernommen" && !!a.uebernommen && A.planEnde(a.uebernommen.plan) < datum;

export function essenVon(daten: AnfrageDaten, clientId: string): Essen {
  return daten.essen.find(e => e.client_id === clientId) ?? { client_id: clientId, gerichte: [], eigenes: [], erledigt: [] };
}
function essenZumSchreiben(daten: AnfrageDaten, clientId: string): Essen {
  const da = daten.essen.find(e => e.client_id === clientId);
  if (da) return da;
  const neu = essenVon(daten, clientId);
  daten.essen.push(neu);
  return neu;
}
/** Haken gelten nur für Dinge, die noch auf der Liste stehen. */
function raeumeHaken(e: Essen) {
  const da = new Set([...A.einkauf(e.gerichte), ...e.eigenes.map(x => x.text)].map(A.normal));
  e.erledigt = e.erledigt.filter(x => da.has(x));
}

/** Freie Zeit je Woche nach Puffer und aktiven Zielen. null, wenn der Klient keine Wochenzeit genannt hat. */
export function freieWochenzeit(a: { e4: { wochenzeit_min: number | null }; ziele: { entscheidung: string; zeit_pro_woche_min: number }[] } | undefined, puffer: number): number | null {
  if (!a || a.e4.wochenzeit_min === null) return null;
  return Math.floor(a.e4.wochenzeit_min * (1 - puffer)) - a.ziele.filter(z => z.entscheidung === "aktiv").reduce((n, z) => n + z.zeit_pro_woche_min, 0);
}

/** Was der Klient hat, über alle seine Anfragen. Die neuere Antwort gilt. Ohne Antwort heißt es unbekannt. */
export function vorratFuer(alle: KdbAnfrage[], clientId: string, freie_minuten: number | null): A.Vorrat {
  const antworten = fuerKlient(alle, clientId).flatMap(a => Object.entries(a.mittel ?? {})).sort((a, b) => a[1].am.localeCompare(b[1].am));
  return { hat: Object.fromEntries(antworten.map(([id, x]) => [id, x.hat])), freie_minuten };
}
/** Gefragt wird nur, was der Vorschlag nötig braucht. */
export const noetig = (v: Vorschlag) => A.mittelVon(v.weg, v.protokolle).filter(m => m.pflicht);
export function merkeMittel(a: KdbAnfrage | undefined, id: string, hat: boolean, zeit: string) {
  if (a?.status !== "freigegeben" || !a.vorschlag || !noetig(a.vorschlag).some(m => m.id === id)) return;
  a.mittel = { ...a.mittel, [id]: { hat, am: zeit } };
}

/** wochenzeit ist die freie Zeit laut Assessment nach Puffer und aktiven Zielen, null wenn unbekannt. */
export function bestandFuer(daten: AnfrageDaten, clientId: string, datum: string, wochenzeit: number | null): A.Bestand {
  const serien = laufende(daten.kdb_anfragen, clientId).flatMap(a => a.uebernommen!.serien).filter(s => s.ende >= datum);
  return {
    gerichte: essenVon(daten, clientId).gerichte.map(g => ({ tag: g.tag, mahlzeit: g.mahlzeit, titel: g.titel })),
    termine: serien.map(s => ({ titel: s.titel, tage: s.tage, uhrzeit: s.uhrzeit, minuten: s.minuten })),
    freie_minuten: wochenzeit === null ? null : wochenzeit - serien.reduce((n, s) => n + s.tage.length * s.minuten, 0),
  };
}

/** Der Plan kommt aus dem Browser. Nur bekannte Protokolle in fester Reihenfolge, sonst null. */
export function lesePlan(roh: string, vorlage: Plan): Plan | null {
  try {
    const p = JSON.parse(roh) as Plan;
    const termine = vorlage.termine.map(t => p.termine.find(x => x.protokoll === t.protokoll)!);
    return { start: String(p.start), wochen: Number(p.wochen), termine: termine.map(t => ({ protokoll: t.protokoll, tage: [...new Set(t.tage.map(Number))].sort((a, b) => a - b), uhrzeit: String(t.uhrzeit) })) };
  } catch { return null; }
}

/** Was der Coach streicht, kommt beim Klienten gar nicht erst an. Gesperrtes ebenso. */
export function kuerze(weg: Weg, protokolle: A.ProtokollInfo[], behalten: string[]): { weg: Weg; weggelassen: string[] } {
  const frei = (id: string | null) => !id || protokolle.some(p => p.id === id && !p.gesperrt);
  const bleibt = (c: A.Auswirkung) => c.was === "pruefen" || c.art === "stoert" || (behalten.includes(c.id) && frei(c.protokoll));
  const { sprache = [], ...ohne } = weg, rollen = sprache.filter(k => behalten.includes("rolle:" + k.id));
  return { weg: { ...ohne, ...(rollen.length ? { sprache: rollen } : {}), auswirkungen: weg.auswirkungen.filter(bleibt) },
    weggelassen: [...weg.auswirkungen.filter(c => !bleibt(c)).map(c => c.titel), ...sprache.filter(k => !rollen.includes(k)).map(k => "Rolle " + k.rolle)] };
}

export const MELDUNG = {
  weg: "Diese Anfrage wurde inzwischen an anderer Stelle geändert.",
  gesperrt: "Ein Protokoll dieses Wegs ist gesperrt. So lässt er sich nicht freigeben.",
  plan: "Der Plan war nicht lesbar. Bitte noch einmal versuchen.",
  tage: "Dein Coach hat weniger Tage pro Woche vorgesehen. Wähle höchstens so viele wie vorgeschlagen.",
  vergangen: "Der Start liegt in der Vergangenheit.",
  stand: "Der Vorschlag oder dein Essensplan hat sich inzwischen geändert. Lade die Seite neu und sieh dir die Übersicht noch einmal an.",
  seither: "Ein Teil dieses Vorschlags ist inzwischen gesperrt. Dein Coach prüft ihn neu.",
  nichts: "Wähle mindestens eine Änderung aus.",
};

/** Was die KDB nach der Freigabe gesperrt oder zurückgezogen hat, mit Grund je Protokoll. Ist die KDB nicht lesbar, bleibt es beim bisherigen Stand. */
export function seitherZu(v: Vorschlag, kdb: { protokolle: A.ProtokollInfo[]; fehler: string[] }): Map<string, string> {
  return new Map(v.protokolle.flatMap(p => {
    const jetzt = kdb.protokolle.find(x => x.id === p.id), grund = jetzt ? jetzt.gesperrt : kdb.fehler.length ? null : "In der KDB nicht mehr freigegeben.";
    return grund ? [[p.id, grund] as const] : [];
  }));
}

export function gibFrei(a: KdbAnfrage | undefined, v: Omit<Vorschlag, "weggelassen" | "freigegeben_at">, behalten: string[], zeit: string, datum: string): string | null {
  if (!a || (a.status !== "neu" && a.status !== "freigegeben")) return MELDUNG.weg;
  if (v.weg.protokolle.some(p => !v.protokolle.some(x => x.id === p.protokoll && !x.gesperrt))) return MELDUNG.gesperrt;
  const fehler = A.planFehler(v.plan);
  if (fehler) return fehler;
  if (v.plan.start < datum) return MELDUNG.vergangen;
  const k = kuerze(v.weg, v.protokolle, behalten);
  const genannt = new Set([...k.weg.protokolle.map(p => p.protokoll), ...k.weg.auswirkungen.map(c => c.protokoll)]);
  a.vorschlag = { ...v, weg: k.weg, protokolle: v.protokolle.filter(p => genannt.has(p.id)), weggelassen: k.weggelassen, freigegeben_at: zeit };
  a.status = "freigegeben";
  a.absage = null;
  a.updated_at = zeit;
  return null;
}

/** stand kommt aus standVon. So ersetzt niemand ein Gericht, das er nicht gesehen hat. */
export function uebernimm(daten: AnfrageDaten, a: KdbAnfrage | undefined, plan: Plan | null, ids: string[], stand: string, bestand: A.Bestand, zeit: string, datum: string, ziele: LaufendesZiel[] = [], spaeter: string[] = [], rolle = ""): string | null {
  const v = a?.vorschlag;
  if (!a || !v || a.status !== "freigegeben") return MELDUNG.weg;
  if (!plan) return MELDUNG.plan;
  // Die Dauer setzt der Coach. Der Klient legt Start, Tage und Uhrzeit in seinen Alltag.
  const meiner = { ...plan, wochen: v.plan.wochen };
  const fehler = A.planFehler(meiner);
  if (fehler) return fehler;
  if (meiner.start < datum) return MELDUNG.vergangen;
  if (meiner.termine.some((t, i) => t.tage.length > v.plan.termine[i].tage.length)) return MELDUNG.tage;
  if (stand !== standVon(v, bestand)) return MELDUNG.stand;
  const u = A.uebernahme(v.weg, meiner, v.protokolle, bestand, ids);
  if (!u.serien.length && !u.aufgaben.length && !u.mahlzeiten.length) return MELDUNG.nichts;
  const essen = essenZumSchreiben(daten, a.client_id);
  const mahlzeiten = u.mahlzeiten.map(m => {
    const platz = { tag: m.tag, mahlzeit: m.rezept.mahlzeit }, vorher = essen.gerichte.find(g => hier(g, platz)) ?? null;
    essen.gerichte = [...essen.gerichte.filter(g => !hier(g, platz)), { ...platz, titel: m.rezept.titel, zutaten: [...m.rezept.zutaten], herkunft: a.id }];
    return { ...platz, titel: m.rezept.titel, vorher };
  });
  raeumeHaken(essen);
  const pausiert = ziele.filter(z => z.entscheidung === "aktiv" && spaeter.includes(z.id));
  for (const z of pausiert) z.entscheidung = "spaeter";
  a.uebernommen = {
    am: zeit, plan: meiner, serien: u.serien, aufgaben: u.aufgaben.map(x => ({ ...x, erledigt_at: null })), mahlzeiten, haken: [],
    ...(pausiert.length ? { pausiert: pausiert.map(z => ({ id: z.id, ziel: z.ziel })) } : {}),
    nicht_gewaehlt: A.auswirkungen(v.weg, meiner, v.protokolle, bestand).flatMap(b => b.zeilen).filter(z => z.waehlbar && !ids.includes(z.id)).map(z => z.titel),
  };
  a.status = "uebernommen";
  waehleRolle(a, rolle, zeit);
  a.updated_at = zeit;
  return null;
}
/** Rolle wechseln oder mit einem leeren Wert abschalten. Nur was der Coach freigegeben hat. */
export function waehleRolle(a: KdbAnfrage | undefined, rolle: string, zeit: string) {
  if (a?.status !== "uebernommen" || !a.uebernommen || (rolle && !a.vorschlag?.weg.sprache?.some(k => k.id === rolle))) return;
  const { rolle: _, ...ohne } = a.uebernommen;
  a.uebernommen = { ...ohne, ...(rolle ? { rolle } : {}) };
  a.updated_at = zeit;
}
export const karteVon = (a: KdbAnfrage) => a.vorschlag?.weg.sprache?.find(k => k.id === a.uebernommen?.rolle);
/** Satz und Wort des Tages aus jedem Weg, der heute läuft und eine Rolle hat. */
export const impulse = (alle: KdbAnfrage[], clientId: string, datum: string) => laufende(alle, clientId)
  .filter(a => a.uebernommen!.plan.start <= datum && !abgelaufen(a, datum))
  .flatMap(a => { const k = karteVon(a); return k ? [{ id: a.id, titel: a.vorschlag!.titel, satz: k.satz, wort: A.wortAm(k, datum) }] : []; });
/** Fassung des Vorschlags und Essensplan, wie der Klient sie sieht. */
export const standVon = (v: Vorschlag, b: A.Bestand) => v.freigegeben_at + JSON.stringify([...b.gerichte].map(g => [g.tag, g.mahlzeit, g.titel].join(":")).sort());

/** Zurück geht nur ein Gericht, das noch aus diesem Weg stammt. Was der Klient selbst geändert hat, bleibt. */
export function beende(daten: AnfrageDaten, a: KdbAnfrage | undefined, essenBehalten: boolean, bewertung: KdbAnfrage["bewertung"], zeit: string, ziele: LaufendesZiel[] = []): string | null {
  if (!a?.uebernommen || a.status !== "uebernommen") return MELDUNG.weg;
  const essen = essenZumSchreiben(daten, a.client_id);
  for (const m of a.uebernommen.mahlzeiten) {
    const jetzt = essen.gerichte.find(g => hier(g, m));
    if (jetzt?.herkunft === a.id) {
      if (essenBehalten) jetzt.herkunft = null;
      else essen.gerichte = [...essen.gerichte.filter(g => g !== jetzt), ...(m.vorher ? [m.vorher] : [])];
    }
    // Ein späterer Weg hat dieses Gericht ersetzt: Er bringt am Ende das davor zurück, nicht unseres.
    for (const b of laufende(daten.kdb_anfragen, a.client_id)) for (const n of b.uebernommen!.mahlzeiten) {
      if (b !== a && hier(n, m) && n.vorher?.herkunft === a.id) n.vorher = essenBehalten ? { ...n.vorher, herkunft: null } : m.vorher;
    }
  }
  raeumeHaken(essen);
  // Hat der Coach inzwischen anders entschieden oder den Platz in diesem Bereich neu vergeben, bleibt das so.
  for (const p of a.uebernommen.pausiert ?? []) {
    const z = ziele.find(x => x.id === p.id);
    if (z?.entscheidung === "spaeter" && ziele.filter(x => x.area === z.area && x.entscheidung === "aktiv").length < MAX_AKTIVE_ZIELE_JE_AREA) z.entscheidung = "aktiv";
  }
  a.status = "beendet";
  a.bewertung = bewertung;
  a.beendet_at = a.updated_at = zeit;
  return null;
}

export function setzeHaken(a: KdbAnfrage | undefined, protokoll: string, datum: string, an: boolean, zeit: string) {
  const u = a?.uebernommen;
  if (!a || !u || a.status !== "uebernommen" || !A.serienAm(u.serien, datum).some(s => s.protokoll === protokoll)) return;
  u.haken = u.haken.filter(h => h.protokoll !== protokoll || h.datum !== datum);
  if (an) u.haken.push({ protokoll, datum });
  a.updated_at = zeit;
}
/** Wie oft war es bis heute dran, wie oft ist es abgehakt? */
export function bilanz(u: Uebernommen, datum: string): { dran: number; erledigt: number } {
  let dran = 0;
  for (let d = u.plan.start; d <= datum && d <= A.planEnde(u.plan); d = A.tagNach(d, 1)) dran += A.serienAm(u.serien, d).length;
  return { dran, erledigt: u.haken.length };
}

export function setzeGericht(daten: AnfrageDaten, clientId: string, tag: number, mahlzeit: string, titel: string, zutaten: string[]) {
  if (!Number.isInteger(tag) || tag < 1 || tag > 7 || !Object.hasOwn(A.MAHLZEIT, mahlzeit)) return;
  const platz = { tag, mahlzeit: mahlzeit as Mahlzeit };
  const e = essenZumSchreiben(daten, clientId);
  e.gerichte = e.gerichte.filter(g => !hier(g, platz));
  if (titel) e.gerichte.push({ ...platz, titel, zutaten, herkunft: null });
  raeumeHaken(e);
}
export function setzeEigenes(daten: AnfrageDaten, clientId: string, neu: { id: string; text: string } | null, weg: string | null) {
  const e = essenZumSchreiben(daten, clientId);
  e.eigenes = e.eigenes.filter(x => x.id !== weg);
  if (neu && !e.eigenes.some(x => x.id === neu.id)) e.eigenes.push(neu);
  raeumeHaken(e);
}
export function hakeEinkauf(daten: AnfrageDaten, clientId: string, text: string, an: boolean) {
  const e = essenZumSchreiben(daten, clientId), k = A.normal(text);
  e.erledigt = [...e.erledigt.filter(x => x !== k), ...(an ? [k] : [])];
  raeumeHaken(e);
}
export const rezepte = (gerichte: Gericht[]): Rezept[] => gerichte.map(g => ({ titel: g.titel, zutaten: g.zutaten, mahlzeit: g.mahlzeit }));
