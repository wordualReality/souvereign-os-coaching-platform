import { bestaetigteZiele } from "./gespraech";
import { fensterJetzt, fragenJetzt, standardWahl, type Kandidat, type Lage } from "./fenster";
import { faelligeSchritte } from "./fortschritt";
import { ALARM_SCHWELLE } from "./katalog";
import { tagVon } from "./rhythmus";
import { assignedPrograms, zeitFuer, type Store } from "./store";

/** Sammelt ein, was das Fenster dieses Klienten braucht. Seite und Aktion rechnen damit gleich. */
export function fensterFuer(s: Store, clientId: string): { lage: Lage; fragen: Kandidat[] } | null {
  const a = s.assessments.find(x => x.client_id === clientId), zeit = zeitFuer(s, clientId);
  const w = s.fenster_wahl.find(x => x.client_id === clientId) ?? standardWahl(clientId), fenster = fensterJetzt(zeit, w.fenster);
  // Solange der Einstieg offen ist, kommen die Fragen von dort.
  if (!fenster || !a || a.status === "in_arbeit" || a.e0.widerrufen_am) return null;
  const lage: Lage = { fenster, tag: tagVon(zeit.jetzt, zeit.zone), zeit, alarm: a.ausgangslage === "alarm" || (a.belastung ?? 0) >= ALARM_SCHWELLE,
    journeys: assignedPrograms(s, clientId).map(({ program }) => ({ program, faellig: faelligeSchritte(program, s.step_completions, clientId, zeit) })),
    completions: s.step_completions.filter(c => c.client_id === clientId), anfragen: s.kdb_anfragen.filter(x => x.client_id === clientId),
    ziele: bestaetigteZiele(a), coachfragen: s.fenster_fragen.filter(f => f.client_id === clientId), antworten: s.fenster_antworten.filter(x => x.client_id === clientId), reize: s.reize.filter(x => x.client_id === clientId) };
  return { lage, fragen: fragenJetzt(lage, w.stumm) };
}
