// „An Tagen mit X fiel Y oft aus“ (Doc 108, P29 Punkt 3). Reine Regeln ohne Datenzugriff, gerechnet wird nur mit den Daten des Klienten.
//
// Lesarten ohne Vorgabe:
// - Ausfallen kann nur, was an diesem Tag geplant war: tägliche Schritte und Termine mit festem Wochentag.
// - Ein Tag ohne jede Spur zählt nicht, das sind keine Daten und kein Ausfall. Dass nur X oder nur Y eingetragen ist, belegt die Tage ohne X nicht,
//   sonst stünden dort immer null Ausfälle und fast jedes Paar sähe wie ein Muster aus.
// - Deutlich öfter heißt: an mindestens drei Tagen, mindestens jedes zweite Mal und 40 Prozentpunkte über den anderen Tagen, von denen es auch drei gibt.
// - Der Coach bekommt die Zahlen vom Tag des Teilens, damit beide dasselbe lesen.
import { serienAm } from "./anliegen.ts";
import { ERINNERUNG, type FensterAntwort } from "./fenster.ts";
import { plusTage, tagVon, type Zeit } from "./rhythmus.ts";
import { journeyWochen } from "./wochen.ts";
import type { KdbAnfrage } from "./anfrage";
import type { Assignment, JourneyVersion, StepCompletion } from "./store";

export const MUSTER_TAGE = 56, MUSTER_AB = 3, ABSTAND = .4, HOECHSTENS_MUSTER = 2, WIEDER_AB = 3;
export type Muster = { x: string; y: string; x_titel: string; y_titel: string; fehl: number; mit: number; sonst_fehl: number; sonst: number };
/** Antwort des Klienten zu einem Muster, mit den Zahlen von damals. Der Coach bekommt die Zeile nur, wenn geteilt gesetzt ist. */
export type MusterAntwort = Muster & { id: string; client_id: string; antwort: "stimmt" | "nein"; geteilt: boolean; am: string };
export const schrittKennung = (programId: string, stepId: string) => "s:" + programId + ":" + stepId;

type Daten = { clientId: string; assignments: Assignment[]; versionen: JourneyVersion[]; completions: StepCompletion[]; anfragen: KdbAnfrage[]; antworten: FensterAntwort[]; zeit: Zeit };

export function musterFuer(d: Daten): Muster[] {
  const heute = tagVon(d.zeit.jetzt, d.zeit.zone), ab = plusTage(heute, -MUSTER_TAGE), im = (t: string) => t >= ab && t < heute;
  const geplant = new Map<string, Set<string>>(), gemacht = new Map<string, Set<string>>(), titel = new Map<string, string>();
  const merke = (m: Map<string, Set<string>>, tag: string, k: string) => { if (im(tag)) m.set(tag, (m.get(tag) ?? new Set()).add(k)); };
  for (const a of d.assignments.filter(x => x.client_id === d.clientId)) {
    for (const v of d.versionen.filter(x => x.journey_id === a.program_id).sort((p, q) => p.version - q.version)) for (const st of v.steps) titel.set(schrittKennung(a.program_id, st.id), st.title);
    for (const w of journeyWochen(a, d.versionen, d.completions, d.zeit)) for (const st of w.schritte) for (const t of st.soll) merke(geplant, t, schrittKennung(a.program_id, st.stepId));
  }
  for (const c of d.completions) if (c.client_id === d.clientId) merke(gemacht, tagVon(c.completed_at, d.zeit.zone), schrittKennung(c.program_id, c.step_id));
  for (const a of d.anfragen) if (a.client_id === d.clientId && a.uebernommen) {
    const bis = a.beendet_at ? tagVon(a.beendet_at, d.zeit.zone) : heute;
    for (let t = ab; t < heute && t < bis; t = plusTage(t, 1)) for (const x of serienAm(a.uebernommen.serien, t)) { const k = "t:" + a.id + ":" + x.protokoll; titel.set(k, x.titel); merke(geplant, t, k); }
    for (const h of a.uebernommen.haken) merke(gemacht, h.datum, "t:" + a.id + ":" + h.protokoll);
  }
  const gefragt = new Set(d.antworten.filter(x => x.client_id === d.clientId && x.frage !== ERINNERUNG).map(x => x.tag));
  const xs = new Set([...gemacht.values()].flatMap(s => [...s])), ys = new Set([...geplant.values()].flatMap(s => [...s])), treffer: Muster[] = [];
  for (const y of ys) for (const x of xs) {
    if (x === y || !titel.has(x) || titel.get(x) === titel.get(y)) continue;
    const m: Muster = { x, y, x_titel: titel.get(x)!, y_titel: titel.get(y)!, fehl: 0, mit: 0, sonst_fehl: 0, sonst: 0 };
    for (const [tag, soll] of geplant) {
      if (!soll.has(y)) continue;
      const da = gemacht.get(tag) ?? new Set<string>(), aus = da.has(y) ? 0 : 1;
      if (da.has(x)) { m.mit++; m.fehl += aus; }
      else if (gefragt.has(tag) || [...da].some(k => k !== y)) { m.sonst++; m.sonst_fehl += aus; }
    }
    if (m.fehl >= MUSTER_AB && m.sonst >= MUSTER_AB && m.fehl * 2 >= m.mit && abstand(m) >= ABSTAND - 1e-9) treffer.push(m);
  }
  return treffer.sort((a, b) => abstand(b) - abstand(a) || b.fehl - a.fehl);
}
const abstand = (m: Muster) => m.fehl / m.mit - m.sonst_fehl / m.sonst;

/** Was der Klient sieht: Neues, Bestätigtes und alles, was er gerade teilt. „Stimmt nicht“ bleibt weg, bis drei weitere Fälle dazukommen. */
export function offeneMuster(jetzt: Muster[], antworten: MusterAntwort[]): { m: Muster; antwort: MusterAntwort | null }[] {
  const zu = (m: Muster) => antworten.find(a => a.x === m.x && a.y === m.y) ?? null;
  const neu = jetzt.filter(m => { const a = zu(m); return !a || a.antwort === "stimmt" || m.fehl >= a.fehl + WIEDER_AB; }).slice(0, HOECHSTENS_MUSTER).map(m => { const a = zu(m); return a?.geteilt ? { m: a as Muster, antwort: a } : { m, antwort: a?.antwort === "nein" ? null : a }; });
  return [...neu, ...antworten.filter(a => a.geteilt && !neu.some(n => n.m.x === a.x && n.m.y === a.y)).map(a => ({ m: a as Muster, antwort: a }))];
}
export const musterSatz = (m: Muster) => "An Tagen mit „" + m.x_titel + "“ fiel „" + m.y_titel + "“ " + m.fehl + " von " + m.mit + " Mal aus, sonst " + m.sonst_fehl + " von " + m.sonst + " Mal.";
