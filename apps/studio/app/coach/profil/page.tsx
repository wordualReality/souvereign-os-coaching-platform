import { saveCoachProfil } from "../../actions";
import * as P from "@/lib/profile";
import { coachLies } from "@/lib/zugriff";
import { AREAS } from "@/lib/katalog";

export const dynamic = "force-dynamic";

// P1 Coach-Profil, Doc 75A v1.2. Die Fachrichtung legt fest, was der Coach aus der KDB vergeben kann.
export default async function CoachProfil({ searchParams }: { searchParams: Promise<{ fehler?: string; gespeichert?: string }> }) {
  const sp = await searchParams;
  const s = await coachLies();
  const p = s.coach_profile;
  const fr = p?.fachrichtungen ?? [];
  const fragen = P.fachFragenFuer(fr);
  return (
    <>
      <h1>Dein Coach-Profil</h1>
      <p className="muted">Deine Fachrichtung bestimmt, welche Protokollfamilien aus der Wissensdatenbank du vergeben kannst und welche Vertiefungsfragen deine Klienten bekommen. Die neun Lebensbereiche bleiben für alle gleich.</p>
      {sp.fehler === "fach" && <p className="warn" role="alert">Wähl mindestens eine Fachrichtung.</p>}
      {sp.gespeichert && <p data-testid="profil-gespeichert"><span className="pill">Gespeichert</span>{!s.clients.length && <> <a href="/coach#n" data-testid="profil-naechstes">Weiter: ersten Klienten anlegen</a></>}</p>}
      <div className="grid">
        <form action={saveCoachProfil} className="card stack" data-testid="coach-profil">
          <div className="row">
            <label>Dein Name<input name="name" defaultValue={p?.name} required /></label>
            <label>Praxis oder Marke<input name="praxis" defaultValue={p?.praxis} /></label>
          </div>
          <fieldset className="scale"><legend>Fachrichtung (mehrere möglich)</legend>
            <div className="kacheln klein">
              {P.FACHRICHTUNGEN.map(f => (
                <label key={f.v} className="kachel"><input type="checkbox" name="fachrichtung" value={f.v} defaultChecked={fr.includes(f.v)} /><span className="k-icon">{f.icon}</span><strong>{f.l}</strong></label>
              ))}
            </div>
          </fieldset>
          <fieldset className="scale"><legend>Mit wem arbeitest du?</legend>
            <div className="chips">
              {P.zielgruppenFuer(p?.zielgruppen).map(z => <label key={z} className="chip"><input type="checkbox" name="zielgruppe" value={z} defaultChecked={p?.zielgruppen.includes(z)} />{z}</label>)}
            </div>
          </fieldset>
          <label>Zielgruppe in eigenen Worten<input name="zielgruppe_text" defaultValue={p?.zielgruppe_text} /></label>
          <label>Eigene Methoden und Inhalte<textarea name="methoden" defaultValue={p?.methoden} placeholder="z. B. eigenes 8-Wochen-Programm, Kälte-Workshops" /></label>
          <button type="submit">Profil speichern</button>
          {!p && <a href="/coach?spaeter=1" data-testid="profil-spaeter">Später ausfüllen</a>}
        </form>
        <section className="card" data-testid="freigeschaltet">
          <h2>Damit freigeschaltet</h2>
          {!fr.length ? <p className="empty">Noch keine Fachrichtung gewählt.</p> : (
            <>
              <h3>Protokollfamilien aus der KDB</h3>
              <div className="chips">{P.familienFuer(fr).map(f => <span key={f} className="pill">{f}</span>)}</div>
              <h3 style={{ marginTop: "1rem" }}>Schwerpunkt-Bereiche</h3>
              <p>{AREAS.filter(a => P.fachDefs(fr).some(f => f.areas.includes(a.key))).map(a => a.label).join(", ") || "alle"}</p>
              <h3 style={{ marginTop: "1rem" }}>Vertiefungsfragen an Klienten ({fragen.length})</h3>
              <ul className="list">{fragen.map(q => <li key={q.id}><span>{q.frage}</span><span className="pill">{q.fach}</span></li>)}</ul>
              <p className="muted" style={{ marginTop: "1rem" }}>{P.darfHeilkunde(fr)
                ? "Heilkunde: Fragen mit Heilkundebezug sind freigeschaltet (Fachrichtung mit Zulassung). Keine Diagnose in der App."
                : "Heilkunde: Fragen mit Heilkundebezug bleiben gesperrt. Beschwerden siehst du nur als Hinweis, ärztlich abklären zu lassen."}</p>
            </>
          )}
          <p className="muted">Zuordnungstabelle {P.PROFIL_VERSION}. Inhalte der Familien kommen aus der KDB, sobald sie dort veröffentlicht sind.</p>
        </section>
      </div>
    </>
  );
}
