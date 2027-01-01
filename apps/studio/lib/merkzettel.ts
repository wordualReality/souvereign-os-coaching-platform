// Merkzettel im Browser: Was der Coach im Entwurf tippt, liegt hier, bis der Server es bestätigt hat.
// Bleibt auf diesem Gerät. Ohne Speicher (z. B. gesperrt) arbeitet das Formular normal weiter, nur ohne Merkzettel.
// Jedes Fenster schreibt seinen eigenen Zettel, damit ein Fenster nicht löscht, was im anderen noch offen ist.

export type Werte = Record<string, string>;
/**
 * basis: Stände, die auf dem Server stehen können, wenn niemand sonst etwas geändert hat. Meist einer. Nach einer verlorenen Antwort
 * sind es mehrere, weil offen ist, ob das Gesendete angekommen ist.
 */
export type Zettel = { werte: Werte; basis: Werte[] };

/** server: was nach dem Speichern dort steht, bei „konflikt“ was jemand anders inzwischen gespeichert hat. */
export type SpeicherErgebnis = { status: "ok" | "fehlt" | "konflikt"; server?: Werte };

const VORSATZ = "arcava-entwurf:";
const FENSTER = "arcava-fenster";
const ALT = "alt";
const ERLEDIGT = "erledigt";

/** Leerraum am Rand zählt nicht, der Server schneidet ihn ab. Zeilenumbrüche kommen beim Server als CRLF an. */
const norm = (w: string | undefined) => (w ?? "").replace(/\r\n?/g, "\n").trim();
export const gleich = (a: Werte, b: Werte) => {
  const namen = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...namen].every(n => norm(a[n]) === norm(b[n]));
};

/**
 * Bringt eine Eingabe mit einem fremden Stand zusammen, wenn beide verschiedene Felder geändert haben.
 * null, wenn beide dasselbe Feld verschieden geändert haben oder nicht eindeutig ist, was von wem kommt. Dann entscheidet der Coach.
 */
export function fuehreZusammen(z: Zettel, server: Werte): Werte | null {
  let ergebnis: Werte | null = null;
  for (const b of z.basis) {
    const versuch = { ...server };
    for (const n of Object.keys(z.werte)) {
      const meins = norm(z.werte[n]), vorher = norm(b[n]), dort = norm(server[n]);
      if (meins === vorher) continue;
      if (dort !== vorher && dort !== meins) return null;
      versuch[n] = z.werte[n];
    }
    if (ergebnis && !gleich(ergebnis, versuch)) return null;
    ergebnis = versuch;
  }
  return ergebnis;
}

/** Nur die Felder, die der Coach selbst geändert hat und die auf dem Server anders stehen. */
export function eigeneAenderungen(z: Zettel, server: Werte): Werte {
  return Object.fromEntries(Object.entries(z.werte).filter(([n, w]) =>
    norm(w) !== norm(server[n]) && z.basis.some(b => norm(b[n]) !== norm(w))));
}

const ort = (journeyId: string, name: string) => VORSATZ + journeyId + ":" + name;

let fenster = "";
/** Fenster, das vor dem Neuladen in diesem Tab war. Seine Zettel gehen vor. */
let vorher = "";
function meinFenster(): string {
  if (fenster) return fenster;
  fenster = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  try { vorher = sessionStorage.getItem(FENSTER) ?? ""; sessionStorage.setItem(FENSTER, fenster); } catch { /* ohne Speicher weiter */ }
  return fenster;
}
const meinSchluessel = (journeyId: string, name: string) => ort(journeyId, name) + ":" + meinFenster();

function lies(schluessel: string): Zettel | null {
  try {
    const z = JSON.parse(localStorage.getItem(schluessel) ?? "null") as Zettel | null;
    return z?.werte && Array.isArray(z.basis) && z.basis.length > 0 ? z : null;
  } catch {
    return null;
  }
}

/** Alle Zettel zu einer Stelle, der eigene zuerst. */
function zettelZu(journeyId: string, name: string): string[] {
  const o = ort(journeyId, name);
  const eigene = [o + ":" + meinFenster(), o + ":" + vorher];
  return Object.keys(localStorage)
    .filter(k => (k === o || k.startsWith(o + ":")) && k !== o + ":" + ALT)
    .sort((a, b) => Number(eigene.includes(b)) - Number(eigene.includes(a)));
}

/**
 * Holt eine liegen gebliebene Eingabe und nimmt sie vom Stapel. Lebt das Fenster noch, aus dem sie stammt, legt es sie wieder hin
 * (siehe beobachte).
 */
export function uebernimm(journeyId: string, name: string): Zettel | null {
  try {
    for (const k of zettelZu(journeyId, name)) {
      const z = lies(k);
      localStorage.removeItem(k);
      if (z) return z;
    }
  } catch { /* ohne Speicher weiter */ }
  return null;
}

export function merke(journeyId: string, name: string, z: Zettel) {
  try { localStorage.setItem(meinSchluessel(journeyId, name), JSON.stringify(z)); } catch { /* ohne Speicher weiter */ }
}

export function vergiss(journeyId: string, name: string) {
  try { localStorage.removeItem(meinSchluessel(journeyId, name)); } catch { /* ohne Speicher weiter */ }
}

/** Nach dem Hinzufügen: Dieselbe Eingabe in anderen Fenstern ist damit auch erledigt, sonst entsteht sie dort ein zweites Mal. */
export function erledige(journeyId: string, name: string, werte: Werte) {
  vergiss(journeyId, name);
  try {
    for (const k of zettelZu(journeyId, name)) if (gleich(lies(k)?.werte ?? {}, werte)) localStorage.setItem(k, ERLEDIGT);
  } catch { /* ohne Speicher weiter */ }
}

/** Meldet, wenn ein anderes Fenster den eigenen Zettel genommen oder erledigt hat. */
export function beobachte(journeyId: string, name: string, bei: { genommen: () => void; erledigt: () => void }): () => void {
  const k = meinSchluessel(journeyId, name);
  const pruefe = (e: StorageEvent) => {
    if (e.key !== k) return;
    if (e.newValue === null) bei.genommen(); else if (e.newValue === ERLEDIGT) bei.erledigt();
  };
  window.addEventListener("storage", pruefe);
  return () => window.removeEventListener("storage", pruefe);
}

/** Ohne Browserspeicher bleiben sie wenigstens, solange die Seite offen ist. */
const alteOhneSpeicher = new Map<string, Werte[]>();

/** Ältere Eingaben, die nicht mehr zum Stand auf dem Server passen. Sie bleiben liegen, bis der Coach entscheidet. */
export function liesAlte(journeyId: string, name: string): Werte[] {
  const k = ort(journeyId, name) + ":" + ALT;
  try {
    const a: unknown = alteOhneSpeicher.get(k) ?? JSON.parse(localStorage.getItem(k) ?? "[]");
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}

export function merkeAlte(journeyId: string, name: string, alte: Werte[]) {
  const k = ort(journeyId, name) + ":" + ALT;
  alteOhneSpeicher.delete(k);
  try { if (alte.length) localStorage.setItem(k, JSON.stringify(alte)); else localStorage.removeItem(k); } catch { alteOhneSpeicher.set(k, alte); }
}

export function vergissAlle(journeyId: string) {
  for (const k of alteOhneSpeicher.keys()) if (k.startsWith(ort(journeyId, ""))) alteOhneSpeicher.delete(k);
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(ort(journeyId, ""))) localStorage.removeItem(k);
  } catch { /* ohne Speicher weiter */ }
}
