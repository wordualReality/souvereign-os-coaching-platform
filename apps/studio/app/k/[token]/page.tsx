import { notFound, redirect } from "next/navigation";
import { rateStep, sendClientMessage, setStepDone } from "../../actions";
import { bestaetigteZiele } from "@/lib/gespraech";
import { ErsterTag, Umsehen, Weitermachen } from "./Einstieg";
import { FreieZeitWahl, WetterZeile } from "./Draussen";
import { Fenster } from "./Fenster";
import { Hilfe } from "@/app/AnfrageTeile";
import { kdbLesen } from "@/lib/kdb/lesen";
import { Heute } from "./Heute";
import { FuerDich } from "./FuerDich";
import { SchrittNotizen } from "./SchrittNotizen";
import { SchrittTeilen } from "./Teilen";
import { istGeteilt } from "@/lib/teilen";
import { assignedPrograms, kadenzText, newId, progressFor, zeitFuer, type Step } from "@/lib/store";
import { offeneWahl } from "@/lib/lernen";
import { klientLies } from "@/lib/zugriff";
import { freieZeit, lageFuer, waehle, wetterErlaubt } from "@/lib/draussen";
import { wetterFuer } from "@/lib/wetter";
import { abgleichFuer } from "@/lib/gegenanzeige";
import { ALARM_SCHWELLE } from "@/lib/katalog";
import { abschluesseFuer, alsAktion, faelligerSchritt, faelligeSchritte, hatGliederung, hatSchritte, hatWiederkehrende, naechsteAktion, phasenFuer, type PhasenStand } from "@/lib/fortschritt";
import { istWiederkehrend, rhythmusFuer, tagVon } from "@/lib/rhythmus";
import { Anleitung, QuelleWeg } from "./Anleitung";
import { rueckzuege } from "@/lib/kdb/rueckzug";
import { Material } from "./Material";
import { ErledigtKnopf } from "./ErledigtKnopf";
import { NeuerTag } from "./NeuerTag";
import { Vorbereiten, wennDannFuer } from "./Vorbereiten";
import { satz } from "@/lib/vorbereitung";
import { Woche } from "./Woche";
import styles from "./klient.module.css";

export const dynamic = "force-dynamic";

const STAND: Record<PhasenStand, [string, string]> = { geschafft: ["✓", "geschafft"], jetzt: ["●", "jetzt dran"], spaeter: ["○", "kommt danach"] };

/** Beschriftung für „in diesem Zeitraum erledigt“. */
const ERLEDIGT: Record<Step["cadence"], string> = { einmalig: "Erledigt ✓", taeglich: "Heute erledigt ✓", mehrmals_woche: "Heute erledigt ✓", woechentlich: "Diese Woche erledigt ✓" };

const fmt = (iso: string) => new Date(iso).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });

