// Der nächste Schritt aus der Stufenlogik der KDB (P26 Punkt 4). Nur für den Coach. Reine Regeln ohne Datenzugriff.
import { AREAS, ALARM_SCHWELLE } from "./katalog.ts";
import { offenePfeiler, pfeilerFuer, standFuer } from "./stand.ts";
import { naechster, type StufenDatei } from "./stufen.ts";
import type { Zeit } from "./rhythmus";
import type { Program, Store } from "./store";

const PHASE = { S: "stabilisieren", O: "ordnen", W: "wachsen" } as const;

/** gesperrt enthält alles, was für diesen Menschen zu ist. Bereiche ohne Freigabe fehlen schon in der Sicht des Coaches. */
export function naechsterFuer(s: Pick<Store, "assessments" | "einstufungen" | "step_completions">, d: StufenDatei | null, clientId: string, programme: Program[], gesperrt: string[], verworfen: string[], zeit: Zeit): { auf: string; titel: string; grund: string } | null {
  const a = s.assessments.find(x => x.client_id === clientId);
  if (!d || !a || a.status !== "freigegeben") return null;
  const alarm = a.ausgangslage === "alarm" || (a.belastung ?? 0) >= ALARM_SCHWELLE;
  const gewaehlt = [...new Set([...a.ziele.filter(z => z.entscheidung === "aktiv").map(z => z.area), ...programme.flatMap(p => p.steps.map(st => st.area ?? ""))])];
  const bereiche = AREAS.filter(x => gewaehlt.includes(x.key) && standFuer(s, clientId, x.key)).sort((x, y) => gewaehlt.indexOf(x.key) - gewaehlt.indexOf(y.key));
  const phase = (k: (typeof AREAS)[number]["key"]) => { const p = a.coach?.[k]?.phase; return alarm || a.areas?.[k]?.selbstphase === "alarm" ? "stabilisieren" as const : p ? PHASE[p] : null; };
  const traegt = bereiche.flatMap(b => { const offen = offenePfeiler(s, d, clientId, b.key, programme, s.step_completions, zeit); return pfeilerFuer(d, b.key).filter(p => !offen.includes(p)).map(p => p.auf); });
  const r = naechster(d, { bereiche: bereiche.map(b => ({ area: b.key.toUpperCase(), stand: standFuer(s, clientId, b.key)!.stufe, phase: phase(b.key) })), traegt,
    laufend: programme.flatMap(p => p.steps.flatMap(st => (st.kdb ? "protokoll:" + st.kdb.id : []))).filter(x => !traegt.includes(x)), geschafft: [], abgelehnt: verworfen, gesperrt });
  return r.vorschlag && { auf: r.vorschlag.auf, titel: r.vorschlag.titel, grund: r.grund };
}
