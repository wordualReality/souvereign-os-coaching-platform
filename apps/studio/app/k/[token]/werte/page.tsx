import { notFound } from "next/navigation";
import { aendereWert, legeMessgroesseAn, loescheMessgroesse, setzeMessTeilen, trageWertEin } from "@/app/werte-actions";
import { MesswertBild } from "@/app/Messwerte";
import { bestaetigteZiele } from "@/lib/gespraech";
import { ATEM_HINWEIS, istAtemHalten, RICHTUNGEN, werteVon, zeigeTag } from "@/lib/messwerte";
import { bezugText } from "@/lib/bezug";
import { tagVon } from "@/lib/rhythmus";
import { assignedPrograms, newId, zeitFuer } from "@/lib/store";
import { klientLies } from "@/lib/zugriff";
import styles from "../klient.module.css";

export const dynamic = "force-dynamic";

/** Eigene Messwerte eintragen, korrigieren und einzeln freigeben (Doc 103, P14). */
export default async function Werte({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, s = await klientLies(token), c = s.clients[0];
  if (!c) notFound();
  const zeit = zeitFuer(s, c.id), heute = tagVon(zeit.jetzt, zeit.zone), ziele = bestaetigteZiele(s.assessments[0]), ap = assignedPrograms(s, c.id);
  const T = <input type="hidden" name="token" value={token} />;
  return (
    <>
      <nav className={"top " + styles.top}><span className="brand">Arcava</span><a className={styles.navLink} href={"/k/" + token}>Zurück</a><span>Messwerte</span><a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a></nav>
      <main className={"shell " + styles.fortschrittSeite}>
        <h1>Deine Messwerte</h1>
        <p className="muted">Freiwillig, und nur mit dir selbst verglichen. Dein Coach sieht eine Messgröße erst, wenn du sie teilst.</p>
        {s.messgroessen.map(g => {
          const werte = werteVon(s.messwerte, g), G = <input type="hidden" name="groesse_id" value={g.id} />;
          return (
            <section key={g.id} className="card" data-testid="messgroesse" data-geteilt={g.geteilt ? "ja" : "nein"} style={{ marginBottom: "1.25rem" }}>
              <MesswertBild g={g} alle={s.messwerte} bezug={bezugText(s, g.bezug)} />
              {istAtemHalten(g.name) && <p className="muted" data-testid="atem-hinweis">{ATEM_HINWEIS}</p>}
              <form action={trageWertEin} className={"row " + styles.wertForm} style={{ marginTop: "1rem" }} key={"neu" + s.messwerte.length}>
                {T}{G}<input type="hidden" name="eingabe_id" value={newId()} />
                <label>{"Wert" + (g.einheit ? " in " + g.einheit : "")}<input name="wert" required inputMode="decimal" pattern="-?[0-9]{1,7}([.,][0-9]{1,3})?" title="Eine Zahl, zum Beispiel 72,5" autoComplete="off" /></label>
                <label>Tag<input name="am" type="date" required defaultValue={heute} max={heute} /></label>
                <button type="submit" className={styles.knopf}>Eintragen</button>
              </form>
              <p style={{ margin: "1rem 0 0" }}><span className="pill">{g.geteilt ? "mit Coach geteilt" : "nur für dich"}</span></p>
              <form action={setzeMessTeilen} style={{ marginTop: ".5rem" }}>{T}{G}<input type="hidden" name="an" value={g.geteilt ? "0" : "1"} /><button type="submit" className={"ghost " + styles.knopf} aria-label={g.name + (g.geteilt ? " nicht mehr teilen" : " mit Coach teilen")}>{g.geteilt ? "Nicht mehr teilen" : "Mit Coach teilen"}</button></form>
              <details className={styles.notizen} data-testid="werte-aendern"><summary>Werte ändern oder löschen</summary>
                <ul className={styles.liste}>
                  {[...werte].reverse().map(w => (
                    <li key={w.id + w.wert}><strong>{zeigeTag(w.am)}</strong>
                      <form action={aendereWert} className="row">{T}<input type="hidden" name="wert_id" value={w.id} />
                        <input name="wert" aria-label={"Wert vom " + zeigeTag(w.am)} required inputMode="decimal" pattern="-?[0-9]{1,7}([.,][0-9]{1,3})?" defaultValue={String(w.wert).replace(".", ",")} />
                        <button type="submit" className={"ghost " + styles.knopf}>Speichern</button><button type="submit" name="weg" value="1" formNoValidate className={"ghost " + styles.knopf}>Löschen</button></form></li>
                  ))}
                </ul>
                <form action={loescheMessgroesse} style={{ marginTop: "1rem" }}>{T}{G}<button type="submit" className={"ghost " + styles.knopf}>„{g.name}“ mit allen Werten löschen</button></form>
              </details>
            </section>
          );
        })}
        <section className="card" data-testid="neue-messgroesse">
          <h2>Etwas Neues festhalten</h2>
          <form action={legeMessgroesseAn} className="stack" key={s.messgroessen.length}>
            {T}<input type="hidden" name="eingabe_id" value={newId()} />
            <label>Was misst du?<input name="name" required maxLength={80} placeholder="z. B. Klimmzüge am Stück" /></label>
            <label>Einheit<input name="einheit" maxLength={20} placeholder="z. B. Stück, kg, Minuten" /></label>
            <label>Was ist für dich gut?<select name="richtung" defaultValue="keine">{RICHTUNGEN.map(r => <option key={r.v} value={r.v}>{r.l}</option>)}</select></label>
            {ziele.length + ap.length > 0 && <label>Gehört zu<select name="bezug" defaultValue=""><option value="">Nichts Bestimmtem</option>
              {ziele.length > 0 && <optgroup label="Ziele">{ziele.map(z => <option key={z.id} value={"ziel:" + z.id}>{z.ziel}</option>)}</optgroup>}
              {ap.length > 0 && <optgroup label="Journeys">{ap.map(x => <option key={x.program.id} value={"journey:" + x.program.id}>{x.program.title}</option>)}</optgroup>}</select></label>}
            <label className="choice"><input type="checkbox" name="geteilt" value="1" /> Mein Coach darf die Werte sehen</label>
            <button type="submit" className={styles.knopf}>Anlegen</button>
          </form>
        </section>
      </main>
    </>
  );
}
