import type { Ort } from "./himmel.ts";

// Wetter der nächsten Stunden (Doc 103, P14). Der Dienst ist austauschbar: Wer einen anderen nimmt, ersetzt nur hole().
// Bright Sky liefert die Daten des Deutschen Wetterdienstes, ohne Schlüssel und ohne Kosten. Übertragen werden nur gerundete Koordinaten.
// Aufgerufen wird das hier erst, wenn der Klient zugestimmt hat. Das prüft wetterErlaubt in lib/draussen.ts.

export const QUELLE = "Deutscher Wetterdienst, über Bright Sky";
export type Stunde = { bis: string; temperatur: number | null; nass: boolean | null };

const NASS = new Set(["rain", "sleet", "snow", "hail", "thunderstorm"]);

/** Ein Eintrag gilt für die 60 Minuten davor. Fehlen Zustand und Niederschlag, ist die Stunde unbekannt und nicht trocken. */
export function liesBrightSky(roh: unknown): Stunde[] {
  const liste = (roh as { weather?: unknown })?.weather;
  if (!Array.isArray(liste)) return [];
  const zahl = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
  return liste.flatMap((w: Record<string, unknown>): Stunde[] => {
    if (typeof w?.timestamp !== "string" || Number.isNaN(Date.parse(w.timestamp))) return [];
    const mm = zahl(w.precipitation), wk = zahl(w.precipitation_probability), zustand = typeof w.condition === "string" ? w.condition : null;
    const nass = mm === null && zustand === null ? null : (mm ?? 0) >= 0.1 || (zustand !== null && NASS.has(zustand)) || (wk ?? 0) >= 50;
    return [{ bis: new Date(w.timestamp).toISOString(), temperatur: zahl(w.temperature), nass }];
  });
}

const FRISCH = 30 * 60_000, FEHLER = 5 * 60_000;
const ablage = new Map<string, { bis: number; stunden: Stunde[] | null }>();

async function hole({ lat, lon }: Ort, jetzt: Date): Promise<Stunde[] | null> {
  const basis = process.env.ARCAVA_WETTER_URL ?? "https://api.brightsky.dev";
  if (basis === "aus") return null;
  const von = new Date(Math.floor(jetzt.getTime() / 3_600_000) * 3_600_000), bis = new Date(von.getTime() + 5 * 3_600_000);
  const r = await fetch(basis + "/weather?" + new URLSearchParams({ lat: String(lat), lon: String(lon), date: von.toISOString(), last_date: bis.toISOString() }), { signal: AbortSignal.timeout(2500), cache: "no-store" });
  if (!r.ok) return null;
  const stunden = liesBrightSky(await r.json());
  return stunden.length ? stunden : null;
}

/** null heißt: gerade nicht bekannt. Die Seite wartet höchstens zweieinhalb Sekunden und fragt nach einem Fehler fünf Minuten lang nicht erneut. */
export async function wetterFuer(ort: Ort, jetzt: Date): Promise<Stunde[] | null> {
  const k = ort.lat + "/" + ort.lon, da = ablage.get(k);
  if (da && da.bis > jetzt.getTime()) return da.stunden;
  const stunden = await hole(ort, jetzt).catch(() => null);
  ablage.set(k, { bis: jetzt.getTime() + (stunden ? FRISCH : FEHLER), stunden });
  return stunden;
}
