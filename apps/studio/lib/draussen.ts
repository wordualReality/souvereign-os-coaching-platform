import { mond, ortFuer, sonne, type Ort } from "./himmel.ts";
import { tagVon, type Zeit } from "./rhythmus.ts";
import type { Assessment, Step } from "./store";
import type { Stunde } from "./wetter";

// Draußen oder drinnen (Doc 103, P14, Regel wie P13). Reine Regeln ohne Datenzugriff.
// Getauscht wird nur zwischen Schritten, die in derselben Journey gerade dran sind. Die Journey selbst ändert sich nicht.
// Reihenfolge: Alarm und Gegenanzeigen, dann die freie Zeit, dann das Wetter.
//
// Lesarten ohne Vorgabe:
// - „Hell“ heißt: Die Sonne ist auf und geht erst unter, wenn der Schritt fertig ist, mindestens in 30 Minuten.
// - Ohne Angabe zur freien Zeit holt gutes Wetter keinen Schritt nach vorn. Nasses Wetter tauscht trotzdem, denn es nimmt niemandem Zeit.
// - Die Angabe zur Zeit gilt drei Stunden, „heute voll“ bis zum Ende des Tages.

/** minuten 0 heißt: heute voll. Der Coach sieht das nie. */
export type FreieZeit = { client_id: string; minuten: number; seit: string };
export const ZEITEN = [15, 30, 60] as const;
const DREI_STUNDEN = 3 * 3_600_000;

export function freieZeit(liste: FreieZeit[], clientId: string, zeit: Zeit): number | null {
  const x = liste.find(y => y.client_id === clientId);
  if (!x) return null;
  const alt = zeit.jetzt.getTime() - Date.parse(x.seit);
  return (x.minuten === 0 ? tagVon(x.seit, zeit.zone) === tagVon(zeit.jetzt, zeit.zone) : alt >= 0 && alt < DREI_STUNDEN) ? x.minuten : null;
}

/** Ohne ausdrückliches Ja, ohne Einwilligung oder ohne bekannten Ort fragt die App keinen Dienst. */
export function wetterErlaubt(a: Pick<Assessment, "wetter_erlaubt" | "e0" | "e1"> | undefined): Ort | null {
  return a && a.wetter_erlaubt === true && a.e0?.einwilligung !== false && !a.e0?.widerrufen_am ? ortFuer(a.e1?.wohnort) : null;
}

export type Lage = {
  ort: string; temperatur: number | null;
  /** In den nächsten drei Stunden. null, wenn der Dienst es nicht weiß. */
  trocken: boolean | null;
  auf: Date | null; unter: Date | null; mond: string;
};

export function lageFuer(ort: Ort, stunden: Stunde[] | null, zeit: Zeit): Lage {
  const t = zeit.jetzt.getTime(), nah = (stunden ?? []).filter(s => Date.parse(s.bis) > t && Date.parse(s.bis) < t + DREI_STUNDEN + 3_600_000);
  const trocken = nah.some(s => s.nass) ? false : nah.length >= 3 && nah.every(s => s.nass === false) ? true : null;
  const s = sonne(tagVon(zeit.jetzt, zeit.zone), ort);
  return { ort: ort.name, temperatur: nah[0]?.temperatur ?? null, trocken, auf: s?.auf ?? null, unter: s?.unter ?? null, mond: mond(zeit.jetzt) };
}

const uhr = (d: Date, zone: string) => d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: zone });

