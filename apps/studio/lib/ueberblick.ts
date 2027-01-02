import { schrittTitel } from "@/lib/aktivitaet";
import { AREAS, type AreaKey } from "@/lib/katalog";
import { hilfreich, lageFuer } from "@/lib/lage";
import type { Journey, RueckblickDaten } from "@/lib/rueckblick";
import { standFuer, type Stufe } from "@/lib/stand";
import { assignedPrograms, zeitFuer, type Store } from "@/lib/store";
import { istGeteilt, nurGeteilte } from "@/lib/teilen";

// Holt die Angaben für Überblick, Druckseite und Startseite des Coaches. s ist immer schon seine Sicht.

/** Journeys eines Klienten, beschnitten auf die geteilten Schritte, auch in früheren Versionen. */
export const geteilteJourneys = (s: Store, clientId: string): (Journey & { ganz: boolean })[] => assignedPrograms(s, clientId).map(({ assignment, program }) => {
  const geteilt = nurGeteilte(s.steps_nicht_geteilt, clientId, program);
  return { assignment, program: geteilt, ganz: geteilt.steps.length === program.steps.length,
    versionen: s.journey_versions.filter(v => v.journey_id === program.id).map(v => ({ ...v, steps: v.steps.filter(st => istGeteilt(s.steps_nicht_geteilt, clientId, program.id, st.id)) })) };
});

export const rueckblickDaten = (s: Store, clientId: string, journeys: Journey[]): RueckblickDaten => ({ clientId, journeys, completions: s.step_completions, groessen: s.messgroessen, werte: s.messwerte,
  akut: s.acute_uses, protokolle: s.acute_protocols, titel: (p, st) => schrittTitel(s, p, st), zeit: zeitFuer(s, clientId) });

export const lageVon = (s: Store, clientId: string, vorname: string) => lageFuer({ ...rueckblickDaten(s, clientId, geteilteJourneys(s, clientId)), seiten: s.session_preps, vorname });
export const hilfeVon = (s: Store, clientId: string, journeys: Journey[]) => hilfreich(rueckblickDaten(s, clientId, journeys), s.reize.filter(r => r.client_id === clientId));

/** Stand als Wort, nur für Bereiche, um die es gerade geht (P26 Punkt 6). */
export function standWorte(s: Store, clientId: string): { area: AreaKey; stufe: Stufe }[] {
  const wichtig = new Set<string>([...(s.assessments.find(a => a.client_id === clientId)?.ziele ?? []).filter(z => z.entscheidung === "aktiv").map(z => z.area), ...assignedPrograms(s, clientId).flatMap(x => x.program.steps.map(st => st.area ?? "")),
    ...s.einstufungen.filter(e => e.client_id === clientId).map(e => e.area)]);
  return AREAS.flatMap(a => { const st = wichtig.has(a.key) ? standFuer(s, clientId, a.key) : null; return st ? [{ area: a.key, stufe: st.stufe }] : []; });
}
