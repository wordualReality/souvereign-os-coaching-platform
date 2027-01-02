import { bewertetZuViel, ganzeTageSeit, hatOffeneSchritte, letzteAktivitaetIso, TAGE_OHNE_AKTIVITAET, type RisikoDaten } from "./risiko.ts";
import { journeyWochen } from "./wochen.ts";
import type { Journey } from "./rueckblick";
import type { Zeit } from "./rhythmus";

// Was in dieser Woche bei einem Klienten auffällt (Doc 109, P32 Punkt 3). Reine Regeln ohne Datenzugriff, nur mit der Sicht des Coaches.
// Dringendes (Krisenhinweis, Akut, Termin heute) steht nie hier, sondern in gruendeHeute.
//
// Lesarten ohne Vorgabe:
// - Je Klient ein Punkt zur Zeit, der wichtigste zuerst. Mit „Erledigt“ rückt der nächste nach.
// - Ein erledigter Punkt kommt erst wieder, wenn etwas Neues dazukommt. Bleiben Daten weiter aus, nach sieben Tagen.
// - „Weniger als davor“ vergleicht die letzten zwei vollen Wochen und meldet sich ab der Hälfte, wenn davor mindestens drei Mal gemacht war.

/** Abgehakt vom Coach. Gehört nur ihm, der Klient sieht das nie. */
export type WocheErledigt = { id: string; client_id: string; schluessel: string; am: string };
export type Punkt = { schluessel: string; art: "anfrage" | "nachricht" | "assessment" | "zu_viel" | "weniger" | "stille"; satz: string; vorschlag: string; tab: string };

export function punkteFuer(d: RisikoDaten, clientId: string, journeys: Journey[], zeit: Zeit): Punkt[] {
  const as = d.assessments.find(a => a.client_id === clientId), p: Punkt[] = [], jetzt = zeit.jetzt;
  const offen = d.kdb_anfragen?.find(a => a.client_id === clientId && a.von === "client" && a.status === "neu");
  const nachricht = d.messages.filter(m => m.client_id === clientId).at(-1);
  if (nachricht?.author === "client") p.push({ art: "nachricht", schluessel: "nachricht:" + nachricht.sent_at, satz: "Hat dir geschrieben, deine Antwort steht noch aus.", vorschlag: "Lies die Nachricht und antworte kurz.", tab: "nachrichten" });
  // Nach einem Widerruf fehlen dem Coach die Daten. Daraus wird kein Hinweis.
  if (as?.e0?.widerrufen_am) return p;
  if (offen) p.push({ art: "anfrage", schluessel: "anfrage:" + offen.id, satz: "Wartet auf deinen Vorschlag zu einer Anfrage.", vorschlag: "Wähl einen Weg aus der KDB aus.", tab: "anfragen" });
  if (as?.status === "abgeschlossen") p.push({ art: "assessment", schluessel: "assessment:" + (as.completed_at ?? ""), satz: "Hat das Assessment abgeschickt.", vorschlag: "Werte es aus und leg die Ziele fest.", tab: "assessment" });
  const zu = bewertetZuViel(d, clientId);
  if (zu) p.push({ art: "zu_viel", schluessel: "zu_viel:" + zu.stand, satz: zu.n + " der letzten " + zu.von + " bewerteten Schritte waren zu viel.", vorschlag: "Mach einen Schritt kleiner oder plan ihn seltener.", tab: "journey" });
  const letzte = letzteAktivitaetIso(d, clientId), tage = letzte ? ganzeTageSeit(jetzt, letzte) : 0;
  if (letzte && tage >= TAGE_OHNE_AKTIVITAET && hatOffeneSchritte(d, clientId, jetzt)) {
    p.push({ art: "stille", schluessel: "stille:" + letzte + ":" + Math.floor(tage / TAGE_OHNE_AKTIVITAET), satz: "Seit " + tage + " Tagen keine Daten.", vorschlag: "Frag kurz nach, ob die Journey noch passt.", tab: "aktivitaet" });
    return p;
  }
  const w = weniger(d, journeys, zeit);
  if (w) p.push({ art: "weniger", schluessel: "weniger:" + w.montag, satz: w.satz, vorschlag: "Frag, was dazwischenkam, und kürz bei Bedarf.", tab: "journey" });
  return p;
}

/** Früher Hinweis auf einen Abbruch: letzte volle Woche gegen die davor, über alle Journeys zusammen. */
function weniger(d: RisikoDaten, journeys: Journey[], zeit: Zeit): { montag: string; satz: string } | null {
  const je = new Map<string, { geplant: number; gemacht: number; offen: boolean }>();
  for (const j of journeys) for (const w of journeyWochen(j.assignment, j.versionen, d.step_completions as Parameters<typeof journeyWochen>[2], zeit)) {
    if (w.laufend) continue;
    const x = je.get(w.montag) ?? { geplant: 0, gemacht: 0, offen: false };
    x.geplant += w.geplant ?? 0; x.gemacht += w.gemacht; x.offen ||= w.geplant === null;
    je.set(w.montag, x);
  }
  const [davor, zuletzt] = [...je].sort(([a], [b]) => a.localeCompare(b)).slice(-2);
  if (!zuletzt || davor[1].offen || zuletzt[1].offen || davor[1].gemacht < 3 || !zuletzt[1].geplant) return null;
  const anteil = (x: { geplant: number; gemacht: number }) => x.gemacht / x.geplant;
  if (anteil(zuletzt[1]) * 2 > anteil(davor[1])) return null;
  return { montag: zuletzt[0], satz: "Letzte Woche " + (zuletzt[1].gemacht ? zuletzt[1].gemacht + " von " + zuletzt[1].geplant + " geplanten Malen eingetragen" : "keine Daten") + ", davor " + davor[1].gemacht + " von " + davor[1].geplant + "." };
}

export type WochenBild<K> = { auffaellig: { klient: K; punkt: Punkt; weitere: number }[]; erledigt: K[]; ruhig: K[]; ohneDaten: K[] };
/** Jeder Klient steht genau einmal da. Unauffällige kommen gesammelt in eine Zeile. */
export function wochenbild<K extends { id: string }>(klienten: K[], d: RisikoDaten, journeys: (id: string) => Journey[], zeit: (id: string) => Zeit, abgehakt: WocheErledigt[]): WochenBild<K> {
  const bild: WochenBild<K> = { auffaellig: [], erledigt: [], ruhig: [], ohneDaten: [] };
  for (const klient of klienten) {
    const z = zeit(klient.id), alle = punkteFuer(d, klient.id, journeys(klient.id), z);
    const offen = alle.filter(p => !abgehakt.some(x => x.client_id === klient.id && x.schluessel === p.schluessel));
    const letzte = letzteAktivitaetIso({ ...d, assignments: [] }, klient.id);
    if (offen.length) bild.auffaellig.push({ klient, punkt: offen[0], weitere: offen.length - 1 });
    else if (alle.length) bild.erledigt.push(klient);
    else (letzte && ganzeTageSeit(z.jetzt, letzte) < TAGE_OHNE_AKTIVITAET ? bild.ruhig : bild.ohneDaten).push(klient);
  }
  return bild;
}
