import { notFound } from "next/navigation";
import { rateStep, sendClientMessage, toggleStep } from "../../actions";
import { AREAS, assignedPrograms, progressFor, read } from "@/lib/store";
import { Onboarding } from "./Onboarding";
import { Video } from "../../video";

export const dynamic = "force-dynamic";

const fmt = (iso: string) => new Date(iso).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });

export default async function ClientHome({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await read();
  const c = s.clients.find(x => x.access_token === token);
  if (!c) notFound();
  const ap = assignedPrograms(s, c.id);
  const msgs = s.messages.filter(m => m.client_id === c.id);
  const onboarded = s.onboarding_sessions.some(o => o.client_id === c.id);
  if (!onboarded) {
    return (
      <>
        <nav className="top"><span className="brand">Arcava</span><span>Erste Schritte</span></nav>
        <main className="shell" style={{ maxWidth: "40rem" }}>
          <Onboarding token={token} name={c.name.split(" ")[0]} goal={c.goal} areas={AREAS.map(a => ({ key: a.key, label: a.label }))} />
        </main>
      </>
    );
  }
  return (
    <>
      <nav className="top"><span className="brand">Arcava</span><span>Hallo {c.name.split(" ")[0]}</span><a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a></nav>
      <main className="shell">
        <div className="grid">
          <section>
            {ap.length === 0 && (
              <div className="card"><h1>Willkommen</h1><p className="empty">Dein Coach stellt gerade dein Programm zusammen. Schau bald wieder vorbei.</p></div>
            )}
            {ap.map(({ program }) => {
              const pr = progressFor(s, c.id, program);
              const next = program.steps.find(st => !pr.done.has(st.id));
              return (
                <div key={program.id}>
                  <div className="card">
                    <h1>{program.title}</h1>
                    {program.description && <p>{program.description}</p>}
                    <div className="bar"><span style={{ width: pr.percent + "%" }} /></div>
                    <p className="muted">{pr.count} von {pr.total} Schritten erledigt{next ? " · Als Nächstes: " + next.title : " · Alles erledigt"}</p>
                  </div>
                  {program.steps.map((st, i) => {
                    const isDone = pr.done.has(st.id);
                    return (
                      <article key={st.id} className={"card step" + (isDone ? " is-done" : "")}>
                        <h2>{i + 1}. {st.title} {st.minutes && <span className="pill">{st.minutes} Min</span>}</h2>
                        {st.body && <p>{st.body}</p>}
                        <Video url={st.video_url} title={st.title} />
                        <form action={toggleStep}>
                          <input type="hidden" name="token" value={token} />
                          <input type="hidden" name="program_id" value={program.id} />
                          <input type="hidden" name="step_id" value={st.id} />
                          <button type="submit" className={isDone ? "done" : ""}>{isDone ? "Erledigt ✓" : "Als erledigt markieren"}</button>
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
                                  <button type="submit" className={comp?.rating === v ? "" : "ghost"}>{l}</button>
                                </form>
                              ))}
                            </div>
                          );
                        })()}
                      </article>
                    );
                  })}
                </div>
              );
            })}
          </section>
          <section className="card" aria-labelledby="chat">
            <h2 id="chat">Nachricht an deinen Coach</h2>
            <div className="chat">
              {msgs.length === 0 && <p className="muted">Noch keine Nachrichten.</p>}
              {msgs.map(m => (
                <div key={m.id} className={"bubble " + (m.author === "client" ? "me" : "them")}>
                  {m.body}<small>{m.author === "client" ? "Du" : "Coach"} · {fmt(m.sent_at)}</small>
                </div>
              ))}
            </div>
            <form action={sendClientMessage} className="stack">
              <input type="hidden" name="token" value={token} />
              <textarea name="body" required placeholder="Frage oder kurze Rückmeldung" />
              <button type="submit">Senden</button>
            </form>
          </section>
        </div>
      </main>
    </>
  );
}
