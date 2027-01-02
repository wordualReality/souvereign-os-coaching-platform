import type { Kadenz, StepCompletion } from "./store";

// Wann ist ein Schritt wieder dran? Reine Regeln ohne Datenzugriff. Der Zeitpunkt kommt als Parameter, damit sie prüfbar sind.
// Jeder Abschluss bleibt gespeichert. Ob ein Schritt „jetzt“ erledigt ist, ergibt sich nur aus Kadenz und Datum.

export type Zeit = { jetzt: Date; zone: string };

export const STANDARD_ZONE = "Europe/Berlin";

/** „Mehrmals pro Woche“ nennt keine Zahl. Lesart: Nach zwei verschiedenen Tagen fragt die Karte diese Woche nicht mehr nach. Mehr geht immer. */
export const MEHRMALS_TAGE = 2;

/** Die Zeitzone ist ein freies Textfeld. Was der Rechner nicht kennt, gilt als Berlin. */
export function gueltigeZone(zone: string | null | undefined): string {
  if (!zone) return STANDARD_ZONE;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: zone });
    return zone;
  } catch {
    return STANDARD_ZONE;
  }
}

/** Kalendertag in der Zeitzone des Klienten, JJJJ-MM-TT. */
export function tagVon(zeitpunkt: Date | string, zone: string): string {
  const teile = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(zeitpunkt));
  const teil = (typ: string) => teile.find(x => x.type === typ)!.value;
  return teil("year") + "-" + teil("month") + "-" + teil("day");
}

export const plusTage = (tag: string, n: number) => {
  const d = new Date(tag + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Die sieben Tage der Woche, Montag zuerst. */
export function wocheVon(tag: string): string[] {
  const seitMontag = (new Date(tag + "T00:00:00Z").getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => plusTage(tag, i - seitMontag));
}

export const istWiederkehrend = (k: Kadenz) => k !== "einmalig";

export type Rhythmus = {
  /** In diesem Zeitraum schon gemacht: heute, diese Woche oder überhaupt. */
  erledigt: boolean;
  /** Soll der Klient jetzt daran erinnert werden? */
  faellig: boolean;
  /** Verschiedene Tage, an denen der Schritt gemacht wurde. */
  tage: number;
  woche: { tag: string; gemacht: boolean; heute: boolean }[];
  letzter: StepCompletion | null;
  /**
   * Der Abschluss, den der Klient zurücknehmen kann, wenn der Schritt danach wieder offen ist. Nach einem Wechsel der Kadenz können
   * im selben Zeitraum mehrere frühere Tage liegen. Dann ist es null, sonst würde ein Tipp Verlauf löschen, ohne dass sich etwas ändert.
   */
  ruecknehmbar: StepCompletion | null;
};

/** Liegt ein Abschluss im selben Zeitraum wie jetzt? Bei einmaligen Schritten gibt es nur einen Zeitraum. */
export function imZeitraum(cadence: Kadenz, completedAt: string, zeit: Zeit): boolean {
  if (!istWiederkehrend(cadence)) return true;
  const heute = tagVon(zeit.jetzt, zeit.zone);
  const tag = tagVon(completedAt, zeit.zone);
  return cadence === "woechentlich" ? wocheVon(heute).includes(tag) : tag === heute;
}

/** abschluesse: alle Abschlüsse genau dieses Schritts von diesem Klienten. */
export function rhythmusFuer(cadence: Kadenz, abschluesse: StepCompletion[], zeit: Zeit, proWoche?: number | null): Rhythmus {
  const heute = tagVon(zeit.jetzt, zeit.zone);
  const tage = new Set(abschluesse.map(c => tagVon(c.completed_at, zeit.zone)));
  const woche = wocheVon(heute).map(tag => ({ tag, gemacht: tage.has(tag), heute: tag === heute }));
  const imLaufenden = abschluesse.filter(c => imZeitraum(cadence, c.completed_at, zeit));
  const erledigt = imLaufenden.length > 0;
  const genug = cadence === "mehrmals_woche" && woche.filter(t => t.gemacht).length >= (proWoche ?? MEHRMALS_TAGE);
  return {
    erledigt,
    faellig: !erledigt && !genug,
    tage: tage.size,
    woche,
    letzter: abschluesse.reduce<StepCompletion | null>((a, c) => (!a || c.completed_at > a.completed_at ? c : a), null),
    ruecknehmbar: imLaufenden.length === 1 ? imLaufenden[0] : null,
  };
}
