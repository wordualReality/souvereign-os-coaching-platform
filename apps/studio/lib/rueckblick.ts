import { MEILENSTEINE, anteilErledigt } from "./fortschritt.ts";
import { bestwerte, type Bestwert, type Messgroesse, type Messwert } from "./messwerte.ts";
import { plusTage, tagVon, wocheVon, type Zeit } from "./rhythmus.ts";
import { journeyWochen } from "./wochen.ts";
import type { AcuteUse, Assignment, JourneyVersion, Program, StepCompletion } from "./store";

// Wochenrückblick und Rückblick am Meilenstein (Doc 103, P14). Reine Regeln ohne Datenzugriff.
// Klient und Coach rechnen mit derselben Funktion, der Coach nur mit dem, was freigegeben ist. Alle Sätze sind so geschrieben, dass beide sie lesen können.
// Höchstens eine Anpassung, und nur mit Beleg. Kein Satz darüber, was nicht gemacht wurde, außer als Grund dieser einen Anpassung.

export type Journey = { assignment: Assignment; program: Program; versionen: JourneyVersion[] };
export type Meilenstein = { programId: string; journey: string; percent: number; am: string };

/** Tag, an dem jeder Meilenstein erreicht war. Fallen mehrere auf einen Tag, zählt der höchste. */
export function erreichteMeilensteine(j: Journey, completions: StepCompletion[], zone: string): Meilenstein[] {
  const { program, assignment: a } = j, total = program.steps.length;
  const erste = program.steps.flatMap(st => completions.filter(c => c.client_id === a.client_id && c.program_id === program.id && c.step_id === st.id).map(c => c.completed_at).sort().slice(0, 1)).sort();
  const jeTag = new Map<string, Meilenstein>();
  for (const percent of MEILENSTEINE) {
    const i = erste.findIndex((_, n) => anteilErledigt(n + 1, total) >= percent);
    if (i < 0) break;
    const am = tagVon(erste[i], zone);
    jeTag.set(am, { programId: program.id, journey: program.title, percent, am });
  }
  return [...jeTag.values()];
}

export type Rueckblick = {
  von: string; bis: string;
  getan: { titel: string; tage: number }[];
  meilensteine: Meilenstein[];
  bestwerte: (Bestwert & { name: string; einheit: string })[];
  half: string[];
  anpassung: string | null;
};
export type RueckblickDaten = {
  clientId: string; journeys: Journey[]; completions: StepCompletion[]; groessen: Messgroesse[]; werte: Messwert[]; akut: AcuteUse[];
  protokolle: { id: string; title: string }[]; titel: (programId: string, stepId: string) => string; zeit: Zeit;
};

