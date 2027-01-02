import { MELDUNG, ERINNERUNG, type FensterWahl } from "./fenster";
import { fensterFuer } from "./fensterlage";
import { fensterDer, meldungJetzt, vorgabe, type MeldungWahl } from "./meldung";
import { tagVon } from "./rhythmus";
import { zeitFuer, type Store } from "./store";

export function meldungWahlFuer(s: Store, clientId: string): MeldungWahl {
  const o = s.onboarding_sessions.filter(x => x.client_id === clientId).at(-1), w: FensterWahl | undefined = s.fenster_wahl.find(x => x.client_id === clientId);
  return w?.meldung ?? vorgabe(o?.support_style, o?.best_time);
}
/** Sammelt ein, was die Meldung dieses Klienten braucht. */
export function meldungFuer(s: Store, clientId: string): string | null {
  const a = s.assessments.find(x => x.client_id === clientId);
  if (!a || a.status === "in_arbeit" || a.e0.widerrufen_am) return null;
  const w = meldungWahlFuer(s, clientId), z = zeitFuer(s, clientId), tag = tagVon(z.jetzt, z.zone), f = fensterFuer(s, clientId), fenster = fensterDer(w);
  const antworten = s.fenster_antworten.filter(x => x.client_id === clientId), eigene = antworten.filter(x => x.frage !== MELDUNG && x.frage !== ERINNERUNG);
  const letzte = s.messages.filter(m => m.client_id === clientId).at(-1);
  const eintraege = [...eigene.map(x => x.am), ...s.step_completions.filter(c => c.client_id === clientId).map(c => c.completed_at), ...s.messages.filter(m => m.client_id === clientId && m.author === "client").map(m => m.sent_at)].sort();
  return meldungJetzt(w, { offen: f?.lage.fenster === fenster ? f.fragen.length : null, begonnen: eigene.some(x => x.tag === tag && x.fenster === fenster),
    vomCoach: letzte?.author === "coach" ? letzte.sent_at : null, letzterEintrag: eintraege.at(-1) ?? null }, z, antworten);
}
