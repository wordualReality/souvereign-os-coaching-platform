import type { JourneyInhalt } from "./store";
import { youtubeId } from "./youtube";

// Prüfung vor dem Veröffentlichen (ARC-C13). Reine Regeln ohne Datenzugriff, damit Seite und Aktion dasselbe Ergebnis haben.

export type Befund = { ort: "journey" | "phase" | "schritt"; id: string; text: string };

export type LinkArt = "leer" | "video" | "material" | "ungueltig";

const YOUTUBE_HOST = /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/;

/** YouTube-Links brauchen eine erkennbare Video-Kennung. Andere Webadressen gelten als Material, alles sonst ist ungültig. */
export function linkArt(url: string | null): LinkArt {
  if (!url) return "leer";
  if (youtubeId(url)) return "video";
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "ungueltig";
    return YOUTUBE_HOST.test(u.hostname) || !u.hostname.includes(".") ? "ungueltig" : "material";
  } catch {
    return "ungueltig";
  }
}

export function pruefeJourney(j: JourneyInhalt, zurueckgezogen: (url: string | null) => boolean = () => false, quelleWeg: (kdbId: string) => boolean = () => false): Befund[] {
  const b: Befund[] = [];
  if (!j.title) b.push({ ort: "journey", id: "titel", text: "Der Journey fehlt ein Titel." });
  if (!j.phases.length) b.push({ ort: "journey", id: "phasen", text: "Die Journey braucht mindestens eine Phase." });
  j.phases.forEach((ph, i) => {
    const name = ph.title ? "Die Phase „" + ph.title + "“" : "Phase " + (i + 1);
    if (!ph.title) b.push({ ort: "phase", id: ph.id, text: "Phase " + (i + 1) + " fehlt ein Titel." });
    if (!j.steps.some(st => st.phase_id === ph.id)) b.push({ ort: "phase", id: ph.id, text: name + " ist leer. Füge einen Schritt hinzu oder entferne die Phase." });
  });
  j.steps.forEach((st, i) => {
    const name = st.title ? "„" + st.title + "“" : "Schritt " + (i + 1);
    if (!st.title) b.push({ ort: "schritt", id: st.id, text: "Schritt " + (i + 1) + " fehlt ein Titel." });
    if (linkArt(st.video_url) === "ungueltig") b.push({ ort: "schritt", id: st.id, text: "Der Link bei " + name + " funktioniert nicht. Kopiere die ganze Adresse, zum Beispiel https://youtu.be/..." });
    else if (zurueckgezogen(st.video_url)) b.push({ ort: "schritt", id: st.id, text: "Das Material bei " + name + " hast du zurückgezogen. Trag einen anderen Link ein oder zeig es unter Material wieder." });
    if (st.kdb && quelleWeg(st.kdb.id)) b.push({ ort: "schritt", id: st.id, text: "Die KDB hat die Quelle von " + name + " zurückgezogen. Ersetz den Schritt oder entferne ihn." });
  });
  return b;
}
