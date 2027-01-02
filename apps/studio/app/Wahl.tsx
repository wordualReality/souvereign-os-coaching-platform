"use client";

import { startTransition, useActionState, useMemo, useState } from "react";
import { auswirkungen, einkaufAenderung, fehlendeTeile, MAHLZEIT, planEnde, planFehler, TAGE, tageText, type Bestand, type Plan, type ProtokollInfo, type Rezept, type Weg, type Zeile } from "@/lib/anliegen";
import type { Antwort } from "./anfrage-actions";
import { KartenInhalt } from "./Sprache";
import styles from "./anfrage.module.css";

const ART = { muss: "Braucht der Weg", hilft: "Hilft", stoert: "Kann stören" } as const;
const SCHONEN: Record<string, string> = { knie: "Knie", handgelenk: "Handgelenk", schulter: "Schulter", huefte: "Hüfte", laufen: "Laufen", ueberkopf: "Kopf nach unten" };
const datum = (d: string) => d.split("-").reverse().join(".");

/** Übersicht aller neun Bereiche mit Auswahl. Der Coach streicht, der Klient wählt aus. Gerechnet wird hier, geprüft noch einmal auf dem Server. */
export function Wahl({ modus, weg, start, protokolle, bestand: vorher, gerichte, bereiche, versteckt, knopf, quellen, action, ziele = [], children }: {
  modus: "coach" | "klient"; weg: Weg; start: Plan; protokolle: ProtokollInfo[]; bestand: Bestand; gerichte: (Rezept & { tag: number })[];
  bereiche: Record<string, string>; versteckt: Record<string, string>; knopf: string; quellen: Record<string, string>;
  /** Aktive Ziele. Der Klient kann sie für die Dauer des Wegs auf später stellen, der Coach sieht sie nur. */
  ziele?: { id: string; ziel: string; zeit_pro_woche_min: number }[];
  action: (vorher: Antwort, form: FormData) => Promise<Antwort>; children?: React.ReactNode;
}) {
  const coach = modus === "coach";
  const [plan, setPlan] = useState(start);
  const [anders, setAnders] = useState<Record<string, boolean>>({});
  const [antwort, sende, laeuft] = useActionState(action, null);
  const [spaeter, setSpaeter] = useState<string[]>([]);
  // Was auf später geht, gibt seine Zeit frei.
  const frei = vorher.freie_minuten === null ? null : vorher.freie_minuten + ziele.filter(z => spaeter.includes(z.id)).reduce((n, z) => n + z.zeit_pro_woche_min, 0);
  const bestand = useMemo(() => ({ ...vorher, freie_minuten: frei }), [vorher, frei]);
  const fehler = planFehler(plan);
  const alle = useMemo(() => auswirkungen(weg, plan, protokolle, bestand), [weg, plan, protokolle, bestand]);
  // Der Coach entscheidet je Änderung, nicht je Tag.
  const schluessel = (z: Zeile) => coach ? z.auswirkung ?? z.id : z.id;
  const an = (z: Zeile) => z.waehlbar && (anders[schluessel(z)] ?? (coach || z.vorgewaehlt));
  const zeilen = alle.flatMap(b => b.zeilen), ids = zeilen.filter(an).map(z => z.id);
  const fehlt = fehlendeTeile(alle, ids);
  const kauf = useMemo(() => {
    const neu = alle.flatMap(b => b.zeilen).filter(z => z.was === "mahlzeit" && ids.includes(z.id));
    const danach = [...gerichte.filter(g => !neu.some(z => z.tag === g.tag && z.mahlzeit === g.mahlzeit)), ...neu.map(z => weg.auswirkungen.find(c => c.id === z.auswirkung)!.rezept!)];
    return einkaufAenderung(gerichte, danach);
  }, [alle, ids.join("|"), gerichte, weg]);
  const ohne = (stand: string) => alle.filter(b => b.stand === stand).map(b => bereiche[b.area]).join(", ");
  const setzeTermin = (i: number, was: Partial<Plan["termine"][number]>) => setPlan(p => ({ ...p, termine: p.termine.map((t, j) => j === i ? { ...t, ...was } : t) }));

  const zeile = (z: Zeile, tage: number[]) => {
    const c = weg.auswirkungen.find(x => x.id === z.auswirkung);
    const inhalt = (
      <span className={styles.text}>
        <strong>{coach && c?.rezept ? MAHLZEIT[c.rezept.mahlzeit] + ": " + c.rezept.titel + " (" + tageText(tage) + ")" : z.titel}</strong>
        <span className={styles.marken}><span className={"pill" + (z.art === "stoert" ? " S" : "")}>{ART[z.art]}</span>{c?.klasse === "TRADITION" && <span className="pill">Tradition</span>}</span>
        {z.nachher && !(coach && c?.rezept) && <span>{z.vorher ? <><s>{z.vorher}</s> wird zu {z.nachher}</> : c?.rezept ? "War bisher frei." : z.nachher}</span>}
        <span className="muted">{z.text}</span>
        {c?.quelle && <span className="muted">Quelle: {quellen[c.quelle] ?? c.quelle}</span>}
        {c?.rezept && <span className="muted">Zutaten: {c.rezept.zutaten.join(", ")}</span>}
        {z.warnung && <span className={styles.warnung}>{z.warnung}</span>}
      </span>
    );
    const haupt = coach && !z.auswirkung;
    if (!z.waehlbar || haupt) return <div key={z.id} className={styles.fest} data-testid={"zeile-" + z.id}>{inhalt}</div>;
    return (
      <label key={z.id} className={"choice " + styles.wahl} data-testid={"zeile-" + z.id}>
        <input type="checkbox" name={coach ? "behalten" : "ids"} value={schluessel(z)} checked={an(z)} onChange={e => setAnders(v => ({ ...v, [schluessel(z)]: e.target.checked }))} />
        {inhalt}
      </label>
    );
  };

  return (
    // Eigenes Absenden statt action: Sonst setzt der Browser nach einer Fehlermeldung alle Haken zurück.
    <form className={"stack " + styles.formular} data-testid="wahl" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); startTransition(() => sende(f)); }}>
      {Object.entries(versteckt).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <input type="hidden" name="plan" value={JSON.stringify(plan)} />
      <fieldset className="area">
        <legend>Wann und wie lange</legend>
        <div className="row">
          <label>Start<input type="date" value={plan.start} onChange={e => setPlan(p => ({ ...p, start: e.target.value }))} required data-testid="start" /></label>
          {coach && <label>Wochen<input type="number" min={1} max={12} value={plan.wochen || ""} onChange={e => setPlan(p => ({ ...p, wochen: Number(e.target.value) }))} required data-testid="wochen" /></label>}
        </div>
        {plan.termine.map((t, i) => {
          const p = protokolle.find(x => x.id === t.protokoll), hoechstens = coach ? 7 : start.termine[i].tage.length;
          return (
            <div key={t.protokoll} className={styles.termin}>
              <strong>{p?.titel ?? t.protokoll}</strong>
              <div className="chips" role="group" aria-label={"Tage für " + (p?.titel ?? t.protokoll)}>
                {[2, 3, 4, 5, 6, 7, 1].map(tag => (
                  <button key={tag} type="button" className={"chip" + (t.tage.includes(tag) ? " on" : "")} aria-pressed={t.tage.includes(tag)} data-testid={"tag-" + tag}
                    onClick={() => setzeTermin(i, { tage: t.tage.includes(tag) ? t.tage.filter(x => x !== tag) : [...t.tage, tag].sort((a, b) => a - b) })}>{TAGE[tag - 1]}</button>
                ))}
              </div>
              {t.tage.length > hoechstens && <p className={styles.warnung}>Vorgesehen sind höchstens {hoechstens} Tage pro Woche.</p>}
              <label>Uhrzeit<input type="time" value={t.uhrzeit} onChange={e => setzeTermin(i, { uhrzeit: e.target.value })} required data-testid="uhrzeit" /></label>
            </div>
          );
        })}
        {fehler ? <p className={styles.warnung}>{fehler}</p> : <p className="muted" data-testid="zeitraum">{plan.wochen === 1 ? "1 Woche" : plan.wochen + " Wochen"}, vom {datum(plan.start)} bis {datum(planEnde(plan))}.</p>}
      </fieldset>

      <h3>{coach ? "Was sich dadurch ändert" : "Was sich für dich ändert"}</h3>
      <p className="muted">{coach ? "Nimm den Haken weg, wenn etwas nicht passt. Gestrichenes sieht dein Klient nicht." : "Nichts davon gilt schon. Übernommen wird nur, was du anhakst."}</p>
      {!fehler && alle.filter(b => b.stand === "betroffen").map(b => {
        const gesehen = new Set<string>();
        return (
          <section key={b.area} className={styles.bereich} data-testid={"bereich-" + b.area}>
            <h4>{bereiche[b.area]}</h4>
            {b.zeilen.map(z => {
              if (coach && z.was === "mahlzeit") {
                if (gesehen.has(z.auswirkung!)) return null;
                gesehen.add(z.auswirkung!);
              }
              return zeile(z, b.zeilen.filter(x => x.auswirkung === z.auswirkung && x.tag !== null).map(x => x.tag!));
            })}
            {b.folgen.map(f => <p key={f} className={styles.folge}>{f}</p>)}
            {b.area === "HOME" && !coach && b.folgen.length > 0 && <p className="muted">Gewählte Gerichte stehen sofort im Plan, auch wenn die Termine später beginnen.</p>}
            {b.area === "HOME" && !coach && (kauf.neu.length > 0 || kauf.weg.length > 0) && (
              <p className={styles.folge} data-testid="einkauf-folge">{kauf.neu.length > 0 && "Neu auf der Liste: " + kauf.neu.join(", ") + ". "}{kauf.weg.length > 0 && "Fällt weg: " + kauf.weg.join(", ") + "."}</p>
            )}
          </section>
        );
      })}
      {(weg.schonen ?? []).length > 0 && <p className={styles.folge} data-testid="schonen">{coach ? "Soll in dieser Zeit ruhen: " : "Das darf in dieser Zeit ruhen: "}{weg.schonen!.map(x => SCHONEN[x] ?? x).join(", ")}. {coach ? "Prüfe, ob laufende Ziele oder Journeys das belasten." : "Frag deinen Coach, wenn eine laufende Übung das belastet."}</p>}
      {ziele.length > 0 && (
        <section className={styles.bereich} data-testid="laufende-ziele">
          <h4>{coach ? "Laufende Ziele" : "Deine laufenden Ziele"}</h4>
          {!coach && <p className="muted">Ist es gerade zu viel? Was du anhakst, ruht, solange der Weg läuft. Danach ist es wieder da.</p>}
          {ziele.map(z => {
            const inhalt = <span className={styles.text}><strong>{z.ziel}</strong><span className="muted">{z.zeit_pro_woche_min} Minuten pro Woche</span></span>;
            return coach ? <div key={z.id} className={styles.fest}>{inhalt}</div> : (
              <label key={z.id} className={"choice " + styles.wahl} data-testid={"ziel-" + z.id}>
                <input type="checkbox" name="spaeter" value={z.id} checked={spaeter.includes(z.id)} onChange={e => setSpaeter(l => e.target.checked ? [...l, z.id] : l.filter(x => x !== z.id))} />
                <span className={styles.text}>{inhalt}<span>{spaeter.includes(z.id) ? "Geht auf später." : "Bleibt, wie es ist."}</span></span>
              </label>);
          })}
        </section>
      )}
      {(weg.sprache ?? []).length > 0 && (
        <section className={styles.bereich} data-testid="sprache">
          <h4>{coach ? "Rolle und Sprache zu diesem Weg" : "Wer bist du auf diesem Weg?"}</h4>
          <p className="muted">{coach ? "Nimm den Haken weg, wenn eine Rolle nicht passt. Dein Klient wählt eine aus oder keine." : "Freiwillig. Du kannst später wechseln oder es abschalten. Dein Coach sieht deine Wahl."}</p>
          {weg.sprache!.map((k, i) => (
            <label key={k.id} className={"choice " + styles.wahl} data-testid={"rolle-" + k.id}>
              {coach ? <input type="checkbox" name="behalten" value={"rolle:" + k.id} defaultChecked /> : <input type="radio" name="rolle" value={k.id} defaultChecked={i === 0} />}
              <span className={styles.text}><span>{k.rolle}</span><KartenInhalt k={k} /></span>
            </label>
          ))}
          {!coach && <label className={"choice " + styles.wahl} data-testid="rolle-ohne"><input type="radio" name="rolle" value="" /><span>Ohne Rolle. Der Weg läuft genauso.</span></label>}
        </section>
      )}
      {!fehler && ohne("nicht_betroffen") && <p className="muted" data-testid="nicht-betroffen">Hier ändert sich nichts: {ohne("nicht_betroffen")}.</p>}
      {!fehler && ohne("ungeprueft") && <p className="muted" data-testid="ungeprueft">{coach ? "Dazu sagt die KDB nichts, bitte selbst prüfen: " : "Dazu gibt es keine Angabe. Frag im Zweifel deinen Coach: "}{ohne("ungeprueft")}.</p>}
      {!coach && fehlt.length > 0 && <p className={styles.warnung} data-testid="fehlt">Der Weg braucht das. Ohne ist er unvollständig: {fehlt.join(", ")}.</p>}
      {children}
      {antwort?.fehler && <p className="warn" role="alert" data-testid="wahl-fehler">{antwort.fehler}</p>}
      <button type="submit" disabled={!!fehler || laeuft || (!coach && !ids.length)} data-testid="wahl-absenden">{laeuft ? "Einen Moment" : knopf + (coach ? "" : " (" + ids.length + ")")}</button>
    </form>
  );
}
