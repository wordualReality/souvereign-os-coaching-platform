import type { Step } from "@/lib/store";

/** Anleitung, Aufgabe und Gegenanzeige eines Schritts (ARC-C25). Mehrere Zeilen werden zur nummerierten Liste. */
export function Anleitung({ st }: { st: Step }) {
  const zeilen = st.body.split("\n").map(z => z.trim()).filter(Boolean);
  return (
    <>
      {zeilen.length > 1 ? <ol data-testid="anleitung" style={{ paddingLeft: "1.3rem" }}>{zeilen.map((z, i) => <li key={i}>{z}</li>)}</ol> : zeilen[0] && <p data-testid="anleitung">{zeilen[0]}</p>}
      {st.aufgabe && <p className="angebot card" style={{ padding: ".8rem 1rem" }} data-testid="aufgabe"><strong>Deine Aufgabe:</strong> {st.aufgabe}</p>}
      {st.kdb?.hinweis && <p className="muted" data-testid="kdb-hinweis">{st.kdb.hinweis}</p>}
      {st.kdb?.gegenanzeige && <p className="muted" data-testid="nicht-geeignet">Nicht geeignet: {st.kdb.gegenanzeige} Trifft das auf dich zu, lass den Schritt aus und schreib deinem Coach.</p>}
    </>
  );
}

/** Die KDB hat die Quelle zurückgezogen (ARC-NEU-11). */
export function QuelleWeg() {
  return <p className="warn" role="status" data-testid="quelle-zurueckgezogen">Die Quelle hierzu wurde zurückgezogen. Mach damit nicht weiter, bis du mit deinem Coach gesprochen hast. Dein Coach sieht diesen Hinweis auch.</p>;
}
