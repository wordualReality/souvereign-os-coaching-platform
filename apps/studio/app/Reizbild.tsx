import { BEDUERFNISSE, bedName, BEWERTUNG, ERFUELLT, KOERPER, TROTZDEM, type Reiz } from "@/lib/reize";
import { auswerten, ERGEBNISSE, FLUSS_AB, handlung, MUSTER_AB, passt, TAGESZEITEN, WOCHENTAGE, zeitraum, type Auswertung, type Balken, type Ergebnis, type Filter } from "@/lib/reizbild";
import type { Zeit } from "@/lib/rhythmus";
import bild from "./bild.module.css";
import styles from "./reizbild.module.css";

const FARBE: Record<Ergebnis, string> = { ja: "var(--soft)", teils: "var(--accent)", nein: "var(--warn)", offen: "#c9d3d3" };
const kurz = (t: string, n = 24) => (t.length > n ? t.slice(0, n - 1) + "…" : t);
const Legende = () => <p className={styles.legende}>{ERGEBNISSE.map(e => <span key={e.v}><i data-e={e.v} />{e.l}</span>)}</p>;

/** Breite Bänder heißen: oft. Die Zahl steht an jedem Kasten, die Farbe trägt die Aussage nie allein. */
function Fluss({ f }: { f: NonNullable<Auswertung["fluss"]> }) {
  const H = 340, L = 8, B = 12, X = [150, 430, 700], summe = f.von.reduce((n, x) => n + x[2], 0);
  const spalte = (paare: [string, number][], ordnung?: string[]) => {
    const m = new Map<string, number>(); for (const [k, n] of paare) m.set(k, (m.get(k) ?? 0) + n);
    const namen = [...m.keys()].sort((a, b) => ordnung ? ordnung.indexOf(a) - ordnung.indexOf(b) : Number(a.startsWith("Übriges")) - Number(b.startsWith("Übriges")) || m.get(b)! - m.get(a)!);
    const pro = (H - 24 * (namen.length - 1) - 2 * L) / summe; let y = L;
    return { pro, k: new Map(namen.map(n => { const h = m.get(n)! * pro, r = { y, h, n: m.get(n)!, aus: 0, ein: 0 }; y += h + 24; return [n, r]; })) };
  };
  const links = spalte(f.von.map(x => [x[0], x[2]])), mitte = spalte(f.von.map(x => [x[1], x[2]])), rechts = spalte(f.nach.map(x => [x[1], x[2]]), ERGEBNISSE.map(e => e.v));
  const pro = Math.min(links.pro, mitte.pro, rechts.pro);
  for (const s of [links, mitte, rechts]) { let y = L; for (const k of s.k.values()) { k.h = k.n * pro; k.y = y; y += k.h + 24; } }
  const band = (a: { y: number; aus: number }, b: { y: number; ein: number }, n: number, x1: number, x2: number, farbe: string, titel: string) => {
    const d = n * pro, y1 = a.y + a.aus + d / 2, y2 = b.y + b.ein + d / 2, m = (x1 + x2) / 2; a.aus += d; b.ein += d;
    return <path key={titel} d={`M${x1},${y1}C${m},${y1} ${m},${y2} ${x2},${y2}`} fill="none" stroke={farbe} strokeOpacity={0.45} strokeWidth={Math.max(1.5, d)}><title>{titel}</title></path>;
  };
  const sortiert = <T extends [string, string, number]>(p: T[], a: Map<string, unknown>, b: Map<string, unknown>) => { const i = [...a.keys()], j = [...b.keys()]; return [...p].sort((x, y) => i.indexOf(x[0]) - i.indexOf(y[0]) || j.indexOf(x[1]) - j.indexOf(y[1])); };
  const name = (e: string) => ERGEBNISSE.find(x => x.v === e)!.l;
  const knoten = (s: typeof links, x: number, seite: "links" | "rechts", farbe: (k: string) => string, l: (k: string) => string) => [...s.k].map(([k, r]) => (
    <g key={k}><rect x={x} y={r.y} width={B} height={Math.max(2, r.h)} rx={2} fill={farbe(k)}><title>{l(k) + ": " + r.n}</title></rect>
      <text x={seite === "links" ? x - 8 : x + B + 8} y={r.y + r.h / 2 + 4} textAnchor={seite === "links" ? "end" : "start"} stroke="#fff" strokeWidth={4} paintOrder="stroke">{kurz(l(k).trim())} <tspan className={styles.klein}>{r.n}</tspan></text></g>));
  return (
    <svg className={styles.fluss} viewBox={`0 0 880 ${H}`} role="img" aria-label={[...f.von.map(x => x[0].trim() + " zu " + x[1] + ": " + x[2]), ...f.nach.map(x => x[0] + ", " + name(x[1]) + ": " + x[2])].join(". ")} data-testid="fluss">
      {sortiert(f.von, links.k, mitte.k).map(([a, b, n]) => band(links.k.get(a)!, mitte.k.get(b)!, n, X[0] + B, X[1], "var(--accent)", a.trim() + " → " + b + ": " + n))}
      {sortiert(f.nach, mitte.k, rechts.k).map(([a, b, n]) => band(mitte.k.get(a)!, rechts.k.get(b)!, n, X[1] + B, X[2], FARBE[b], a + " → " + name(b) + ": " + n))}
      {knoten(links, X[0], "links", () => "var(--ink)", k => k)}{knoten(mitte, X[1], "rechts", () => "var(--ink)", k => k)}{knoten(rechts, X[2], "rechts", k => FARBE[k as Ergebnis], name)}
    </svg>
  );
}
const Balkenliste = ({ balken, href }: { balken: Balken[]; href: (f: Filter) => string }) => (
  <ul className={styles.balken} data-testid="balken">{balken.map(b => (
    <li key={b.bed}><a href={href({ bed: b.bed })} aria-label={b.l + ", " + b.n + "-mal: " + ERGEBNISSE.filter(e => b.je[e.v]).map(e => e.l + " " + b.je[e.v]).join(", ") + ". Einträge ansehen"}>
      <span className={styles.zeile}><strong>{b.l}</strong><span className="muted">{b.n}-mal{b.je.nein > 0 && ", " + b.je.nein + "-mal nicht geholfen"}</span></span>
      <span className={styles.stapel} aria-hidden="true">{ERGEBNISSE.filter(e => b.je[e.v]).map(e => <i key={e.v} data-e={e.v} style={{ flex: b.je[e.v] }} />)}</span></a></li>
  ))}</ul>
);

