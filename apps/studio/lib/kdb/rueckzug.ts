import { kdbLesen } from "./lesen.ts";
import { laufende } from "../anfrage.ts";
import { assignedPrograms, type Store } from "../store";

// Hinweis, wenn die KDB eine Quelle zurückgezogen hat (ARC-NEU-11). Die Kopie beim Klienten bleibt lesbar, aber nicht mehr kommentarlos.
// Ist die KDB nicht erreichbar, behauptet die App nichts.

const ausWegen = (s: Store, clientId: string) => laufende(s.kdb_anfragen, clientId).flatMap(a => {
  const v = a.vorschlag!;
  return [...v.weg.protokolle.map(p => p.protokoll), ...(v.anliegen_id ? [v.anliegen_id] : [])].map(id => ({ id, wo: v.titel, anfrage: a.id }));
});
const ausSchritten = (s: Store, clientId: string) => assignedPrograms(s, clientId).flatMap(({ program }) => program.steps.flatMap(st => (st.kdb ? [{ id: st.kdb.id, wo: st.title, anfrage: null }] : [])));

export type Rueckzug = { clientId: string; id: string; wo: string; anfrage: string | null };

/** Alle Stellen bei den sichtbaren Klienten, deren Quelle zurückgezogen ist. */
export async function rueckzuege(s: Store): Promise<Rueckzug[]> {
  const stellen = s.clients.flatMap(c => [...ausSchritten(s, c.id), ...ausWegen(s, c.id)].map(x => ({ ...x, clientId: c.id })));
  if (!stellen.length) return [];
  const weg = new Set((await kdbLesen(true)).zurueckgezogen);
  return stellen.filter((x, i) => weg.has(x.id) && stellen.findIndex(y => y.clientId === x.clientId && y.wo === x.wo) === i);
}
