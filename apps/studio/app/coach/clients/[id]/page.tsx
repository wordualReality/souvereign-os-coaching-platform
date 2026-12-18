import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { assignProgram, sendCoachMessage } from "../../../actions";
import { assignedPrograms, progressFor, read } from "@/lib/store";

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
                          <span className="pill">{comp ? "erledigt " + fmt(comp.completed_at) : "offen"}</span>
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
        <section className="card" aria-labelledby="chat">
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
        </section>
      </div>
    </>
  );
}
