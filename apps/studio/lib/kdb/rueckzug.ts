import { kdbLesen, type Kdb } from "./lesen.ts";
import { laufende, seitherZu } from "../anfrage.ts";
import { darfHeilkunde } from "../profile.ts";
import { assignedPrograms, type Store } from "../store";

// Hinweis, wenn die KDB eine Quelle zurückgezogen hat (ARC-NEU-11). Die Kopie beim Klienten bleibt lesbar, aber nicht mehr kommentarlos.
// Ob eine Übung in einem laufenden Weg noch gilt, entscheidet allein seitherZu. Hier kommt nur das zurückgezogene Anliegen dazu.
// Ist die KDB nicht erreichbar, behauptet die App nichts.

const ausWegen = (s: Store, clientId: string, kdb: Kdb) => laufende(s.kdb_anfragen, clientId).flatMap(a => {
  const v = a.vorschlag!, zu = [...seitherZu(v, kdb).keys()];
  return [...zu, ...(v.anliegen_id && kdb.zurueckgezogen.includes(v.anliegen_id) ? [v.anliegen_id] : [])].map(id => ({ id, wo: v.titel, anfrage: a.id }));
});
const ausSchritten = (s: Store, clientId: string, kdb: Kdb) => assignedPrograms(s, clientId).flatMap(({ program }) => program.steps.flatMap(st => (st.kdb && kdb.zurueckgezogen.includes(st.kdb.id) ? [{ id: st.kdb.id, wo: st.title, anfrage: null }] : [])));

export type Rueckzug = { clientId: string; id: string; wo: string; anfrage: string | null };

/** Alle Stellen bei den sichtbaren Klienten, deren Quelle zurückgezogen ist. */
export async function rueckzuege(s: Store): Promise<Rueckzug[]> {
  const kdb = await kdbLesen(darfHeilkunde(s.coach_profile?.fachrichtungen ?? []));
  const stellen = s.clients.flatMap(c => [...ausSchritten(s, c.id, kdb), ...ausWegen(s, c.id, kdb)].map(x => ({ ...x, clientId: c.id })));
  return stellen.filter((x, i) => stellen.findIndex(y => y.clientId === x.clientId && y.wo === x.wo) === i);
}
