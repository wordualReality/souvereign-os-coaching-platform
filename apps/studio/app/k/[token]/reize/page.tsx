import { notFound } from "next/navigation";
import { ReizZeile } from "@/app/Reizbild";
import { bewerteReiz, entscheide, halteInne, koerperCheck, loescheReiz, teileReize, trageNach } from "@/app/reize-actions";
import { kdbLesen } from "@/lib/kdb/lesen";
import { BEDUERFNISSE, BEWERTUNG, ERFUELLT, grenzeVon, HILFE, KOERPER, NICHTS, REIZE, TROTZDEM, type Grenze, type Reiz } from "@/lib/reize";
import { zeitFuer } from "@/lib/store";
import { klientLies } from "@/lib/zugriff";
import { ErledigtKnopf } from "../ErledigtKnopf";
import styles from "../klient.module.css";

export const dynamic = "force-dynamic";

const Hilfe = ({ g }: { g: Grenze }) => <section className="card" role="status" data-testid="reiz-hilfe"><p>{HILFE[g].text}</p><p style={{ margin: 0 }}>{HILFE[g].name}: <a href={"tel:" + HILFE[g].tel}><strong>{HILFE[g].anzeige}</strong></a>, {HILFE[g].zusatz}.</p></section>;
const Wahl = ({ name, legende, liste, wert }: { name: string; legende: string; liste: readonly { v: string; l: string }[]; wert?: string | null }) => <fieldset className="scale"><legend>{legende}</legend><div className="chips">{liste.map(o => <label key={o.v} className={"chip " + styles.hoch}><input type="radio" name={name} value={o.v} defaultChecked={o.v === wert} />{o.l}</label>)}</div></fieldset>;
const zahlen = (n: number) => Array.from({ length: n }, (_, i) => ({ v: String(i + 1), l: String(i + 1) }));

