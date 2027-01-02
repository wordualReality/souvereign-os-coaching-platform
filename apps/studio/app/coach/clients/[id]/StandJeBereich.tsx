import { einwandGesehen, setzeStand } from "../../../actions";
import { AREAS } from "@/lib/katalog";
import { offenerEinwand, standFuer, STUFEN, STUFEN_NAMEN, verlaufFuer } from "@/lib/stand";
import type { Store } from "@/lib/store";
import styles from "./stand.module.css";

const tag = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });

/** Stand je Lebensbereich (Doc 107, P26 Punkt 2). Ein Tipp speichert, der Grund ist freiwillig. */
export function StandJeBereich({ s, clientId, vorname, wichtig }: { s: Store; clientId: string; vorname: string; /** Bereiche aus Zielen und Journeys. Sie stehen oben, der Rest bleibt zugeklappt. */ wichtig: string[] }) {
  const alle = !AREAS.some(a => wichtig.includes(a.key)), vorn = AREAS.filter(a => alle || wichtig.includes(a.key) || standFuer(s, clientId, a.key) || offenerEinwand(s, clientId, a.key)), rest = AREAS.filter(a => !vorn.includes(a));
  const liste = (areas: typeof vorn) => (
    <ul className={styles.liste}>
      {areas.map(a => <Zeile key={a.key} a={a} s={s} clientId={clientId} vorname={vorname} />)}
    </ul>
  );
  return (
    <section className="card" data-testid="stand-je-bereich" style={{ marginBottom: "1.25rem" }}>
      <h2>Was schon steht</h2>
      <p className="muted">Ein Tipp speichert. Die Stufe sagt, was {vorname} schon mitbringt. Wie es gerade geht, zeigt die Phase im Reiter Assessment. {vorname} liest die Stufe in freundlichen Worten, deinen Grund nie.</p>
      {liste(vorn)}
      {rest.length > 0 && <details data-testid="weitere-bereiche"><summary className={styles.mehr}>Weitere Bereiche ({rest.length})</summary>{liste(rest)}</details>}
    </section>
  );
}

function Zeile({ a, s, clientId, vorname }: { a: (typeof AREAS)[number]; s: Store; clientId: string; vorname: string }) {
  const ein = offenerEinwand(s, clientId, a.key);
  const st = standFuer(s, clientId, a.key), verlauf = verlaufFuer(s, clientId, a.key);
  return (
    <li data-testid={"stand-" + a.key}>
      <form action={setzeStand} className={styles.zeile}>
        <input type="hidden" name="client_id" value={clientId} /><input type="hidden" name="area" value={a.key} />
        {/* Eingabetaste im Feld Grund: behält die Stufe und speichert nur den Grund. */}
        <button type="submit" name="stufe" value={st?.stufe ?? ""} style={{ display: "none" }} tabIndex={-1} />
        <strong className={styles.name}>{a.icon} {a.label}</strong>
        <div className="chips" role="group" aria-label={"Stufe für " + a.label}>
          {STUFEN.map(x => <button key={x} type="submit" name="stufe" value={x} className={"chip" + (st?.stufe === x ? " on" : "")} aria-pressed={st?.stufe === x}>{STUFEN_NAMEN[x]}</button>)}
        </div>
        <span className={"muted " + styles.herkunft} data-testid="herkunft">{!st ? "offen" : st.herkunft === "coach" ? st.von + ", " + tag(st.am) : "Antwort im Assessment, " + tag(st.am)}</span>
        <details className={styles.grund}>
          <summary className="muted">{verlauf.length ? "Grund und Verlauf" : "Grund"}</summary>
          <label>Grund, freiwillig<input name="grund" maxLength={500} placeholder="z. B. trainiert seit Jahren" /></label>
          <p className="muted">Schreib den Grund und tipp dann die Stufe an.</p>
          {verlauf.length > 0 && <ul className="list">{verlauf.map(v => <li key={v.id}><span>{STUFEN_NAMEN[v.stufe]}{v.grund && ": " + v.grund}</span><span className="muted">{v.von}, {tag(v.am)}</span></li>)}</ul>}
        </details>
      </form>
      {ein && <form action={einwandGesehen} className="warn" data-testid="einwand"><input type="hidden" name="client_id" value={clientId} /><input type="hidden" name="id" value={ein.id} /><p style={{ margin: 0 }}><strong>{vorname} sieht das anders</strong>, {tag(ein.am)}{ein.text ? ": „" + ein.text + "“" : "."}</p><button type="submit" className="ghost">Gesehen</button></form>}
    </li>
  );
}
