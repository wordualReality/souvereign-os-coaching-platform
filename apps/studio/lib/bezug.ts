import type { Bezug } from "./messwerte";
import type { Store } from "./store";

/** Wozu eine Messgröße gehört. Fehlt das Ziel oder die Journey inzwischen, steht nichts da. */
export function bezugText(s: Pick<Store, "assessments" | "programs">, b: Bezug): string | undefined {
  if (!b) return undefined;
  if (b.art === "journey") { const p = s.programs.find(x => x.id === b.id); return p && "Zu „" + p.title + "“"; }
  const z = s.assessments.flatMap(a => a.ziele).find(x => x.id === b.id);
  return z && "Zum Ziel „" + z.ziel + "“";
}

export const zuJourney = (g: { bezug: Bezug }, programId: string) => g.bezug?.art === "journey" && g.bezug.id === programId;
