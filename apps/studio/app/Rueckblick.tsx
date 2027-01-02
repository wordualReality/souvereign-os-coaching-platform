import { schrittTitel } from "@/lib/aktivitaet";
import { zeigeTag, zeigeWert } from "@/lib/messwerte";
import { ARTEN, leer, rueckblickFuer, type Art, type Journey } from "@/lib/rueckblick";
import type { Store } from "@/lib/store";
import type { Zeit } from "@/lib/rhythmus";
import styles from "./bild.module.css";

const mal = (n: number) => (n === 1 ? "an einem Tag" : "an " + n + " Tagen");

/** Was war, was neu ist, was half, höchstens eine Anpassung. Der Coach bekommt dieselbe Karte, gerechnet aus dem Freigegebenen. */
export function RueckblickKarte({ s, clientId, journeys, zeit, wunsch, href, titel, unvollstaendig }: {
  s: Store; clientId: string; journeys: Journey[]; zeit: Zeit; wunsch?: string; href: (a: Art) => string; titel: string; unvollstaendig?: string;
}) {
  const { art, anlass, r, arten } = rueckblickFuer({ clientId, journeys, completions: s.step_completions, groessen: s.messgroessen, werte: s.messwerte, akut: s.acute_uses, protokolle: s.acute_protocols, titel: (p, st) => schrittTitel(s, p, st), zeit }, wunsch);
  return (
    <section className="card" id="rueckblick" data-testid="rueckblick" data-art={art} style={{ marginBottom: "1.25rem" }}>
      <h2>{titel}</h2>
      <nav className={styles.wahl} aria-label="Zeitraum des Rückblicks">{ARTEN.filter(a => arten.includes(a.v)).map(a => <a key={a.v} href={href(a.v) + "#rueckblick"} aria-current={a.v === art ? "true" : undefined}>{a.l}</a>)}</nav>
      <p className="muted">{anlass ? anlass + ". " : ""}{r.von === r.bis ? zeigeTag(r.von) : zeigeTag(r.von) + " bis " + zeigeTag(r.bis)}{unvollstaendig && ". " + unvollstaendig}</p>
      {leer(r) ? <p data-testid="rueckblick-leer">Für diese Zeit ist nichts eingetragen.</p> : <>
        {r.getan.length > 0 && <div className={styles.teil}><h3>Getan</h3><ul className={styles.punkte} data-testid="rueckblick-getan">{r.getan.slice(0, 6).map((x, i) => <li key={i}>{x.titel}, {mal(x.tage)}</li>)}</ul>{r.getan.length > 6 && <p className="muted">Und {r.getan.length - 6} weitere Schritte.</p>}</div>}
        {(r.meilensteine.length > 0 || r.bestwerte.length > 0) && <div className={styles.teil}><h3>Neu erreicht</h3><ul className={styles.punkte} data-testid="rueckblick-neu">
          {r.meilensteine.map(m => <li key={m.programId + m.percent}>{m.percent} % in „{m.journey}“ am {zeigeTag(m.am)}</li>)}
          {r.bestwerte.map(b => <li key={b.name}>{b.name}: <strong>{zeigeWert(b.wert, b.einheit)}</strong>, davor {zeigeWert(b.vorher.wert, b.einheit)}</li>)}
        </ul></div>}
        {r.half.length > 0 && <div className={styles.teil}><h3>Was geholfen hat</h3><ul className={styles.punkte} data-testid="rueckblick-half">{r.half.map(x => <li key={x}>{x}</li>)}</ul></div>}
        {r.anpassung && <div className={styles.teil}><h3>Eine Anpassung</h3><p data-testid="rueckblick-anpassung">{r.anpassung}</p></div>}
      </>}
    </section>
  );
}
