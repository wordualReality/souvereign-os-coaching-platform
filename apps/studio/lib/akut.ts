// Atemanhalten gehört nicht hinter den Akut-Knopf: Dort fragt niemand vorher nach Schwangerschaft, Herz, Epilepsie oder Panik.
// Nach der KDB-Regel gibt es solche Übungen nur im gewählten Weg, nach den Sicherheitsfragen.

const ATEM = /atm|atem|luft|pranayama/i;
const HALT = /h[aä]lt\w*\s+(?:(?:für|kurz|etwa|ca\.?|dann|bis|sie|ihn)\s+)*(?:\d|zwei|drei|vier|fünf|sechs|sieben|acht|zehn|die luft|den atem|inne|an\b|sekunden)|an(?:zu)?halten|angehalten|(?:atem|luft)pause/i;
const VERNEINT = /\b(?:nicht|ohne|nie|kein\w*)\b[^.!?]{0,30}(?:an(?:zu)?halten|\ban\b|pause)|h[aä]lt\w*\s+nicht/i;
const TECHNIK = /box[- ]?atm|box breathing|4\s*-\s*7\s*-\s*8|kumbhaka|wim[- ]?hof|\bbolt\b/i;

export const haeltAtemAn = (text: string): boolean =>
  TECHNIK.test(text) || text.split(/(?<=[.!?])\s+/).some(satz => ATEM.test(text) && HALT.test(satz) && !VERNEINT.test(satz));

type Akut = { title: string; steps: string[] };
export const akutGesperrt = (p: Akut): boolean => [p.title, ...p.steps].some(haeltAtemAn);
/** Was Klienten hinter dem Akut-Knopf sehen. */
export const akutAuswahl = <T extends Akut>(liste: T[]): T[] => liste.filter(p => !akutGesperrt(p));

const ALT = "Atme 4 Sekunden ein, halte 4, atme 6 Sekunden aus. Fünfmal.";
export const AKUT_ATEM = "Atme langsam ganz aus und lass die Luft von selbst wieder kommen. Fünfmal.";
/** Die frühere Vorlage steht in bestehenden Ablagen. Ersetzt wird nur der unveränderte Satz. */
export function ersetzeAltenAtemschritt(liste: Akut[]): void {
  for (const p of liste) p.steps = p.steps.map(s => (s === ALT ? AKUT_ATEM : s));
}
