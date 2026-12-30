import { notFound } from "next/navigation";
import { saveSessionPrep } from "../../../actions";
import { NACH_FELDER, NICHT_SPRECHEN, offeneSeite, PROGRAMM_GEFUEHL, uebergebeneSeiten, VOR_FELDER } from "@/lib/gespraech";
import { read } from "@/lib/store";
import styles from "../klient.module.css";

export const dynamic = "force-dynamic";

const MELDUNG: Record<string, string> = {
  gespeichert: "Gespeichert.", uebergeben: "Übergeben. Dein Coach kann die Seite jetzt lesen.",
  zuruecknehmen: "Zurückgenommen. Dein Coach sieht die Seite nicht mehr.", abschliessen: "Abgeschlossen. Hier beginnt die Seite für das nächste Gespräch.",
};
const datum = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { dateStyle: "medium", timeZone: "Europe/Berlin" });

/** „Zum Mitbringen“, Feld für Feld wie im Workbook. Privat, bis der Klient sie übergibt. */
export default async function GespraechSeite({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ ok?: string }> }) {
  const { token } = await params;
  const { ok } = await searchParams;
  const s = await read();
  const c = s.clients.find(x => x.access_token === token);
  if (!c) notFound();
  const p = offeneSeite(s.session_preps, c.id);
  const geteilt = p?.status === "geteilt";
  const letzte = uebergebeneSeiten(s.session_preps, c.id).find(x => x.status === "abgeschlossen");
  return (
    <>
      <nav className={"top " + styles.top}>
        <span className="brand">Arcava</span>
        <a className={styles.navLink} href={"/k/" + token}>Zurück</a>
        <span>Gespräch</span>
        <a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a>
      </nav>
      <main className={"shell " + styles.fortschrittSeite}>
        <h1>Zum Mitbringen</h1>
        {ok && MELDUNG[ok] && <p className="pill" style={{ whiteSpace: "normal" }} role="status" data-testid="gespraech-meldung">{MELDUNG[ok]}</p>}
        {letzte && (letzte.vereinbart || letzte.naechster_schritt || letzte.naechstes_am) && (
          <section className="card" style={{ marginBottom: "1.25rem" }} data-testid="letztes-gespraech">
            <h2>Aus dem letzten Gespräch</h2>
            {letzte.vereinbart && <p className={styles.eintrag}><strong>Vereinbart:</strong> {letzte.vereinbart}</p>}
            {letzte.naechster_schritt && <p className={styles.eintrag}><strong>Dein nächster Schritt:</strong> {letzte.naechster_schritt}</p>}
            {letzte.naechstes_am && <p><strong>Nächstes Gespräch:</strong> {datum(letzte.naechstes_am)}</p>}
          </section>
        )}
        <p className="muted" data-testid="gespraech-stand">{geteilt ? "Dein Coach sieht diese Seite. Änderungen sieht er, sobald du speicherst." : "Nur du siehst diese Seite, bis du sie übergibst. Alles ist freiwillig."}</p>
        <form key={p?.updated_at ?? "neu"} action={saveSessionPrep} className="card stack" data-testid="gespraech-form">
          <input type="hidden" name="token" value={token} />
          {VOR_FELDER.map(f => <label key={f.k}>{f.l}<textarea name={f.k} defaultValue={p?.[f.k]} /></label>)}
          <fieldset className="scale">
            <legend>So geht es mir mit dem Programm</legend>
            <div className="chips">{PROGRAMM_GEFUEHL.map(g => <label key={g.v} className="chip"><input type="radio" name="programm" value={g.v} defaultChecked={p?.programm === g.v} />{g.l}</label>)}</div>
          </fieldset>
          <label>{NICHT_SPRECHEN.l}<input name={NICHT_SPRECHEN.k} defaultValue={p?.nicht_sprechen} placeholder="Ein Stichwort reicht, oder leer lassen" /></label>
          <p className="muted">Auch dieses Stichwort liest dein Coach, wenn du die Seite übergibst.</p>
          {geteilt && (
            <>
              <h2>Nach dem Gespräch</h2>
              {NACH_FELDER.map(f => <label key={f.k}>{f.l}<textarea name={f.k} defaultValue={p?.[f.k]} /></label>)}
              <label>Nächstes Gespräch am<input type="date" name="naechstes_am" defaultValue={p?.naechstes_am} /></label>
            </>
          )}
          <div className={styles.eintragAktionen}>
            <button type="submit" name="aktion" value="speichern" className={(geteilt ? "" : "ghost ") + styles.knopf}>Speichern</button>
            {geteilt ? (
              <>
                <button type="submit" name="aktion" value="abschliessen" className={"ghost " + styles.knopf}>Gespräch abschließen</button>
                <button type="submit" name="aktion" value="zuruecknehmen" className={"ghost " + styles.knopf}>Zurücknehmen</button>
              </>
            ) : <button type="submit" name="aktion" value="uebergeben" className={styles.knopf}>An Coach übergeben</button>}
          </div>
        </form>
      </main>
    </>
  );
}
