// Doppelte Klienten erkennen (ARC-NEU-15). Gleiche E-Mail oder gleicher Name, unabhängig von Schreibweise und Reihenfolge.
type Person = { id: string; name: string; email: string };

export const namensform = (n: string) =>
  n.toLowerCase().replace(/ß/g, "ss").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/).filter(Boolean).sort().join(" ");
const mail = (e: string) => e.trim().toLowerCase();

export function doppelteFuer(alle: Person[], neu: Omit<Person, "id">): { id: string; name: string; grund: string }[] {
  return alle.flatMap(c => {
    const grund = mail(neu.email) && mail(c.email) === mail(neu.email) ? "gleiche E-Mail" : namensform(neu.name) && namensform(c.name) === namensform(neu.name) ? "gleicher Name" : "";
    return grund ? [{ id: c.id, name: c.name, grund }] : [];
  });
}

/** Alle Paare der Praxis, für die Verwaltung. */
export function doppeltePaare<T extends Person>(alle: T[]): { a: T; b: T; grund: string }[] {
  return alle.flatMap((a, i) => alle.slice(i + 1).flatMap(b => doppelteFuer([b], a).map(d => ({ a, b, grund: d.grund }))));
}
