// Einstieg bis zur ersten Tagesansicht (Doc 75 v2.0 §10.5, 75A v1.2): reine Leseregeln, keine eigenen Empfehlungen.
import * as K from "./katalog.ts";
import * as P from "./profile.ts";
import { gefragteBereiche } from "./stand.ts";
import type { Assessment } from "./store.ts";

const LABEL: Record<string, string> = { e0: "Start", profil: "Profil", fach: "Fachfragen", start: "Ausgangslage", lage: "Zustand", ort: "Ort", dosha_kurz: "Konstitution", zweig_ziel: "Ziel", zweig_baseline: "Baseline", probleme: "Probleme", top3: "Drei wichtigste", erleichterung: "Erleichterung", zweig_halten: "Halten", stufen: "Was schon läuft", vertiefen: "Vertiefen", e2a: "Zustand ausführlich", e2b: "Last und Schlaf", e4: "Zeit", e5: "Muster", dosha_voll: "Konstitution komplett", fertig: "Abschluss" };
export const schrittLabel = (k: string): string => LABEL[k] ?? K.AREAS.find(x => "area:" + x.key === k)?.label ?? k;

/** Schrittfolge nach Doc 75A v1.1: gemeinsamer Einstieg, Zweig, Vollversion nur auf Wunsch und nie im Alarm. */
export function schritteFuer(a: Pick<Assessment, "ausgangslage" | "zweig_alarm" | "zweig_ziel" | "zweig_baseline" | "zweig_halten" | "vollversion">, fachFragen = false): string[] {
  const s = ["e0", "profil", "start", "lage", "ort", "dosha_kurz"];
  if (a.ausgangslage === "ziel") s.push("zweig_ziel");
  if (a.ausgangslage === "baseline") s.push("zweig_baseline");
  // Übersprungen heißt offen: ohne Problem keine Rangfolge, ohne Rangfolge keine Erleichterung.
  if (a.ausgangslage === "alarm") s.push("probleme", ...(a.zweig_alarm.probleme.length ? ["top3"] : []), ...(a.zweig_alarm.top.length ? ["erleichterung"] : []));
  if (a.ausgangslage === "halten") s.push("zweig_halten");
  if (gefragteBereiche(a).length) s.push("stufen");
  if (a.ausgangslage && a.ausgangslage !== "alarm" && fachFragen) s.push("fach");
  if (a.ausgangslage && a.ausgangslage !== "alarm") {
    s.push("vertiefen");
    if (a.vollversion) s.push("e2a", "e2b", ...K.AREAS.map(x => "area:" + x.key), "e4", "e5", "dosha_voll");
  }
  s.push("fertig");
  return s;
}

export type ErsterTag = {
  /** Was heute zählt, immer aus eigenen Antworten. null: dazu gibt es noch keine Antwort. */
  heute: string | null;
  /** Woher der Schritt kommt, in einem Satz. */
  warum: string;
  punkte: { titel: string; text: string | null }[];
};

/**
 * Der erste Tag vor der Freigabe durch den Coach. Zeigt nur, was die Person selbst gewählt oder geschrieben hat.
 * Fehlt etwas, bleibt es offen (R-A10). Ohne Ausgangslage gibt es keinen ersten Tag.
 */
export function ersterTag(a: Pick<Assessment, "ausgangslage" | "zweig_alarm" | "zweig_ziel" | "zweig_baseline" | "zweig_halten">): ErsterTag | null {
  if (a.ausgangslage === "alarm") {
    const name = (id: string) => [...K.PROBLEME, ...P.PROFIL_PROBLEME].find(p => p.id === id)?.l ?? id;
    const { top, probleme, erleichterung } = a.zweig_alarm;
    const erster = top.find(id => erleichterung[id]);
    return {
      heute: erster ? erleichterung[erster] : null,
      warum: erster ? "Dein Schritt für: " + name(erster) + ". Einer reicht für heute." : "Du hast noch keinen Schritt gewählt.",
      punkte: (top.length ? top : probleme.slice(0, 3)).map(id => ({ titel: name(id), text: erleichterung[id] ?? null })),
    };
  }
  if (a.ausgangslage === "ziel") {
    const z = a.zweig_ziel, wert = (v: string) => v && (z.einheit ? v + " " + z.einheit : v);
    return {
      heute: z.text || null,
      warum: z.text ? "Das ist dein Ziel. Den ersten Schritt legt dein Coach mit dir fest." : "Du hast noch kein Ziel gewählt.",
      punkte: z.text ? [{ titel: "Heute", text: wert(z.start) || null }, { titel: "Ziel", text: wert(z.ziel) || null }, { titel: "Zeitraum", text: z.wochen ? z.wochen + " Wochen" : null }] : [],
    };
  }
  if (a.ausgangslage === "baseline") {
    const b = a.zweig_baseline, anker = b.getragen[0];
    return {
      heute: anker ?? null,
      warum: anker ? "Das hat dich früher getragen. Eine Sache reicht für heute." : "Du hast noch nicht gewählt, was dich früher getragen hat.",
      punkte: b.besser.map(v => ({ titel: "Zurück zu: " + (K.BASELINE_KACHELN.find(x => x.v === v)?.l ?? v), text: b.wann ? "war besser " + b.wann : null })),
    };
  }
  if (a.ausgangslage === "halten") {
    const h = a.zweig_halten;
    return {
      heute: h.non_negotiables || null,
      warum: h.non_negotiables ? "Das soll auf keinen Fall wegbrechen." : "Du hast noch nicht gesagt, was auf keinen Fall wegbrechen soll.",
      punkte: [{ titel: "Läuft gut", text: h.gut.join(", ") || null }, { titel: "Daran merkst du, dass es kippt", text: h.fruehwarn.join(", ") || null }],
    };
  }
  return null;
}