/** Kurz innehalten: Bedürfnis, Körper, höchstens drei Alternativen und gleichwertig „trotzdem“, später die Bewertung (Doc 105, P20). */
export default async function Reize({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ id?: string; ok?: string; fehler?: string }> }) {
  const { token } = await params, sp = await searchParams, s = await klientLies(token), c = s.clients[0];
  if (!c) notFound();
  const T = <input type="hidden" name="token" value={token} />, r = sp.id ? s.reize.find(x => x.id === sp.id) : undefined, w = s.reiz_wahl[0], zone = zeitFuer(s, c.id).zone;
  const meine = [...s.reize].sort((a, b) => b.am.localeCompare(a.am)), ungeteilt = meine.filter(x => !x.geteilt).length, g = r && grenzeVon(r);
  const teilen = (was: string, an: boolean, l: string, id?: string) => <form action={teileReize}>{T}<input type="hidden" name="was" value={was} /><input type="hidden" name="an" value={an ? "1" : "0"} />{id && <input type="hidden" name="id" value={id} />}<button type="submit" className={"ghost " + styles.knopf}>{l}</button></form>;
  const bewerten = (x: Reiz) => (
    <form action={bewerteReiz} className="stack">{T}<input type="hidden" name="id" value={x.id} />
      <Wahl name="erfuellt" legende="Hat es dir gegeben, was du gesucht hast?" liste={ERFUELLT} wert={x.erfuellt} />
      <Wahl name="bewertung" legende="Im Rückblick eher?" liste={BEWERTUNG} wert={x.bewertung} />
      {x.staerke !== null && <Wahl name="nachher" legende="Wie stark ist der Drang jetzt?" liste={zahlen(10)} wert={x.nachher ? String(x.nachher) : null} />}
      <label>Notiz, freiwillig<textarea name="notiz" maxLength={500} defaultValue={x.notiz} /></label>
      <div><ErledigtKnopf stand={x.id + x.erfuellt} className={styles.knopf}>Speichern</ErledigtKnopf></div>
    </form>
  );
  const kdb = r?.koerper && r.angebote.length ? (await kdbLesen(false)).protokolle : [];
  const gewaehlt = r && kdb.find(p => p.id === r.gewaehlt && !p.gesperrt), rat = r && KOERPER.find(k => k.v === r.koerper)?.rat;
  return (
    <>
      <nav className={"top " + styles.top}><span className="brand">Arcava</span><a className={styles.navLink} href={"/k/" + token}>Zurück</a><span>Kurz innehalten</span><a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a></nav>
      <main className={"shell " + styles.fortschrittSeite}>
        {r ? <>
          {!r.koerper ? (
            <section className="card" data-testid="koerpercheck"><h1>Bist du gerade …</h1>
              <form action={koerperCheck} className={styles.reizKacheln}>{T}<input type="hidden" name="id" value={r.id} />{KOERPER.map(k => <button key={k.v} type="submit" name="koerper" value={k.v}>{k.l}</button>)}<button type="submit" name="koerper" value={NICHTS}>Nichts davon</button></form>
            </section>
          ) : !r.gewaehlt ? (
            <section className="card" data-testid="alternativen"><h1>{g === "sucht" ? "Gespeichert" : "Was möchtest du jetzt tun?"}</h1>
              {rat && <p className={styles.schrittTitel}>{rat}</p>}
              {g !== "sucht" && <form action={entscheide} className={styles.gleich}>{T}<input type="hidden" name="id" value={r.id} />
                {r.angebote.map(a => { const p = kdb.find(x => x.id === a.id); return <button key={a.id} type="submit" name="wahl" value={a.id} data-angebot={a.id}>{a.titel}<small>{p ? p.dauer_min + " Minuten" + (p.gegenanzeige ? ". Nicht geeignet: " + p.gegenanzeige : "") : ""}</small></button>; })}
                <button type="submit" name="wahl" value={TROTZDEM}>Ich mache es trotzdem<small>Auch gut. Jetzt weißt du, was du suchst.</small></button>
              </form>}
              {g !== "sucht" && !r.angebote.length && <p className="muted" data-testid="nichts-passendes">Etwas Passendes haben wir dafür gerade nicht. Das merken wir uns.</p>}
              {g === "sucht" && <p><a className={"btn " + styles.knopf} href={"/k/" + token}>Zur Startseite</a></p>}
            </section>
          ) : (
            <section className="card" data-testid="entschieden"><h1>{gewaehlt ? gewaehlt.titel : "Alles klar"}</h1>
              {gewaehlt ? <>{gewaehlt.gegenanzeige && <p className="muted">Nicht geeignet: {gewaehlt.gegenanzeige}</p>}<ol className="acute-steps">{gewaehlt.schritte.map((x, i) => <li key={i}>{x}</li>)}</ol>{gewaehlt.hinweis && <p className="muted">{gewaehlt.hinweis}</p>}</> : <p>Mach es in Ruhe.</p>}
              <p><a className={"btn " + styles.knopf} href={"/k/" + token}>Fertig</a></p>
              <p className="muted">Heute Abend fragt die App höchstens einmal, ob es dir etwas gegeben hat. Du kannst es auch gleich hier sagen.</p>
              <details className={styles.aufklapp} open={Boolean(r.erfuellt)}><summary>Jetzt bewerten</summary>{bewerten(r)}</details>
            </section>
          )}
          {g && <div style={{ marginTop: "1.25rem" }}><Hilfe g={g} /></div>}
          <p className="muted" style={{ marginTop: "1rem" }}>{r.geteilt ? "Diesen Eintrag sieht dein Coach." + (r.notiz_geteilt ? "" : " Deine Notiz nicht.") : "Nur für dich. Dein Coach sieht das nicht."}</p>
        </> : <>
          {sp.ok && <p role="status" className="pill">Gespeichert</p>}
          <section className="card" data-testid="innehalten"><h1>Was suchst du gerade?</h1>
            <form action={halteInne} className="stack">{T}
              <div className={styles.reizKacheln}>{BEDUERFNISSE.map(b => <button key={b.v} type="submit" name="beduerfnis" value={b.v}>{b.l}<small>{b.h}</small></button>)}</div>
              <details className={styles.aufklapp}><summary>Mehr angeben, vorher</summary><div className="stack">
                <Wahl name="name" legende="Wonach greifst du?" liste={REIZE.map(x => ({ v: x, l: x }))} />
                <label>Etwas anderes<input name="eigener" maxLength={60} autoComplete="off" /></label>
                <Wahl name="energie" legende="Wie viel Energie hast du? 1 heißt leer" liste={zahlen(5)} />
                <Wahl name="staerke" legende="Wie stark ist der Drang?" liste={zahlen(10)} />
                <p className="muted">Tipp danach oben auf das, was du suchst.</p></div></details>
            </form>
          </section>
          <section className="card" id="nachtrag">
            <details className={styles.aufklapp} open={Boolean(sp.fehler)}><summary>Im Rückblick eintragen</summary>
              {sp.fehler && <p className="warn" role="alert">Sag kurz, was es war. Bei einem Reiz auch, was du gesucht hast.</p>}
              <h3>Etwas, das du getan hast</h3>
              <form action={trageNach} className="stack" data-testid="nachtrag-reiz">{T}<input type="hidden" name="art" value="reiz" />
                <label>Was war es?<input name="name" required maxLength={120} placeholder="z. B. Handy" autoComplete="off" /></label>
                <Wahl name="beduerfnis" legende="Was hast du gesucht?" liste={BEDUERFNISSE} /><Wahl name="erfuellt" legende="Hast du es bekommen?" liste={ERFUELLT} /><Wahl name="bewertung" legende="Im Rückblick eher?" liste={BEWERTUNG} />
                <label>Notiz, freiwillig<textarea name="notiz" maxLength={500} /></label><div><ErledigtKnopf stand="n" className={styles.knopf}>Speichern</ErledigtKnopf></div></form>
              <h3 style={{ marginTop: "1.5rem" }}>Ein Gedankengang</h3>
              <form action={trageNach} className="stack" data-testid="nachtrag-gedanke">{T}<input type="hidden" name="art" value="gedanke" />
                <label>Worum ging es?<input name="name" required maxLength={120} autoComplete="off" /></label>
                <Wahl name="bewertung" legende="Was war es?" liste={[{ v: "kreiert", l: "Hat etwas aufgebaut" }, { v: "konsumiert", l: "Hat sich im Kreis gedreht" }]} />
                <label>Notiz, freiwillig<textarea name="notiz" maxLength={500} /></label><div><ErledigtKnopf stand="g" className={styles.knopf}>Speichern</ErledigtKnopf></div></form>
            </details>
          </section>
          <section className="card" data-testid="reiz-freigabe" data-teilen={w?.teilen ? "ja" : "nein"}><h2>Was dein Coach sieht</h2>
            <p>{w?.teilen ? "Neue Einträge sieht dein Coach. Notizen " + (w.notizen ? "auch." : "bleiben bei dir.") : "Neue Einträge bleiben bei dir."}</p>
            <div className={styles.kurzFuss} style={{ border: 0, margin: 0, padding: 0 }}>{teilen("neue", !w?.teilen, w?.teilen ? "Nichts mehr teilen" : "Neue Einträge teilen")}{w?.teilen && teilen("notizen", !w.notizen, w.notizen ? "Notizen nicht mehr teilen" : "Notizen auch teilen")}{w?.teilen && ungeteilt > 0 && teilen("bisherige", true, "Bisherige auch teilen (" + ungeteilt + ")")}</div>
            {w?.teilen && <p className="muted">Hörst du auf zu teilen, verschwindet auch das Bisherige bei ihm.</p>}
          </section>
          {meine.length > 0 && <section className="card" data-testid="meine-reize"><h2>Deine Einträge</h2><p><a href={"/k/" + token + "/reize/muster"}>Dein Muster ansehen</a></p>
            <ul className={styles.liste}>{meine.slice(0, 20).map(x => <li key={x.id} data-testid="reiz" data-geteilt={x.geteilt ? "ja" : "nein"}><ReizZeile r={x} zone={zone} /><span className="pill">{x.geteilt ? "mit Coach geteilt" + (x.notiz && !x.notiz_geteilt ? ", ohne Notiz" : "") : "nur für dich"}</span>
              <div className={styles.eintragAktionen}>{x.art === "reiz" && !x.erfuellt && <a className={"btn " + styles.knopf} href={"/k/" + token + "/reize?id=" + x.id}>Weiter</a>}{teilen("eintrag", !x.geteilt, x.geteilt ? "Nicht mehr teilen" : "Teilen", x.id)}{x.geteilt && x.notiz && teilen("notiz", !x.notiz_geteilt, x.notiz_geteilt ? "Notiz nicht mehr teilen" : "Notiz teilen", x.id)}
                <form action={loescheReiz}>{T}<input type="hidden" name="id" value={x.id} /><button type="submit" className={"ghost " + styles.knopf}>Löschen</button></form></div></li>)}</ul></section>}
        </>}
      </main>
    </>
  );
}
