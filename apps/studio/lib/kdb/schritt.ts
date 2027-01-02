import { AREAS } from "../katalog.ts";
import type { KdbProtokoll } from "./lesen";

/** Ein freigegebenes KDB-Protokoll als Journey-Schritt. Kopie vom Zeitpunkt des Einfügens. */
export const kdbSchritt = (p: KdbProtokoll) => ({ title: p.titel, body: p.schritte.join("\n"), video_url: null, minutes: p.dauer_min || null,
  area: AREAS.find(a => a.key === p.area.toLowerCase())?.key ?? ("" as const), kdb: { id: p.id, titel: p.titel, gegenanzeige: p.gegenanzeige, hinweis: p.hinweis, belegt: !p.gegenanzeige_offen }, ...(p.vorbereitung ? { vorbereitung: structuredClone(p.vorbereitung) } : {}) });
