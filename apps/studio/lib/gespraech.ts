import type { Assessment, SessionPrep, Ziel } from "./store";

// Seite „Zum Mitbringen“ (Workbook 0.1, Seite 113) und bestätigte Ziele für den Klienten. Reine Regeln ohne Datenzugriff.

export const VOR_FELDER = [
  { k: "stolz", l: "Darauf bin ich stolz" },
  { k: "haengt", l: "Hier hänge ich fest" },
  { k: "versucht", l: "Das habe ich schon versucht" },
  { k: "klaeren", l: "Das möchte ich im Gespräch klären" },
] as const;
export const NICHT_SPRECHEN = { k: "nicht_sprechen", l: "Darüber möchte ich noch nicht sprechen" } as const;
export const NACH_FELDER = [
  { k: "vereinbart", l: "Das haben wir vereinbart" },
  { k: "naechster_schritt", l: "Mein nächster Schritt" },
] as const;
export const PROGRAMM_GEFUEHL = [
  { v: "leicht", l: "zu leicht" }, { v: "passend", l: "passend" }, { v: "zu_viel", l: "zu viel" }, { v: "weiss_nicht", l: "weiß nicht" },
] as const;

export type PrepFelder = Pick<SessionPrep, "stolz" | "haengt" | "versucht" | "klaeren" | "nicht_sprechen" | "programm" | "vereinbart" | "naechster_schritt" | "naechstes_am">;

export function leseFelder(wert: (k: string) => string): PrepFelder {
  const programm = PROGRAMM_GEFUEHL.find(p => p.v === wert("programm"))?.v ?? "";
  const am = wert("naechstes_am");
  return { stolz: wert("stolz"), haengt: wert("haengt"), versucht: wert("versucht"), klaeren: wert("klaeren"), nicht_sprechen: wert("nicht_sprechen"),
    programm, vereinbart: wert("vereinbart"), naechster_schritt: wert("naechster_schritt"),
    naechstes_am: /^\d{4}-\d{2}-\d{2}$/.test(am) && !Number.isNaN(Date.parse(am)) ? am : "" };
}

/** Die eine offene Seite des Klienten. Nach dem Abschließen beginnt eine neue. */
export function offeneSeite(alle: SessionPrep[], clientId: string): SessionPrep | undefined {
  return alle.find(p => p.client_id === clientId && p.status !== "abgeschlossen");
}

/** Einzige Sicht des Coaches: nur übergebene Seiten, neueste zuerst. Entwürfe erscheinen nie. */
export function uebergebeneSeiten(alle: SessionPrep[], clientId: string): SessionPrep[] {
  return alle.filter(p => p.client_id === clientId && p.shared_at !== null && (p.status === "geteilt" || p.status === "abgeschlossen"))
    .sort((a, b) => b.shared_at!.localeCompare(a.shared_at!));
}

export type KlientZiel = Pick<Ziel, "id" | "area" | "ziel" | "warum" | "zeit_pro_woche_min">;

/** Erst nach der Freigabe und nur aktive Ziele. Interne Felder des Coaches (Status, Konflikt, Voraussetzung) gehen nicht mit. */
export function bestaetigteZiele(a: Pick<Assessment, "status" | "ziele"> | undefined): KlientZiel[] {
  if (a?.status !== "freigegeben") return [];
  return a.ziele.filter(z => z.entscheidung === "aktiv").map(({ id, area, ziel, warum, zeit_pro_woche_min }) => ({ id, area, ziel, warum, zeit_pro_woche_min }));
}
