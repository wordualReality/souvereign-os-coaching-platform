import { setzeFreieZeit } from "@/app/werte-actions";
import { lageText, ZEITEN, type Lage } from "@/lib/draussen";
import { QUELLE } from "@/lib/wetter";
import styles from "./klient.module.css";

/** Wetter am Ort, Tageslicht und Mond. Erscheint nur nach einem Ja im Einstieg oder im Profil. */
export function WetterZeile({ lage, zone }: { lage: Lage; zone: string }) {
  return <p className="muted" data-testid="wetter" style={{ margin: "1rem 0 0", fontSize: ".88rem" }}>{lageText(lage, zone)} {lage.mond[0].toUpperCase() + lage.mond.slice(1)}.{(lage.trocken !== null || lage.temperatur !== null) && <> Quelle: {QUELLE}.</>}</p>;
}

/** Freie Zeit von Hand. Keine Frage, nur ein Angebot. */
export function FreieZeitWahl({ token, frei }: { token: string; frei: number | null }) {
  const knopf = (wert: string, l: string, an: boolean) => <form key={wert} action={setzeFreieZeit}><input type="hidden" name="token" value={token} /><input type="hidden" name="minuten" value={an ? "" : wert} /><button type="submit" aria-pressed={an} className={(an ? "" : "ghost ") + styles.knopf}>{l}</button></form>;
  return (
    <details className={styles.notizen} open={frei !== null} data-testid="freie-zeit"><summary>So viel Zeit habe ich gerade</summary>
      <div className="chips" style={{ marginTop: ".5rem" }}>{ZEITEN.map(n => knopf(String(n), n + " Minuten", frei === n))}{knopf("0", "Heute ist voll", frei === 0)}</div>
      <p className="muted">Gilt für die nächsten drei Stunden. Dein Coach sieht das nicht.</p>
    </details>
  );
}
