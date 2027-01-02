import type { JourneyInhalt, Kadenz } from "./store";

// Zeitbudget im Journey-Builder (ARC-C13, Nachtrag 22.12.2026). Hinweis für den Coach, nie eine Sperre.

/**
 * So oft zählt ein Schritt in einer Woche. Lesart von PRODUKTBAU: „mehrmals pro Woche“ zählt dreimal,
 * ein einmaliger Schritt einmal, weil er in irgendeiner Woche der Phase anfällt.
 */
export const MAL_PRO_WOCHE: Record<Kadenz, number> = { einmalig: 1, taeglich: 7, mehrmals_woche: 3, woechentlich: 1 };

export type PhasenZeit = { phaseId: string; title: string; minuten: number; ohneDauer: number; ueber: boolean };
export type Zeitbedarf = { phasen: PhasenZeit[]; hoechste: number; ohneDauer: number; budget: number | null; ueberschritten: boolean };

/** Leeres, kaputtes und nicht positives Budget heißt: kein Budget. */
export function leseBudget(roh: string): number | null {
  const n = Math.round(Number(roh));
  return roh.trim() !== "" && Number.isFinite(n) && n > 0 ? Math.min(n, 10080) : null;
}

/** Phasen laufen nacheinander. Verglichen wird deshalb jede Phase für sich, nicht die Summe der ganzen Journey. */
export function zeitbedarf(j: Pick<JourneyInhalt, "phases" | "steps" | "budget_min_woche">): Zeitbedarf {
  const budget = j.budget_min_woche ?? null;
  const phasen = j.phases.map((ph, i) => {
    const steps = j.steps.filter(st => st.phase_id === ph.id);
    const minuten = steps.reduce((n, st) => n + (st.minutes ?? 0) * (st.cadence === "mehrmals_woche" && st.pro_woche ? st.pro_woche : MAL_PRO_WOCHE[st.cadence]), 0);
    return { phaseId: ph.id, title: ph.title || "Phase " + (i + 1), minuten,
      ohneDauer: steps.filter(st => st.minutes === null).length, ueber: budget !== null && minuten > budget };
  });
  return { phasen, budget, hoechste: Math.max(0, ...phasen.map(p => p.minuten)),
    ohneDauer: phasen.reduce((n, p) => n + p.ohneDauer, 0), ueberschritten: phasen.some(p => p.ueber) };
}
