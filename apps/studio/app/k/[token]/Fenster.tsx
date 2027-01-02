import { beantworte, erinnerungGesehen } from "@/app/fenster-actions";
import { erinnerungJetzt, HOECHSTENS, istCoachfrage, istVermerk } from "@/lib/fenster";
import { fensterFuer } from "@/lib/fensterlage";
import { meldungFuer } from "@/lib/meldunglage";
import { zeitFuer, type Store } from "@/lib/store";
import { ErledigtKnopf } from "./ErledigtKnopf";
import styles from "./klient.module.css";

const SICHT = { privat: "Nur für dich. Dein Coach sieht das nicht.", coach: "Diese Frage kommt von deinem Coach. Er sieht die Antwort.", wie_sonst: null };

/** Das kurze Fenster: eine Frage nach der anderen, höchstens drei. Ist nichts offen, steht hier nichts. */
export function Fenster({ s, clientId, token }: { s: Store; clientId: string; token: string }) {
  const f = fensterFuer(s, clientId), k = f?.fragen[0], w = s.fenster_wahl.find(x => x.client_id === clientId);
  const pause = w && erinnerungJetzt(w, zeitFuer(s, clientId), s.fenster_antworten), T = <input type="hidden" name="token" value={token} />;
  const schon = f ? f.lage.antworten.filter(a => a.tag === f.lage.tag && a.fenster === f.lage.fenster && !istVermerk(a.frage)).length : 0;
  const meldung = meldungFuer(s, clientId);
  return (
    <>
      {meldung && <section className={"card " + styles.kurz} role="status" data-testid="meldung"><p className={styles.schrittTitel}>{meldung}</p><div className={styles.kurzFuss}><form action={erinnerungGesehen}>{T}<input type="hidden" name="art" value="meldung" /><button type="submit" className={styles.knopf}>Gesehen</button></form><a href={"/k/" + token + "/fragen#meldung"}>Ändern oder abschalten</a></div></section>}
      {pause && <section className={"card " + styles.kurz} data-testid="erinnerung"><p className={styles.schrittTitel}>{pause}?</p><p className="muted">Das wolltest du dich um diese Zeit selbst fragen.</p><form action={erinnerungGesehen}>{T}<button type="submit" className={styles.knopf}>Danke, passt</button></form></section>}
      {f && k && (
        <section id="kurz" className={"card " + styles.kurz} aria-labelledby="kurz-titel" data-testid="fenster" data-frage={k.frage} data-rest={f.fragen.length}>
          <p className="muted">{f.lage.fenster === "morgens" ? "Kurz für heute" : "Kurz zum Abend"}, Frage {Math.min(schon + 1, HOECHSTENS)} von {schon + f.fragen.length}</p>
          <form action={beantworte} key={k.frage}>
            {T}<input type="hidden" name="frage" value={k.frage} /><input type="hidden" name="was" value="antwort" />
            <h2 id="kurz-titel">{k.text}</h2>
            {k.hinweis && <p className="muted">{k.hinweis}</p>}
            {k.zusatz && <fieldset className="scale" style={{ margin: "0 0 .9rem" }}><legend>{k.zusatz.text}</legend><div className="chips">{k.zusatz.optionen.map(o => <label key={o.v} className={"chip " + styles.hoch}><input type="radio" name="zusatz" value={o.v} />{o.l}</label>)}</div></fieldset>}
            {k.art === "wahl" && <div className="chips">{k.optionen.map(o => <button key={o.v} type="submit" name="wert" value={o.v} className={"ghost " + styles.knopf}>{o.l}</button>)}</div>}
            {k.art === "mehrfach" && <><div className={styles.kurzListe}>{k.optionen.map(o => <label key={o.v} className={styles.kurzHaken}><input type="checkbox" name="wert" value={o.v} />{o.l}</label>)}</div><ErledigtKnopf stand={k.frage} className={styles.knopf}>Weiter</ErledigtKnopf></>}
            {k.art === "satz" && <div className="stack"><input name="wert" required maxLength={300} aria-labelledby="kurz-titel" autoComplete="off" style={{ width: "100%", minHeight: 44 }} /><div style={{ marginTop: ".7rem" }}><ErledigtKnopf stand={k.frage} className={styles.knopf}>Speichern</ErledigtKnopf></div></div>}
          </form>
          {SICHT[k.sicht] && <p className="muted" style={{ marginBottom: 0 }}>{SICHT[k.sicht]}</p>}
          <div className={styles.kurzFuss}>
            {k.art !== "mehrfach" && <form action={beantworte}>{T}<input type="hidden" name="frage" value={k.frage} /><input type="hidden" name="was" value="heute_nicht" /><button type="submit" className={"ghost " + styles.knopf}>Überspringen</button></form>}
            {(istCoachfrage(k.frage) || k.frage.startsWith("ziel:")) && <form action={beantworte}>{T}<input type="hidden" name="frage" value={k.frage} /><input type="hidden" name="was" value="nie" /><button type="submit" className={"ghost " + styles.knopf}>Nicht mehr fragen</button></form>}
            <form action={beantworte}>{T}<input type="hidden" name="frage" value={k.frage} /><input type="hidden" name="was" value="genug" /><button type="submit" className={"ghost " + styles.knopf}>Reicht für heute</button></form>
          </div>
        </section>
      )}
    </>
  );
}