/** Warum draußen gerade nicht passt. null, wenn nichts dagegen spricht oder zu wenig bekannt ist. */
function dagegen(l: Lage, st: Step, zeit: Zeit, a: Pick<Assessment, "e1"> | undefined): string | null {
  const t = zeit.jetzt.getTime();
  if (l.trocken === false) return "In den nächsten drei Stunden ist es nass.";
  if (l.auf && t < l.auf.getTime()) return "Es ist noch dunkel, hell wird es um " + uhr(l.auf, zeit.zone) + " Uhr.";
  if (l.unter && t + Math.max(30, st.minutes ?? 0) * 60_000 > l.unter.getTime()) return t > l.unter.getTime() ? "Es ist schon dunkel." : "Es wird um " + uhr(l.unter, zeit.zone) + " Uhr dunkel.";
  if (l.temperatur !== null && l.temperatur <= 0 && a?.e1?.kaelte === "halte ich kaum aus") return "Es ist sehr kalt.";
  if (l.temperatur !== null && l.temperatur >= 28 && ["wird mir schnell zu viel", "halte ich kaum aus"].includes(a?.e1?.hitze ?? "")) return "Es ist sehr warm.";
  return null;
}

export type Wahl = { schritt: Step | null; grund: string | null; /** Der Schritt, an dessen Stelle dieser steht. */ statt: string | null };

/**
 * plan ist der Schritt, der nach der Journey dran wäre, faellig alle, die jetzt dran sind (in Reihenfolge).
 * schritt null heißt: heute kein Vorschlag, weil der Klient „heute voll“ angegeben hat.
 */
export function waehle(plan: Step, faellig: Step[], x: { lage: Lage | null; frei: number | null; gesperrt: Set<string>; alarm: boolean; zeit: Zeit; angaben?: Pick<Assessment, "e1"> }): Wahl {
  const { lage, frei, zeit } = x;
  if (frei === 0) return { schritt: null, grund: "Heute ist voll. Dann ist heute nichts dran.", statt: null };
  const passt = (st: Step) => frei === null || st.minutes === null || st.minutes <= frei;
  const wahl = faellig.filter(st => !x.gesperrt.has(st.id) && passt(st));
  const nimm = (st: Step, grund: string): Wahl => ({ schritt: st, grund, statt: st.id === plan.id ? null : plan.title });
  let jetzt = plan, grund: string | null = null;
  if (!passt(plan)) {
    if (!wahl.length) return nimm(plan, "Für " + frei + " Minuten ist kein Schritt dabei. Mach so viel, wie passt.");
    jetzt = wahl[0]; grund = "Passt in deine " + frei + " Minuten.";
  }
  // Im Alarm bleibt es beim Plan. Dort zählt Ruhe und nicht das Wetter.
  if (!lage || x.alarm) return { ...nimm(jetzt, ""), grund };
  if (jetzt.ort === "draussen") {
    const nein = dagegen(lage, jetzt, zeit, x.angaben);
    if (!nein) return nimm(jetzt, lage.trocken ? "Die nächsten drei Stunden bleiben trocken, und es ist hell." : grund ?? "");
    const drin = wahl.find(st => st.ort === "drinnen");
    return drin ? nimm(drin, nein + " Deshalb ein Schritt für drinnen aus derselben Journey.") : nimm(jetzt, nein + " Für drinnen ist hier gerade kein Schritt dran. Entscheide selbst.");
  }
  const raus = frei !== null && lage.trocken ? wahl.find(st => st.ort === "draussen" && !dagegen(lage, st, zeit, x.angaben)) : undefined;
  if (raus) return nimm(raus, "Du hast gerade Zeit, es bleibt trocken, und es ist hell. Deshalb ein Schritt für draußen.");
  return { ...nimm(jetzt, ""), grund };
}

/** „Köln, 4 Grad, die nächsten drei Stunden nass. Hell von 08:36 bis 16:38 Uhr.“ */
export function lageText(l: Lage, zone: string): string {
  const teile = [l.ort, l.temperatur !== null ? Math.round(l.temperatur) + " Grad" : "", l.trocken === null ? "" : "die nächsten drei Stunden " + (l.trocken ? "trocken" : "nass")].filter(Boolean);
  return teile.join(", ") + "." + (l.auf && l.unter ? " Hell von " + uhr(l.auf, zone) + " bis " + uhr(l.unter, zone) + " Uhr." : "");
}
