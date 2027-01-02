import { anteilErledigt } from "./fortschritt.ts";
import { istWiederkehrend, tagVon, wocheVon } from "./rhythmus.ts";
import { journeyWochen, type JourneyWoche } from "./wochen.ts";
import type { Assignment, JourneyVersion, Program, StepCompletion } from "./store";
import type { Zeit } from "./rhythmus";

// Was das Bild einer Journey sagt (Doc 106, P22 und P23). Klient und Coach bekommen dieselben Zahlen aus derselben Funktion.

export const ZEITRAEUME = [{ v: "7", l: "7 Tage" }, { v: "4", l: "4 Wochen" }, { v: "alles", l: "Ganze Journey" }] as const;
export type Zeitraum = (typeof ZEITRAEUME)[number]["v"];
export const zeitraumAus = (roh: string | undefined): Zeitraum => ZEITRAEUME.find(z => z.v === roh)?.v ?? "4";

/** Mehr Säulen passen nicht lesbar nebeneinander. Die Seite sagt dazu, wenn Wochen fehlen. */
export const MAX_WOCHEN = 26;

export type Bild = {
  wochen: JourneyWoche[];
  /** Laufende Woche. null, wenn die Journey noch nicht begonnen hat. */
  diese: JourneyWoche | null;
  vorige: JourneyWoche | null;
  einmal: { count: number; total: number; percent: number };
  /** Nur bei Journeys ohne wiederkehrende Schritte, die ganz gemacht sind. */
  abgeschlossen: { von: string; bis: string } | null;
};

export function bildFuer(a: Assignment, program: Program, versionen: JourneyVersion[], completions: StepCompletion[], zeit: Zeit): Bild {
  const meine = completions.filter(c => c.client_id === a.client_id && c.program_id === a.program_id);
  const gemacht = new Set(meine.map(c => c.step_id)), total = program.steps.length, count = program.steps.filter(st => gemacht.has(st.id)).length;
  const fertig = total > 0 && count === total && !program.steps.some(st => istWiederkehrend(st.cadence));
  const bis = fertig ? meine.map(c => c.completed_at).sort().at(-1)! : null;
  // Nach dem letzten Schritt ist die Journey zu Ende. Leere Wochen danach gehören nicht ins Bild.
  const wochen = journeyWochen(a, versionen, meine, zeit).filter(w => !bis || w.montag <= tagVon(bis, zeit.zone));
  return { wochen, diese: wochen.find(w => w.laufend) ?? null, vorige: wochen.at(-2) ?? null,
    einmal: { count, total, percent: anteilErledigt(count, total) },
    abgeschlossen: bis ? { von: a.assigned_at, bis } : null };
}

/** Die Aussage über dem Bild. Zahlen ohne Urteil, und nie eine Woche, für die kein Plan gespeichert ist. */
export function satzFuer(b: Bild, du: string): string {
  const w = b.diese, hast = du === "du" ? "hast du" : "hat " + du;
  if (b.abgeschlossen) return b.einmal.total === 1 ? "Der Schritt ist gemacht." : "Alle " + b.einmal.total + " Schritte sind gemacht.";
  if (!w) return "Noch nichts eingetragen.";
  if (w.geplant === null) return "Diese Woche " + hast + " " + w.ohnePlan + "-mal etwas gemacht.";
  if (w.geplant === 0) return w.mehr ? "Diese Woche " + hast + " " + w.mehr + "-mal etwas gemacht." : "Diese Woche steht kein Schritt im Plan.";
  return "Diese Woche " + hast + " " + w.gemacht + " von " + w.geplant + " geschafft" + (w.mehr ? ", dazu " + w.mehr + "-mal mehr als geplant." : ".");
}

export const wochenIm = (b: Bild, z: Zeitraum) => (z === "alles" ? b.wochen.slice(-MAX_WOCHEN) : b.wochen.slice(-4));
export const tageDerWoche = (w: JourneyWoche) => wocheVon(w.montag);
