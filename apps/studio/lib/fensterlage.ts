import { bestaetigteZiele } from "./gespraech";
import { fensterJetzt, fragenJetzt, standardWahl, type Kandidat, type Lage } from "./fenster";
import { faelligeSchritte } from "./fortschritt";
import { abgleichFuer } from "./gegenanzeige";
import { offenePunkte } from "./vorbereitung";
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
  const abends = fenster === "abends", dann = abends ? { ...zeit, jetzt: new Date(zeit.jetzt.getTime() + 864e5) } : zeit;
  // Was zu einer Gegenanzeige passt, wird nicht auch noch vorbereitet.
  lage.vorzubereiten = offenePunkte(assignedPrograms(s, clientId).map(({ program }) => { const nein = new Set(abgleichFuer(s, clientId, program.steps).filter(x => x.art === "treffer").map(x => x.stepId));
    return { program, faellig: faelligeSchritte(program, s.step_completions, clientId, dann).filter(st => !nein.has(st.id)) }; }), abends ? "vorher" : "gleicher_tag", { clientId, anpassungen: s.schritt_anpassungen, vorbereitet: s.vorbereitet, completions: s.step_completions, zeit });
  return { lage, fragen: fragenJetzt(lage, w.stumm) };
}
