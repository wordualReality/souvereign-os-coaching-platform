import { hakeVorbereitung, passeAn } from "@/app/vorbereitung-actions";
import { abschluesseFuer } from "@/lib/fortschritt";
import { zeitFuer, type Step, type Store } from "@/lib/store";
import { anpassungFuer, fuerSchritt, istVorbereitet, MAX_ZEILEN, satz, wannText } from "@/lib/vorbereitung";
import { ErledigtKnopf } from "./ErledigtKnopf";
import styles from "./klient.module.css";

export const wennDannFuer = (s: Store, clientId: string, programId: string, st: Step) => fuerSchritt(st, anpassungFuer(s.schritt_anpassungen, clientId, programId, st.id)).wennDann;

/** Am Schritt: vorbereiten, der eigene Satz und beides ändern (Doc 108, P29 Punkt 1). */
export function Vorbereiten({ s, clientId, token, programId, st }: { s: Store; clientId: string; token: string; programId: string; st: Step }) {
  const eigen = anpassungFuer(s.schritt_anpassungen, clientId, programId, st.id), { vorbereitung: v, wennDann } = fuerSchritt(st, eigen), vomCoach = Boolean(st.vorbereitung || st.wenn_dann);
  const da = v && istVorbereitet(v, s.vorbereitet.filter(x => x.program_id === programId && x.step_id === st.id), abschluesseFuer(s.step_completions, clientId, programId, st.id), zeitFuer(s, clientId));
  const felder = <><input type="hidden" name="token" value={token} /><input type="hidden" name="program_id" value={programId} /><input type="hidden" name="step_id" value={st.id} /></>;
  return (
    <>
      {v && (
        <div className={styles.vorbereiten} data-testid="vorbereiten">
          <div><strong>Vorbereiten, {wannText(v)}{v.dauer_min ? ", " + v.dauer_min + " Min" : ""}</strong>{v.schritte.length > 1 ? <ul>{v.schritte.map((z, i) => <li key={i}>{z}</li>)}</ul> : <p>{v.schritte[0]}</p>}</div>
          <form action={hakeVorbereitung}>{felder}<input type="hidden" name="an" value={da ? "0" : "1"} /><ErledigtKnopf stand={String(da)} className={(da ? "done " : "ghost ") + styles.knopf}>{da ? "Vorbereitet ✓" : "Vorbereitet"}</ErledigtKnopf></form>
        </div>
      )}
      {wennDann && <p className={styles.eintrag} data-testid="wenn-dann"><strong>Dein Satz:</strong> {satz(wennDann)}</p>}
      <details className={styles.notizen} data-testid="anpassen">
        <summary>{v || wennDann ? "Vorbereitung und Satz ändern" : "Kommt oft etwas dazwischen?"}</summary>
        <form key={eigen?.am ?? "coach"} action={passeAn} className="stack">
          {felder}
          <p className="muted">{eigen ? "Das ist deine Fassung." : vomCoach ? "Das hat dein Coach vorgeschlagen." : "Leg fest, was du vorher bereitlegst und was du tust, wenn es eng wird."} Deine Änderungen siehst nur du.</p>
          <label>Was legst du vorher bereit? Eine Zeile je Punkt, höchstens {MAX_ZEILEN}<textarea name="vorbereitung" maxLength={500} defaultValue={v?.schritte.join("\n") ?? ""} placeholder="z. B. Tasche packen" /></label>
          <label>Wenn …<input name="wenn" maxLength={160} defaultValue={wennDann?.wenn ?? ""} placeholder="es abends spät wird" /></label>
          <label>… dann …<input name="dann" maxLength={160} defaultValue={wennDann?.dann ?? ""} placeholder="mache ich die kurze Fassung" /></label>
          <div className={styles.eintragAktionen}>
            <button type="submit" name="was" value="speichern" className={styles.knopf}>Speichern</button>
            {eigen && <button type="submit" name="was" value="zurueck" className={"ghost " + styles.knopf}>{vomCoach ? "Zurück zum Vorschlag vom Coach" : "Alles entfernen"}</button>}
          </div>
        </form>
      </details>
    </>
  );
}
