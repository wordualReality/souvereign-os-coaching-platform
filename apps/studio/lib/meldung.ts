import { erinnerungJetzt, MELDUNG, nachts, type Fenster, type FensterAntwort, type FensterWahl } from "./fenster.ts";
import { tagVon, type Zeit } from "./rhythmus.ts";

// Die eine gesammelte Meldung am Tag (Doc 109, P32 Punkt 2). Reine Regeln ohne Datenzugriff.
// Hier steht, ob, wann und mit welchen Worten sie kommt. Solange kein Versand gewählt ist, zeigt die App sie nur oben auf der Startseite.
// Ein späterer Versand ruft dieselbe Funktion auf. Keine andere Stelle meldet sich beim Klienten.
//
// Lesarten ohne Vorgabe:
// - Nachts heißt 22 bis 7 Uhr in der Zeitzone des Klienten. Das gilt auch für die eigene Erinnerung.
// - „Lieber selbst“ meldet sich nur, wenn der Coach etwas geschrieben hat.
// - Die Meldung gehört zum Fenster ihrer Tageshälfte. Ist dort schon etwas beantwortet oder nichts mehr offen, bleibt sie an dem Tag weg.
// - Eine Pause sind sieben Tage ohne Eintrag.
export type Ton = "sanft" | "klar" | "selbst";
export const TOENE: { v: Ton; l: string }[] = [{ v: "sanft", l: "Sanfte Erinnerung" }, { v: "klar", l: "Klare Ansage" }, { v: "selbst", l: "Lieber selbst, nur wenn mein Coach schreibt" }];
export type MeldungWahl = { an: boolean; um: string; ton: Ton };
export const PAUSE_TAGE = 7;

/** Vorbelegt aus dem Einstieg: „Was hilft dir, dranzubleiben?“ und „Wann passt es dir am besten?“ */
export function vorgabe(stil: string | undefined, wann: string | undefined): MeldungWahl {
  return { an: true, um: wann === "morgens" ? "08:00" : "18:00", ton: TOENE.find(t => t.v === stil)?.v ?? "sanft" };
}
export const fensterDer = (w: MeldungWahl): Fenster => (Number(w.um.slice(0, 2)) < 12 ? "morgens" : "abends");

export type Anlass = {
  /** Offene Fragen im Fenster der Meldung. null: Das Fenster ist abgewählt oder gerade zu. */ offen: number | null;
  /** In diesem Fenster ist heute schon etwas beantwortet oder übergangen. */ begonnen: boolean;
  /** Zeitpunkt der letzten Nachricht, falls sie vom Coach kommt. */ vomCoach: string | null;
  /** Letzter eigener Eintrag, gleich welcher Art. */ letzterEintrag: string | null;
};
const uhr = (z: Zeit) => new Intl.DateTimeFormat("en-GB", { timeZone: z.zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(z.jetzt);

/** Der Text, oder null. Er nennt nie, was fehlt. */
export function meldungJetzt(w: MeldungWahl, a: Anlass, z: Zeit, antworten: Pick<FensterAntwort, "tag" | "frage" | "am">[]): string | null {
  const tag = tagVon(z.jetzt, z.zone), frueher = antworten.filter(x => x.frage === MELDUNG);
  if (!w.an || uhr(z) < w.um || nachts(z) || frueher.some(x => x.tag === tag)) return null;
  if (a.begonnen || a.offen === 0) return null;
  const gesehen = frueher.map(x => x.am).sort().at(-1) ?? "", neu = a.vomCoach && a.vomCoach > gesehen && a.vomCoach > (a.letzterEintrag ?? "");
  const coach = neu ? " Dein Coach hat dir geschrieben." : "";
  if (w.ton === "selbst") return coach.trim() || null;
  const pause = a.letzterEintrag && (z.jetzt.getTime() - Date.parse(a.letzterEintrag)) / 864e5 >= PAUSE_TAGE;
  if (pause) return (w.ton === "klar" ? "Weiter ab heute." : "Weiter ab heute, wenn du magst.") + coach;
  if (!a.offen) return coach.trim() || null;
  const wann = fensterDer(w) === "morgens" ? "für den Morgen" : "für den Abend";
  return (w.ton === "klar" ? "Zeit für deine kurzen Fragen " + wann + "." : "Deine kurzen Fragen " + wann + " sind da, wenn du magst.") + coach;
}

/** Alles, was sich heute von selbst meldet: die gesammelte Meldung und die eigene Erinnerung. Mehr gibt es nicht. */
export function meldungenJetzt(w: FensterWahl, wahl: MeldungWahl, a: Anlass, z: Zeit, antworten: FensterAntwort[]): { art: "meldung" | "erinnerung"; text: string }[] {
  const m = meldungJetzt(wahl, a, z, antworten), e = erinnerungJetzt(w, z, antworten);
  return [...(m ? [{ art: "meldung" as const, text: m }] : []), ...(e ? [{ art: "erinnerung" as const, text: e }] : [])];
}
