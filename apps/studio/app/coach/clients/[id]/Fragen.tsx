import { beendeFrage, schlageFrageVor } from "../../../fenster-actions";
import { antwortText, MAX_COACHFRAGEN } from "@/lib/fenster";
import type { Store } from "@/lib/store";

/** Reiter Nachrichten: Fragen für die kurzen Fenster vorschlagen und Antworten lesen (Doc 109, P32). */
export function Fragen({ s, clientId, vorname }: { s: Store; clientId: string; vorname: string }) {
  const fragen = s.fenster_fragen.filter(f => f.client_id === clientId), offen = fragen.filter(f => !f.beendet_am);
  const zu = (id: string) => s.fenster_antworten.filter(a => a.client_id === clientId && a.frage === "coach:" + id).sort((a, b) => b.am.localeCompare(a.am));
  const zeigen = fragen.filter(f => !f.beendet_am || zu(f.id).length);
  return (
    <section className="card" aria-labelledby="fragen" data-testid="coachfragen">
      <h2 id="fragen">Kurze Fragen</h2>
      <p className="muted">{vorname} bekommt morgens und abends höchstens drei Fragen. Deine kommen dran, wenn neben dem Tag und dem Befinden noch Platz ist.</p>
      <ul className="list">
        {zeigen.map(f => <li key={f.id}><span style={{ overflowWrap: "anywhere" }}><strong>{f.text}</strong> <span className="muted">{f.fenster}{f.beendet_am && ", beendet"}</span>
          {zu(f.id).slice(0, 5).map(a => <span key={a.id} style={{ display: "block" }}><span className="muted">{a.tag.split("-").reverse().join(".")}</span> {antwortText(a)}</span>)}
          {!zu(f.id).length && <span className="muted" style={{ display: "block" }}>keine Daten</span>}</span>
          {!f.beendet_am && <form action={beendeFrage}><input type="hidden" name="client_id" value={clientId} /><input type="hidden" name="id" value={f.id} /><button type="submit" className="ghost" style={{ minHeight: 44 }}>Nicht mehr fragen</button></form>}</li>)}
      </ul>
      {offen.length >= MAX_COACHFRAGEN ? <p className="muted">Mehr als {MAX_COACHFRAGEN} Fragen gleichzeitig gehen nicht.</p> : (
        <form action={schlageFrageVor} className="stack" key={fragen.length}>
          <input type="hidden" name="client_id" value={clientId} />
          <label>Frage vorschlagen<input name="text" required maxLength={160} placeholder="z. B. Hattest du heute eine Pause ohne Handy?" /></label>
          <div className="row"><label>Wann<select name="fenster"><option value="abends">abends</option><option value="morgens">morgens</option></select></label><label>Antwort<select name="art"><option value="janein">Ja, teils oder nein</option><option value="satz">Ein Satz</option></select></label></div>
          <div><button type="submit" style={{ minHeight: 44 }}>Vorschlagen</button></div>
        </form>
      )}
    </section>
  );
}
