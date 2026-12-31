import { addReflection, sendClientMessage } from "../../actions";
import { eigeneReflexionen, nachrichtenZuSchritt, zuSchritt } from "@/lib/reflexion";
import { newId, type Step, type Store } from "@/lib/store";
import styles from "./klient.module.css";

/** Unter jedem Schritt: Reflexion für sich (privat, außer der Klient teilt sie) und Frage an den Coach. */
export function SchrittNotizen({ s, clientId, token, programId, st }: { s: Store; clientId: string; token: string; programId: string; st: Step }) {
  const refl = zuSchritt(eigeneReflexionen(s.step_reflections, clientId), programId, st.id);
  const msgs = nachrichtenZuSchritt(s.messages, clientId, programId, st.id);
  const schritt = (
    <>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="program_id" value={programId} />
      <input type="hidden" name="step_id" value={st.id} />
    </>
  );
  const anzahl = [refl.length && (refl.length === 1 ? "1 Reflexion" : refl.length + " Reflexionen"), msgs.length && (msgs.length === 1 ? "1 Nachricht" : msgs.length + " Nachrichten")].filter(Boolean).join(", ");
  return (
    <details className={styles.notizen} data-testid="schritt-notizen">
      <summary>Reflexion und Frage{anzahl && " (" + anzahl + ")"}</summary>
      <h3>Reflexion</h3>
      <form key={"r" + refl.length} action={addReflection} className="stack" data-testid="reflexion-form">
        {schritt}
        <input type="hidden" name="eingabe_id" value={newId()} />
        <label>Was nimmst du aus diesem Schritt mit?<textarea name="body" required /></label>
        <label className="choice small"><input type="checkbox" name="visibility" value="coach" />Mit meinem Coach teilen</label>
        <p className="muted">Ohne Haken bleibt die Reflexion privat. Dein Coach sieht sie dann nicht in seiner Ansicht.</p>
        <button type="submit" className={styles.knopf}>Reflexion speichern</button>
      </form>
      {refl[0] && (
        <p className={styles.eintrag} data-testid="letzte-reflexion"><span className="pill">{refl[0].visibility === "coach" ? "geteilt" : "privat"}</span> {refl[0].body}</p>
      )}
      {refl.length > 0 && <a href={"/k/" + token + "/reflexionen"}>Alle Reflexionen ansehen und ändern</a>}
      <h3>Frage an deinen Coach</h3>
      {msgs.length > 0 && (
        <div className="chat" data-testid="schritt-chat">
          {msgs.map(m => <div key={m.id} className={"bubble " + (m.author === "client" ? "me" : "them")}>{m.body}<small>{m.author === "client" ? "Du" : "Coach"}</small></div>)}
        </div>
      )}
      <form key={"m" + msgs.length} action={sendClientMessage} className="stack" data-testid="schritt-nachricht">
        {schritt}
        <input type="hidden" name="eingabe_id" value={newId()} />
        <label>Deine Nachricht<textarea name="body" required placeholder="Was ist bei diesem Schritt unklar?" /></label>
        <button type="submit" className={"ghost " + styles.knopf}>An Coach senden</button>
      </form>
    </details>
  );
}
