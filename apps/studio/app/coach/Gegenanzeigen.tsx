import type { Abgleich, KdbBezug } from "@/lib/gegenanzeige";

/** Kennzeichen am Schritt. „Keine Gegenanzeige“ steht nur da, wenn die KDB das belegt hat. */
export function KdbKennzeichen({ kdb }: { kdb: KdbBezug }) {
  return (
    <p data-testid="kdb-kennzeichen" style={{ margin: ".4rem 0" }}>
      <span className="pill">KDB-Protokoll</span> {kdb.gegenanzeige ? <span className="pill S" style={{ whiteSpace: "normal" }}>Nicht geeignet: {kdb.gegenanzeige}</span> : <span className="pill">{kdb.belegt ? "keine Gegenanzeige" : "Gegenanzeigen noch nicht geprüft"}</span>}
      {kdb.hinweis && <span className="muted" style={{ display: "block" }}>{kdb.hinweis}</span>}
    </p>
  );
}

/** Ergebnis des Abgleichs mit den Angaben des Klienten. Treffer zuerst. */
export function Gegenanzeigen({ zeilen }: { zeilen: Abgleich[] }) {
  if (!zeilen.length) return null;
  return (
    <ul className="list">
      {[...zeilen].sort((a, b) => Number(b.art === "treffer") - Number(a.art === "treffer")).map(z => (
        <li key={z.stepId} data-testid="abgleich" data-art={z.art}>
          <span style={{ flex: "1 1 14rem" }}><strong>{z.titel}</strong><br /><span className="muted">Nicht geeignet: {z.gegenanzeige}</span><br />{z.text}</span>
          <span className={"pill" + (z.art === "treffer" ? " S" : "")}>{z.art === "treffer" ? "bitte prüfen" : "nachfragen"}</span>
        </li>
      ))}
    </ul>
  );
}
