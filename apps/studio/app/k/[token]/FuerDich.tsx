import * as K from "@/lib/katalog";
import type { KlientZiel } from "@/lib/gespraech";
import styles from "./klient.module.css";

/** Unter der Journey: bestätigte Ziele und der Weg zu Gesprächsseite und Reflexionen. */
export function FuerDich({ token, ziele, lernen }: { token: string; lernen: boolean; ziele: KlientZiel[] }) {
  return (
    <div className="grid" style={{ marginTop: "1.25rem" }}>
      {ziele.length > 0 && (
        <section className="card" data-testid="deine-ziele">
          <h2>Deine Ziele</h2>
          <p className="muted">So hast du sie mit deinem Coach festgelegt.</p>
          <ul className={styles.liste}>
            {ziele.map(z => {
              const ar = K.AREAS.find(x => x.key === z.area);
              return (
                <li key={z.id}>
                  <strong className={styles.eintrag}>{z.ziel}</strong>
                  {z.warum && <span className={"muted " + styles.eintrag}>{z.warum}</span>}
                  <span className="pill">{ar?.label ?? "Bereich"}{z.zeit_pro_woche_min > 0 && ", " + z.zeit_pro_woche_min + " Min pro Woche"}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section className="card">
        <h2>Für dich</h2>
        <ul className={styles.liste}>
          <li><a href={"/k/" + token + "/gespraech"}>Nächstes Gespräch vorbereiten</a><span className="muted">Was läuft, wo du hängst, was du klären willst.</span></li>
          {lernen && <li><a href={"/k/" + token + "/lernen"}>Was du lernst</a><span className="muted">Deine Methode ansehen und wählen.</span></li>}
          <li><a href={"/k/" + token + "/werte"}>Deine Messwerte</a><span className="muted">Eintragen, Verlauf und Bestwert ansehen.</span></li>
          <li><a href={"/k/" + token + "/reize"}>Reize und Gewohnheiten</a><span className="muted">Kurz innehalten, eintragen, dein Muster ansehen.</span></li>
          <li><a href={"/k/" + token + "/fragen"}>Kurze Fragen</a><span className="muted">Wann die App fragen darf, und deine Antworten.</span></li>
          <li><a href={"/k/" + token + "/reflexionen"}>Deine Reflexionen</a><span className="muted">Lesen, teilen, löschen.</span></li>
          <li><a href={"/k/" + token + "/profil"}>Material und Profil</a><span className="muted">Alles von deinem Coach an einem Ort, und deine Angaben.</span></li>
          <li><a href={"/k/" + token + "/teilen"}>Was dein Coach sieht</a><span className="muted">Freigaben ansehen und ändern.</span></li>
          <li><a href={"/k/" + token + "/geraete"}>Deine Geräte</a><span className="muted">Anmeldungen ansehen, weiteres Gerät hinzufügen.</span></li>
        </ul>
      </section>
    </div>
  );
}
