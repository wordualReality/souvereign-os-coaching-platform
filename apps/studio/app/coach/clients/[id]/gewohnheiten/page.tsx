import Link from "next/link";
import { notFound } from "next/navigation";
import { entscheideVorschlag, merkeReizLuecke, uebernimmVorschlag } from "@/app/reize-actions";
import { filterAus, Reizbild } from "@/app/Reizbild";
import styles from "@/app/reizbild.module.css";
import { kdbLesen } from "@/lib/kdb/lesen";
import { naechsterFuer } from "@/lib/naechste";
import { darfHeilkunde } from "@/lib/profile";
import { bedName, HILFE } from "@/lib/reize";
import { betreuungJetzt, gesperrtFuer } from "@/lib/reizlage";
import { assignedPrograms, zeitFuer } from "@/lib/store";
import { coachSicht } from "@/lib/teilen";
import { coachLies, coachNoetig } from "@/lib/zugriff";

export const dynamic = "force-dynamic";

/** Reize und Gewohnheiten eines Klienten, nur Freigegebenes, und darunter höchstens drei Vorschläge (Doc 105 Abschnitt 7). */
export default async function Gewohnheiten({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ bed?: string; wann?: string; was?: string; luecke?: string; weg?: string }> }) {
  const { id } = await params, sp = await searchParams, { konto } = await coachNoetig(), s = coachSicht(await coachLies()), c = s.clients.find(x => x.id === id);
  if (!c) notFound();
  const vor = c.name.split(" ")[0], zeit = zeitFuer(s, c.id), kdb = await kdbLesen(darfHeilkunde(s.coach_profile?.fachrichtungen ?? [])), basis = "/coach/clients/" + c.id;
  const entschieden = s.betreuung_entscheidungen.filter(e => e.client_id === c.id), programme = assignedPrograms(s, c.id).map(x => x.program);
  const stufe = naechsterFuer(s, kdb.stufen, c.id, programme, gesperrtFuer(s, c.id, kdb.protokolle), entschieden.filter(e => e.entscheidung !== "gemerkt").map(e => e.auf), zeit);
  const h = betreuungJetzt(s, konto.id, c.id, kdb, stufe), eigene = programme.filter(p => s.journey_besitzer[p.id] === konto.id), verworfen = entschieden.filter(e => e.entscheidung === "verworfen");
  const felder = (v: { auf: string; titel: string; stufe: boolean }) => <><input type="hidden" name="client_id" value={c.id} /><input type="hidden" name="auf" value={v.auf} /><input type="hidden" name="titel" value={v.titel} /><input type="hidden" name="stufe" value={v.stufe ? "1" : "0"} /></>;
  return (
    <>
      <p className="muted"><Link href="/coach">Klienten</Link> / <Link href={basis}>{c.name}</Link> / Reize und Gewohnheiten</p>
      {sp.luecke && <p role="status" className="pill">Für die KDB vorgemerkt</p>}
      {sp.weg && <p role="alert" className="warn">Dieser Eintrag ist in der KDB nicht mehr frei.</p>}
      <Reizbild reize={s.reize.filter(r => r.client_id === c.id)} zeit={zeit} filter={filterAus(sp)} basis={basis + "/gewohnheiten"} ueberschrift={"Reize und Gewohnheiten von " + vor} hinweis={"Gezählt wird nur, was " + vor + " mit dir teilt. Es kann mehr geben."} />
      <section className="card" id="vorschlaege" style={{ marginTop: "1.25rem" }} data-testid="betreuung">
        <h2>Vorschläge für deine Betreuung</h2>
        <p className="muted">Höchstens drei, aus der KDB. {vor} sieht davon nichts, bis du etwas zuweist.</p>
        {h.abgeben.map((a, i) => <div key={i} className={styles.vorschlag} data-testid="abgeben"><p className="muted">{a.muster}</p><p><strong>{a.text}</strong></p>{a.grenze && <p>{HILFE[a.grenze].name}: <a href={"tel:" + HILFE[a.grenze].tel}>{HILFE[a.grenze].anzeige}</a>, {HILFE[a.grenze].zusatz}.</p>}</div>)}
        {h.vorschlaege.map(v => { const p = kdb.protokolle.find(x => "protokoll:" + x.id === v.auf), b = v.betreuung; return (
          <article key={v.auf} className={styles.vorschlag} data-testid="vorschlag" data-auf={v.auf}>
            <h3>{p?.titel ?? v.titel} {v.ausserhalb && <span className="pill S">außerhalb deines Angebots</span>} {v.gemerkt && <span className="pill">gemerkt</span>}</h3>
            <p><strong>Warum:</strong> {v.muster}{v.stufe ? "" : "."}</p>
            {p && <p className="muted">{p.dauer_min} Minuten. {p.gegenanzeige ? "Gegenanzeigen: " + p.gegenanzeige : "Keine Gegenanzeige hinterlegt."}{p.gegenanzeige_offen && " Die KDB hat sie noch nicht einzeln belegt."} {p.quelle && "Quelle: " + p.quelle}</p>}
            {b ? <details className={styles.eintraege}><summary style={{ minHeight: 44, cursor: "pointer" }}>So begleitest du das</summary><p>{b.worum}</p><ul>{b.fragen.map(f => <li key={f}>{f}</li>)}</ul><p><strong>Erster Schritt:</strong> {b.erster_schritt}</p><p><strong>Woran du Wirkung siehst:</strong> {b.woran}</p><p><strong>Wann abgeben:</strong> {b.abgeben}</p></details> : <p className="muted">Ein Betreuungshinweis fehlt in der KDB noch.</p>}
            <div className={styles.knoepfe}>
              {p ? <form action={uebernimmVorschlag} className={styles.knoepfe}>{felder(v)}<label>In<select name="journey">{eigene.map(x => <option key={x.id} value={x.id}>{x.title}</option>)}<option value="">eine neue Journey</option></select></label><button type="submit">Als Entwurf übernehmen</button></form>
                : <Link className="btn" href={v.auf.startsWith("methode:") ? "/coach/lernen" : basis + "?tab=anfragen"}>Ansehen</Link>}
              <form action={entscheideVorschlag}>{felder(v)}<button type="submit" name="was" value={v.gemerkt ? "frei" : "gemerkt"} className="ghost">{v.gemerkt ? "Nicht mehr merken" : "Merken"}</button></form>
              <form action={entscheideVorschlag}>{felder(v)}<button type="submit" name="was" value="verworfen" className="ghost">Verwerfen</button></form>
            </div>
          </article>); })}
        {!h.vorschlaege.length && !h.abgeben.length && <p className="empty" data-testid="keine-vorschlaege">Gerade gibt es nichts vorzuschlagen. Ein Vorschlag braucht mindestens drei Fälle und etwas Freigegebenes in der KDB.</p>}
        {h.luecken.map(l => <form key={l.bed} action={merkeReizLuecke} className={styles.vorschlag} data-testid="reiz-luecke"><input type="hidden" name="client_id" value={c.id} /><input type="hidden" name="beduerfnis" value={l.bed} /><p>Für {bedName(l.bed)} fand die KDB {l.n}-mal nichts Passendes.</p><div><button type="submit" className="ghost">Für die KDB vormerken</button></div></form>)}
        {verworfen.length > 0 && <details><summary style={{ minHeight: 44, cursor: "pointer" }} className="muted">Verworfen ({verworfen.length})</summary>{verworfen.map(v => <form key={v.auf} action={entscheideVorschlag} className={styles.knoepfe}>{felder(v)}<span>{v.titel}</span><button type="submit" name="was" value="frei" className="ghost">Wieder zeigen</button></form>)}</details>}
      </section>
    </>
  );
}
