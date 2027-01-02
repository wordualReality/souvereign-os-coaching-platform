import { MEHRMALS_TAGE, plusTage, tagVon, wocheVon, type Zeit } from "./rhythmus.ts";
import type { Assignment, JourneyVersion, Phase, Step, StepCompletion } from "./store";

// Geplant und gemacht je Woche (Doc 106, P22). Reine Regeln ohne Datenzugriff, Klient und Coach rechnen mit derselben Funktion.
// Der Plan eines Tages ergibt sich aus der Version, die damals galt, und der Phase, die bis dahin erreicht war. Nichts davon wird geschätzt:
// Vor dem ersten gespeicherten Versionsstand gibt es nur „gemacht“, keinen Plan.
//
// Lesarten ohne Vorgabe:
// - Der Tag der Zuweisung und der Tag, an dem eine Phase beginnt, zählen nur als geplant, wenn der Schritt an dem Tag gemacht wurde.
// - Ein einmaliger Schritt steht jede Woche an, bis er gemacht ist. Danach nicht mehr.
// - Mehr als geplant füllt keine Lücke bei einem anderen Schritt. Es steht getrennt in mehr.

export type WochenSchritt = { stepId: string; title: string; geplant: number; gemacht: number; mehr: number; tage: string[]; /** Nur bei täglichen Schritten: an welchen Tagen er geplant war. Andere haben keinen festen Tag. */ soll: string[] };
export type JourneyWoche = {
  montag: string;
  laufend: boolean;
  /** null: Für diese Woche ist kein Plan gespeichert. */
  geplant: number | null;
  gemacht: number;
  mehr: number;
  /** Gemacht, bevor ein Plan gespeichert war: Schritt und Tag zählen einmal. */
  ohnePlan: number;
  /** Version am letzten Tag der Woche. */
  version: number | null;
  /** In dieser Woche umgestellt, der erste Versionsstand zählt nicht. */
  wechsel: { tag: string; version: number }[];
  /** Phase, in der die Woche endete. */
  phase: string | null;
  schritte: WochenSchritt[];
};

type Plan = Pick<JourneyVersion, "journey_id" | "version"> & { phases: Phase[]; steps: Step[] };

/**
 * Versionsstand für Zuweisungen von vor dem 02.01.2027. Gab es die Version beim Zuweisen schon, galt sie von Anfang an, denn umgestellt
 * wird nur auf neuere. Sonst ist der Tag der Umstellung unbekannt, und der Plan beginnt heute.
 */
export function ersterStand(a: Pick<Assignment, "program_id" | "version" | "assigned_at">, versionen: Pick<JourneyVersion, "journey_id" | "version" | "published_at">[], jetzt: string) {
  const v = versionen.find(x => x.journey_id === a.program_id && x.version === a.version);
  return { version: a.version, am: v && (v.version === 1 || v.published_at <= a.assigned_at) ? a.assigned_at : jetzt };
}

/** Alle Wochen vom ersten Lebenszeichen bis heute, älteste zuerst. versionen darf schon auf geteilte Schritte beschnitten sein. */
export function journeyWochen(a: Assignment, versionen: Plan[], completions: StepCompletion[], zeit: Zeit): JourneyWoche[] {
  const heute = tagVon(zeit.jetzt, zeit.zone);
  const stand = (a.wechsel ?? []).map(w => ({ version: w.version, tag: tagVon(w.am, zeit.zone) }));
  const start = stand[0]?.tag ?? null;
  const plaene = new Map(versionen.filter(v => v.journey_id === a.program_id).map(v => [v.version, v]));
  const planAm = (tag: string) => { const w = stand.filter(x => x.tag <= tag).at(-1); return w ? plaene.get(w.version) : undefined; };
  const tageJe = new Map<string, Set<string>>();
  for (const c of completions) {
    if (c.client_id !== a.client_id || c.program_id !== a.program_id) continue;
    if (!tageJe.has(c.step_id)) tageJe.set(c.step_id, new Set());
    tageJe.get(c.step_id)!.add(tagVon(c.completed_at, zeit.zone));
  }
  const erster = new Map([...tageJe].map(([id, tage]) => [id, [...tage].sort()[0]]));
  /** Phasen, die an diesem Tag schon offen waren: bis zur ersten, in der vorher noch ein Schritt fehlte. */
  const offenAm = (p: Plan, tag: string) => {
    const offen: Phase[] = [];
    for (const ph of p.phases) {
      const steps = p.steps.filter(st => st.phase_id === ph.id);
      if (!steps.length) continue;
      offen.push(ph);
      if (steps.some(st => !((erster.get(st.id) ?? "9") < tag))) break;
    }
    return offen;
  };
  const anfang = [start, ...erster.values()].filter((x): x is string => x !== null).sort()[0];
  if (!anfang) return [];
  const wochen: JourneyWoche[] = [];
  for (let montag = wocheVon(anfang)[0]; montag <= heute; montag = plusTage(montag, 7)) {
    const tage = wocheVon(montag), je = new Map<string, { st: Step; soll: Set<string>; ende: boolean }>();
    let phase: string | null = null, version: number | null = null, ohnePlan = 0;
    for (const tag of tage) {
      const p = planAm(tag);
      if (!p) { if (start === null || tag < start) for (const t of tageJe.values()) if (t.has(tag)) ohnePlan++; continue; }
      const offen = offenAm(p, tag), ids = new Set(offen.map(x => x.id));
      if (tag <= heute) phase = offen.at(-1)?.title ?? null;
      version = p.version;
      for (const x of je.values()) x.ende = false;
      for (const st of p.steps) {
        const getan = tageJe.get(st.id)?.has(tag) ?? false;
        const dran = ids.has(st.phase_id) && tag !== start;
        if (!getan && !dran) continue;
        const x = je.get(st.id) ?? { st, soll: new Set<string>(), ende: false };
        x.st = st; x.soll.add(tag); x.ende = dran;
        je.set(st.id, x);
      }
    }
    const schritte = [...je.values()].flatMap(({ st, soll, ende }): WochenSchritt[] => {
      const getan = tage.filter(t => soll.has(t) && tageJe.get(st.id)?.has(t)), n = getan.length;
      const vorher = st.cadence === "einmalig" && (erster.get(st.id) ?? "9") < montag;
      const geplant = st.cadence === "taeglich" ? soll.size
        : vorher ? 0
        : st.cadence === "mehrmals_woche" ? (ende ? Math.min(st.pro_woche ?? MEHRMALS_TAGE, soll.size) : Math.min(st.pro_woche ?? MEHRMALS_TAGE, n))
        : ende || n ? 1 : 0;
      if (!geplant && !n) return [];
      return [{ stepId: st.id, title: st.title, geplant, gemacht: Math.min(n, geplant), mehr: Math.max(0, n - geplant), tage: getan, soll: st.cadence === "taeglich" ? [...soll] : [] }];
    });
    const summe = (k: "geplant" | "gemacht" | "mehr") => schritte.reduce((n, x) => n + x[k], 0);
    wochen.push({ montag, laufend: tage.includes(heute), geplant: version === null ? null : summe("geplant"), gemacht: summe("gemacht"), mehr: summe("mehr"), ohnePlan,
      version, phase, schritte, wechsel: stand.slice(1).filter(w => tage.includes(w.tag)) });
  }
  // Wer am Sonntag zugewiesen wird, beginnt am Montag. Die leere Anlaufwoche wäre nur eine Lücke im Bild.
  const erste = wochen[0];
  return erste && !erste.laufend && erste.geplant === 0 && !erste.mehr && !erste.ohnePlan ? wochen.slice(1) : wochen;
}
