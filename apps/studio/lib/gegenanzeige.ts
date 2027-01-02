import { darfHeilkunde, type Fachrichtung } from "./profile.ts";
import type { Assessment, Step } from "./store";
import type { SovImport } from "./sovimport";

// Gegenanzeigen abgleichen (ARC-C13, ARC-C55). Reine Regeln ohne Datenzugriff.
// Die App gibt nie frei und verbietet nichts. Sie zeigt dem Coach, wo er nachfragen muss, und sagt, wenn ihr Angaben fehlen.

/** Themen und Wortstämme aus der Gesundheits-Vorabfrage von SOV (gesundheitsfragen.json, Version 2026-12-22.6). */
export const THEMEN: { key: string; label: string; muster: string[] }[] = [
  { key: "blutdruck", label: "Blutdruck", muster: ["blutdruck", "bluthochdruck"] },
  { key: "herz", label: "Herz und Kreislauf", muster: ["herzkrank", "herzerkrank", "herz-", "herzinfarkt", "kreislauf", "schmerzen in der brust", "brustschmerz"] },
  { key: "schwindel", label: "Schwindel", muster: ["schwindel", "schwindlig", "ohnmacht"] },
  { key: "krampf", label: "Krampfanfälle", muster: ["krampfanf", "epilep"] },
  { key: "augen", label: "Augen", muster: ["augenerkrankung", "augendruck", "glaukom", "grüner star"] },
  { key: "schwangerschaft", label: "Schwangerschaft", muster: ["schwanger", "entbunden"] },
  { key: "nacken", label: "Nacken", muster: ["nacken", "halswirbel"] },
  { key: "ellbogen", label: "Ellbogen", muster: ["ellbogen", "ellenbogen"] },
  { key: "operation", label: "Operation oder Verletzung an Knie, Hüfte, Schulter", muster: ["meniskus", "knieoperation", "hüftoperation", "operation an", "operation am", "ausgekugelt"] },
  { key: "akut", label: "Akute Erkrankung oder Schmerzen", muster: ["akute schmerz", "akuter schmerz", "akuten schmerz", "akute erkrankung", "akuter erkrankung", "akut krank"] },
];
/** Im Freitext des Klienten steht oft nur „Herz“. Das zählt hier mit, denn ein Hinweis zu viel ist besser als einer zu wenig. */
const ZUSATZ: Record<string, string[]> = { herz: ["herz"], akut: ["fieber"] };

export function themenIn(text: string): string[] {
  const t = text.toLowerCase();
  return THEMEN.filter(x => [...x.muster, ...(ZUSATZ[x.key] ?? [])].some(m => t.includes(m))).map(x => x.key);
}

/** Wörter ab fünf Buchstaben ohne Füllwörter, damit auch Themen außerhalb der Tabelle auffallen. */
const FUELL = new Set(["nicht", "keine", "keinen", "einer", "einem", "eines", "durch", "während", "wegen", "sowie", "oder", "einen", "meine", "meinen", "meiner", "gerade", "immer", "etwas", "sollte", "bitte", "geeignet", "gegenanzeige", "ärztlich", "ärztliche", "ärztlicher", "vorher", "haben", "wurde", "werden", "schon"]);
const woerter = (t: string) => new Set(t.toLowerCase().split(/[^a-zäöüß]+/).filter(w => w.length >= 5 && !FUELL.has(w)));

export type KdbBezug = { id: string; titel: string; gegenanzeige: string | null; /** Hinweis der KDB, z. B. dass etwas keine Beratung ersetzt. */ hinweis?: string | null; /** Ob die KDB die Gegenanzeigen einzeln belegt hat. */ belegt: boolean };

export type Abgleich = {
  stepId: string; titel: string; gegenanzeige: string;
  /** treffer: Angabe des Klienten passt zur Gegenanzeige. offen: Die App kann es nicht beurteilen. */
  art: "treffer" | "offen"; text: string;
};

type Angaben = Pick<Assessment, "e0" | "e2"> | undefined;

