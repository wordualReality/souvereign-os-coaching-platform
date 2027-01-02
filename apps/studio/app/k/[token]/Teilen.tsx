import { setStepSharing } from "../../actions";
import styles from "./klient.module.css";

/** Ein Knopf je Schritt: Fortschritt nicht mehr teilen oder wieder teilen (ARC-NEU-02). */
export function TeilenKnopf({ token, programId, stepId, geteilt }: { token: string; programId: string; stepId: string; geteilt: boolean }) {
  return (
    <form action={setStepSharing} data-testid="teilen-form">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="program_id" value={programId} />
      <input type="hidden" name="step_id" value={stepId} />
      <input type="hidden" name="teilen" value={geteilt ? "0" : "1"} />
      <button type="submit" className={"ghost " + styles.knopf}>{geteilt ? "Nicht mehr teilen" : "Wieder mit Coach teilen"}</button>
    </form>
  );
}

/** Unter jedem Schritt: Was sieht der Coach davon? */
export function SchrittTeilen({ token, programId, stepId, geteilt }: { token: string; programId: string; stepId: string; geteilt: boolean }) {
  return (
    <details className={styles.notizen} data-testid="schritt-teilen" data-geteilt={geteilt ? "ja" : "nein"}>
      <summary>{geteilt ? "Dein Coach sieht deinen Fortschritt hier" : "Nicht geteilt: Dein Coach sieht hier nichts"}</summary>
      <p className="muted">{geteilt
        ? "Er sieht, wann du den Schritt gemacht hast und wie du ihn bewertest. Wenn du das beendest, verschwindet auch das Bisherige bei ihm, und geteilte Reflexionen zu diesem Schritt werden privat."
        : "Dein Coach sieht nur, dass du diesen Schritt nicht teilst. Reflexionen bleiben privat, auch wenn du den Fortschritt wieder teilst."} Nachrichten an deinen Coach bleiben bei ihm.</p>
      <TeilenKnopf token={token} programId={programId} stepId={stepId} geteilt={geteilt} />
      <a className={styles.navLink} style={{ color: "var(--soft)" }} href={"/k/" + token + "/teilen"}>Alle Schritte ansehen</a>
    </details>
  );
}
