import { antworteMuster } from "@/app/vorbereitung-actions";
import { musterFuer, musterSatz, offeneMuster } from "@/lib/muster";
import { assignedPrograms, zeitFuer, type Store } from "@/lib/store";
import styles from "../klient.module.css";

/** Was oft zusammenkam (Doc 108, P29 Punkt 3). Ohne Muster steht hier nichts. */
export function MusterKarte({ s, clientId, token }: { s: Store; clientId: string; token: string }) {
  const liste = offeneMuster(musterFuer({ clientId, assignments: s.assignments, versionen: s.journey_versions, completions: s.step_completions, anfragen: s.kdb_anfragen, antworten: s.fenster_antworten, zeit: zeitFuer(s, clientId) }), s.muster);
  if (!liste.length) return null;
  const titel = new Set(assignedPrograms(s, clientId).flatMap(x => x.program.steps.map(st => "s:" + x.program.id + ":" + st.id)));
  return (
    <section className="card" data-testid="muster" style={{ marginBottom: "1.25rem" }}>
      <h2>Was oft zusammenkam</h2>
      {liste.map(({ m, antwort }) => {
        const knopf = (was: string, l: string, ghost = true) => <form key={was} action={antworteMuster}><input type="hidden" name="token" value={token} /><input type="hidden" name="x" value={m.x} /><input type="hidden" name="y" value={m.y} /><input type="hidden" name="was" value={was} /><button type="submit" className={(ghost ? "ghost " : "") + styles.knopf}>{l}</button></form>;
        return (
          <div key={m.x + m.y} className={styles.muster} data-testid="muster-eintrag">
            <p>{musterSatz(m)} <span className="muted">Das war oft zusammen. Warum, weißt du am besten.</span></p>
            {antwort && <p>Magst du an solchen Tagen etwas vorher erledigen, kleiner machen oder verschieben? Auch bewusst weglassen ist in Ordnung.{titel.has(m.y) && <> <a href={"/k/" + token + "#" + m.y}>Am Schritt festlegen</a></>}</p>}
            <div className={styles.eintragAktionen}>
              {!antwort && <>{knopf("stimmt", "Stimmt", false)}{knopf("nein", "Stimmt nicht")}</>}
              {antwort && (antwort.geteilt ? knopf("privat", "Nicht mehr teilen") : <>{knopf("teilen", "Mit meinem Coach teilen")}{knopf("nein", "Stimmt doch nicht")}</>)}
            </div>
            <p className="muted">{antwort?.geteilt ? "Dein Coach sieht diesen Satz." : "Nur du siehst das."}</p>
          </div>
        );
      })}
    </section>
  );
}