/** Vier Antworten ohne Aufklappen: was, wann, wird es besser, was hilft. Jeder Tipp auf ein Bild führt zu den Einträgen dahinter. */
export function Reizbild({ reize, zeit, filter, basis, hinweis, ueberschrift }: { reize: Reiz[]; zeit: Zeit; filter: Filter; basis: string; hinweis: string; ueberschrift: string }) {
  const a = auswerten(reize, zeit, filter), hoch = Math.max(1, ...a.waerme.flat());
  const href = (f: Filter, anker = "eintraege") => { const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]); return basis + (q.size ? "?" + q : "") + "#" + anker; };
  const gefiltert = Boolean(filter.bed || filter.wann || filter.was), liste = zeitraum(reize, zeit).filter(r => passt(r, filter, zeit.zone)).sort((x, y) => y.am.localeCompare(x.am));
  const gedanken = reize.filter(r => r.art === "gedanke").sort((x, y) => y.am.localeCompare(x.am)).slice(0, 10);
  const wannText = filter.wann && (([i, t]) => WOCHENTAGE[Number(i)] + " " + TAGESZEITEN.find(x => x.v === t)?.l.toLowerCase())(filter.wann.split("-"));
  return (
    <div data-testid="reizbild" data-n={a.n}>
      <h1>{ueberschrift}</h1>
      <p className={bild.satz} data-testid="reiz-satz">{a.satz}</p>
      <p className="muted">Die letzten vier Wochen, {a.n} {a.n === 1 ? "Eintrag" : "Einträge"}. {hinweis}</p>
      {a.n > 0 && <div className={styles.fragen + " " + styles.breit}>
        <section className={"card " + styles.ganz} data-testid="bild-was">
          <h2>Was wird gesucht, und wo kommt es an?</h2>
          {a.fluss ? <><div className={styles.nurBreit}><p className="muted">Vom Bedürfnis über das, was getan wurde, zum Ergebnis. Je breiter, desto öfter.</p><Fluss f={a.fluss} /></div><div className={styles.nurSchmal}><Balkenliste balken={a.balken} href={href} /><Legende /></div></>
            : <><Balkenliste balken={a.balken} href={href} /><Legende /><p className="muted">Das Flussbild kommt ab {FLUSS_AB} Einträgen.</p></>}
        </section>
        <section className="card" id="wann" data-testid="bild-wann">
          <h2>Wann?</h2><p className={styles.antwort}>{a.wann}</p>
          <nav className={styles.namen} aria-label="Nach Bedürfnis filtern"><a href={href({ ...filter, bed: undefined }, "wann")} aria-current={filter.bed ? undefined : "true"}>Alle</a>{a.balken.map(b => <a key={b.bed} href={href({ bed: b.bed }, "wann")} aria-current={filter.bed === b.bed ? "true" : undefined}>{b.l}</a>)}</nav>
          <div className={styles.waerme}>
            <span />{WOCHENTAGE.map(t => <span key={t} className={styles.tag}>{t}</span>)}
            {TAGESZEITEN.map((t, z) => [<span key={t.v}>{t.l}</span>, ...a.waerme[z].map((n, i) => n ? <a key={t.v + i} href={href({ bed: filter.bed, wann: i + "-" + t.v })} data-stark={n / hoch > .6 ? "" : undefined} aria-current={filter.wann === i + "-" + t.v ? "true" : undefined} aria-label={WOCHENTAGE[i] + " " + t.l.toLowerCase() + ": " + n + ", Einträge ansehen"} style={{ background: `color-mix(in srgb, var(--soft) ${Math.round(12 + (n / hoch) * 88)}%, #fff)` }}>{n}</a> : <b key={t.v + i} aria-label={WOCHENTAGE[i] + " " + t.l.toLowerCase() + ": kein Eintrag"} />)])}
          </div>
        </section>
        <section className="card" data-testid="bild-verlauf">
          <h2>Wird es besser?</h2><p className={styles.antwort}>{a.verlauf}</p>
          <div className={styles.luecke} role="img" aria-label={a.wochen.map(w => "Woche ab " + w.montag.slice(8) + "." + w.montag.slice(5, 7) + ".: " + (w.n >= MUSTER_AB ? w.lueck + " von " + w.n + " ausgeblieben" : "zu wenig Einträge")).join(", ")}>
            {a.wochen.map(w => <div key={w.montag}><div className={styles.saeule}>{w.n >= MUSTER_AB && <i style={{ height: (w.lueck / w.n) * 100 + "%" }} />}</div><strong>{w.n >= MUSTER_AB ? w.lueck + " von " + w.n : "zu wenig"}</strong><span>{w.montag.slice(8)}.{w.montag.slice(5, 7)}.</span></div>)}
          </div>
          <p className="muted">Anteil der bewerteten Einträge je Woche, bei denen das Gesuchte ganz oder teils ausblieb. Niedriger ist besser.</p>
        </section>
        <section className={"card " + styles.ganz} data-testid="bild-hilft">
          <h2>Was hilft?</h2><p className={styles.antwort}>{a.hilft}</p>
          {a.ausloeser.length > 0 && <><h3>Wonach gegriffen wird</h3><div className={styles.namen}>{a.ausloeser.map(x => <a key={x.name} href={href({ was: x.name })} aria-current={filter.was === x.name ? "true" : undefined}>{x.name}, {x.n}-mal</a>)}</div></>}
          {a.alternativen.length > 0 && <table className={styles.tabelle}><thead><tr><th>Alternative</th><th>angenommen</th><th>abgelehnt</th><th>geholfen</th></tr></thead><tbody>{a.alternativen.map(x => <tr key={x.titel}><td><a href={href({ was: x.titel })}>{x.titel}</a></td><td>{x.angenommen}</td><td>{x.abgelehnt}</td><td>{x.geholfen} von {x.bewertet}</td></tr>)}</tbody></table>}
        </section>
      </div>}
      {a.n > 0 && <details className={"card " + bild.zahlen} id="eintraege" open={gefiltert} style={{ marginTop: "1.25rem" }} data-testid="reiz-eintraege">
        <summary>{gefiltert ? liste.length + " Einträge: " + [filter.bed && bedName(filter.bed as Reiz["beduerfnis"] & string), wannText, filter.was].filter(Boolean).join(", ") : "Alle Einträge (" + liste.length + ")"}</summary>
        {gefiltert && <p><a href={href({})}>Alle zeigen</a></p>}
        <ul className={styles.eintraege}>{liste.slice(0, 60).map(r => <li key={r.id}><ReizZeile r={r} zone={zeit.zone} /></li>)}</ul>
        {liste.length > 60 && <p className="muted">Gezeigt werden die neuesten 60.</p>}
      </details>}
      {gedanken.length > 0 && <section className="card" style={{ marginTop: "1.25rem" }} data-testid="gedanken"><h2>Gedankengänge</h2><ul className={styles.eintraege}>{gedanken.map(r => <li key={r.id}><ReizZeile r={r} zone={zeit.zone} /></li>)}</ul></section>}
    </div>
  );
}

