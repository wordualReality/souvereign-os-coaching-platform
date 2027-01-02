import { AREAS, type AreaKey } from "./katalog.ts";
import { tagVon, wocheVon, type Zeit } from "./rhythmus.ts";
import type { JourneyVersion, Program, StepCompletion } from "./store";

// Verlauf je Lebensbereich (ARC-C26): an wie vielen Tagen einer Woche etwas gemacht wurde. Zählt Tage, nicht Haken, damit viele kleine Schritte nicht besser aussehen.

export type VerlaufZeile = { area: AreaKey | ""; label: string; wochen: { montag: string; tage: number }[]; leicht: number; passend: number; zu_viel: number };

export function verlaufJeBereich(programme: Program[], versionen: JourneyVersion[], completions: StepCompletion[], clientId: string, zeit: Zeit, wochen = 8): VerlaufZeile[] {
  const bereichVon = (programId: string, stepId: string): AreaKey | "" => {
    const alle = [...programme.filter(p => p.id === programId), ...versionen.filter(v => v.journey_id === programId).sort((a, b) => b.version - a.version)];
    return alle.map(x => x.steps.find(st => st.id === stepId)?.area).find(Boolean) ?? "";
  };
  const montage: string[] = [];
  for (let i = 0, tag = tagVon(zeit.jetzt, zeit.zone); i < wochen; i++) {
    const montag = wocheVon(tag)[0], davor = new Date(montag + "T00:00:00Z");
    montage.unshift(montag);
    davor.setUTCDate(davor.getUTCDate() - 1);
    tag = davor.toISOString().slice(0, 10);
  }
  const meine = completions.filter(c => c.client_id === clientId).map(c => ({ area: bereichVon(c.program_id, c.step_id), tag: tagVon(c.completed_at, zeit.zone), rating: c.rating }));
  const da = new Set<AreaKey | "">([...programme.flatMap(p => p.steps.map(st => st.area ?? "")), ...meine.map(m => m.area)]);
  return [...AREAS.map(a => ({ key: a.key as AreaKey | "", label: a.label })), { key: "" as const, label: "Ohne Bereich" }].filter(a => da.has(a.key)).map(a => {
    const hier = meine.filter(m => m.area === a.key), zahl = (r: string) => hier.filter(m => m.rating === r && m.tag >= montage[0]).length;
    return { area: a.key, label: a.label, leicht: zahl("leicht"), passend: zahl("passend"), zu_viel: zahl("zu_viel"),
      wochen: montage.map(montag => ({ montag, tage: new Set(hier.filter(m => wocheVon(m.tag)[0] === montag).map(m => m.tag)).size })) };
  });
}