/**
 * Gleicht KDB-Schritte mit den Angaben ab, die der Klient mit dem Coach teilt.
 * Ohne Heilkunde-Zulassung nennt der Hinweis nicht, was unter Beschwerden oder Behandlung steht.
 */
export function gleicheAb(steps: Step[], a: Angaben, sov: SovImport | undefined, heilkunde: boolean): Abgleich[] {
  const frei = Boolean(a?.e0.gesundheitsdaten);
  const offenText = frei ? a!.e2.warnzeichen : "", geschuetzt = frei ? a!.e2.beschwerden + " " + a!.e2.behandlung : "";
  const ausSov = sov?.bereiche.body?.gesundheit ?? null;
  const themenOffen = new Set([...themenIn(offenText), ...(ausSov ?? [])]), themenGeschuetzt = new Set(themenIn(geschuetzt));
  return steps.flatMap((st): Abgleich[] => {
    const g = st.kdb?.gegenanzeige;
    if (!st.kdb || !g) return [];
    const zeile = (art: Abgleich["art"], text: string) => [{ stepId: st.id, titel: st.title, gegenanzeige: g, art, text }];
    const themen = themenIn(g), gleich = (t: string) => [...woerter(g)].filter(w => woerter(t).has(w));
    const sichtbar = [...THEMEN.filter(t => themen.includes(t.key) && (themenOffen.has(t.key) || (heilkunde && themenGeschuetzt.has(t.key)))).map(t => t.label), ...gleich(heilkunde ? offenText + " " + geschuetzt : offenText)];
    if (sichtbar.length) return zeile("treffer", "Passt zu einer Angabe des Klienten: " + [...new Set(sichtbar)].join(", ") + ".");
    if (!heilkunde && (themen.some(t => themenGeschuetzt.has(t)) || gleich(geschuetzt).length)) return zeile("treffer", "Passt zu einer Gesundheitsangabe, die du ohne Heilkunde-Zulassung nicht siehst. Lass es ärztlich abklären.");
    if (!frei && !ausSov) return zeile("offen", "Es gibt keine freigegebenen Gesundheitsangaben. Frag selbst nach.");
    if (!(offenText + geschuetzt).trim() && !ausSov) return zeile("offen", "Der Klient hat zu Gesundheit nichts eingetragen. Frag selbst nach.");
    return zeile("offen", "Kein Treffer in den Angaben. Das ersetzt dein Nachfragen nicht.");
  });
}

/** Nur Treffer halten an. Offenes steht daneben, sonst klickt man die Bestätigung blind weg. */
export const hatTreffer = (l: Abgleich[]) => l.some(x => x.art === "treffer");

type Sicht = { assessments: Assessment[]; sov_importe: SovImport[]; coach_profile: { fachrichtungen: Fachrichtung[] } | null };

/** s ist die Sicht des Coaches aus coachLies, damit nichts Ungeteiltes in einen Hinweis gerät. */
export const abgleichFuer = (s: Sicht, clientId: string, steps: Step[]) =>
  gleicheAb(steps, s.assessments.find(a => a.client_id === clientId), s.sov_importe.find(x => x.client_id === clientId), darfHeilkunde(s.coach_profile?.fachrichtungen ?? []));

type Protokoll = { id: string; titel: string; area: string; dauer_min: number; gesperrt: string | null; gegenanzeige: string | null };

/** Bis zu drei freigegebene Protokolle aus demselben Bereich, die zu keinem betroffenen Klienten einen Treffer haben, ähnliche Dauer zuerst (ARC-NEU-31, ARC-NEU-38). */
export function ersatzFuer<P extends Protokoll>(st: Step, steps: Step[], protokolle: P[], trifft: (probe: Step) => boolean): P[] {
  const da = new Set(steps.map(x => x.kdb?.id)), dauer = st.minutes ?? 0;
  return protokolle.filter(p => !p.gesperrt && !da.has(p.id) && p.area.toLowerCase() === st.area && !trifft({ ...st, kdb: { id: p.id, titel: p.titel, gegenanzeige: p.gegenanzeige, belegt: true } }))
    .sort((a, b) => Math.abs(a.dauer_min - dauer) - Math.abs(b.dauer_min - dauer)).slice(0, 3);
}
