import { bildFuer, satzFuer } from "./bild.ts";
import { hatGliederung, naechsteAktion, phasenFuer } from "./fortschritt.ts";
import { auswerten } from "./reizbild.ts";
import { plusTage, tagVon, type Zeit } from "./rhythmus.ts";
import { rueckblick, type Journey, type RueckblickDaten } from "./rueckblick.ts";
import type { Reiz } from "./reize";
import type { FensterAntwort } from "./fenster";
import type { Client, SessionPrep, StepCompletion } from "./store";

// Überblick für den Coach (Doc 106, P23) und die Bausteine „Wie es dir ging“ und „Was dir hilft“. Reine Regeln ohne Datenzugriff.
// Der Coach ruft das nur mit seiner Sicht auf. Was nicht geteilt ist, fehlt deshalb auch in jeder Zahl.

export const OHNE_GESPRAECH_TAGE = 14, HILFT_AB = 3, ZEILE_AB = 3;
const kurz = (tag: string) => tag.slice(8, 10) + "." + tag.slice(5, 7) + ".";
const mal = (n: number) => (n === 1 ? "einmal" : n + "-mal");

/** Beginnt am Tag des letzten abgeschlossenen Gesprächs vor heute, sonst vor 14 Tagen. */
export function seitWann(seiten: SessionPrep[], clientId: string, zeit: Zeit): { von: string; gespraech: boolean } {
  const heute = tagVon(zeit.jetzt, zeit.zone);
  const letztes = seiten.filter(p => p.client_id === clientId && p.status === "abgeschlossen").map(p => tagVon(p.updated_at, zeit.zone)).filter(t => t < heute).sort().at(-1);
  return letztes ? { von: letztes, gespraech: true } : { von: plusTage(heute, -OHNE_GESPRAECH_TAGE), gespraech: false };
}

export type Lage = {
  /** Wo steht der Mensch? Je laufender Journey ein Satz. */ steht: { journey: string; text: string }[];
  veraendert: string; neu: string[]; gespraech: boolean;
  zuViel: { titel: string; n: number }[];
  naechster: string | null; vereinbart: string | null;
};
type Daten = RueckblickDaten & { seiten: SessionPrep[]; vorname: string };

export function lageFuer(d: Daten): Lage {
  const { zone } = d.zeit, heute = tagVon(d.zeit.jetzt, zone), { von, gespraech } = seitWann(d.seiten, d.clientId, d.zeit);
  const jetzt = rueckblick(d, von, heute), tage = Math.round((Date.parse(heute) - Date.parse(von)) / 864e5) + 1;
  const summe = (r: { getan: { tage: number }[] }) => r.getan.reduce((n, x) => n + x.tage, 0);
  // Ein Vergleich ist nur ehrlich, wenn die Begleitung in der ganzen Zeit davor schon lief.
  const beginn = d.journeys.map(j => tagVon(j.assignment.assigned_at, zone)).sort()[0], davorAb = plusTage(von, -tage);
  const davor = beginn && beginn <= davorAb ? summe(rueckblick(d, davorAb, plusTage(von, -1))) : null, n = summe(jetzt);
  const zuViel = new Map<string, number>();
  for (const c of d.completions) if (c.client_id === d.clientId && c.rating === "zu_viel" && tagVon(c.completed_at, zone) >= von) { const t = d.titel(c.program_id, c.step_id); zuViel.set(t, (zuViel.get(t) ?? 0) + 1); }
  const laufend = d.journeys.map(j => ({ j, b: bildFuer(j.assignment, j.program, j.versionen, d.completions, d.zeit) })).filter(x => !x.b.abgeschlossen && x.j.program.steps.length);
  const naechste = naechsteAktion(laufend.map(x => x.j), d.completions, d.clientId, d.zeit);
  return {
    steht: laufend.map(({ j, b }) => ({ journey: j.program.title, text: (phaseVon(j, d.completions) ? "Phase „" + phaseVon(j, d.completions) + "“. " : "") + satzFuer(b, d.vorname) })),
    veraendert: (gespraech ? "Seit dem letzten Gespräch am " + kurz(von) : "In den letzten " + OHNE_GESPRAECH_TAGE + " Tagen, ein Gesprächsdatum fehlt") + ": "
      + (n ? mal(n) + " etwas gemacht" : "nichts eingetragen") + (davor === null ? "." : ", in gleich langer Zeit davor " + (davor ? mal(davor) : "nichts") + "."),
    neu: [...jetzt.meilensteine.map(m => m.percent + " % in „" + m.journey + "“"), ...jetzt.bestwerte.map(b => "Bestwert bei " + b.name)], gespraech,
    zuViel: [...zuViel].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([titel, m]) => ({ titel, n: m })),
    naechster: naechste ? naechste.title : null,
    vereinbart: d.seiten.filter(p => p.client_id === d.clientId && p.status === "abgeschlossen" && p.naechster_schritt).sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0]?.naechster_schritt ?? null,
  };
}

