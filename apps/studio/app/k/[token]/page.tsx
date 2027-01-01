import { notFound, redirect } from "next/navigation";
import { rateStep, sendClientMessage, setStepDone } from "../../actions";
import { assignedPrograms, kadenzText, newId, progressFor, read, type Step } from "@/lib/store";
import { hatGliederung, hatSchritte, naechsteAktion, phasenFuer, type PhasenStand } from "@/lib/fortschritt";
import { bestaetigteZiele } from "@/lib/gespraech";
import { Video } from "../../video";
import { ErledigtKnopf } from "./ErledigtKnopf";
import { ErsterTag, Umsehen, Weitermachen } from "./Einstieg";
import { Heute } from "./Heute";
import { FuerDich } from "./FuerDich";
import { SchrittNotizen } from "./SchrittNotizen";
import styles from "./klient.module.css";

export const dynamic = "force-dynamic";

const STAND: Record<PhasenStand, [string, string]> = { geschafft: ["✓", "geschafft"], jetzt: ["●", "jetzt dran"], spaeter: ["○", "kommt danach"] };

const fmt = (iso: string) => new Date(iso).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });

export default async function ClientHome({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ umsehen?: string }> }) {
  const { token } = await params;
  const s = await read();
  const c = s.clients.find(x => x.access_token === token);
  if (!c) notFound();
  const ap = assignedPrograms(s, c.id);
  const msgs = s.messages.filter(m => m.client_id === c.id);
  // Assessment nach Doc 75 v2.0 ersetzt das frühere Kurz-Onboarding (Onboarding.tsx bleibt als Vorversion im Repo).
  const assessment = s.assessments.find(x => x.client_id === c.id);
  const vorname = c.name.split(" ")[0];
  // Der Einstieg blockiert nie: ohne Einwilligung nur umsehen (nichts wird gespeichert), danach immer die Tagesansicht, die Fragen liegen daneben.
  if (!assessment || (assessment.status === "in_arbeit" && !assessment.e0.einwilligung)) {
    if ((await searchParams).umsehen) return <Umsehen token={token} vorname={vorname} mitProgramm={ap.length > 0} />;
    redirect("/k/" + token + "/assessment");
  }
  const next = naechsteAktion(ap, s.step_completions, c.id);
  const fortschrittHref = "/k/" + token + "/fortschritt";
  return (
    <>
      <nav className={"top " + styles.top}>
        <span className="brand">Arcava</span>
        <span>Hallo {vorname}</span>
        <a className={styles.navLink} href={fortschrittHref}>Fortschritt</a>
        <a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a>
      </nav>
      <main className="shell">
        {ap.length > 0 && (
          <section className={"card " + styles.naechstes} data-testid="als-naechstes" aria-labelledby="als-naechstes">
            <h1 id="als-naechstes">Als Nächstes</h1>
            {next ? (
              <>
                <p className={styles.schrittTitel}>{next.title}</p>
                <div className={styles.zeile}>
                  <span className="muted" data-testid="naechstes-woher">{next.programTitle}{next.phaseTitle && ", Phase „" + next.phaseTitle + "“"}</span>
                  <span className="pill">{kadenzText(next.cadence)}</span>
                  {next.minutes != null && <span className="pill">{next.minutes} Min</span>}
                </div>
                {next.body && <p>{next.body}</p>}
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
                <p data-testid="alles-erledigt">Alles erledigt. Gut gemacht.</p>
                <a className={"btn " + styles.knopf} href={fortschrittHref} data-testid="link-fortschritt">Zum Fortschritt</a>
              </>
            ) : (
              <p className="empty" data-testid="ohne-schritte">Dein Programm hat noch keine Schritte.</p>
            )}
          </section>
        )}
        {ap.length === 0 && <ErsterTag a={assessment} vorname={vorname} />}
        {assessment.status === "in_arbeit" && <Weitermachen s={s} a={assessment} token={token} />}
        <Heute s={s} clientId={c.id} token={token} />
        <div className="grid">
          {ap.length > 0 && <section>
            {ap.map(({ program }) => {
              const pr = progressFor(s, c.id, program);
              const open = program.steps.find(st => !pr.done.has(st.id));
              const schritt = (st: Step) => {
                const isDone = pr.done.has(st.id);
                return (
                  <article key={st.id} className={"card step" + (isDone ? " is-done" : "")}>
                    <h2>{program.steps.indexOf(st) + 1}. {st.title} <span className="pill">{kadenzText(st.cadence)}</span> {st.minutes && <span className="pill">{st.minutes} Min</span>}</h2>
                    {st.body && <p>{st.body}</p>}
                    <Video url={st.video_url} title={st.title} />
                    <form action={setStepDone}>
                      <input type="hidden" name="token" value={token} />
                      <input type="hidden" name="program_id" value={program.id} />
                      <input type="hidden" name="step_id" value={st.id} />
                      <input type="hidden" name="done" value={isDone ? "0" : "1"} />
                      <ErledigtKnopf stand={isDone ? "erledigt" : "offen"} className={(isDone ? "done " : "") + styles.knopf}>{isDone ? "Erledigt ✓" : "Als erledigt markieren"}</ErledigtKnopf>
                    </form>
                    {isDone && (() => {
                      const comp = s.step_completions.find(x => x.client_id === c.id && x.program_id === program.id && x.step_id === st.id);
                      return (
                        <div className="ratings">
                          <span className="muted">Wie war es?</span>
                          {([["leicht", "Leicht"], ["passend", "Passend"], ["zu_viel", "Zu viel"]] as const).map(([v, l]) => (
                            <form key={v} action={rateStep}>
                              <input type="hidden" name="token" value={token} />
                              <input type="hidden" name="program_id" value={program.id} />
                              <input type="hidden" name="step_id" value={st.id} />
                              <input type="hidden" name="rating" value={v} />
                              <button type="submit" className={(comp?.rating === v ? "" : "ghost ") + styles.knopf}>{l}</button>
                            </form>
                          ))}
                        </div>
                      );
                    })()}
                    <SchrittNotizen s={s} clientId={c.id} token={token} programId={program.id} st={st} />
                  </article>
                );
              };
              return (
                <div key={program.id}>
                  <div className="card">
                    <h1>{program.title}</h1>
                    {program.description && <p>{program.description}</p>}
                    <div className="bar"><span style={{ width: pr.percent + "%" }} /></div>
                    <p className="muted">{pr.count} von {pr.total} Schritten erledigt{open ? " · Als Nächstes: " + open.title : pr.total ? " · Alles erledigt" : ""}</p>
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
              <button type="submit" className={styles.knopf}>Senden</button>
            </form>
          </section>
        </div>
        <FuerDich token={token} ziele={bestaetigteZiele(assessment)} />
      </main>
    </>
  );
}
