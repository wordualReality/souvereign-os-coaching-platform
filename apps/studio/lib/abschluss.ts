import { abschluesseFuer } from "./fortschritt";
import { rhythmusFuer } from "./rhythmus";
import { now, programInVersion, zeitFuer, type Store } from "./store";

/** Hakt einen Schritt der zugewiesenen Version ab. Ist er im laufenden Zeitraum schon erledigt, ändert sich nichts. */
export function schliesseSchrittAb(s: Store, clientId: string, programId: string, stepId: string, note = "") {
  const a = s.assignments.find(x => x.client_id === clientId && x.program_id === programId);
  const st = a && programInVersion(s, programId, a.version)?.steps.find(x => x.id === stepId);
  if (!st) return;
  const r = rhythmusFuer(st.cadence, abschluesseFuer(s.step_completions, clientId, programId, stepId), zeitFuer(s, clientId), st.pro_woche);
  if (!r.erledigt) s.step_completions.push({ client_id: clientId, program_id: programId, step_id: stepId, completed_at: now(), note });
}
