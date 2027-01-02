import Link from "next/link";
import { gibAnfrageFrei, lehneAnfrageAb, merkeLuecke, stelleAnfrageFuerKlient } from "../../../anfrage-actions";
import { Hilfe, Quellen } from "../../../AnfrageTeile";
import { Wahl } from "../../../Wahl";
import { mittelVon, nachPassung, planEnde, planStart, suche, tageText, tagNach, wegAusProtokoll } from "@/lib/anliegen";
import { bestandFuer, bilanz, freieWochenzeit, fuerKlient, heute, karteVon, noetig, seitherZu, vorratFuer, type KdbAnfrage } from "@/lib/anfrage";
import { bestaetigteZiele } from "@/lib/gespraech";
import { KAPAZITAET_PUFFER } from "@/lib/katalog";
import { kdbLesen } from "@/lib/kdb/lesen";
import { darfHeilkunde } from "@/lib/profile";
import { AREAS, newId, type Store } from "@/lib/store";
import styles from "../../../anfrage.module.css";

const BEREICHE = Object.fromEntries(AREAS.map(a => [a.key.toUpperCase(), a.label]));
const tag = (d: string) => d.slice(0, 10).split("-").reverse().join(".");
const STAND: Record<KdbAnfrage["status"], string> = { neu: "neu", freigegeben: "wartet auf Auswahl", abgelehnt: "abgelehnt", uebernommen: "läuft", beendet: "beendet", zurueckgezogen: "zurückgezogen" };
const GEFUEHL = { leicht: "leicht", passend: "passend", zu_viel: "zu viel" };
export type AnfragenSuche = { anfrage?: string; q?: string; anliegen?: string; weg?: string; hilfe?: string; frei?: string; luecke?: string };

