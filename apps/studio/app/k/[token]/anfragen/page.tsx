import { notFound } from "next/navigation";
import { antworteMittel, beendeWeg, hakeAufgabe, lehneVorschlagAb, stelleAnfrage, uebernimmVorschlag, wechsleRolle, zieheAnfrageZurueck } from "../../../anfrage-actions";
import { Wahl } from "../../../Wahl";
import { Hilfe, HilfeZeile, Quellen } from "../../../AnfrageTeile";
import { KartenInhalt } from "../../../Sprache";
import { planEnde, tageText } from "@/lib/anliegen";
import { abgelaufen, bestandFuer, bilanz, essenVon, freieWochenzeit, fuerKlient, heute, karteVon, MELDUNG, noetig, seitherZu, standVon, vorratFuer, type KdbAnfrage } from "@/lib/anfrage";
import { bestaetigteZiele } from "@/lib/gespraech";
import { KAPAZITAET_PUFFER } from "@/lib/katalog";
import { kdbLesen } from "@/lib/kdb/lesen";
import { rueckzuege } from "@/lib/kdb/rueckzug";
import { darfHeilkunde } from "@/lib/profile";
import { AREAS, newId } from "@/lib/store";
import { klientLies } from "@/lib/zugriff";
import { QuelleWeg } from "../Anleitung";
import styles from "../../../anfrage.module.css";
import klient from "../klient.module.css";

export const dynamic = "force-dynamic";

const BEREICHE = Object.fromEntries(AREAS.map(a => [a.key.toUpperCase(), a.label]));
const tag = (d: string) => d.slice(0, 10).split("-").reverse().join(".");
const STAND: Record<KdbAnfrage["status"], string> = { neu: "wartet auf deinen Coach", freigegeben: "Vorschlag da", abgelehnt: "ohne Weg", uebernommen: "läuft", beendet: "beendet", zurueckgezogen: "zurückgezogen" };

