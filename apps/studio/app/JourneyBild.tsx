import { hatGliederung, phasenFuer, meilensteineFuer } from "@/lib/fortschritt";
import { MAX_WOCHEN, ZEITRAEUME, satzFuer, tageDerWoche, wochenIm, type Bild, type Zeitraum } from "@/lib/bild";
import type { Program, StepCompletion } from "@/lib/store";
import type { Zeit } from "@/lib/rhythmus";
import type { JourneyWoche } from "@/lib/wochen";
import { MesswertBild } from "./Messwerte";
import type { Messgroesse, Messwert } from "@/lib/messwerte";
import styles from "./bild.module.css";

const kurz = (tag: string) => tag.slice(8, 10) + "." + tag.slice(5, 7) + ".";
const datum = (iso: string, zone: string) => new Date(iso).toLocaleDateString("de-DE", { timeZone: zone });
const TAG = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const STAND = { geschafft: "✓ geschafft", jetzt: "● hier gerade", spaeter: "○ kommt danach" } as const;

const zahl = (w: JourneyWoche) => (w.geplant === null ? w.ohnePlan + "-mal" : w.gemacht + " von " + w.geplant);
const lang = (w: JourneyWoche) => "Woche ab " + kurz(w.montag) + ": " + (w.geplant === null ? w.ohnePlan + "-mal etwas gemacht, kein Plan gespeichert" : w.gemacht + " von " + w.geplant + " geplanten gemacht")
  + (w.mehr ? ", " + w.mehr + "-mal mehr als geplant" : "") + (w.geplant !== null && w.ohnePlan ? ", dazu " + w.ohnePlan + "-mal, bevor der Plan gespeichert war" : "")
  + w.wechsel.map(x => ", seit " + kurz(x.tag) + " Version " + x.version).join("") + (w.laufend ? ", läuft noch" : "");

/** Geplant als Umriss, gemacht gefüllt. Ohne Bibliothek, die Zahlen stehen an den Säulen und als Tabelle darunter. */
export function WochenBalken({ wochen, href, offen }: { wochen: JourneyWoche[]; /** Ein Tipp auf die Säule zeigt die Schritte dieser Woche. */ href?: (montag: string) => string; offen?: string }) {
  const hoch = Math.max(2, ...wochen.map(w => w.geplant ?? w.ohnePlan)), pro = (n: number) => (n / hoch) * 100 + "%", jede = wochen.length <= 6 ? 1 : Math.ceil(wochen.length / 5);
  const ohne = wochen.some(w => w.geplant === null);
  return (
    <div data-testid="wochen-balken">
      <p className="muted" style={{ margin: "0 0 .4rem" }}>Anzahl je Woche, Beginn am Montag</p>
      <div className={styles.diagramm} role={href ? "group" : "img"} aria-label={href ? "Geplant und gemacht je Woche" : wochen.map(lang).join(". ")}>
        <div className={styles.skala} aria-hidden="true"><span style={{ bottom: "100%" }}>{hoch}</span><span style={{ bottom: 0 }}>0</span></div>
        <div className={styles.flaeche}>
          {wochen.map(w => {
            const saeule = w.geplant === null ? <div className={styles.frei} style={{ height: pro(w.ohnePlan) }} />
              : w.geplant > 0 && <div className={styles.soll} style={{ height: pro(w.geplant) }}><div className={styles.ist} style={{ height: (w.gemacht / w.geplant) * 100 + "%" }} /></div>;
            return href ? <a key={w.montag} className={styles.woche} title={lang(w)} aria-label={lang(w) + ". Schritte zeigen"} aria-current={offen === w.montag ? "true" : undefined} href={href(w.montag)}>{saeule}</a>
              : <div key={w.montag} className={styles.woche} title={lang(w)}>{saeule}</div>;
          })}
        </div>
        <div className={styles.unter} aria-hidden="true">
          {wochen.map((w, i) => <span key={w.montag}>{(wochen.length - 1 - i) % jede === 0 && <>{wochen.length <= 6 && <strong>{zahl(w)}</strong>}{kurz(w.montag)}</>}</span>)}
        </div>
      </div>
      <p className={styles.legende}><span><i className={styles.voll} />gemacht</span><span><i />geplant, offen</span>{ohne && <span><i className={styles.ohne} />gemacht, ohne gespeicherten Plan</span>}</p>
    </div>
  );
}

function WochenTabelle({ wochen }: { wochen: JourneyWoche[] }) {
  const version = wochen.some(w => w.wechsel.length);
  return (
    <details className={styles.zahlen} data-testid="wochen-zahlen">
      <summary>Als Zahlen</summary>
      <table className={styles.tabelle}>
        <thead><tr><th>Woche ab</th><th>Gemacht</th><th>Geplant</th><th>Phase</th></tr></thead>
        <tbody>{[...wochen].reverse().map(w => (
          <tr key={w.montag}><td>{kurz(w.montag)}{w.laufend && " läuft"}</td><td>{w.geplant === null ? w.ohnePlan : w.gemacht + (w.mehr ? " und " + w.mehr + " mehr" : "")}{w.geplant !== null && w.ohnePlan ? " und " + w.ohnePlan + " davor" : ""}</td><td>{w.geplant ?? "nicht gespeichert"}</td>
            <td>{w.phase ?? "–"}{version && w.wechsel.map(x => <span key={x.tag}><br />Version {x.version} seit {kurz(x.tag)}</span>)}</td></tr>
        ))}</tbody>
      </table>
    </details>
  );
}

