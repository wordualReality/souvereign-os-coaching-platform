import { ersterTag, schrittLabel } from "@/lib/einstieg";
import * as P from "@/lib/profile";
import { schritteFuer, type Assessment, type Store } from "@/lib/store";
import styles from "./klient.module.css";

/** Angefangene Fragen: liegen neben der Tagesansicht und lassen sich jederzeit fortsetzen (75 v2.0 §10.5). */
export function Weitermachen({ s, a, token }: { s: Store; a: Assessment; token: string }) {
  const liste = schritteFuer(a, P.fachFragenFuer(s.coach_profile?.fachrichtungen ?? []).length > 0);
  const i = Math.max(0, liste.indexOf(a.schritt_key));
  return (
    <section className={"card " + styles.naechstes} data-testid="weitermachen">
      <h2>{liste[i] === "fertig" ? "Nur noch abschicken" : "Deine ersten Fragen"}</h2>
      <p>{liste[i] === "fertig" ? "Deine Antworten sind gespeichert. Dein Coach stellt danach deine erste Woche zusammen." : "Gespeichert bis „" + schrittLabel(liste[i]) + "“, Schritt " + (i + 1) + " von " + liste.length + ". Mach weiter, wann es dir passt."}</p>
      <a className={"btn " + styles.knopf} href={"/k/" + token + "/assessment"}>Weitermachen</a>
    </section>
  );
}

/** Erster Tag, solange der Coach noch nichts freigegeben hat: nur eigene Antworten, keine Empfehlung der App. */
export function ErsterTag({ a, vorname }: { a: Assessment; vorname: string }) {
  const t = ersterTag(a), offen = a.status === "in_arbeit";
  return (
    <section className={"card " + styles.naechstes} data-testid="erster-tag">
      <p className="muted">Hallo {vorname}, dein erster Tag</p>
      {t ? (
        <>
          <h1>{t.heute ? t.heute.charAt(0).toUpperCase() + t.heute.slice(1) : "Noch offen"}</h1>
          <p data-testid="erster-tag-warum">{t.warum}</p>
          {t.punkte.length > 0 && <ul className="list">{t.punkte.map(p => <li key={p.titel}><span>{p.titel}</span><span className="muted">{p.text ?? "offen"}</span></li>)}</ul>}
          {(t.heute || t.punkte.some(p => p.text)) && <p className="muted">Das hast du selbst gewählt. Es ist noch kein Plan von deinem Coach.</p>}
        </>
      ) : (
        <>
          <h1>Schön, dass du da bist</h1>
          <p>{offen ? "Hier steht dein Tag, sobald du gesagt hast, was du gerade willst." : "Du hast offen gelassen, was du gerade willst. Das ist in Ordnung, ihr klärt es gemeinsam."}</p>
        </>
      )}
      {!offen && <p data-testid="warte-auf-coach"><strong>Deine Antworten sind bei deinem Coach.</strong> Deine erste Journey erscheint hier, sobald dein Coach sie freigibt. Hast du vorher eine Frage, schreib unten.</p>}
    </section>
  );
}

/** Umsehen ohne Einwilligung: zeigt, was hier passiert, und speichert nichts. */
export function Umsehen({ token, vorname, mitProgramm }: { token: string; vorname: string; mitProgramm: boolean }) {
  return (
    <>
      <nav className={"top " + styles.top}><span className="brand">Arcava</span><span>Hallo {vorname}</span></nav>
      <main className="shell" style={{ maxWidth: "40rem" }} data-testid="umsehen">
        <section className={"card " + styles.naechstes}>
          <h1>Sieh dich in Ruhe um</h1>
          <p>Bis jetzt ist nichts von dir gespeichert.{mitProgramm ? " Dein Coach hat schon ein Programm für dich vorbereitet." : ""}</p>
          <ul className="list">
            <li><span><strong>Dein Tag</strong><br /><span className="muted">Der eine Schritt, der jetzt dran ist.</span></span></li>
            <li><span><strong>Dein Coach</strong><br /><span className="muted">Fragen stellen und Rückmeldung geben.</span></span></li>
            <li><span><strong>Akut</strong><br /><span className="muted">Eine kurze Anleitung für schwere Momente.</span></span></li>
          </ul>
          <p>Damit das für dich passt, brauchen wir deine Einwilligung und ein paar Antworten. Jede Frage kannst du überspringen.</p>
          <a className={"btn " + styles.knopf} href={"/k/" + token + "/assessment"}>Jetzt anfangen</a>
        </section>
        <p className="crisis">In Gefahr: Notruf 112. Zum Reden, rund um die Uhr und kostenlos: 0800 111 0 111.</p>
      </main>
    </>
  );
}
