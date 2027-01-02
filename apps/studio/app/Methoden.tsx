import { KLASSE, type Karte } from "@/lib/lernen";
import styles from "./lernen.module.css";

/** Methoden nebeneinander vergleichen. Coach und Klient sehen dieselben Angaben. */
export function MethodenKarte({ k, coach, oben, children }: { k: Karte; coach?: string; oben?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <article className={styles.karte} data-testid={"methode-" + k.id} data-von={k.von}>
      {oben}
      <h3>{k.titel}</h3>
      <span className={styles.marken}>{k.von === "coach" && <span className="pill" data-testid="eigene">{coach ? "Eigene Methode von " + coach : "Deine eigene Methode"}</span>}<span className="pill">{k.einheiten} mal pro Woche</span><span className="pill">{k.minuten} Min pro Woche</span>{k.von === "coach" && <span className="pill">{k.wochen} {k.wochen === 1 ? "Woche" : "Wochen"}</span>}</span>
      {!k.passt && <p className={styles.warnung}>Braucht mehr Zeit, als gerade vorgesehen ist.</p>}
      {k.unterschied && <p>{k.unterschied}</p>}
      <dl className={styles.daten}>
        {k.passt_fuer && <div><dt>Passt für</dt><dd>{k.passt_fuer}</dd></div>}
        {k.nicht_fuer && <div><dt>Eher nicht für</dt><dd>{k.nicht_fuer}</dd></div>}
        <div><dt>Du brauchst</dt><dd>{k.braucht.length ? k.braucht.join("; ") : k.von === "coach" ? "Nichts angegeben" : "Nichts Besonderes"}</dd></div>
        {k.vorsicht && <div><dt>Achte auf</dt><dd>{k.vorsicht}</dd></div>}
      </dl>
      {k.belege.length ? <details className={styles.quelle}><summary>Woher das kommt</summary><ul>{k.belege.map((b, i) => <li key={i}>{b.klasse === "COACH" ? "" : <><strong>{KLASSE[b.klasse] ?? b.klasse}:</strong> {b.text} </>}<span className="muted">{b.url ? <a href={b.url} target="_blank" rel="noreferrer">{b.quelle}</a> : b.quelle}</span></li>)}</ul></details>
        : <p className="muted">Ohne Quelle, aus {coach ? "der Erfahrung deines Coaches" : "deiner Erfahrung"}.</p>}
      {children}
    </article>
  );
}
