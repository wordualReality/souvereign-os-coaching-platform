// Merkzettel im Browser: Was der Coach im Entwurf tippt, liegt hier, bis der Server es bestätigt hat.
// Bleibt auf diesem Gerät. Ohne Speicher (z. B. gesperrt) arbeitet das Formular normal weiter, nur ohne Merkzettel.

export type Werte = Record<string, string>;
/** basis: Stände auf dem Server, zu denen die Eingabe passt. Steht dort etwas anderes, hat inzwischen jemand anders geändert. */
export type Zettel = { werte: Werte; basis: Werte[] };

const VORSATZ = "arcava-entwurf:";
const schluessel = (journeyId: string, name: string) => VORSATZ + journeyId + ":" + name;

/** Leerraum am Rand zählt nicht, der Server schneidet ihn ab. */
export const gleich = (a: Werte, b: Werte) => {
  const namen = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...namen].every(n => (a[n] ?? "").trim() === (b[n] ?? "").trim());
};

export function lies(journeyId: string, name: string): Zettel | null {
  try {
    const z = JSON.parse(localStorage.getItem(schluessel(journeyId, name)) ?? "null") as Zettel | null;
    return z?.werte && Array.isArray(z.basis) ? z : null;
  } catch {
    return null;
  }
}

export function merke(journeyId: string, name: string, z: Zettel) {
  try { localStorage.setItem(schluessel(journeyId, name), JSON.stringify(z)); } catch { /* ohne Speicher weiter */ }
}

export function vergiss(journeyId: string, name: string) {
  try { localStorage.removeItem(schluessel(journeyId, name)); } catch { /* ohne Speicher weiter */ }
}

export function vergissAlle(journeyId: string) {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(schluessel(journeyId, ""))) localStorage.removeItem(k);
  } catch { /* ohne Speicher weiter */ }
}