export default async function Anfragen({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ hilfe?: string; gesendet?: string; uebernommen?: string; beendet?: string }> }) {
  const { token } = await params, sp = await searchParams, s = await klientLies(token);
  const c = s.clients.find(x => x.access_token === token);
  if (!c) notFound();
  const kdb = await kdbLesen(darfHeilkunde(s.coach_profile?.fachrichtungen ?? [])), weg = await rueckzuege(s);
  const datum = heute(), meine = fuerKlient(s.kdb_anfragen, c.id);
  const assessment = s.assessments.find(x => x.client_id === c.id), bestand = bestandFuer(s, c.id, datum, freieWochenzeit(assessment, KAPAZITAET_PUFFER));
  const ziele = bestaetigteZiele(assessment), hat = vorratFuer(s.kdb_anfragen, c.id, null).hat;
  const gerichte = essenVon(s, c.id).gerichte;
  const versteckt = (a: KdbAnfrage) => <><input type="hidden" name="token" value={token} /><input type="hidden" name="anfrage_id" value={a.id} /></>;
  const offen = meine.filter(a => a.status === "freigegeben"), laeuft = meine.filter(a => a.status === "uebernommen"), wartet = meine.filter(a => a.status === "neu");
  const frueher = meine.filter(a => !offen.includes(a) && !laeuft.includes(a) && !wartet.includes(a));
  return (
    <>
      <nav className={"top " + klient.top}><span className="brand">Arcava</span><a href={"/k/" + token}>Start</a><a href={"/k/" + token + "/essen"}>Essen</a><a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a></nav>
      <main className={"shell " + styles.seite} style={{ maxWidth: "46rem" }}>
        {sp.hilfe && <Hilfe ids={sp.hilfe} texte={kdb.daten.notfall} coach={false} />}
        {sp.gesendet && wartet.length > 0 && <div className="card" role="status" data-testid="angekommen"><p>Angekommen. Dein Coach sieht es beim nächsten Öffnen.</p><HilfeZeile /></div>}
        {sp.uebernommen && laeuft.length > 0 && <p className="card" role="status" data-testid="uebernommen-ok">Übernommen. Deine Termine stehen auf der <a href={"/k/" + token}>Startseite</a>, das Essen unter <a href={"/k/" + token + "/essen"}>Essen</a>.</p>}
        {sp.beendet && <p className="pill" role="status">Der Weg ist beendet.</p>}

        {offen.map(a => {
          const v = a.vorschlag!, quellen = Object.fromEntries(v.quellen.map(q => [q.id, q.titel]));
          return (
            <section key={a.id} className={"card " + styles.an} data-testid="vorschlag">
              <p className="muted">{a.von === "client" ? "Deine Anfrage: „" + a.body + "“" : "Dein Coach schlägt dir etwas vor"}</p>
              <h1>{v.titel}</h1>
              {v.tradition && <p><span className="pill">Begriff aus der Tradition: {v.tradition}</span></p>}
              {v.nachricht && <p className={"bubble them " + styles.absatz}>{v.nachricht}<small>Coach</small></p>}
              {v.kurz && <p>{v.kurz}</p>}
              <p>{v.weg.warum}</p>
              {v.abklaeren && <p className="warn">{v.abklaeren}</p>}
              {v.protokolle.filter(p => v.weg.protokolle.some(x => x.protokoll === p.id)).map(p => (
                <details key={p.id} className={styles.neben}><summary>So geht es: {p.titel}, {p.dauer_min} Minuten</summary>
                  <ol>{p.schritte.map(x => <li key={x}>{x}</li>)}</ol>{p.gegenanzeige && <p className={styles.warnung}>Nicht geeignet: {p.gegenanzeige}</p>}{p.hinweis && <p className="muted">{p.hinweis}</p>}
                </details>
              ))}
              {noetig(v).length > 0 && (
                <div data-testid="mittel"><h3>Das brauchst du dafür</h3>
                  {noetig(v).map(m => (
                    <form key={m.id} action={antworteMittel} className={styles.posten}>{versteckt(a)}<input type="hidden" name="mittel_id" value={m.id} /><span>{m.titel}</span>
                      <span className="chips">{([["1", "Habe ich", true], ["0", "Habe ich nicht", false]] as const).map(([w, l, x]) => <button key={w} type="submit" name="hat" value={w} className={"chip" + (hat[m.id] === x ? " on" : "")} aria-pressed={hat[m.id] === x} data-testid={"mittel-" + m.id + "-" + w}>{l}</button>)}</span>
                    </form>))}
                  {noetig(v).filter(m => hat[m.id] === false).map(m => <p key={m.id} className={styles.folge} data-testid="mittel-fehlt">{m.ersatz ? `Statt „${m.titel}“ geht auch: ${m.ersatz}.` : `Ohne „${m.titel}“ passt dieser Weg gerade nicht. Dein Coach sieht deine Antwort und kann etwas anderes vorschlagen.`}</p>)}
                  <p className="muted">Freiwillig. Dein Coach sieht die Antwort.</p></div>
              )}
              {seitherZu(v, kdb).size > 0 ? <p className="warn" role="status" data-testid="seither-zu">{MELDUNG.seither}</p> : <Wahl key={standVon(v, bestand)} modus="klient" ziele={ziele} weg={v.weg} start={v.plan.start < datum ? { ...v.plan, start: datum } : v.plan} protokolle={v.protokolle} bestand={bestand} gerichte={gerichte} bereiche={BEREICHE} quellen={quellen}
                versteckt={{ token, anfrage_id: a.id, stand: standVon(v, bestand) }} knopf="Ausgewähltes übernehmen" action={uebernimmVorschlag} />}
              <p className="muted">Deine Termine außerhalb von Arcava kennt diese Übersicht nicht.</p>
              {v.hinweis && <p className="muted">{v.hinweis}</p>}
              <Quellen quellen={v.quellen} />
              <details className={styles.neben}><summary>Passt nicht für mich</summary>
                <form action={lehneVorschlagAb} className="stack">{versteckt(a)}<label>Magst du sagen, warum? (optional)<textarea name="grund" /></label><button type="submit" className={"ghost " + styles.hoch} data-testid="vorschlag-ablehnen">Vorschlag ablehnen</button></form>
              </details>
            </section>
          );
        })}

        {laeuft.map(a => {
          const v = a.vorschlag!, u = a.uebernommen!, b = bilanz(u, datum), vorbei = abgelaufen(a, datum), zu = seitherZu(v, kdb);
          return (
            <section key={a.id} className="card" data-testid="laeuft">
              <h2>{v.titel}</h2>
              {!zu.size && weg.some(x => x.anfrage === a.id) && <QuelleWeg />}
              <p>{vorbei ? "Der Zeitraum ist seit dem " + tag(planEnde(u.plan)) + " vorbei. Wie war es?" : "Vom " + tag(u.plan.start) + " bis " + tag(planEnde(u.plan)) + "."} {b.dran > 0 && b.erledigt + " von " + b.dran + " Terminen abgehakt."}</p>
              <ul className={styles.liste}>{u.serien.map(x => <li key={x.protokoll}><strong>{x.titel}</strong><br /><span className="muted">{tageText(x.tage)}, {x.uhrzeit} Uhr, {x.minuten} Minuten</span>{zu.has(x.protokoll) && <><br /><span className={styles.warnung} data-testid="weg-pausiert">Pausiert. Diese Übung ist gerade nicht freigegeben. Dein Coach sieht das.</span></>}</li>)}</ul>
              {u.pausiert && <p className={styles.folge} data-testid="pausiert">Auf später, solange der Weg läuft: {u.pausiert.map(z => z.ziel).join(", ")}.</p>}
              {v.weg.sprache && !vorbei && (
                <details className={styles.neben} data-testid="rolle"><summary>{karteVon(a) ? "Deine Rolle: " + karteVon(a)!.rolle : "Ohne Rolle"}</summary>
                  <form action={wechsleRolle} className="chips">{versteckt(a)}
                    {[...v.weg.sprache.map(x => [x.id, x.rolle]), ["", "Ohne"]].map(([id, l]) => <button key={id} type="submit" name="rolle" value={id} className={"chip " + styles.hoch + ((u.rolle ?? "") === id ? " on" : "")} aria-pressed={(u.rolle ?? "") === id} data-testid={"wechsel-" + (id || "ohne")}>{l}</button>)}
                  </form>
                  {karteVon(a) && <div className={styles.folge} style={{ marginTop: ".8rem" }}><KartenInhalt k={karteVon(a)!} /></div>}
                </details>
              )}
              {u.aufgaben.length > 0 && (
                <ul className={styles.liste} style={{ marginTop: ".8rem" }} data-testid="aufgaben">
                  {u.aufgaben.map(x => (
                    <li key={x.id} className={styles.posten}><span className={x.erledigt_at ? styles.fertig : ""}>{x.titel}, {x.minuten} Minuten</span>
                      <form action={hakeAufgabe}>{versteckt(a)}<input type="hidden" name="aufgabe_id" value={x.id} /><input type="hidden" name="an" value={x.erledigt_at ? "0" : "1"} /><button type="submit" className={x.erledigt_at ? "done" : "ghost"}>{x.erledigt_at ? "Erledigt ✓" : "Erledigt"}</button></form></li>
                  ))}
                </ul>
              )}
              {!vorbei && u.serien.some(x => !zu.has(x.protokoll)) && <div className={styles.knoepfe}><a className="btn" href={"/k/" + token + "/kalender/" + a.id} download data-testid="kalender">In meinen Kalender</a></div>}
              <details className={styles.neben} open={vorbei}><summary>Weg beenden</summary>
                <form action={beendeWeg} className="stack" data-testid="beenden">{versteckt(a)}
                  <p className="muted">Die Termine fallen weg, auch künftige. Abgehaktes bleibt sichtbar. Einträge in deinem eigenen Kalender löschst du dort selbst.</p>
                  <fieldset className="scale"><legend>Wie war es? (optional)</legend><div className="chips">{([["leicht", "Leicht"], ["passend", "Passend"], ["zu_viel", "Zu viel"]] as const).map(([w, l]) => <label key={w} className="chip"><input type="radio" name="bewertung" value={w} />{l}</label>)}</div></fieldset>
                  {u.mahlzeiten.length > 0 && <div className="stack"><label className="choice"><input type="radio" name="essen" value="zurueck" defaultChecked /><span>Mein früheres Essen zurückholen</span></label><label className="choice"><input type="radio" name="essen" value="behalten" /><span>Die neuen Gerichte behalten</span></label></div>}
                  <button type="submit" className={styles.hoch}>Weg beenden</button>
                </form>
              </details>
            </section>
          );
        })}

        <section className="card">
          <h2>Was beschäftigt dich?</h2>
          <p>Schreib es in deinen Worten. Dein Coach sieht passende Vorschläge aus der Wissensdatenbank und schickt dir, was zu dir passt.</p>
          <form action={stelleAnfrage} className="stack" data-testid="anfrage-form">
            <input type="hidden" name="token" value={token} /><input type="hidden" name="eingabe_id" value={newId()} />
            <label>Deine Anfrage<textarea name="body" required maxLength={600} placeholder="z. B. Ich kann abends nicht abschalten" /></label>
            <button type="submit" className={styles.hoch}>An meinen Coach senden</button>
          </form>
          <p className="muted" style={{ marginTop: ".8rem" }}>Ist es dringend? Dann nutze <a href={"/k/" + token + "/akut"}>Akut</a> oder ruf 112 an.</p>
        </section>

        {wartet.map(a => (
          <section key={a.id} className="card" data-testid="wartet"><p className={styles.absatz}>„{a.body}“</p><p><span className="pill">{STAND.neu}</span> <span className="muted">{tag(a.created_at)}</span></p>
            {a.von === "client" && <form action={zieheAnfrageZurueck}>{versteckt(a)}<button type="submit" className={"ghost " + styles.hoch}>Zurückziehen</button></form>}</section>
        )).filter((_, i) => wartet[i].von === "client")}
        {frueher.length > 0 && (
          <details className="card"><summary>Frühere Anfragen ({frueher.length})</summary>
            <ul className="list">{frueher.map(a => <li key={a.id}><span className={styles.absatz}>{a.vorschlag?.titel ?? a.body}{a.absage?.von === "coach" && a.absage.text && <><br /><span className="muted">Dein Coach: {a.absage.text}</span></>}</span><span className="pill">{STAND[a.status]}</span></li>)}</ul>
          </details>
        )}
      </main>
    </>
  );
}
