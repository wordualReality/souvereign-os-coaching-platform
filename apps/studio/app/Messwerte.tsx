import { bestwert, werteVon, zeigeTag, zeigeWert, type Messgroesse, type Messwert } from "@/lib/messwerte";
import styles from "./bild.module.css";

/** Verlauf einer Messgröße. Die Zeitachse ist echt: Lücken bleiben Lücken. Ab drei Werten, darunter sagt der Satz genug. */
export function Linie({ g, werte, skala, zeige = w => zeigeWert(w, g.einheit) }: { g: Pick<Messgroesse, "name" | "einheit">; werte: Pick<Messwert, "id" | "am" | "wert">[]; /** Feste Achsen statt der aus den Werten. */ skala?: { min: number; max: number; oben: string; unten: string; von: string; bis: string }; zeige?: (w: number) => string }) {
  const zahlen = werte.map(w => w.wert), min = skala?.min ?? Math.min(...zahlen), max = skala?.max ?? Math.max(...zahlen), t = werte.map(w => Date.parse(w.am)), t0 = skala ? Date.parse(skala.von) : t[0], spanne = (skala ? Date.parse(skala.bis) : t.at(-1)!) - t0;
  const punkte = werte.map((w, i) => ({ w, x: spanne ? ((t[i] - t0) / spanne) * 100 : (i / (werte.length - 1)) * 100, y: max === min ? 50 : 100 - ((w.wert - min) / (max - min)) * 100 }));
  return (
    <div className={styles.linie} role="img" aria-label={g.name + ": " + werte.map(w => zeigeTag(w.am) + " " + zeige(w.wert)).join(", ")} data-testid="messwert-linie">
      <div className={styles.linienSkala} aria-hidden="true"><span>{skala?.oben ?? zeigeWert(max, "")}</span>{max !== min && <span>{skala?.unten ?? zeigeWert(min, "")}</span>}</div>
      <div className={styles.linienFlaeche} aria-hidden="true">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points={punkte.map(p => p.x + "," + p.y).join(" ")} fill="none" stroke="var(--soft)" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>
        {punkte.map(p => <i key={p.w.id} style={{ left: p.x + "%", top: p.y + "%" }} title={zeigeTag(p.w.am) + ": " + zeige(p.w.wert)} />)}
      </div>
      <div className={styles.linienUnter} aria-hidden="true"><span>{zeigeTag(skala?.von ?? werte[0].am).slice(0, 6)}</span><span>{zeigeTag(skala?.bis ?? werte.at(-1)!.am).slice(0, 6)}</span></div>
    </div>
  );
}

/** Letzter Wert, Bestwert mit dem davor, Verlauf. Klient und Coach sehen dasselbe Bild. */
export function MesswertBild({ g, alle, bezug }: { g: Messgroesse; alle: Messwert[]; bezug?: string }) {
  const werte = werteVon(alle, g), letzter = werte.at(-1), b = bestwert(g, alle);
  return (
    <div data-testid="messwert" data-name={g.name}>
      <h3>{g.name}</h3>
      {bezug && <p className="muted" style={{ margin: "0 0 .3rem" }}>{bezug}</p>}
      {!letzter ? <p className="muted">Noch kein Wert.</p> : <>
        <p style={{ margin: "0 0 .2rem" }}>Zuletzt <strong>{zeigeWert(letzter.wert, g.einheit)}</strong> am {zeigeTag(letzter.am)}</p>
        {b && <p style={{ margin: "0 0 .2rem" }} data-testid="bestwert">Bestwert <strong>{zeigeWert(b.wert, g.einheit)}</strong> am {zeigeTag(b.am)}. <span className="muted">Davor {zeigeWert(b.vorher.wert, g.einheit)} am {zeigeTag(b.vorher.am)}.</span></p>}
        {werte.length >= 3 && <><Linie g={g} werte={werte} /><details className={styles.zahlen} data-testid="messwert-eintraege"><summary>Alle Werte ({werte.length})</summary><ul className={styles.punkte}>{[...werte].reverse().map(w => <li key={w.id}>{zeigeTag(w.am)}: {zeigeWert(w.wert, g.einheit)}</li>)}</ul></details></>}
      </>}
    </div>
  );
}
