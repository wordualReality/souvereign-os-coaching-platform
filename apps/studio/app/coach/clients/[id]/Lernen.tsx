import Link from "next/link";
import { beendeWahl, bieteAn, legeLernEntwurfAn } from "../../../lernen-actions";
import { MethodenKarte } from "../../../Methoden";
import { kartenFuer, LEER, offeneWahl, skillFuer } from "@/lib/lernen";
import { kdbLesen } from "@/lib/kdb/lesen";
import { darfHeilkunde } from "@/lib/profile";
import type { Store } from "@/lib/store";
import styles from "../../../lernen.module.css";

export type LernenSuche = { lernen?: string; lernfehler?: string };

/** Im Reiter Journey: eine Methode festlegen oder mehrere zur Wahl stellen, daraus wird ein Entwurf (Doc 104, P17). */
export async function Lernen({ s, clientId, vorname, sp }: { s: Store; clientId: string; vorname: string; sp: LernenSuche }) {
  const l = s.coach_profile?.lernen ?? LEER, skills = (await kdbLesen(darfHeilkunde(s.coach_profile?.fachrichtungen ?? []))).skills;
  const auswahl = [...(skills?.skills ?? []), ...l.themen].filter(x => kartenFuer(skills, l, x.id, null, null).length);
  const skill = auswahl.some(x => x.id === sp.lernen) ? skillFuer(skills, l, sp.lernen!) : null, offen = offeneWahl(s.lernwahlen, clientId);
  const ids = (w: string) => <><input type="hidden" name="client_id" value={clientId} /><input type="hidden" name="wahl_id" value={w} /></>;
  return (
    <section className="card" id="lernen" aria-labelledby="l">
      <h2 id="l">Etwas lernen</h2>
      {sp.lernfehler && <p className="warn" role="alert">{sp.lernfehler === "1" ? "Hak mindestens eine Methode an." : "Ein Protokoll oder die Methode ist gerade nicht mehr freigegeben. Es wurde kein Entwurf angelegt."}</p>}
      <ul className="list">
        {offen.map(w => {
          const k = w.karten.find(x => x.id === w.gewaehlt), zugewiesen = s.assignments.some(a => a.client_id === clientId && a.program_id === w.journey_id);
          const da = w.journey_id && [...s.programs.map(p => p.id), ...s.journey_drafts.map(d => d.journey_id)].includes(w.journey_id);
          return (
            <li key={w.id} data-testid="lernwahl">
              <span style={{ overflowWrap: "anywhere" }}><strong>{w.titel}</strong>{w.stufe && <span className="muted"> ab Stufe „{w.stufe.titel}“</span>}<br />
                {k ? <>{w.gewaehlt_von === "client" ? vorname + " hat gewählt: " : "Festgelegt: "}{k.titel}{k.von === "coach" && <> <span className="pill">eigene Methode</span></>}</> : <span className="muted">Zur Wahl: {w.karten.map(x => x.titel).join(", ")}. {vorname} hat noch nicht gewählt.</span>}</span>
              <span className={styles.knoepfe} style={{ marginTop: 0 }}>
                {zugewiesen ? <span className="pill">läuft als Journey</span> : da ? <Link className="btn" href={"/coach/programs/" + w.journey_id}>Entwurf öffnen</Link> : k && <form action={legeLernEntwurfAn}>{ids(w.id)}<button type="submit" className={styles.hoch}>Journey-Entwurf anlegen</button></form>}
                <form action={beendeWahl}>{ids(w.id)}<button type="submit" className={"ghost " + styles.hoch}>{zugewiesen ? "Ausblenden" : "Zurückziehen"}</button></form>
              </span>
            </li>
          );
        })}
      </ul>
      {auswahl.length === 0 ? <p className="empty">Du bietest noch keine Methode an. <Link href="/coach/lernen">Methoden auswählen</Link></p> : (
        <form className="row"><input type="hidden" name="tab" value="journey" /><label>Was möchte {vorname} lernen?<select name="lernen" defaultValue={skill?.id}>{auswahl.map(x => <option key={x.id} value={x.id}>{x.titel}</option>)}</select></label><button type="submit" className={"ghost " + styles.hoch} style={{ flex: "0 0 auto" }}>Methoden ansehen</button></form>
      )}
      {skill && (
        <form action={bieteAn} className="stack" data-testid="anbieten" style={{ marginTop: "1rem" }}>
          <input type="hidden" name="client_id" value={clientId} /><input type="hidden" name="skill" value={skill.id} />
          {skill.abklaeren && <p className="warn">{skill.abklaeren}</p>}
          <div className="row">
            {skill.stufen.length > 0 && <label>{vorname} startet bei<select name="stufe">{skill.stufen.map(x => <option key={x.id} value={x.id}>{x.titel}</option>)}</select></label>}
            <label>Minuten pro Woche (freiwillig)<input name="minuten" type="number" min={1} max={2000} inputMode="numeric" /></label>
          </div>
          <div className={styles.vergleich}>{kartenFuer(skills, l, skill.id, null, null).map(k => <MethodenKarte key={k.id} k={k} oben={<label className={styles.haken}><input type="checkbox" name="methode" value={k.id} />Für {vorname}</label>} />)}</div>
          <p className="muted">Eine angehakt: Du legst sie fest. Mehrere: {vorname} wählt. Was du nicht anhakst, sieht {vorname} nicht.</p>
          <div><button type="submit" className={styles.hoch}>{vorname} anbieten</button></div>
        </form>
      )}
    </section>
  );
}
