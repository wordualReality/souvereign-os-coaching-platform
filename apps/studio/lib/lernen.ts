// Der Coach wählt je Skill, welche Methoden er anbietet, und ergänzt eigene (Doc 104, P17). Regeln ohne Datenzugriff.
// Inhalte kommen aus der KDB (lib/skills.ts ist eine bytegleiche Kopie). Was nicht angeboten ist, geht nie an den Klienten.
import { haeltAtemAn } from "./akut.ts";
import { suche, type AnliegenDatei } from "./anliegen.ts";
import { angebot, sucheSkill, waehleWeg, type Methode, type Skill, type SkillDatei } from "./skills.ts";

export type EigeneMethode = { id: string; skill: string; titel: string; unterschied: string; passt_fuer: string; nicht_fuer: string; schritte: string[]; minuten: number; einheiten: number; wochen: number; quelle: string };
/** Ein Thema, das die KDB nicht kennt. Es hat nur eigene Methoden. */
export type EigenesThema = { id: string; titel: string; area: string };
export type Lernangebot = { an: Record<string, string[]>; eigene: EigeneMethode[]; themen: EigenesThema[] };
export const LEER: Lernangebot = { an: {}, eigene: [], themen: [] };

/** Eine Methode, wie Coach und Klient sie vergleichen. Kopie vom Zeitpunkt des Anbietens. */
export type Karte = {
  id: string; von: "kdb" | "coach"; titel: string; unterschied: string; passt_fuer: string; nicht_fuer: string; vorsicht: string;
  braucht: string[]; einheiten: number; minuten: number; wochen: number; passt: boolean; belege: { text: string; klasse: string; quelle: string; url: string | null }[];
};
export type Lernwahl = {
  id: string; client_id: string; skill: string; titel: string; area: string; kurz: string; abklaeren: string; hinweis: string | null;
  /** Startniveau. Gehört zum Skill, deshalb bleibt es beim Wechsel der Methode. */
  stufe: { id: string; titel: string } | null; minuten: number | null; karten: Karte[];
  gewaehlt: string | null; gewaehlt_von: "client" | "coach" | null; gewaehlt_am: string | null;
  journey_id: string | null; created_at: string; beendet_am: string | null;
};

export const KLASSE: Record<string, string> = { FORSCHUNG: "Forschung", TRADITION: "Tradition", ERFAHRUNG: "Erfahrung" };
const ATEM = "Hier wird die Luft angehalten. Vorher klärt ihr gemeinsam die Sicherheitsfragen, nie im Wasser oder beim Fahren.";

const url = (k: { art: string; wert: string } | undefined) => !k ? null : k.art === "doi" ? "https://doi.org/" + k.wert : k.art === "pmid" ? "https://pubmed.ncbi.nlm.nih.gov/" + k.wert + "/" : /^https?:\/\//.test(k.wert) ? k.wert : null;

const alsMethode = (m: EigeneMethode): Omit<Methode, "von"> => ({ id: m.id, titel: m.titel, unterschied: m.unterschied, passt_fuer: m.passt_fuer, nicht_fuer: m.nicht_fuer,
  vorsicht: m.schritte.some(haeltAtemAn) ? ATEM : "", niveau: "anfang", wochen: m.wochen, einheiten_pro_woche: [m.einheiten], tageszeit: "egal", mittel: [], techniken: [], belege: [] });

/** Skill aus der KDB oder eigenes Thema in derselben Form. */
export function skillFuer(daten: SkillDatei | null, l: Lernangebot, id: string): Skill | null {
  const s = daten?.skills.find(x => x.id === id && x.status === "geprueft");
  if (s) return s;
  const t = l.themen.find(x => x.id === id);
  return t ? { id: t.id, titel: t.titel, art: "skill", stichworte: [], area: t.area.toUpperCase(), domain: "", modul: "", kurz: "", abklaeren: "", hinweis: null, heilkunde_bezug: false, stufen: [], quellen: [], methoden: [], methoden_offen: [], keine_zweite: null, status: "geprueft" } : null;
}

/** Nur Angebotenes, mit Zeit je Woche zum Startniveau. Ohne Weg in der KDB fehlt die Methode. */
export function kartenFuer(daten: SkillDatei | null, l: Lernangebot, skillId: string, stufe: string | null, minuten: number | null): Karte[] {
  const s = skillFuer(daten, l, skillId);
  if (!s) return [];
  const eigene = l.eigene.filter(m => m.skill === skillId);
  return angebot(s, l.an[skillId] ?? [], eigene.map(alsMethode)).flatMap((m): Karte[] => {
    const grund = { id: m.id, von: m.von, titel: m.titel, unterschied: m.unterschied, passt_fuer: m.passt_fuer, nicht_fuer: m.nicht_fuer, vorsicht: m.vorsicht, braucht: m.mittel.map(x => x.titel + (x.pflicht ? "" : " (hilft, geht auch ohne)") + (x.ersatz ? ", geht auch: " + x.ersatz : "")), wochen: m.wochen };
    if (m.von === "coach") {
      const e = eigene.find(x => x.id === m.id)!, zeit = e.einheiten * e.minuten;
      return [{ ...grund, einheiten: e.einheiten, minuten: zeit, passt: minuten === null || zeit <= minuten, belege: e.quelle ? [{ text: "Angabe des Coaches", klasse: "COACH", quelle: e.quelle, url: null }] : [] }];
    }
    const w = waehleWeg(daten!, skillId, m.id, stufe ?? s.stufen[0]?.id ?? "", minuten);
    return w ? [{ ...grund, einheiten: w.einheiten_pro_woche, minuten: w.minuten_pro_woche, passt: w.passt,
      belege: m.belege.map(b => { const q = s.quellen.find(x => x.id === b.quelle); return { text: b.text, klasse: b.klasse, quelle: q?.titel ?? b.quelle, url: url(q?.kennung) }; }) }] : [];
  });
}