export default async function ClientHome({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ umsehen?: string; hilfe?: string; da?: string; schwer?: string }> }) {
  const { token } = await params, sp = await searchParams;
  const s = await klientLies(token);
  const c = s.clients.find(x => x.access_token === token);
  if (!c) notFound();
  const ap = assignedPrograms(s, c.id);
  const msgs = s.messages.filter(m => m.client_id === c.id);
  // Assessment nach Doc 75 v2.0 ersetzt das frühere Kurz-Onboarding (Onboarding.tsx bleibt als Vorversion im Repo).
  const assessment = s.assessments.find(x => x.client_id === c.id);
  const vorname = c.name.split(" ")[0];
  // Der Einstieg blockiert nie: ohne Einwilligung nur umsehen (nichts wird gespeichert), danach immer die Tagesansicht, die Fragen liegen daneben.
  if (!assessment || (assessment.status === "in_arbeit" && !assessment.e0.einwilligung)) {
    if (sp.umsehen) return <Umsehen token={token} vorname={vorname} mitProgramm={ap.length > 0} />;
    redirect("/k/" + token + "/assessment");
  }
  const zeit = zeitFuer(s, c.id);
  const plan = naechsteAktion(ap, s.step_completions, c.id, zeit);
  const wiederkehrend = hatWiederkehrende(ap);
  const weg = new Set((await rueckzuege(s)).filter(x => !x.anfrage).map(x => x.id));
  const planIn = plan && ap.find(x => x.program.id === plan.programId)?.program;
  // Wetter, Tageslicht und freie Zeit tauschen höchstens den Schritt dieser Karte, nie die Journey (Doc 103, P14).
  const ort = wetterErlaubt(assessment), lage = ort && lageFuer(ort, await wetterFuer(ort, zeit.jetzt), zeit), frei = freieZeit(s.freie_zeit, c.id, zeit);
  const wahl = plan && planIn ? waehle(planIn.steps.find(st => st.id === plan.stepId)!, faelligeSchritte(planIn, s.step_completions, c.id, zeit), {
    lage, frei, zeit, angaben: assessment, alarm: assessment.ausgangslage === "alarm" || (assessment.belastung ?? 0) >= ALARM_SCHWELLE,
    gesperrt: new Set([...planIn.steps.filter(st => st.kdb && weg.has(st.kdb.id)).map(st => st.id), ...abgleichFuer(s, c.id, planIn.steps).filter(x => x.art === "treffer").map(x => x.stepId)]),
  }) : null;
  const jetzt = wahl?.schritt ?? null, next = planIn && jetzt ? alsAktion(planIn, jetzt) : null;
  const satzJetzt = planIn && jetzt ? wennDannFuer(s, c.id, planIn.id, jetzt) : null;
  const fortschrittHref = "/k/" + token + "/fortschritt";
  return (
    <>
      <NeuerTag tag={tagVon(zeit.jetzt, zeit.zone)} zone={zeit.zone} />
      {assessment.e0.widerrufen_am && <p className="warn" role="status" data-testid="ohne-einwilligung">Du hast deine Einwilligung widerrufen. Arcava speichert gerade nichts. <a href={"/k/" + token + "/teilen#einwilligung"}>Ändern</a></p>}
      <nav className={"top " + styles.top}>
        <span className="brand">Arcava</span>
        <span>Hallo {vorname}</span>
        <a className={styles.navLink} href={fortschrittHref}>Fortschritt</a>
        <a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a>
      </nav>
      <main className="shell">
        {sp.hilfe && <Hilfe ids={sp.hilfe} texte={(await kdbLesen(false)).daten.notfall} coach={false} da={sp.da} />}
        {sp.schwer && <section className="card" role="status" data-testid="schwer" style={{ marginBottom: "1.25rem" }}><p><strong>Das klingt schwer.</strong> Unter <a href={"/k/" + token + "/akut"}>Akut</a> findest du etwas für jetzt. Zum Reden, rund um die Uhr und kostenlos: <a href="tel:08001110111">0800 111 0 111</a>. In Gefahr: <a href="tel:112">112</a>.</p><p className="muted" style={{ margin: 0 }}>Dein Coach sieht diese Antwort nicht. Möchtest du, dass er es weiß, schreib ihm weiter unten.</p></section>}
        {ap.length > 0 && (
          <section className={"card " + styles.naechstes} data-testid="als-naechstes" aria-labelledby="als-naechstes">
            <h1 id="als-naechstes">Als Nächstes</h1>
            {wahl && !jetzt ? <p data-testid="heute-voll">{wahl.grund}</p> : next ? (
              <>
                {wahl?.grund && <p className="muted" data-testid="warum-dieser">{wahl.grund}{wahl.statt && " „" + wahl.statt + "“ steht weiter unten."}</p>}
                <p className={styles.schrittTitel}>{next.title}</p>
                <div className={styles.zeile}>
                  <span className="muted" data-testid="naechstes-woher">{next.programTitle}{next.phaseTitle && ", Phase „" + next.phaseTitle + "“"}</span>
                  <span className="pill">{kadenzText(next.cadence, next.pro_woche)}</span>
                  {next.minutes != null && <span className="pill">{next.minutes} Min</span>}
                </div>
                {jetzt && <Anleitung st={jetzt} />}
                {satzJetzt && <p className={styles.eintrag} style={{ marginBottom: ".8rem" }} data-testid="naechstes-satz"><strong>Dein Satz:</strong> {satz(satzJetzt)}</p>}
                {jetzt?.kdb && weg.has(jetzt.kdb.id) && <QuelleWeg />}
                <form action={setStepDone}>
                  <input type="hidden" name="token" value={token} />
                  <input type="hidden" name="program_id" value={next.programId} />
                  <input type="hidden" name="step_id" value={next.stepId} />
                  <input type="hidden" name="done" value="1" />
                  <ErledigtKnopf stand={next.stepId} className={styles.knopf} testId="naechstes-erledigt">Als erledigt markieren</ErledigtKnopf>
                </form>
              </>
            ) : hatSchritte(ap) ? (
              <>
                <p data-testid="alles-erledigt">{wiederkehrend ? "Für heute ist alles erledigt. Gut gemacht." : "Alles erledigt. Gut gemacht."}</p>
                <a className={"btn " + styles.knopf} href={fortschrittHref} data-testid="link-fortschritt">Zum Fortschritt</a>
              </>
            ) : (
              <p className="empty" data-testid="ohne-schritte">Dein Programm hat noch keine Schritte.</p>
            )}
            {plan && <FreieZeitWahl token={token} frei={frei} />}
            {lage && <WetterZeile lage={lage} zone={zeit.zone} />}
          </section>
        )}
        <Fenster s={s} clientId={c.id} token={token} />
        <p style={{ margin: "0 0 1.25rem" }}><a className={"btn " + styles.knopf} href={"/k/" + token + "/reize"} data-testid="link-reize">Kurz innehalten</a> <span className="muted">Bevor du zum Handy oder Kaffee greifst.</span></p>
        {ap.length === 0 && <ErsterTag a={assessment} vorname={vorname} />}
        {assessment.status === "in_arbeit" && <Weitermachen s={s} a={assessment} token={token} />}
        {offeneWahl(s.lernwahlen, c.id).filter(w => !w.gewaehlt).map(w => <section key={w.id} className="card" data-testid="wahl-offen" style={{ marginBottom: "1.25rem" }}><h2>{w.titel} lernen</h2><p>Dein Coach stellt dir {w.karten.length} Methoden zur Wahl.</p><a className={"btn " + styles.knopf} href={"/k/" + token + "/lernen"}>Vergleichen und wählen</a></section>)}
        <Heute s={s} clientId={c.id} token={token} />
        <div className="grid">
          {ap.length > 0 && <section>
            {ap.map(({ program }) => {
              const pr = progressFor(s, c.id, program);
              const open = faelligerSchritt(program, s.step_completions, c.id, zeit);
              const schritt = (st: Step) => {
                const r = rhythmusFuer(st.cadence, abschluesseFuer(s.step_completions, c.id, program.id, st.id), zeit, st.pro_woche);
                const isDone = r.erledigt;
                return (
                  <article key={st.id} id={"s:" + program.id + ":" + st.id} className={"card step" + (isDone ? " is-done" : "")}>
                    <h2>{program.steps.indexOf(st) + 1}. {st.title} <span className="pill">{kadenzText(st.cadence, st.pro_woche)}</span> {st.minutes && <span className="pill">{st.minutes} Min</span>}</h2>
                    <Anleitung st={st} />
                    {st.kdb && weg.has(st.kdb.id) && <QuelleWeg />}
                    <Material s={s} url={st.video_url} title={st.title} />
                    {istWiederkehrend(st.cadence) && <Woche cadence={st.cadence} r={r} />}
                    {isDone && !r.ruecknehmbar ? (
                      <p className={styles.bleibt} data-testid="bleibt-erledigt">{ERLEDIGT[st.cadence]} <span className="muted">Mehrere Male gemacht, das bleibt gespeichert.</span></p>
                    ) : <form action={setStepDone}>
                      <input type="hidden" name="token" value={token} />
                      <input type="hidden" name="program_id" value={program.id} />
                      <input type="hidden" name="abschluss" value={r.ruecknehmbar?.completed_at ?? ""} />
                      <input type="hidden" name="step_id" value={st.id} />
                      <input type="hidden" name="done" value={isDone ? "0" : "1"} />
                      <ErledigtKnopf stand={isDone ? "erledigt" : "offen"} className={(isDone ? "done " : "") + styles.knopf}>{isDone ? ERLEDIGT[st.cadence] : "Als erledigt markieren"}</ErledigtKnopf>
                    </form>}
                    {isDone && (
                        <div className="ratings">
                          <span className="muted">Wie war es?</span>
                          {([["leicht", "Leicht"], ["passend", "Passend"], ["zu_viel", "Zu viel"]] as const).map(([v, l]) => (
                            <form key={v} action={rateStep}>
                              <input type="hidden" name="token" value={token} />
                              <input type="hidden" name="program_id" value={program.id} />
                              <input type="hidden" name="step_id" value={st.id} />
                              <input type="hidden" name="abschluss" value={r.letzter?.completed_at ?? ""} />
                              <input type="hidden" name="rating" value={v} />
                              <button type="submit" className={(r.letzter?.rating === v ? "" : "ghost ") + styles.knopf}>{l}</button>
                            </form>
                          ))}
                        </div>
                    )}
                    <Vorbereiten s={s} clientId={c.id} token={token} programId={program.id} st={st} />
                    <SchrittNotizen s={s} clientId={c.id} token={token} programId={program.id} st={st} />
                    <SchrittTeilen token={token} programId={program.id} stepId={st.id} geteilt={istGeteilt(s.steps_nicht_geteilt, c.id, program.id, st.id)} />
                  </article>
                );
              };
              return (
                <div key={program.id}>
                  <div className="card">
                    <h1>{program.title}</h1>
                    {program.description && <p>{program.description}</p>}
                    <div className="bar"><span style={{ width: pr.percent + "%" }} /></div>
                    <p className="muted">{pr.count} von {pr.total} Schritten erledigt{open ? " · Als Nächstes: " + open.title : pr.total ? (wiederkehrend ? " · Für heute alles erledigt" : " · Alles erledigt") : ""}</p>
                  </div>
                  {!hatGliederung(program) ? program.steps.map(schritt) : phasenFuer(program, pr.done).map((ph, i) => (
                    <details key={ph.phase.id} className={styles.phase} open={ph.stand !== "spaeter"} data-testid="klient-phase" data-stand={ph.stand}>
                      <summary>
                        <span className={styles.phaseTitel}><span aria-hidden="true">{STAND[ph.stand][0]}</span> Phase {i + 1}: {ph.phase.title}</span>
                        <span className="muted">{STAND[ph.stand][1]}, {ph.count} von {ph.steps.length} erledigt</span>
                      </summary>
                      {ph.phase.goal && <p className="muted">{ph.phase.goal}</p>}
                      {ph.steps.map(schritt)}
                    </details>
                  ))}
                </div>
              );
            })}
          </section>}
          <section className="card" aria-labelledby="chat">
            <h2 id="chat">Nachricht an deinen Coach</h2>
            <div className="chat">
              {msgs.length === 0 && <p className="muted">Noch keine Nachrichten.</p>}
              {msgs.map(m => (
                <div key={m.id} className={"bubble " + (m.author === "client" ? "me" : "them")}>
                  {m.step && <strong className="bezug">Zu „{m.step.title}“</strong>}{m.body}<small>{m.author === "client" ? "Du" : "Coach"} · {fmt(m.sent_at)}</small>
                </div>
              ))}
            </div>
            <form action={sendClientMessage} className="stack">
              <input type="hidden" name="eingabe_id" value={newId()} />
              <input type="hidden" name="token" value={token} />
              <textarea name="body" required placeholder="Frage oder kurze Rückmeldung" />
              <p className="muted" style={{ margin: 0 }}>Sprechen geht auch: mit dem Mikrofon auf deiner Handytastatur.</p>
              <button type="submit" className={styles.knopf}>Senden</button>
            </form>
          </section>
        </div>
        <FuerDich token={token} lernen={offeneWahl(s.lernwahlen, c.id).length > 0} ziele={bestaetigteZiele(assessment)} />
      </main>
    </>
  );
}
