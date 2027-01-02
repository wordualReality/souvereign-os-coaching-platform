"use client";

import { useActionState, useState } from "react";
import { saveSessionPrep } from "../../../actions";
import { NACH_FELDER, NICHT_SPRECHEN, PROGRAMM_GEFUEHL, VOR_FELDER, type GespraechErgebnis, type Meldung, type PrepFelder } from "@/lib/gespraech";
import { Hilfe } from "@/app/AnfrageTeile";
import styles from "../klient.module.css";

const MELDUNG: Record<Meldung, string> = {
  gespeichert: "Gespeichert.",
  uebergeben: "Übergeben. Dein Coach kann die Seite jetzt lesen.",
  zurueckgenommen: "Zurückgenommen. Dein Coach sieht die Seite nicht mehr.",
  abgeschlossen: "Abgeschlossen. Hier beginnt die Seite für das nächste Gespräch.",
  konflikt_geteilt: "Nicht gespeichert. Diese Seite hast du inzwischen deinem Coach übergeben. Deine letzte Änderung hat er nicht bekommen.",
  konflikt_geaendert: "Nicht gespeichert. Diese Seite wurde inzwischen an anderer Stelle geändert. Unten steht der aktuelle Stand.",
  konflikt_abgeschlossen: "Nicht gespeichert. Dieses Gespräch ist schon abgeschlossen. Unten steht deine aktuelle Seite.",
};

/** Schickt Kennung und Stand der gezeigten Seite mit. Passt der Stand nicht mehr, kommt der getippte Text zurück statt zum Coach. */
export function GespraechFormular({ token, seite }: { token: string; seite: { id: string; stand: string; geteilt: boolean; felder: PrepFelder } | null }) {
  const [ergebnis, aktion, laeuft] = useActionState<GespraechErgebnis | null, FormData>(saveSessionPrep, null);
  const [ausgeblendet, setAusgeblendet] = useState<GespraechErgebnis | null>(null);
  const f = seite?.felder;
  const geteilt = seite?.geteilt ?? false;
  const reste = ergebnis && ergebnis !== ausgeblendet ? ergebnis.reste : [];
  const konflikt = ergebnis?.meldung.startsWith("konflikt");
  return (
    <>
      {ergebnis?.hilfe && <Hilfe ids={ergebnis.hilfe.map(h => h.id).join(",")} texte={ergebnis.hilfe} coach={false} da={konflikt ? "konflikt" : "gespraech"} />}
      {ergebnis && <p className={konflikt ? "warn" : "pill"} style={{ whiteSpace: "normal" }} role={konflikt ? "alert" : "status"} data-testid="gespraech-meldung">{MELDUNG[ergebnis.meldung]}</p>}
      {reste.length > 0 && (
        <section className="card" style={{ marginBottom: "1.25rem" }} data-testid="nicht-gespeichert">
          <h2>Dein nicht gespeicherter Text</h2>
          <p className="muted">Nur du siehst ihn, und nur bis du diese Seite verlässt. Kopiere, was du behalten willst, in die Felder unten.</p>
          {reste.map((r, i) => <p key={i} className={styles.eintrag}><strong>{r.l}:</strong> {r.v}</p>)}
          <button type="button" className={"ghost " + styles.knopf} onClick={() => setAusgeblendet(ergebnis)}>Ausblenden</button>
        </section>
      )}
      <p className="muted" data-testid="gespraech-stand">{geteilt ? "Dein Coach sieht diese Seite. Änderungen sieht er, sobald du speicherst." : "Nur du siehst diese Seite, bis du sie übergibst. Alles ist freiwillig."}</p>
      <form key={seite ? seite.id + seite.stand : "neu"} action={aktion} className="card stack" data-testid="gespraech-form">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="prep_id" value={seite?.id ?? ""} />
        <input type="hidden" name="prep_stand" value={seite?.stand ?? ""} />
        {VOR_FELDER.map(x => <label key={x.k}>{x.l}<textarea name={x.k} defaultValue={f?.[x.k]} /></label>)}
        <fieldset className="scale">
          <legend>So geht es mir mit dem Programm</legend>
          <div className="chips">{PROGRAMM_GEFUEHL.map(g => <label key={g.v} className="chip"><input type="radio" name="programm" value={g.v} defaultChecked={f?.programm === g.v} />{g.l}</label>)}</div>
        </fieldset>
        <label>{NICHT_SPRECHEN.l}<input name={NICHT_SPRECHEN.k} defaultValue={f?.nicht_sprechen} placeholder="Ein Stichwort reicht, oder leer lassen" /></label>
        <p className="muted">Auch dieses Stichwort liest dein Coach, wenn du die Seite übergibst.</p>
        {geteilt && (
          <>
            <h2>Nach dem Gespräch</h2>
            {NACH_FELDER.map(x => <label key={x.k}>{x.l}<textarea name={x.k} defaultValue={f?.[x.k]} /></label>)}
            <label>Nächstes Gespräch am<input type="date" name="naechstes_am" defaultValue={f?.naechstes_am} /></label>
          </>
        )}
        <div className={styles.eintragAktionen}>
          <button type="submit" name="aktion" value="speichern" disabled={laeuft} className={(geteilt ? "" : "ghost ") + styles.knopf}>Speichern</button>
          {geteilt ? (
            <>
              <button type="submit" name="aktion" value="abschliessen" disabled={laeuft} className={"ghost " + styles.knopf}>Gespräch abschließen</button>
              <button type="submit" name="aktion" value="zuruecknehmen" disabled={laeuft} className={"ghost " + styles.knopf}>Zurücknehmen</button>
            </>
          ) : <button type="submit" name="aktion" value="uebergeben" disabled={laeuft} className={styles.knopf}>An Coach übergeben</button>}
        </div>
      </form>
    </>
  );
}
