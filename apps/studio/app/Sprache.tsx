import type { Sprachkarte } from "@/lib/anliegen";
import styles from "./anfrage.module.css";

/** Sprachkarte eines Wegs: wer man ist und welche Wörter dazu passen (CAP-BL-026). Ohne Aussage über eine Wirkung. */
export function KartenInhalt({ k }: { k: Sprachkarte }) {
  return (
    <span className={styles.text} data-testid={"karte-" + k.id}>
      <strong>„{k.satz}“</strong>
      <span><span className="muted">Wörter, die passen:</span> {k.benutzen.join(", ")}</span>
      <span><span className="muted">Wörter zum Weglassen:</span> {k.weglassen.join(", ")}</span>
      {k.mantra && <span><span className="muted">Mantra, auf Wunsch:</span> {k.mantra.titel} <span className="muted">(Herkunft: {k.mantra.herkunft})</span></span>}
      {k.klang && <span><span className="muted">Klang, auf Wunsch:</span> {k.klang.titel} <span className="muted">(Herkunft: {k.klang.herkunft})</span></span>}
    </span>
  );
}
