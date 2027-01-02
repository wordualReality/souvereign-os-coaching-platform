import { notFound } from "next/navigation";
import { loescheAntwort, speichereFensterWahl, wiederFragen } from "@/app/fenster-actions";
import { antwortText, istCoachfrage, standardWahl, WAHL } from "@/lib/fenster";
import { TOENE } from "@/lib/meldung";
import { meldungWahlFuer } from "@/lib/meldunglage";
import { bestaetigteZiele } from "@/lib/gespraech";
import { klientLies } from "@/lib/zugriff";
import styles from "../klient.module.css";

export const dynamic = "force-dynamic";

const VORSCHLAEGE = ["Brauche ich gerade eine Pause", "Habe ich genug getrunken", "Möchte ich kurz an die Luft", "Will ich jemandem schreiben"];

/** Wann die App kurz fragen darf, eine eigene Erinnerung und die letzten Antworten (Doc 109, P32). */
export default async function Fragen({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ ok?: string }> }) {
  const { token } = await params, { ok } = await searchParams, s = await klientLies(token), c = s.clients[0];
  if (!c) notFound();
  const w = s.fenster_wahl[0] ?? standardWahl(c.id), m = meldungWahlFuer(s, c.id), T = <input type="hidden" name="token" value={token} />;
  const ziele = bestaetigteZiele(s.assessments[0]), name = (f: string) => s.fenster_fragen.find(x => "coach:" + x.id === f)?.text ?? ziele.find(z => "ziel:" + z.id === f)?.ziel;
  const antworten = s.fenster_antworten.filter(a => a.wert).sort((a, b) => b.am.localeCompare(a.am)).slice(0, 30);
  return (
    <>
      <nav className={"top " + styles.top}><span className="brand">Arcava</span><a className={styles.navLink} href={"/k/" + token}>Zurück</a><span>Kurze Fragen</span><a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a></nav>
      <main className={"shell " + styles.fortschrittSeite}>
        <section className="card">
          <h1>Kurze Fragen</h1>
          <p className="muted">Höchstens drei auf einmal. Lässt du etwas aus, passiert nichts.</p>
          {ok && <p role="status" className="pill">{ok === "zeit" ? "Gespeichert. Für die Erinnerung fehlt noch die Uhrzeit." : ok === "nacht" ? "Gespeichert, aber ohne die Uhrzeit. Zwischen 22 und 7 Uhr meldet sich die App nicht." : "Gespeichert"}</p>}
          <form action={speichereFensterWahl} className="stack" key={w.fenster + JSON.stringify([w.erinnerung, m])}>
            {T}
            <fieldset className="area"><legend>Wann darf die App fragen?</legend>{WAHL.map(x => <label key={x.v} className="choice"><input type="radio" name="fenster" value={x.v} defaultChecked={w.fenster === x.v} />{x.l}</label>)}</fieldset>
            <fieldset className="area"><legend>Eine eigene Frage zu einem festen Moment</legend>
              <p className="muted" style={{ margin: 0 }}>Zum Beispiel in der Arbeitspause. Sie erscheint hier in der App, zwei Stunden lang. Lass das Feld leer, wenn du keine willst.</p>
              <label>Was willst du dich fragen?<input name="was_brauchst" maxLength={120} defaultValue={w.erinnerung?.was} list="vorschlaege" autoComplete="off" /></label>
              <datalist id="vorschlaege">{VORSCHLAEGE.map(v => <option key={v} value={v} />)}</datalist>
              <label>Um<input name="um" type="time" min="07:00" max="21:59" defaultValue={w.erinnerung?.um} /></label>
            </fieldset>
            <fieldset className="area" id="meldung"><legend>Eine Meldung am Tag</legend>
              <p className="muted" style={{ margin: 0 }}>Alles Neue kommt zusammen in einer Meldung, höchstens einmal am Tag. Hast du die Fragen schon beantwortet, entfällt sie. Sie steht auf deiner Startseite.</p>
              <label className="choice"><input type="checkbox" name="meldung" value="an" defaultChecked={m.an} />Meldung zeigen</label>
              <label>Ab<input name="meldung_um" type="time" min="07:00" max="21:59" required defaultValue={m.um} /></label>
              {TOENE.map(x => <label key={x.v} className="choice"><input type="radio" name="ton" value={x.v} defaultChecked={m.ton === x.v} />{x.l}</label>)}
            </fieldset>
            <button type="submit" className={styles.knopf}>Speichern</button>
          </form>
        </section>
        {w.stumm.length > 0 && <section className="card"><h2>Fragt die App nicht mehr</h2><ul className={styles.liste}>{w.stumm.map(f => <li key={f}><span className={styles.eintrag}>{name(f) ?? "Eine frühere Frage"}</span><form action={wiederFragen}>{T}<input type="hidden" name="frage" value={f} /><button type="submit" className={"ghost " + styles.knopf}>Wieder fragen</button></form></li>)}</ul></section>}
        {antworten.length > 0 && (
          <section className="card" data-testid="antworten"><h2>Deine letzten Antworten</h2>
            <ul className={styles.liste}>{antworten.map(a => <li key={a.id}><span className="muted">{a.tag.split("-").reverse().join(".")}, {a.fenster}: {a.text}</span><strong className={styles.eintrag}>{antwortText(a)}</strong><span className="muted">{istCoachfrage(a.frage) ? "Sieht dein Coach" : "Nur für dich"}</span><form action={loescheAntwort}>{T}<input type="hidden" name="id" value={a.id} /><button type="submit" className={"ghost " + styles.knopf} aria-label={"Antwort auf „" + a.text + "“ löschen"}>Löschen</button></form></li>)}</ul>
          </section>
        )}
      </main>
    </>
  );
}