const phaseVon = (j: Journey, completions: StepCompletion[]) => {
  if (!hatGliederung(j.program)) return null;
  const done = new Set(completions.filter(c => c.client_id === j.assignment.client_id && c.program_id === j.program.id).map(c => c.step_id));
  const phasen = phasenFuer(j.program, done);
  // War jeder Schritt schon einmal dran, läuft die letzte Phase weiter.
  return (phasen.find(p => p.stand === "jetzt") ?? phasen.at(-1))?.phase.title ?? null;
};

export type Hilfe = { titel: string; gut: number; von: number };
/** Was hilft und was zu viel war, immer mit Anzahl und erst ab drei Bewertungen. Ein Zusammenhang, keine Ursache. */
export function hilfreich(d: RueckblickDaten, reize: Reiz[]): { hilft: Hilfe[]; zuViel: Hilfe[] } {
  const je = new Map<string, { titel: string; gut: number; zuViel: number; von: number }>();
  const zaehle = (k: string, titel: string, gut: boolean, zu = false) => { const x = je.get(k) ?? { titel, gut: 0, zuViel: 0, von: 0 }; x.von++; if (gut) x.gut++; if (zu) x.zuViel++; je.set(k, x); };
  for (const c of d.completions) if (c.client_id === d.clientId && c.rating) zaehle(c.program_id + "/" + c.step_id, d.titel(c.program_id, c.step_id), c.rating !== "zu_viel", c.rating === "zu_viel");
  for (const u of d.akut) { const p = d.protokolle.find(x => x.id === u.protocol_id); if (p && u.client_id === d.clientId && u.after !== null) zaehle("akut/" + p.id, p.title, u.after < u.before); }
  for (const a of auswerten(reize, d.zeit).alternativen) if (a.bewertet) je.set("reiz/" + a.titel, { titel: a.titel, gut: a.geholfen, zuViel: 0, von: a.bewertet });
  const genug = [...je.values()].filter(x => x.von >= HILFT_AB);
  const ordne = (k: "gut" | "zuViel") => genug.filter(x => x[k] * 2 >= x.von).sort((a, b) => b[k] / b.von - a[k] / a.von || b.von - a.von).slice(0, 5).map(x => ({ titel: x.titel, gut: x[k], von: x.von }));
  return { hilft: ordne("gut"), zuViel: ordne("zuViel") };
}

/** Mittelwert je Tag aus der Frage nach dem Zustand. Nur der Klient hat diese Antworten in seiner Sicht. */
export function befinden(antworten: FensterAntwort[], clientId: string, ab: string): { tag: string; wert: number }[] {
  const je = new Map<string, number[]>();
  for (const a of antworten) if (a.client_id === clientId && a.frage === "zustand" && a.wert && a.tag >= ab) je.set(a.tag, [...(je.get(a.tag) ?? []), Number(a.wert)]);
  return [...je].sort(([a], [b]) => a.localeCompare(b)).map(([tag, w]) => ({ tag, wert: w.reduce((n, x) => n + x, 0) / w.length }));
}

export type JourneyZeile = { id: string; titel: string; klienten: Client[]; /** null bei weniger als drei Klienten. */ zahlen: { phasen: { titel: string; n: number }[]; zuViel: { titel: string; n: number } | null; unvollstaendig: boolean } | null };
/** Je Journey eine Zeile über die aktiven Klienten. Unter drei nur Namen, sonst wäre die Zahl eine Person. Nach Titel sortiert, keine Rangliste. */
export function journeyZeilen(teile: { client: Client; journey: Journey; ganz: boolean; zeit: Zeit }[], completions: StepCompletion[]): JourneyZeile[] {
  const aktiv = teile.filter(t => t.journey.program.steps.length === 0 || !bildFuer(t.journey.assignment, t.journey.program, t.journey.versionen, completions, t.zeit).abgeschlossen);
  const ids = [...new Set(aktiv.map(t => t.journey.program.id))];
  return ids.map(id => {
    const l = aktiv.filter(t => t.journey.program.id === id), titel = l[0].journey.program.title, klienten = l.map(t => t.client);
    if (l.length < ZEILE_AB) return { id, titel, klienten, zahlen: null };
    const phasen = new Map<string, number>(), zu = new Map<string, { titel: string; wer: Set<string> }>();
    for (const t of l) {
      const ph = phaseVon(t.journey, completions);
      if (ph) phasen.set(ph, (phasen.get(ph) ?? 0) + 1);
      for (const c of completions) if (c.client_id === t.client.id && c.program_id === id && c.rating === "zu_viel") {
        const st = t.journey.program.steps.find(x => x.id === c.step_id);
        if (st) { const x = zu.get(st.id) ?? { titel: st.title, wer: new Set<string>() }; x.wer.add(t.client.id); zu.set(st.id, x); }
      }
    }
    const oben = [...zu.values()].sort((a, b) => b.wer.size - a.wer.size)[0];
    return { id, titel, klienten, zahlen: { phasen: [...phasen].map(([t, n]) => ({ titel: t, n })), zuViel: oben ? { titel: oben.titel, n: oben.wer.size } : null, unvollstaendig: l.some(t => !t.ganz) } };
  }).sort((a, b) => a.titel.localeCompare(b.titel, "de"));
}