/** Einziger Weg zur Skillsuche. Notfallworte gehen vor, denn skills.ts prüft sie nicht selbst. Dann gibt es nur Hilfe und keine Treffer. */
export function sucheLernen(anliegen: AnliegenDatei, daten: SkillDatei | null, text: string): { notfall: string[]; treffer: string[]; gesperrt: string[] } {
  const notfall = suche(anliegen, text).notfall;
  return notfall.length || !daten ? { notfall, treffer: [], gesperrt: [] } : { notfall, ...sucheSkill(daten, text) };
}

export const offeneWahl = (alle: Lernwahl[], clientId: string) => alle.filter(w => w.client_id === clientId && !w.beendet_am).sort((a, b) => b.created_at.localeCompare(a.created_at));

/** Der Klient wählt nur, was auf dem Tisch liegt, und nur, solange daraus noch keine Journey entstanden ist. */
export function waehle(w: Lernwahl | undefined, methode: string, von: "client" | "coach", zeit: string): boolean {
  if (!w || w.beendet_am || w.journey_id || !w.karten.some(k => k.id === methode)) return false;
  if (von === "client" && w.gewaehlt_von === "coach") return false;
  Object.assign(w, { gewaehlt: methode, gewaehlt_von: von, gewaehlt_am: zeit });
  return true;
}

export type EntwurfSchritt = { phase: number; protokoll: string | null; titel: string; anleitung: string; minuten: number | null; tage: number };
export type LernEntwurf = { titel: string; beschreibung: string; phasen: { titel: string; ziel: string }[]; schritte: EntwurfSchritt[] };

/** Aus der Wahl wird ein Entwurf: eine Phase je Stufe ab dem Startniveau. Der Test der Stufe ist das Ziel der Phase. */
export function entwurfAus(daten: SkillDatei | null, l: Lernangebot, w: Lernwahl): LernEntwurf | null {
  const s = skillFuer(daten, l, w.skill), k = w.karten.find(x => x.id === w.gewaehlt);
  if (!s || !k) return null;
  const titel = s.titel + ": " + k.titel;
  const beschreibung = [k.unterschied, s.abklaeren, k.vorsicht, s.hinweis, k.von === "coach" ? "Eigene Methode deines Coaches." : ""].filter(Boolean).join(" ");
  if (k.von === "coach") {
    const e = l.eigene.find(x => x.id === k.id);
    return e ? { titel, beschreibung, phasen: [{ titel: e.titel, ziel: e.wochen + (e.wochen === 1 ? " Woche" : " Wochen") }], schritte: [{ phase: 0, protokoll: null, titel: e.titel, anleitung: e.schritte.join("\n"), minuten: e.minuten, tage: e.einheiten }] } : null;
  }
  const ab = Math.max(0, s.stufen.findIndex(x => x.id === w.stufe?.id));
  const teile = s.stufen.slice(ab).flatMap(st => { const r = waehleWeg(daten!, w.skill, k.id, st.id, w.minuten); return r ? [{ st, r }] : []; });
  if (!teile.length) return null;
  return { titel, beschreibung,
    phasen: teile.map(({ st }) => ({ titel: st.titel, ziel: st.test.frage + " Weiter geht es ab " + (st.test.richtung === "runter" ? "höchstens " : "") + st.test.ziel + " " + st.test.einheit + "." })),
    schritte: teile.flatMap(({ r }, phase) => (r.weg as { protokolle: { protokoll: string; tage_pro_woche: number }[] }).protokolle.map(p => ({ phase, protokoll: p.protokoll, titel: "", anleitung: "", minuten: null, tage: p.tage_pro_woche }))) };
}

const zahl = (x: unknown, von: number, bis: number, sonst: number) => { const n = Math.round(Number(x)); return Number.isFinite(n) && n >= von && n <= bis ? n : sonst; };
/** Titel und mindestens ein Schritt sind Pflicht. null heißt: nicht gespeichert. */
export function leseEigene(f: (k: string) => string, id: string, skill: string): EigeneMethode | null {
  const schritte = f("schritte").split("\n").map(x => x.trim()).filter(Boolean).slice(0, 20), titel = f("titel").slice(0, 120);
  return titel && schritte.length ? { id, skill, titel, unterschied: f("unterschied").slice(0, 300), passt_fuer: f("passt_fuer").slice(0, 300), nicht_fuer: f("nicht_fuer").slice(0, 300), schritte, minuten: zahl(f("minuten"), 1, 240, 15), einheiten: zahl(f("einheiten"), 1, 7, 3), wochen: zahl(f("wochen"), 1, 52, 4), quelle: f("quelle").slice(0, 300) } : null;
}