/** Reiter Anfragen: Vorschläge aus der KDB prüfen, streichen, Zeitrahmen setzen, freigeben (ARC-C15, C30, C55). */
export async function Anfragen({ s, clientId, vorname, sp }: { s: Store; clientId: string; vorname: string; sp: AnfragenSuche }) {
  const kdb = await kdbLesen(darfHeilkunde(s.coach_profile?.fachrichtungen ?? []));
  const alle = fuerKlient(s.kdb_anfragen, clientId).filter(a => a.status !== "zurueckgezogen"), datum = heute();
  const offen = alle.find(a => a.id === sp.anfrage && (a.status === "neu" || a.status === "freigegeben")) ?? alle.find(a => a.status === "neu");
  const pfad = (mehr: Record<string, string>) => "/coach/clients/" + clientId + "?" + new URLSearchParams({ tab: "anfragen", ...mehr });
  const worte = sp.q?.trim() || offen?.body || "", fund = offen ? suche(kdb.daten, worte, kdb.protokolle.filter(p => !p.gesperrt)) : null;
  const wegeFuer = (id: string) => {
    const a = kdb.daten.anliegen.find(x => x.id === id), p = kdb.protokolle.find(x => "protokoll:" + x.id === id);
    return { a, wege: a ? a.wege : p && !p.gesperrt ? [wegAusProtokoll(p)] : [] };
  };
  const wahl = sp.anliegen && fund?.treffer.includes(sp.anliegen) ? wegeFuer(sp.anliegen) : null, weg = wahl?.wege.find(w => w.id === sp.weg);
  // Gerichte des Klienten bleiben privat. Der Coach sieht nur, dass der Weg den Essensplan ändert.
  const assessment = s.assessments.find(x => x.client_id === clientId);
  const bestand = { ...bestandFuer(s, clientId, datum, freieWochenzeit(assessment, KAPAZITAET_PUFFER)), gerichte: [] };
  const vorrat = vorratFuer(s.kdb_anfragen, clientId, bestand.freie_minuten), ziele = bestaetigteZiele(assessment);
  const sagt = (id: string) => vorrat.hat[id] === undefined ? "noch nicht gefragt" : vorrat.hat[id] ? "hat " + vorname : "hat " + vorname + " nicht";
  const fehltIn = (a: KdbAnfrage) => a.status === "freigegeben" && a.vorschlag ? noetig(a.vorschlag).filter(m => a.mittel?.[m.id]?.hat === false && !m.ersatz).map(m => m.titel) : [];
  const beteiligt = weg ? kdb.protokolle.filter(p => weg.protokolle.some(x => x.protokoll === p.id) || weg.auswirkungen.some(c => c.protokoll === p.id)) : [];
  const versteckt = offen && <><input type="hidden" name="client_id" value={clientId} /><input type="hidden" name="anfrage_id" value={offen.id} /></>;
  const naechsterMontag = (() => { let d = tagNach(datum, 1); while (new Date(d + "T12:00:00Z").getUTCDay() !== 1) d = tagNach(d, 1); return d; })();

  return (
    <div className={styles.seite}>
      {kdb.fehler.length > 0 && <p className="warn" role="alert" data-testid="kdb-fehler">{kdb.fehler.join(" ")} Vorschläge können deshalb fehlen.</p>}
      {sp.hilfe && <Hilfe ids={sp.hilfe} texte={kdb.daten.notfall} coach />}
      {sp.frei && <p className="pill" role="status">Freigegeben. {vorname} sieht den Vorschlag jetzt.</p>}
      {sp.luecke && <p className="pill" role="status">Notiert. Das Thema steht ohne Namen auf der Liste für die KDB.</p>}

      {offen && fund && (
        <section className={"card " + styles.an} data-testid="anfrage-offen">
          <p className="muted">{offen.von === "client" ? vorname + " fragt an, " : "Deine Anfrage für " + vorname + ", "}{tag(offen.created_at)}{offen.status === "freigegeben" && ". Ein Vorschlag ist schon freigegeben, eine neue Freigabe ersetzt ihn."}</p>
          <h2 className={styles.absatz}>„{offen.body}“</h2>
          {offen.vorsicht && <p className="warn">Nennt Medikamente, eine Schwangerschaft oder eine Behandlung. Bitte ärztlich klären lassen, bevor du etwas vorschlägst.</p>}
          {fund.notfall.length > 0 && <Hilfe ids={fund.notfall.join(",")} texte={kdb.daten.notfall} coach gespeichert />}
          {!weg && (
            <>
              {fund.treffer.length > 1 && <p><strong>Was davon ist gemeint?</strong> Mehreres passt. Frag im Zweifel nach.</p>}
              {fund.treffer.map(id => {
                const { a, wege } = wegeFuer(id), p = kdb.protokolle.find(x => "protokoll:" + x.id === id);
                return (
                  <article key={id} className={"card " + styles.treffer} data-testid={"treffer-" + id}>
                    <div className="areahead"><h3>{a?.titel ?? p?.titel}</h3>{a?.tradition && <span className="pill">{a.tradition}</span>}{!a && <span className="pill">nur Protokoll</span>}</div>
                    {a && <><p>{a.kurz}</p><p className="warn">{a.abklaeren}</p>
                      <details className={styles.neben}><summary>Was dazu belegt ist</summary><ul>{a.aussagen.map(x => <li key={x.text}>{x.text} <span className="muted">({a.quellen.find(q => q.id === x.quelle_id)?.titel ?? x.quelle_id})</span></li>)}</ul></details></>}
                    {wege.length === 0 && <p className="empty">Dazu gibt es in der KDB noch keinen Weg.</p>}
                    {nachPassung(wege, kdb.protokolle, vorrat).map(({ weg: w, abgleich: p }) => <div key={w.id} data-testid={"vorschlag-" + w.id}><strong>{w.titel}</strong>{p.stand === "passt_nicht" && <> <span className="pill S">passt gerade nicht</span></>}<p className="muted">{w.warum}</p>
                      <p className={p.zeit === "zu_wenig" ? styles.warnung : "muted"}>Braucht {p.minuten} Minuten pro Woche, {vorrat.freie_minuten === null ? "freie Zeit unbekannt" : "frei sind " + Math.max(0, vorrat.freie_minuten)}.</p>
                      {mittelVon(w, kdb.protokolle).map(m => <p key={m.id} className={p.fehlt.includes(m) ? styles.warnung : "muted"}>{m.titel}: {m.pflicht ? sagt(m.id) : "hilft, geht aber auch ohne"}{m.ersatz && ". Geht auch: " + m.ersatz}.</p>)}<div className={styles.knoepfe}><Link className="btn" href={pfad({ anfrage: offen.id, ...(sp.q ? { q: sp.q } : {}), anliegen: id, weg: w.id })} data-testid={"weg-" + w.id}>Auswirkungen ansehen</Link></div></div>)}
                  </article>
                );
              })}
              {fund.gesperrt.map(id => { const u = kdb.daten.ungeprueft!.find(x => x.id === id)!; return <p key={id} className={styles.fest} data-testid={"gesperrt-" + id}><strong>{u.titel}</strong>{u.tradition && " (" + u.tradition + ")"}: gibt es in der KDB, ist aber gesperrt. Grund: {u.grund}</p>; })}
              {fund.treffer.length + fund.gesperrt.length + fund.notfall.length === 0 && <p className="empty" data-testid="kein-treffer">Dazu kennt die KDB noch nichts.</p>}
              <form className="row"><input type="hidden" name="tab" value="anfragen" /><input type="hidden" name="anfrage" value={offen.id} /><label>Mit anderen Worten suchen<input name="q" defaultValue={sp.q} placeholder="z. B. Fokus" /></label><button type="submit" className={"ghost " + styles.hoch} style={{ flex: "0 0 auto" }}>Suchen</button></form>
              <details className={styles.neben}><summary>Ohne Weg antworten</summary><form action={lehneAnfrageAb} className="stack">{versteckt}<label>Nachricht an {vorname}<textarea name="nachricht" required /></label><button type="submit" className={"ghost " + styles.hoch}>Antworten und schließen</button></form></details>
              <details className={styles.neben}><summary>Fehlt in der KDB</summary><form action={merkeLuecke} className="stack"><input type="hidden" name="client_id" value={clientId} /><label>Thema, ohne Namen und ohne Persönliches<input name="thema" required maxLength={120} placeholder="z. B. Schichtarbeit und Schlaf" /></label><button type="submit" className={"ghost " + styles.hoch}>Auf die Liste setzen</button></form></details>
            </>
          )}
          {weg && (
            <div data-testid="weg-pruefen">
              <Link href={pfad({ anfrage: offen.id, ...(sp.q ? { q: sp.q } : {}) })}>Andere Vorschläge</Link>
              <h3 style={{ marginTop: ".8rem" }}>{weg.titel}</h3>
              <p>{weg.warum}</p>
              {wahl?.a?.abklaeren && <p className="warn">{wahl.a.abklaeren}</p>}
              {beteiligt.map(p => (
                <details key={p.id} className={styles.neben} open={!!p.gegenanzeige}><summary>{p.titel}, {p.dauer_min} Minuten</summary>
                  <ol>{p.schritte.map(x => <li key={x}>{x}</li>)}</ol>
                  {p.gegenanzeige && <p className={styles.warnung}>Nicht geeignet: {p.gegenanzeige}</p>}
                  {p.gegenanzeige_offen && <p className="muted">Die Gegenanzeigen sind in der KDB noch nicht einzeln geprüft. Klär sie mit {vorname}.</p>}
                  {p.hinweis && <p className="muted">{p.hinweis}</p>}{p.quelle && <p className="muted">Quelle: {p.quelle}</p>}
                </details>
              ))}
              <p className="muted">Vergleich mit <Link href={"/coach/clients/" + clientId + "?tab=assessment"}>dem Assessment</Link>. Termine außerhalb von Arcava sind hier nicht bekannt. Was {vorname} isst, bleibt privat.</p>
              <Wahl key={offen.id + weg.id} modus="coach" weg={weg} ziele={ziele} start={planStart(weg, naechsterMontag)} protokolle={kdb.protokolle} bestand={bestand} gerichte={[]} bereiche={BEREICHE} quellen={Object.fromEntries((wahl?.a?.quellen ?? []).map(q => [q.id, q.titel]))}
                versteckt={{ client_id: clientId, anfrage_id: offen.id, anliegen_id: sp.anliegen!, weg_id: weg.id }} knopf={"Für " + vorname + " freigeben"} action={gibAnfrageFrei}>
                <label>Nachricht an {vorname} (optional)<textarea name="nachricht" placeholder="Warum du das vorschlägst" /></label>
                <p className="muted">Mit der Freigabe sagst du: Gegenanzeigen und Auswirkungen passen zu {vorname}.</p>
              </Wahl>
              {wahl?.a?.hinweis && <p className="muted">{wahl.a.hinweis}</p>}
              <Quellen quellen={wahl?.a?.quellen ?? []} />
            </div>
          )}
        </section>
      )}

      <section className="card">
        <h2>Selbst etwas suchen</h2>
        <form action={stelleAnfrageFuerKlient} className="stack" data-testid="coach-anfrage">
          <input type="hidden" name="client_id" value={clientId} /><input type="hidden" name="eingabe_id" value={newId()} />
          <label>Anliegen von {vorname}<textarea name="body" required maxLength={600} placeholder="z. B. Kann sich nicht konzentrieren" /></label>
          <button type="submit" className={styles.hoch}>In der KDB suchen</button>
        </form>
      </section>

      <section className="card" data-testid="anfragen-liste">
        <h2>Alle Anfragen</h2>
        {alle.length === 0 && <p className="empty">Noch keine Anfrage.</p>}
        <ul className="list">
          {alle.map(a => {
            const u = a.uebernommen, b = u && bilanz(u, datum);
            return (
              <li key={a.id}>
                <span className={styles.absatz}><strong>{a.vorschlag?.titel ?? a.body}</strong>{a.vorschlag && <><br /><span className="muted">„{a.body}“</span></>}
                  {u && <><br />{u.serien.map(x => x.titel + ": " + tageText(x.tage) + ", " + x.uhrzeit + " Uhr").join("; ")}<br /><span className="muted">{tag(u.plan.start)} bis {tag(planEnde(u.plan))}, {b!.erledigt} von {b!.dran} Terminen abgehakt{a.bewertung && ", Rückmeldung: " + GEFUEHL[a.bewertung]}</span></>}
                  {u?.pausiert && <><br /><span className="muted">{a.status === "uebernommen" ? "Auf später gestellt, solange der Weg läuft: " : "War solange auf später: "}{u.pausiert.map(z => z.ziel).join(", ")}</span></>}
                  {karteVon(a) && <><br /><span className="muted" data-testid="gewaehlte-rolle">Rolle: {karteVon(a)!.rolle}. Wörter, die passen: {karteVon(a)!.benutzen.join(", ")}</span></>}
                  {(a.status === "uebernommen" || a.status === "freigegeben") && a.vorschlag && [...seitherZu(a.vorschlag, kdb)].map(([id, grund]) => <span key={id} className={styles.warnung} data-testid="seither-zu"><br />{a.vorschlag!.protokolle.find(p => p.id === id)!.titel}: {grund} {a.status === "uebernommen" ? "Bei " + vorname + " pausiert es." : vorname + " kann den Vorschlag nicht übernehmen. Gib einen neuen frei."}</span>)}
                  {fehltIn(a).length > 0 && <><br /><span className={styles.warnung} data-testid="fehlt-mittel">{vorname} hat nicht: {fehltIn(a).join(", ")}</span></>}
                  {u && u.nicht_gewaehlt.length > 0 && <><br /><span className="muted">Nicht gewählt: {u.nicht_gewaehlt.join(", ")}</span></>}
                  {a.vorschlag && a.vorschlag.weggelassen.length > 0 && <><br /><span className="muted">Von dir gestrichen: {a.vorschlag.weggelassen.join(", ")}</span></>}
                  {a.absage?.text && <><br /><span className="muted">{a.absage.von === "coach" ? "Du" : vorname}: {a.absage.text}</span></>}</span>
                <span>{(a.status === "neu" || a.status === "freigegeben") && a.id !== offen?.id && <Link href={pfad({ anfrage: a.id })}>Öffnen</Link>} <span className={"pill" + (a.status === "neu" ? " S" : "")}>{STAND[a.status]}</span></span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
