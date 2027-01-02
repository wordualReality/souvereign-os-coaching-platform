import { notFound, redirect } from "next/navigation";
import { assignedPrograms, zeitFuer } from "@/lib/store";
import { klientLies } from "@/lib/zugriff";
import { faelligerSchritt, fortschrittFuerKlient } from "@/lib/fortschritt";
import { bildFuer, zeitraumAus } from "@/lib/bild";
import { istGeteilt } from "@/lib/teilen";
import { JourneyBild } from "@/app/JourneyBild";
import { VerlaufJeBereich } from "@/app/Verlauf";
import { MesswertBild } from "@/app/Messwerte";
import { RueckblickKarte } from "@/app/Rueckblick";
import { bezugText, zuJourney } from "@/lib/bezug";
import { Befinden, Hilfreich } from "@/app/Lage";
import { befinden } from "@/lib/lage";
import { plusTage, tagVon, wocheVon } from "@/lib/rhythmus";
import { hilfeVon } from "@/lib/ueberblick";
import { MusterKarte } from "./Muster";
import { WoDuStehst } from "./WoDuStehst";
import bildStil from "@/app/bild.module.css";
import styles from "../klient.module.css";

export const dynamic = "force-dynamic";

const fmt = (iso: string) => new Date(iso).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });
const BEWERTUNG: Record<string, string> = { leicht: "Leicht", passend: "Passend", zu_viel: "Zu viel" };

