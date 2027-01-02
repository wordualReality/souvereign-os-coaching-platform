import type { Assessment, SessionPrep, Ziel } from "./store";

// Seite „Zum Mitbringen“ (Workbook 0.1, Seite 113) und bestätigte Ziele für den Klienten. Reine Regeln ohne Datenzugriff.

export const VOR_FELDER = [
  { k: "stolz", l: "Darauf bin ich stolz" },
  { k: "haengt", l: "Hier hänge ich fest" },
  // Nicht aus dem Workbook, ergänzt mit Doc 108, P29 Punkt 4.
  { k: "dazwischen", l: "Was kam dir zuletzt dazwischen?" },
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

export type PrepFelder = Pick<SessionPrep, "stolz" | "haengt" | "dazwischen" | "versucht" | "klaeren" | "nicht_sprechen" | "programm" | "vereinbart" | "naechster_schritt" | "naechstes_am">;

export function leseFelder(wert: (k: string) => string): PrepFelder {
  const programm = PROGRAMM_GEFUEHL.find(p => p.v === wert("programm"))?.v ?? "";
  const am = wert("naechstes_am");
  return { stolz: wert("stolz"), haengt: wert("haengt"), dazwischen: wert("dazwischen"), versucht: wert("versucht"), klaeren: wert("klaeren"), nicht_sprechen: wert("nicht_sprechen"),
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

export const AKTIONEN = ["speichern", "uebergeben", "zuruecknehmen", "abschliessen"] as const;
export type Aktion = (typeof AKTIONEN)[number];
/** Text, der nicht gespeichert wurde. Die Seite zeigt ihn wieder an, damit nichts verloren geht. */
export type Rest = { l: string; v: string };
export type Meldung = "gespeichert" | "uebergeben" | "zurueckgenommen" | "abgeschlossen" | "konflikt_geteilt" | "konflikt_geaendert" | "konflikt_abgeschlossen";
export type GespraechErgebnis = { meldung: Meldung; reste: Rest[]; /** Notfallworte im neuen Text: Hilfe steht sofort da, gespeichert ist trotzdem. */ hilfe?: { id: string; text: string }[] };
/** Was ein Formular mitschickt. id und stand sagen, welche Seite es zeigte, leer heißt: noch keine. wert gibt null für Felder, die es nicht zeigte. */
export type Eingabe = { id: string | null; stand: string | null; aktion: string; wert: (k: string) => string | null };

const BESCHRIFTUNG: { k: keyof PrepFelder; l: string }[] = [...VOR_FELDER, { k: "programm", l: "So geht es mir mit dem Programm" }, NICHT_SPRECHEN, ...NACH_FELDER, { k: "naechstes_am", l: "Nächstes Gespräch am" }];

/** Jeder Schreibvorgang bekommt einen neuen Stand, auch zwei in derselben Millisekunde. */
function neuerStand(alt: string, zeit: string): string {
  return zeit > alt ? zeit : new Date(Date.parse(alt) + 1).toISOString();
}

/**
 * Wendet ein Formular auf die Seiten des Klienten an und ändert alle direkt.
 * Zeigte das Formular einen anderen Stand als den gespeicherten (Zurück-Taste, zweites Fenster), wird kein Text geschrieben:
 * Sonst läse der Coach etwas, das der Klient für privat hielt. Nur Zurücknehmen gilt auch dann, weil es weniger zeigt und nicht mehr.
 */
export function wendeGespraechAn(alle: SessionPrep[], clientId: string, e: Eingabe, zeit: string, neueId: string): GespraechErgebnis {
  const aktion: Aktion = AKTIONEN.find(a => a === e.aktion) ?? "speichern";
  const gelesen = leseFelder(k => e.wert(k) ?? "");
  const gezeigt = Object.fromEntries(Object.entries(gelesen).filter(([k]) => e.wert(k) !== null)) as Partial<PrepFelder>;
  const offen = offeneSeite(alle, clientId);

  if (e.id !== (offen?.id ?? "") || e.stand !== (offen?.updated_at ?? "")) {
    const gemeint = alle.find(p => p.id === e.id && p.client_id === clientId);
    const vergleich = gemeint ?? offen;
    const reste = BESCHRIFTUNG.filter(({ k }) => gezeigt[k] && gezeigt[k] !== (vergleich?.[k] ?? ""))
      .map(({ k, l }) => ({ l, v: k === "programm" ? PROGRAMM_GEFUEHL.find(p => p.v === gezeigt[k])!.l : gezeigt[k]! }));
    if (aktion === "zuruecknehmen" && gemeint?.status === "geteilt") {
      Object.assign(gemeint, { status: "entwurf", shared_at: null, updated_at: neuerStand(gemeint.updated_at, zeit) });
      return { meldung: "zurueckgenommen", reste };
    }
    return { meldung: gemeint?.status === "abgeschlossen" ? "konflikt_abgeschlossen" : offen?.status === "geteilt" ? "konflikt_geteilt" : "konflikt_geaendert", reste };
  }

  let p = offen;
  if (!p) {
    p = { id: neueId, client_id: clientId, status: "entwurf", ...leseFelder(() => ""), created_at: zeit, updated_at: "", shared_at: null };
    alle.push(p);
  }
  Object.assign(p, gezeigt, { updated_at: p.updated_at ? neuerStand(p.updated_at, zeit) : zeit });
  if (aktion === "uebergeben" && p.status === "entwurf") { p.status = "geteilt"; p.shared_at = zeit; return { meldung: "uebergeben", reste: [] }; }
  if (aktion === "zuruecknehmen" && p.status === "geteilt") { p.status = "entwurf"; p.shared_at = null; return { meldung: "zurueckgenommen", reste: [] }; }
  if (aktion === "abschliessen" && p.status === "geteilt") { p.status = "abgeschlossen"; return { meldung: "abgeschlossen", reste: [] }; }
  return { meldung: "gespeichert", reste: [] };
}
