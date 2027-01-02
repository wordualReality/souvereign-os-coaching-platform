import { gleicheAb } from "./gegenanzeige";
import { freieZeit } from "./draussen";
import { kdbSchritt } from "./kdb/schritt";
import type { KdbProtokoll } from "./kdb/lesen";
import { darfHeilkunde } from "./profile";
import { angeboteFuer, gesperrteFuer, type Reiz } from "./reize";
import { betreuungFuer, type Betreuungshilfe } from "./reizbild";
import { assignedPrograms, zeitFuer, type Step, type Store } from "./store";
import type { SkillDatei } from "./skills";

/** s ist die Sicht dessen, der gerade schaut. So gerät nichts Ungeteiltes in eine Entscheidung des Coaches. */
function trifft(s: Store, clientId: string, alle: KdbProtokoll[]) {
  const steps = alle.map((p): Step => ({ id: p.id, phase_id: "", cadence: "einmalig", ...kdbSchritt(p) }));
  const t = new Set(gleicheAb(steps, s.assessments.find(a => a.client_id === clientId), s.sov_importe.find(x => x.client_id === clientId), darfHeilkunde(s.coach_profile?.fachrichtungen ?? [])).filter(x => x.art === "treffer").map(x => x.stepId));
  return (id: string) => t.has(id);
}
/** Für den Coach. Eine nicht einzeln belegte Gegenanzeige sperrt hier nicht, sie steht am Vorschlag. */
export const gesperrtFuer = (s: Store, clientId: string, alle: KdbProtokoll[]) => gesperrteFuer(alle, trifft(s, clientId, alle), true);
const imPlan = (s: Store, clientId: string) => assignedPrograms(s, clientId).flatMap(x => x.program.steps.flatMap(st => st.kdb?.id ?? []));

/** Beim Klienten zählt auch, ob die KDB die Gegenanzeigen einzeln belegt hat. Hier schaut kein Coach mehr darüber. */
export const angeboteJetzt = (s: Store, clientId: string, alle: KdbProtokoll[], r: Reiz) => angeboteFuer(alle, r, { minuten: freieZeit(s.freie_zeit, clientId, zeitFuer(s, clientId)), im_weg: imPlan(s, clientId),
  gesperrt: gesperrteFuer(alle, trifft(s, clientId, alle)), bisher: s.reize.filter(x => x.client_id === clientId) });

export function betreuungJetzt(s: Store, coachId: string, clientId: string, kdb: { protokolle: KdbProtokoll[]; skills: SkillDatei | null }, stufe: { auf: string; titel: string; grund: string } | null): Betreuungshilfe {
  // Zum Angebot gehört, was in eigenen Journeys steht oder zu einer angebotenen Methode gehört.
  const an = new Set([...s.programs.filter(p => s.journey_besitzer[p.id] === coachId).flatMap(p => p.steps.flatMap(st => st.kdb?.id ?? [])),
    ...(kdb.skills?.skills ?? []).flatMap(k => k.methoden.filter(m => s.coach_profile?.lernen?.an[k.id]?.includes(m.id)).flatMap(m => m.techniken.map(t => t.protokoll)))]);
  return betreuungFuer(s.reize.filter(r => r.client_id === clientId), zeitFuer(s, clientId), { protokolle: kdb.protokolle, gesperrt: gesperrtFuer(s, clientId, kdb.protokolle),
    imAngebot: id => an.has(id), imPlan: imPlan(s, clientId), entschieden: s.betreuung_entscheidungen.filter(e => e.client_id === clientId), stufe });
}