/** von und bis sind Kalendertage, beide zählen mit. */
export function rueckblick(d: RueckblickDaten, von: string, bis: string): Rueckblick {
  const { zone } = d.zeit, drin = (tag: string) => tag >= von && tag <= bis;
  const je = new Map<string, { titel: string; tage: Set<string>; gut: number; zuViel: number }>();
  for (const c of d.completions) {
    const tag = tagVon(c.completed_at, zone);
    if (c.client_id !== d.clientId || !drin(tag)) continue;
    const k = c.program_id + "/" + c.step_id, x = je.get(k) ?? { titel: d.titel(c.program_id, c.step_id), tage: new Set<string>(), gut: 0, zuViel: 0 };
    x.tage.add(tag);
    if (c.rating === "zu_viel") x.zuViel++; else if (c.rating) x.gut++;
    je.set(k, x);
  }
  const schritte = [...je.values()].sort((a, b) => b.tage.size - a.tage.size);
  const akut = d.akut.flatMap(u => {
    const p = d.protokolle.find(x => x.id === u.protocol_id);
    return p && u.client_id === d.clientId && drin(tagVon(u.started_at, zone)) && u.after !== null && u.after < u.before ? [{ titel: p.title, text: "„" + p.title + "“: danach " + u.after + " statt " + u.before }] : [];
  });
  const half = [...akut.filter((x, i) => akut.findIndex(y => y.titel === x.titel) === i).map(x => x.text),
    ...schritte.filter(x => x.gut >= 2 && !x.zuViel).map(x => "„" + x.titel + "“: " + x.gut + "-mal als passend oder leicht bewertet")].slice(0, 3);
  const schwer = schritte.filter(x => x.zuViel).sort((a, b) => b.zuViel - a.zuViel)[0];
  // Nur ganze Wochen. In der laufenden steht noch nicht fest, was daraus wird.
  const knapp = schwer ? undefined : d.journeys.flatMap(j => journeyWochen(j.assignment, j.versionen, d.completions, d.zeit).filter(w => !w.laufend && w.montag >= von && plusTage(w.montag, 6) <= bis))
    .at(-1)?.schritte.filter(x => x.geplant >= 3 && x.gemacht > 0 && x.gemacht * 2 < x.geplant).sort((a, b) => a.gemacht / a.geplant - b.gemacht / b.geplant)[0];
  return {
    von, bis, getan: schritte.map(x => ({ titel: x.titel, tage: x.tage.size })),
    meilensteine: d.journeys.flatMap(j => erreichteMeilensteine(j, d.completions, zone)).filter(m => drin(m.am)),
    bestwerte: d.groessen.filter(g => g.client_id === d.clientId).flatMap(g => bestwerte(g, d.werte).filter(b => drin(b.am)).slice(-1).map(b => ({ ...b, name: g.name, einheit: g.einheit }))),
    half,
    anpassung: schwer ? "„" + schwer.titel + "“ war " + (schwer.zuViel === 1 ? "einmal" : schwer.zuViel + "-mal") + " zu viel. Kürzer oder seltener könnte besser passen."
      : knapp ? "„" + knapp.title + "“ ging " + knapp.gemacht + " von " + knapp.geplant + "-mal. Vielleicht passt eine andere Tageszeit oder eine kleinere Fassung." : null,
  };
}

export const leer = (r: Rueckblick) => !r.getan.length && !r.meilensteine.length && !r.bestwerte.length && !r.half.length;

export const ARTEN = [{ v: "letzte", l: "Letzte Woche" }, { v: "diese", l: "Diese Woche" }, { v: "meilenstein", l: "Letzter Meilenstein" }] as const;
export type Art = (typeof ARTEN)[number]["v"];

/** Zeitraum je Art. Beim Meilenstein vom Tag nach dem vorigen bis zu dem Tag, an dem er erreicht war. null, wenn es noch keinen gibt. */
export function zeitraeume(d: RueckblickDaten): Record<Art, { von: string; bis: string; anlass: string | null } | null> {
  const heute = tagVon(d.zeit.jetzt, d.zeit.zone), diese = wocheVon(heute);
  const alle = d.journeys.flatMap(j => erreichteMeilensteine(j, d.completions, d.zeit.zone).map((m, i, l) => ({ m, von: i ? plusTage(l[i - 1].am, 1) : tagVon(j.assignment.assigned_at, d.zeit.zone) }))).sort((a, b) => a.m.am.localeCompare(b.m.am));
  const m = alle.at(-1);
  return {
    diese: { von: diese[0], bis: heute, anlass: null },
    letzte: { von: plusTage(diese[0], -7), bis: plusTage(diese[0], -1), anlass: null },
    meilenstein: m ? { von: m.von < m.m.am ? m.von : m.m.am, bis: m.m.am, anlass: m.m.percent + " % in „" + m.m.journey + "“" } : null,
  };
}

/** Ohne Wunsch die letzte volle Woche. Steht dort nichts, die laufende. */
export function rueckblickFuer(d: RueckblickDaten, wunsch: string | undefined): { art: Art; anlass: string | null; r: Rueckblick; arten: Art[] } {
  const z = zeitraeume(d), arten = ARTEN.map(a => a.v).filter(v => z[v]);
  const nimm = (art: Art) => ({ art, anlass: z[art]!.anlass, r: rueckblick(d, z[art]!.von, z[art]!.bis), arten });
  const gewuenscht = arten.find(a => a === wunsch);
  if (gewuenscht) return nimm(gewuenscht);
  const letzte = nimm("letzte");
  return leer(letzte.r) ? nimm("diese") : letzte;
}
