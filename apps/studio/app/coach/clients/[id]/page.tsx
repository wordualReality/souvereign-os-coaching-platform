import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { assignProgram, markAcuteSeen, resetOnboarding, sendCoachMessage } from "../../../actions";
import { AREAS, areaPhase, assignedPrograms, progressFor, read } from "@/lib/store";

export const dynamic = "force-dynamic";

const fmt = (iso: string) => new Date(iso).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await read();
  const c = s.clients.find(x => x.id === id);
  if (!c) notFound();
  const h = await headers();
  const link = (h.get("x-forwarded-proto") ?? "http") + "://" + (h.get("host") ?? "localhost:3100") + "/k/" + c.access_token;
  const ap = assignedPrograms(s, c.id);
  const open = s.programs.filter(p => !ap.some(a => a.program.id === p.id));
  const msgs = s.messages.filter(m => m.client_id === c.id);
  const ob = s.onboarding_sessions.find(o => o.client_id === c.id);
  const label = (k: string) => AREAS.find(a => a.key === k)?.label ?? k;
  const uses = s.acute_uses.filter(u => u.client_id === c.id).reverse();
  const RL: Record<string, string> = { leicht: "leicht", passend: "passend", zu_viel: "zu viel" };
  return (
    <>
      <p className="muted"><Link href="/coach">Klienten</Link> / {c.name}</p>
      <div className="grid">
        <section>
          <div className="card">
            <h1>{c.name}</h1>
            {c.email && <p className="muted">{c.email}</p>}
            {c.goal && <p><strong>Anliegen:</strong> {c.goal}</p>}
            <p className="muted">Persönlicher Link für den Klienten:</p>
            <p className="copy" data-testid="client-link">{link}</p>
            <a className="btn" href={"/k/" + c.access_token} target="_blank" rel="noreferrer">Als Klient ansehen</a>
          </div>
          <div className="card" aria-labelledby="ob">
            <h2 id="ob">Assessment</h2>
            {!ob ? (
              <p className="empty">Noch nicht ausgefüllt. {c.name.split(" ")[0]} startet damit automatisch beim ersten Öffnen des Links.</p>
            ) : (
              <>
                <p className="muted">Ausgefüllt {fmt(ob.completed_at)} · {ob.daily_minutes} Min pro Tag · {ob.best_time} · Unterstützung: {ob.support_style}</p>
                {ob.wish && <p><strong>Wunsch:</strong> {ob.wish}</p>}
                <p><strong>Fokus:</strong> {ob.focus_areas.length ? ob.focus_areas.map(label).join(", ") : "keiner gewählt"}</p>
                <div className="areas">
                  <div className="arearow muted"><span>Bereich</span><span>Zufriedenheit</span><span>Last</span><span>Phase</span></div>
                  {[...ob.areas].sort((a, b) => (areaPhase(a) === "S" ? 0 : 1) - (areaPhase(b) === "S" ? 0 : 1) || a.satisfaction - b.satisfaction).map(a => (
                    <div key={a.key} className="arearow" title={a.note}>
                      <span>{label(a.key)}{ob.focus_areas.includes(a.key) ? " ★" : ""}</span>
                      <div className="bar"><span style={{ width: a.satisfaction * 10 + "%" }} /></div>
                      <span>{a.load} von 5</span>
                      <span className={"pill " + areaPhase(a)}>{areaPhase(a)}</span>
                    </div>
                  ))}
                </div>
                <p className="muted">S heißt stabilisieren (Zufriedenheit bis 3 oder Last ab 4), zuerst angehen. W heißt wachsen. ★ = Fokus des Klienten.</p>
                {ob.areas.some(a => a.note) && (
                  <ul className="list">{ob.areas.filter(a => a.note).map(a => <li key={a.key}><span><strong>{label(a.key)}:</strong> {a.note}</span></li>)}</ul>
                )}
                <form action={resetOnboarding}>
                  <input type="hidden" name="client_id" value={c.id} />
                  <button type="submit" className="ghost">Assessment neu anfordern</button>
                </form>
              </>
            )}
          </div>
          <div className="card">
            <h2>Programme und Fortschritt</h2>
            {ap.length === 0 && <p className="empty">Noch kein Programm zugewiesen.</p>}
            {ap.map(({ program }) => {
              const pr = progressFor(s, c.id, program);
              return (
                <div key={program.id} style={{ marginBottom: "1rem" }}>
                  <h3>{program.title} <span className="pill">{pr.count}/{pr.total}</span></h3>
                  <div className="bar"><span style={{ width: pr.percent + "%" }} /></div>
                  <ul className="list">
                    {program.steps.map(st => {
                      const comp = s.step_completions.find(x => x.client_id === c.id && x.program_id === program.id && x.step_id === st.id);
                      return (
                        <li key={st.id}>
                          <span>{st.title}</span>
                          <span className="pill">{comp ? "erledigt " + fmt(comp.completed_at) + (comp.rating ? " · " + RL[comp.rating] : "") : "offen"}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
            {open.length > 0 ? (
              <form action={assignProgram} className="row">
                <input type="hidden" name="client_id" value={c.id} />
                <label>Programm zuweisen
                  <select name="program_id" required defaultValue="">
                    <option value="" disabled>Programm wählen</option>
                    {open.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
                  </select>
                </label>
                <button type="submit" style={{ flex: "0 0 auto" }}>Zuweisen</button>
              </form>
            ) : s.programs.length === 0 ? (
              <p className="muted">Lege zuerst unter <Link href="/coach/programs">Programme</Link> ein Programm an.</p>
            ) : null}
          </div>
        </section>
        <section>
        {uses.length > 0 && (
          <div className="card" aria-labelledby="ak" style={{ marginBottom: "1.25rem" }}>
            <h2 id="ak">Akut-Nutzungen</h2>
            <ul className="list">
              {uses.map(u => (
                <li key={u.id}>
                  <span>
                    <strong>{s.acute_protocols.find(p => p.id === u.protocol_id)?.title ?? "Protokoll"}</strong>
                    <span className="muted"> · {fmt(u.started_at)}</span>
                    {u.note && <><br />{u.note}</>}
                  </span>
                  <span className={"pill" + (u.seen_by_coach ? "" : " S")}>{u.before} → {u.after ?? "abgebrochen"}</span>
                </li>
              ))}
            </ul>
            {uses.some(u => !u.seen_by_coach) && (
              <form action={markAcuteSeen}>
                <input type="hidden" name="client_id" value={c.id} />
                <button type="submit" className="ghost">Gesehen</button>
              </form>
            )}
          </div>
        )}
        <div className="card" aria-labelledby="chat">
          <h2 id="chat">Nachrichten</h2>
          <div className="chat">
            {msgs.length === 0 && <p className="muted">Noch keine Nachrichten.</p>}
            {msgs.map(m => (
              <div key={m.id} className={"bubble " + (m.author === "coach" ? "me" : "them")}>
                {m.body}<small>{m.author === "coach" ? "Du" : c.name} · {fmt(m.sent_at)}</small>
              </div>
            ))}
          </div>
          <form action={sendCoachMessage} className="stack">
            <input type="hidden" name="client_id" value={c.id} />
            <textarea name="body" required placeholder={"Nachricht an " + c.name} />
            <button type="submit">Senden</button>
          </form>
        </div>
        </section>
      </div>
    </>
  );
}
