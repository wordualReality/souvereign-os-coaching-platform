import { setzeEinwilligung, setzeFreigabe, setzeSovTeilen } from "@/app/actions";
import { SovBereichInhalt } from "@/app/SovStand";
import { AREAS } from "@/lib/katalog";
import type { Store } from "@/lib/store";
import { SovHochladen } from "./SovHochladen";
import styles from "../klient.module.css";

/** Freigaben für Fragebogen und SOV-Stand, je Lebensbereich (ARC-C54, ARC-C65). */
export function Freigaben({ s, token }: { s: Store; token: string }) {
  const a = s.assessments[0], sov = s.sov_importe[0], zu = Boolean(a?.freigabe_widerrufen);
  const schalter = (tu: (f: FormData) => Promise<void>, was: string, an: boolean, name: string, inhalt?: React.ReactNode) => (
    <li key={was} data-testid={"freigabe-" + was} data-geteilt={an ? "ja" : "nein"}>
      <strong>{name}</strong>{inhalt}
      <span className="pill">{an ? "mit Coach geteilt" : "nicht geteilt"}</span>
      <div className={styles.eintragAktionen}><form action={tu}><input type="hidden" name="token" value={token} /><input type="hidden" name="was" value={was} /><input type="hidden" name="an" value={an ? "0" : "1"} />
        <button type="submit" className={"ghost " + styles.knopf} aria-label={name + (an ? " nicht mehr teilen" : " teilen")}>{an ? "Nicht mehr teilen" : "Teilen"}</button></form></div>
    </li>
  );
  const ohne = Boolean(a?.e0.widerrufen_am);
  const einwilligung = a && (
    <section className="card" id="einwilligung" data-testid="einwilligung" data-stand={ohne ? "widerrufen" : "erteilt"} style={{ marginTop: "1.25rem" }}>
      <h2>Deine Einwilligung</h2>
      {ohne ? <p>Du hast deine Einwilligung widerrufen. Arcava speichert nichts Neues von dir. Dein Coach sieht weder Antworten noch Fortschritt, nur eure bisherigen Nachrichten und vereinbarten Ziele. Gelöscht ist nichts. Der Akut-Knopf hilft weiter.</p>
        : <p>Du hast zugestimmt, dass Arcava deine Angaben speichert und dein Coach damit arbeitet. Widerrufst du, speichert Arcava nichts Neues, und dein Coach sieht weder Antworten noch Fortschritt.</p>}
      <form action={setzeEinwilligung}><input type="hidden" name="token" value={token} /><input type="hidden" name="an" value={ohne ? "1" : "0"} /><button type="submit" className={(ohne ? "" : "ghost ") + styles.knopf} data-testid="einwilligung-knopf">{ohne ? "Wieder einwilligen" : "Einwilligung widerrufen"}</button></form>
    </section>
  );
  if (ohne) return einwilligung;
  return (
    <>
      {a && <section className="card" data-testid="freigaben-fragen">
        <h2>Deine Antworten</h2>
        {zu ? <p>Dein Coach sieht von deinen Antworten gerade nichts.</p> : <ul className={styles.liste}>
          {AREAS.filter(x => a.areas[x.key]).map(x => schalter(setzeFreigabe, x.key, a.areas[x.key].teilen, x.label))}
          {schalter(setzeFreigabe, "gesundheit", a.e0.gesundheitsdaten, "Angaben zu Beschwerden und Behandlung")}
        </ul>}
        <form action={setzeFreigabe} style={{ marginTop: ".8rem" }}><input type="hidden" name="token" value={token} /><input type="hidden" name="was" value="alles" /><input type="hidden" name="an" value={zu ? "1" : "0"} /><button type="submit" className={"ghost " + styles.knopf} data-testid="freigabe-alles">{zu ? "Antworten wieder teilen" : "Alle Antworten zurückziehen"}</button></form>
        <p className="muted">Ziele, die ihr schon vereinbart habt, und deine Journey bleiben bestehen.</p>
      </section>}
      <section className="card" data-testid="freigaben-sov" style={{ marginTop: "1.25rem" }}>
        <h2>Aus SOV</h2>
        {sov ? <>
          <p className="muted">{sov.exportiert_am ? "Stand vom " + new Date(sov.exportiert_am).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" }) + ". " : ""}Neues aus SOV kommt erst dazu, wenn du eine neue Datei lädst.</p>
          <ul className={styles.liste}>
            {schalter(setzeSovTeilen, "allgemein", sov.allgemein, "Wie es dir insgesamt geht", sov.belastung !== null && <span className="muted">Belastung {sov.belastung} von 10</span>)}
            {AREAS.filter(x => sov.bereiche[x.key]).map(x => schalter(setzeSovTeilen, x.key, sov.geteilt.includes(x.key), x.label, <SovBereichInhalt b={sov.bereiche[x.key]!} />))}
          </ul>
          <form action={setzeSovTeilen} style={{ margin: ".8rem 0" }}><input type="hidden" name="token" value={token} /><input type="hidden" name="was" value="loeschen" /><button type="submit" className={"ghost " + styles.knopf}>Stand aus SOV löschen</button></form>
        </> : <p>Nutzt du die App SOV? Dann musst du nicht alles noch einmal erzählen. Öffne in SOV die Seite Coach, wähle deine Bereiche und tippe auf „Stand an Coach geben“.</p>}
        <SovHochladen key={sov?.importiert_am ?? "neu"} token={token} ersetzt={Boolean(sov)} />
      </section>
      <section className="card" data-testid="freigaben-reize" style={{ marginTop: "1.25rem" }}><h2>Reize und Gewohnheiten</h2><p>{s.reize.filter(r => r.geteilt).length} von {s.reize.length} Einträgen sieht dein Coach.</p><p style={{ margin: 0 }}><a href={"/k/" + token + "/reize"}>Ansehen und ändern</a></p></section>
      {einwilligung}
    </>
  );
}