export default async function FortschrittSeite({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ zeit?: string; rueck?: string; woche?: string }> }) {
  const { token } = await params;
  const s = await klientLies(token);
  const c = s.clients.find(x => x.access_token === token);
  if (!c) notFound();
  const assessment = s.assessments.find(x => x.client_id === c.id);
  if (!assessment || (assessment.status === "in_arbeit" && !assessment.e0.einwilligung)) redirect("/k/" + token + "/assessment");
  const ap = assignedPrograms(s, c.id);
  const programme = fortschrittFuerKlient(ap, s.step_completions, c.id, zeitFuer(s, c.id));
  const zeit = zeitFuer(s, c.id), sp = await searchParams, zeitraum = zeitraumAus(sp.zeit);
  const bilder = ap.map(x => ({ ...x, p: programme.find(q => q.programId === x.program.id)!, bild: bildFuer(x.assignment, x.program, s.journey_versions, s.step_completions, zeit) }));
  const uebrige = s.messgroessen.filter(g => !ap.some(x => zuJourney(g, x.program.id)));
  const laufend = bilder.filter(x => !x.bild.abgeschlossen), fertig = bilder.filter(x => x.bild.abgeschlossen);
  const verborgen = ap.reduce((n, x) => n + x.program.steps.filter(st => !istGeteilt(s.steps_nicht_geteilt, c.id, x.program.id, st.id)).length, 0);
  // Dieselben Wochen wie im Bild darüber.
  const heute = tagVon(zeit.jetzt, zeit.zone), ab = zeitraum === "7" ? wocheVon(heute)[0] : zeitraum === "4" ? plusTage(wocheVon(heute)[0], -21) : bilder.flatMap(x => x.bild.wochen.slice(0, 1).map(w => w.montag)).sort()[0] ?? plusTage(heute, -28);
  const karte = ({ program, p, bild }: (typeof bilder)[number]) => {
    const naechster = faelligerSchritt(program, s.step_completions, c.id, zeit);
    return (
      <section key={p.programId} className={"card " + styles.programm} data-testid="fortschritt-programm" data-percent={p.percent}>
        <h2>{p.title}</h2>
        {p.ohneSchritte ? <p className="empty" data-testid="fortschritt-ohne-schritte">Dieses Programm hat noch keine Schritte.</p> : (
          <>
            <JourneyBild bild={bild} program={program} completions={s.step_completions} clientId={c.id} zeit={zeit} zeitraum={zeitraum} href={z => "?zeit=" + z + (sp.rueck ? "&rueck=" + encodeURIComponent(sp.rueck) : "")} groessen={s.messgroessen.filter(g => zuJourney(g, program.id))} werte={s.messwerte} du="du" woche={sp.woche} anker={"j-" + program.id} />
            {!bild.abgeschlossen && <div style={{ marginTop: "1.5rem" }} data-testid="bild-naechster"><h3>Nächster Schritt</h3>{naechster ? <p>{naechster.title}{naechster.minutes ? ", " + naechster.minutes + " Min" : ""}</p> : <p className="muted">Für jetzt ist alles gemacht.</p>}<a className={"btn " + styles.knopf} href={"/k/" + token}>{naechster ? "Zum Schritt" : "Zur Startseite"}</a></div>}
            {p.erledigt.length > 0 && (
              <details open className={styles.notizen}><summary>Was du gemacht hast</summary>
                <ul className={styles.liste} data-testid="erledigte-schritte">
                  {p.erledigt.map(st => (
                    <li key={st.stepId}>
                      <strong>{st.title}</strong>
                      <span className="muted">{st.tage > 1 ? "An " + st.tage + " Tagen, zuletzt " : ""}{fmt(st.completed_at)}</span>
                      <span className="pill">{st.rating ? BEWERTUNG[st.rating] : "noch ohne Bewertung"}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </section>
    );
  };
  return (
    <>
      <nav className={"top " + styles.top}>
        <span className="brand">Arcava</span>
        <a className={styles.navLink} href={"/k/" + token}>Zurück</a>
        <span>Fortschritt</span>
        <a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a>
      </nav>
      <main className={"shell " + styles.fortschrittSeite}>
        <h1>Was du geschafft hast</h1>
        {ap.length === 0 && (
          <div className="card" data-testid="fortschritt-kein-programm">
            <p className="empty">Noch kein Programm. Dein Coach stellt dir hier die ersten Schritte zusammen.</p>
            <a className={"btn " + styles.knopf} href={"/k/" + token}>Zur Startseite</a>
          </div>
        )}
        {verborgen > 0 && <p className="muted" data-testid="coach-sieht">{verborgen === 1 ? "Einen Schritt" : verborgen + " Schritte"} teilst du nicht. Dein Coach sieht dieses Bild deshalb unvollständig. <a href={"/k/" + token + "/teilen"}>Ändern</a></p>}
        {ap.length > 0 && verborgen === 0 && <p className="muted" data-testid="coach-sieht">Dein Coach sieht dieses Bild auch, Messwerte nur, wenn du sie teilst. <a href={"/k/" + token + "/teilen"}>Was dein Coach sieht</a></p>}
        {laufend.map(x => karte(x))}
        <Befinden werte={befinden(s.fenster_antworten, c.id, ab)} von={ab} bis={heute} />
        <Hilfreich h={hilfeVon(s, c.id, ap.map(x => ({ ...x, versionen: [] })))} titel="Was dir hilft" />
        <MusterKarte s={s} clientId={c.id} token={token} />
        <WoDuStehst s={s} clientId={c.id} token={token} />
        {(ap.length > 0 || s.messwerte.length > 0) && <RueckblickKarte s={s} clientId={c.id} zeit={zeit} wunsch={sp.rueck} titel="Dein Rückblick" href={a => "?zeit=" + zeitraum + "&rueck=" + a}
          journeys={ap.map(x => ({ ...x, versionen: s.journey_versions }))} />}
        <section className="card" data-testid="werte-uebersicht" style={{ marginBottom: "1.25rem" }}>
          <h2>Messwerte</h2>
          {uebrige.length > 0 ? <div className={bildStil.messwerte}>{uebrige.map(g => <MesswertBild key={g.id} g={g} alle={s.messwerte} bezug={bezugText(s, g.bezug)} />)}</div>
            : <p className="muted">{s.messgroessen.length ? "Deine Messwerte stehen oben bei der Journey." : "Wenn du magst, halte fest, was sich messen lässt."}</p>}
          <p style={{ marginTop: "1rem" }}><a className={"btn ghost " + styles.knopf} href={"/k/" + token + "/werte"}>Werte eintragen</a></p>
        </section>
        {fertig.length > 0 && <h2 style={{ marginTop: "2rem" }}>Abgeschlossen</h2>}
        {fertig.map(x => karte(x))}
        {ap.length > 0 && <VerlaufJeBereich s={s} clientId={c.id} programme={ap.map(x => x.program)} />}
      </main>
    </>
  );
}
