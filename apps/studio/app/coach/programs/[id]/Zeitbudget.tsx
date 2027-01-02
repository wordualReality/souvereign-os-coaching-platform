import { saveZeitbudget } from "../../../actions";
import type { JourneyInhalt } from "@/lib/store";
import { EntwurfFormular } from "./EntwurfFormular";
import { zeitbedarf } from "@/lib/zeitbudget";
import styles from "../journey.module.css";

/** Wochenzeit je Phase gegen ein optionales Budget (ARC-C13, Nachtrag 22.12.2026). Warnt, sperrt nie. */
export function Zeitbudget({ id, j, bearbeitbar }: { id: string; j: JourneyInhalt; bearbeitbar: boolean }) {
  const z = zeitbedarf(j);
  return (
    <section className="card" data-testid="zeitbudget">
      <h2>Zeit pro Woche</h2>
      <ul className="list">
        {z.phasen.map(p => (
          <li key={p.phaseId} data-testid="phasen-zeit"><span style={{ overflowWrap: "anywhere" }}>{p.title}</span><span className={"pill" + (p.ueber ? " S" : "")}>{p.minuten} Min</span></li>
        ))}
      </ul>
      {z.ueberschritten && <p className={styles.fehler} role="status" data-testid="budget-warnung">Mindestens eine Phase braucht mehr als {z.budget} Minuten pro Woche. Du kannst trotzdem veröffentlichen.</p>}
      {z.budget !== null && !z.ueberschritten && <p className="muted" data-testid="budget-passt">Passt in das Budget von {z.budget} Minuten.</p>}
      {z.ohneDauer > 0 && <p className="muted">{z.ohneDauer === 1 ? "1 Schritt hat" : z.ohneDauer + " Schritte haben"} keine Dauer und {z.ohneDauer === 1 ? "zählt" : "zählen"} mit 0 Minuten.</p>}
      <p className="muted">Täglich zählt siebenmal, mehrmals pro Woche dreimal, alles andere einmal.</p>
      {bearbeitbar && (
        <EntwurfFormular action={saveZeitbudget} journeyId={id} name="zeitbudget" art="speichern" testId="budget-form">
          <label>Budget in Minuten pro Woche (freiwillig)<input name="budget_min_woche" type="number" min="1" max="10080" defaultValue={z.budget ?? ""} placeholder="z. B. 120" /></label>
          <button type="submit" className="ghost">Budget speichern</button>
        </EntwurfFormular>
      )}
    </section>
  );
}
