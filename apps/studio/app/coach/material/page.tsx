import { gibMaterialWiederFrei, zieheMaterial } from "../../actions";
import { materialZeilen } from "@/lib/material";
import { coachLies } from "@/lib/zugriff";
import styles from "../programs/journey.module.css";

export const dynamic = "force-dynamic";

const datum = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });

export default async function MaterialSeite() {
  const zeilen = materialZeilen(await coachLies());
  return (
    <section className="card" aria-labelledby="m">
      <h1 id="m">Material</h1>
      <p className="muted">Alle Links aus deinen Journeys und Akut-Protokollen. Was du zurückziehst, sehen deine Klienten sofort nicht mehr, auch in älteren Versionen. Was jemand schon heruntergeladen hat, bleibt bei ihm.</p>
      {zeilen.length === 0 && <p className="empty">Noch kein Material. Links trägst du beim Schritt oder im Akut-Protokoll ein.</p>}
      <ul className={styles.schritte}>
        {zeilen.map(z => (
          <li key={z.schluessel} className={styles.schritt} data-testid="material" data-zustand={z.rueckzug ? "zurueckgezogen" : "sichtbar"}>
            <p className={styles.text}><a href={z.url} target="_blank" rel="noreferrer" style={{ overflowWrap: "anywhere" }}>{z.url}</a></p>
            <p className="muted">{z.orte.length ? z.orte.join(", ") : "Kommt nirgends mehr vor."}</p>
            {z.rueckzug ? (
              <>
                <p><span className="pill S">zurückgezogen am {datum(z.rueckzug.seit)}</span>{z.rueckzug.grund && " " + z.rueckzug.grund}</p>
                <form action={gibMaterialWiederFrei}><input type="hidden" name="url" value={z.url} /><button type="submit" className="ghost">Wieder zeigen</button></form>
              </>
            ) : (
              <details className={styles.auf}>
                <summary>Zurückziehen</summary>
                <form action={zieheMaterial} className="stack">
                  <input type="hidden" name="url" value={z.url} />
                  <label>Grund für den Klienten (freiwillig)<input name="grund" maxLength={200} placeholder="z. B. Es gibt eine neuere Fassung" /></label>
                  <button type="submit">Zurückziehen{z.klienten > 0 && ", betrifft " + z.klienten + (z.klienten === 1 ? " Klient" : " Klienten")}</button>
                </form>
              </details>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
