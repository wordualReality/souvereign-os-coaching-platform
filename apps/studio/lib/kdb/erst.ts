import { suche } from "../anliegen.ts";
import { kdbLesen } from "./lesen.ts";

/** Steht vor jedem Speichern und Suchen mit freiem Text. Trifft etwas, zeigt die App nur die Hilfe. Geht auch ohne erreichbare KDB. */
export async function notfallIn(...texte: string[]): Promise<string[]> {
  const t = texte.filter(Boolean).join(" ");
  return t ? suche((await kdbLesen(false)).daten, t).notfall : [];
}
