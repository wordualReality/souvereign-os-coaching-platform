"use client";

import { useEffect, useRef } from "react";

/** Länger als ein Doppeltipp, kürzer als eine bewusste zweite Eingabe. */
const SPERRE_MS = 700;

/**
 * Nach dem ersten Tipper steht unter dem Finger schon der nächste Schritt oder der Knopf zum Wiederöffnen.
 * Der zweite Tipper eines Doppeltipps darf dort nichts auslösen, deshalb gilt die Sperre ab dem Tipper und ab jedem Wechsel von stand.
 */
export function ErledigtKnopf({ stand, className, testId, children }: { stand: string; className: string; testId?: string; children: React.ReactNode }) {
  const gesperrtBis = useRef(0);
  const zuletzt = useRef(stand);
  useEffect(() => {
    if (zuletzt.current === stand) return;
    zuletzt.current = stand;
    gesperrtBis.current = Date.now() + SPERRE_MS;
  }, [stand]);
  return (
    <button type="submit" className={className} data-testid={testId} onClick={e => {
      if (Date.now() < gesperrtBis.current) e.preventDefault();
      else gesperrtBis.current = Date.now() + SPERRE_MS;
    }}>{children}</button>
  );
}