export function ReizZeile({ r, zone }: { r: Reiz; zone: string }) {
  const teile = [r.beduerfnis && bedName(r.beduerfnis) + " gesucht", KOERPER.find(k => k.v === r.koerper)?.l.toLowerCase(), r.gewaehlt === TROTZDEM && r.angebote.length > 0 && "trotzdem gemacht",
    r.erfuellt && "bekommen: " + ERFUELLT.find(e => e.v === r.erfuellt)!.l.toLowerCase(), r.bewertung && (r.art === "gedanke" ? (r.bewertung === "kreiert" ? "hat etwas aufgebaut" : "hat sich im Kreis gedreht") : BEWERTUNG.find(b => b.v === r.bewertung)!.l), r.staerke && "Drang " + r.staerke + (r.nachher ? ", danach " + r.nachher : "")].filter(Boolean);
  return <><span className="muted">{new Date(r.am).toLocaleString("de-DE", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", timeZone: zone })}</span><strong>{r.art === "gedanke" ? r.name : handlung(r)}</strong><span>{teile.join(", ") || "Noch nicht bewertet"}</span>{r.notiz && <span>„{r.notiz}“</span>}</>;
}
export const filterAus = (sp: { bed?: string; wann?: string; was?: string }): Filter => ({ bed: BEDUERFNISSE.find(b => b.v === sp.bed)?.v, wann: /^[0-6]-(morgens|tagsueber|abends|nachts)$/.test(sp.wann ?? "") ? sp.wann : undefined, was: typeof sp.was === "string" ? sp.was.slice(0, 200) : undefined });