function SiebenTage({ w }: { w: JourneyWoche }) {
  const tage = tageDerWoche(w);
  return (
    <ul className={styles.schritte} data-testid="sieben-tage">
      {w.schritte.map(x => (
        <li key={x.stepId}>
          <div className={styles.kopf}><strong>{x.title}</strong><span>{x.geplant ? x.gemacht + " von " + x.geplant : x.mehr + "-mal"}{x.geplant > 0 && x.mehr > 0 && ", " + x.mehr + " mehr"}</span></div>
          <div className={styles.tage} role="img" aria-label={"Gemacht: " + (x.tage.map(t => TAG[tage.indexOf(t)]).join(", ") || "noch an keinem Tag")}>
            {tage.map((t, i) => <span key={t} className={x.tage.includes(t) ? styles.an : ""}>{x.tage.includes(t) ? "✓" : TAG[i]}</span>)}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Ein Bild je Journey: Aussage, Weg, Getanes je Woche. du ist „du“ oder der Vorname, wenn der Coach schaut. */
export function JourneyBild({ bild, program, completions, clientId, zeit, zeitraum: gewaehlt, href, du, anker, groessen = [], werte = [], woche }: {
  /** Montag der angetippten Woche. */ woche?: string;
  bild: Bild; program: Program; completions: StepCompletion[]; clientId: string; zeit: Zeit; zeitraum: Zeitraum; href: (z: Zeitraum) => string; du: string; anker: string; /** Messgrößen dieser Journey, beim Coach nur freigegebene. */ groessen?: Messgroesse[]; werte?: Messwert[];
}) {
  const fertig = bild.abgeschlossen !== null, zeitraum = fertig ? "alles" : gewaehlt;
  const wochen = wochenIm(bild, zeitraum), done = new Set(completions.filter(c => c.client_id === clientId && c.program_id === program.id).map(c => c.step_id));
  const phasen = hatGliederung(program) ? phasenFuer(program, done) : [], { einmal, diese } = bild, offen = wochen.find(w => w.montag === woche);
  return (
    <div data-testid="journey-bild" id={anker}>
      <p className={styles.satz} data-testid="bild-satz">{satzFuer(bild, du)}</p>
      <div className={styles.teil}>
        <h3>Der Weg</h3>
        {phasen.length > 0 && <ol className={styles.band} data-testid="phasen-fortschritt">{phasen.map(p => <li key={p.phase.id} data-stand={p.stand}><strong>{p.phase.title}</strong><span>{STAND[p.stand]}, {p.count} von {p.steps.length} erledigt</span></li>)}</ol>}
        <p style={{ margin: phasen.length ? "1rem 0 .4rem" : "0 0 .4rem" }}><strong data-testid="fortschritt-anteil">{einmal.percent} %</strong> <span data-testid="einmal">{einmal.count} von {einmal.total} Schritten mindestens einmal gemacht</span></p>
        <div className="bar" aria-hidden="true"><span style={{ width: einmal.percent + "%" }} /></div>
        <p className="muted" data-testid="meilensteine" style={{ margin: ".5rem 0 0" }}>{meilensteineFuer(einmal.percent).map((m, i) => <span key={m.percent} data-testid={"meilenstein-" + m.percent} data-erreicht={m.erreicht ? "ja" : "nein"}>{i > 0 && " · "}{m.erreicht ? "✓" : "○"} {m.percent} %</span>)}</p>
      </div>
      <div className={styles.teil}>
        <h3>Getan je Woche</h3>
        {!fertig && <nav className={styles.wahl} aria-label="Zeitraum">{ZEITRAEUME.map(z => <a key={z.v} href={href(z.v) + "#" + anker} aria-current={z.v === zeitraum ? "true" : undefined}>{z.l}</a>)}</nav>}
        {zeitraum === "7" ? (diese?.schritte.length ? <><p className="muted">Woche ab {kurz(diese.montag)}</p><SiebenTage w={diese} /></> : <p className="muted">Diese Woche steht noch nichts da.</p>)
          : wochen.length >= 3 ? <WochenBalken wochen={wochen} offen={woche} href={m => href(zeitraum) + "&woche=" + m + "#" + anker + "-woche"} />
          : <ul className={styles.schritte} data-testid="wochen-saetze">{wochen.length ? wochen.map(w => <li key={w.montag}>{lang(w)}.</li>) : <li>Noch keine Woche. Das Bild entsteht mit dem ersten Haken.</li>}</ul>}
        {offen && zeitraum !== "7" && <div id={anker + "-woche"} className={styles.offen} data-testid="woche-offen"><h4>Woche ab {kurz(offen.montag)}</h4>{offen.schritte.length ? <SiebenTage w={offen} /> : <p className="muted">{lang(offen)}.</p>}</div>}
        {zeitraum === "alles" && bild.wochen.length > MAX_WOCHEN && <p className="muted">Gezeigt werden die letzten {MAX_WOCHEN} von {bild.wochen.length} Wochen.</p>}
        {zeitraum !== "7" && wochen.length > 0 && <WochenTabelle wochen={wochen} />}
      </div>
      {groessen.length > 0 && <div className={styles.teil} data-testid="bild-messwerte"><div className={styles.messwerte}>{groessen.map(g => <MesswertBild key={g.id} g={g} alle={werte} />)}</div></div>}
      {fertig ? <p className={styles.stand} data-testid="abgeschlossen">Begonnen am {datum(bild.abgeschlossen!.von, zeit.zone)}, abgeschlossen am {datum(bild.abgeschlossen!.bis, zeit.zone)}</p> : <p className={styles.stand}>Stand {zeit.jetzt.toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: zeit.zone })}</p>}
    </div>
  );
}
