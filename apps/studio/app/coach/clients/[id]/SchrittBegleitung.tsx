import { sendCoachMessage } from "../../../actions";
import { geteilteReflexionen, nachrichtenZuSchritt, zuSchritt } from "@/lib/reflexion";
import { newId, type Program, type Store } from "@/lib/store";

/** Je Schritt: geteilte Reflexionen, Nachrichten dazu und eine Antwort mit Schrittbezug (ARC-C62). */
export function SchrittBegleitung({ s, clientId, vorname, program }: { s: Store; clientId: string; vorname: string; program: Program }) {
  const geteilt = geteilteReflexionen(s.step_reflections, clientId);
  const je = program.steps.map(st => ({ st, refl: zuSchritt(geteilt, program.id, st.id), msgs: nachrichtenZuSchritt(s.messages, clientId, program.id, st.id) }));
  if (!je.length) return null;
  const n = je.reduce((x, y) => x + y.refl.length + y.msgs.length, 0);
  return (
    <details style={{ margin: ".8rem 0" }} data-testid="schritt-begleitung">
      <summary>Reflexionen und Nachrichten je Schritt ({n})</summary>
      {je.map(({ st, refl, msgs }) => (
        <details key={st.id} className="card" style={{ marginTop: ".6rem" }} open={refl.length + msgs.length > 0} data-testid="begleitung-schritt">
          <summary><strong>{st.title}</strong> {refl.length + msgs.length > 0 && <span className="pill">{refl.length + msgs.length}</span>}</summary>
          {refl.map(r => <p key={r.id} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }} data-testid="geteilte-reflexion"><span className="pill">Reflexion</span> {r.body}</p>)}
          {msgs.length > 0 && <div className="chat" style={{ marginTop: ".6rem" }}>{msgs.map(m => <div key={m.id} className={"bubble " + (m.author === "coach" ? "me" : "them")}>{m.body}<small>{m.author === "coach" ? "Du" : vorname}</small></div>)}</div>}
          <form key={msgs.length} action={sendCoachMessage} className="stack" style={{ marginTop: ".6rem" }}>
            <input type="hidden" name="eingabe_id" value={newId()} />
            <input type="hidden" name="client_id" value={clientId} />
            <input type="hidden" name="program_id" value={program.id} />
            <input type="hidden" name="step_id" value={st.id} />
            <label>Nachricht zu diesem Schritt<textarea name="body" required /></label>
            <button type="submit" className="ghost">Senden</button>
          </form>
        </details>
      ))}
    </details>
  );
}
