import { ZUSTAND } from "@/lib/fenster";
import type { Hilfe, Lage } from "@/lib/lage";
import { areaName, STUFEN_NAMEN, type Stufe } from "@/lib/stand";
import type { AreaKey } from "@/lib/katalog";
import { musterSatz, type MusterAntwort } from "@/lib/muster";
import { Linie } from "./Messwerte";
import styles from "./bild.module.css";

/** Vier Antworten für eine Minute vor dem Gespräch (Doc 106, P23). */
export function LageKarte({ l, vorname, stand, kinder }: { l: Lage; vorname: string; stand: { area: AreaKey; stufe: Stufe }[]; kinder?: React.ReactNode }) {
  return (
    <section className="card" data-testid="lage" style={{ marginBottom: "1.25rem" }}>
      <h2>{vorname} in Kürze</h2>
      <dl className={styles.lage}>
        <div><dt>Wo {vorname} steht</dt><dd data-testid="lage-steht">{l.steht.length ? l.steht.map(x => <p key={x.journey}><strong>{x.journey}:</strong> {x.text}</p>) : <p>Gerade läuft keine Journey.</p>}{stand.length > 0 && <p data-testid="lage-stand">{stand.map(x => areaName(x.area) + ": " + STUFEN_NAMEN[x.stufe]).join(", ")}</p>}</dd></div>
        <div><dt>Was sich verändert hat</dt><dd data-testid="lage-veraendert"><p>{l.veraendert}{l.neu.length > 0 && " Neu: " + l.neu.join(", ") + "."}</p></dd></div>
        <div><dt>Was zu viel war</dt><dd data-testid="lage-zuviel"><p>{l.zuViel.length ? l.zuViel.map(x => "„" + x.titel + "“, " + x.n + "-mal").join(". ") + "." : "In dieser Zeit wurde nichts als zu viel bewertet."}</p></dd></div>
        <div><dt>Nächster Schritt</dt><dd data-testid="lage-naechster"><p>{l.naechster ? "In der Journey: " + l.naechster + "." : "Für heute ist nichts offen."}{l.vereinbart && " Im Gespräch vereinbart: " + l.vereinbart}</p></dd></div>
      </dl>
      <p className="muted">Gezählt wird nur, was {vorname} mit dir teilt. Es kann mehr geben.</p>
      {kinder}
    </section>
  );
}

const Balken = ({ l, warn }: { l: Hilfe[]; warn?: boolean }) => (
  <ul className={styles.hilft}>{l.map(x => <li key={x.titel}><div className={styles.kopf}><strong>{x.titel}</strong><span>{x.gut} von {x.von}-mal</span></div><div className={styles.hilftBalken} aria-hidden="true"><i className={warn ? styles.warn : ""} style={{ width: (x.gut / x.von) * 100 + "%" }} /></div></li>)}</ul>
);
/** Beim Klienten und beim Coach dieselbe Karte. Ohne Daten steht hier nichts, auch kein leerer Kasten. */
export function Hilfreich({ h, titel }: { h: { hilft: Hilfe[]; zuViel: Hilfe[] }; titel: string }) {
  if (!h.hilft.length && !h.zuViel.length) return null;
  return (
    <section className="card" data-testid="hilfreich" style={{ marginBottom: "1.25rem" }}>
      <h2>{titel}</h2>
      <p className="muted">Ab drei Bewertungen. Es war oft zusammen, bewiesen ist damit nichts.</p>
      {h.hilft.length > 0 && <div data-testid="hilft"><h3>Passte oder half</h3><Balken l={h.hilft} /></div>}
      {h.zuViel.length > 0 && <div className={styles.teil} data-testid="war-zu-viel"><h3>War zu viel</h3><Balken l={h.zuViel} warn /></div>}
    </section>
  );
}

export function Befinden({ werte, von, bis }: { werte: { tag: string; wert: number }[]; von: string; bis: string }) {
  if (!werte.length) return null;
  const wort = (w: number) => ZUSTAND.find(z => z.v === String(Math.round(w)))!.l;
  return (
    <section className="card" data-testid="befinden" style={{ marginBottom: "1.25rem" }}>
      <h2>Wie es dir ging</h2>
      <p>Zuletzt: <strong>{wort(werte.at(-1)!.wert)}</strong>, aus {werte.length === 1 ? "einem Tag" : werte.length + " Tagen"}. <span className="muted">Nur du siehst das.</span></p>
      {werte.length >= 3 && <Linie g={{ name: "Befinden, oben ist besser", einheit: "" }} werte={werte.map(w => ({ id: w.tag, am: w.tag, wert: w.wert }))} skala={{ min: 1, max: 5, oben: "Sehr gut", unten: "Gar nicht gut", von, bis }} zeige={wort} />}
    </section>
  );
}

/** Muster beim Coach, nur was der Klient geteilt hat (Doc 108, P29 Punkt 3). Dazu ein Vorschlag fürs Gespräch. */
export function MusterCoach({ liste, vorname }: { liste: MusterAntwort[]; vorname: string }) {
  if (!liste.length) return null;
  return (
    <section className="card" data-testid="muster-coach" style={{ marginBottom: "1.25rem" }}>
      <h2>Was bei {vorname} oft zusammenkam</h2>
      {liste.map(m => <p key={m.id}>{musterSatz(m)} <span className="muted">Geteilt am {new Date(m.am).toLocaleDateString("de-DE", { dateStyle: "medium", timeZone: "Europe/Berlin" })}.</span></p>)}
      <p className="muted">Es war oft zusammen, bewiesen ist damit nichts.</p>
      <p><strong>Fürs Gespräch:</strong> „Was würde es dir an solchen Tagen leichter machen: vorher erledigen, kleiner machen, verschieben oder bewusst weglassen?“ Legt den Wenn-dann-Satz dann zusammen fest.</p>
    </section>
  );
}
