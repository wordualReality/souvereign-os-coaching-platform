import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "../actions";
import { assignedPrograms, progressFor, read } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function CoachHome() {
  const s = await read();
  if (!s.coach_profile) redirect("/coach/profil");
  return (
    <div className="grid">
      <section className="card" aria-labelledby="k">
        <h1 id="k">Meine Klienten</h1>
        {s.clients.length === 0 ? (
          <p className="empty">Noch keine Klienten. Lege rechts den ersten an.</p>
        ) : (
          <ul className="list">
            {s.clients.map(c => {
              const ap = assignedPrograms(s, c.id);
              const first = ap[0];
              const p = first ? progressFor(s, c.id, first.program) : null;
              const as = s.assessments.find(o => o.client_id === c.id);
              const unread = s.messages.filter(m => m.client_id === c.id).at(-1)?.author === "client";
              return (
                <li key={c.id}>
                  <div>
                    <Link href={"/coach/clients/" + c.id}><strong>{c.name}</strong></Link>
                    <div className="muted">{first ? first.program.title : "Kein Programm zugewiesen"}</div>
                  </div>
                  {(!as || as.status === "in_arbeit") && <span className="pill">Assessment offen</span>}
                  {as?.status === "abgeschlossen" && <span className="pill S">Assessment auswerten</span>}
                  {s.acute_uses.some(u => u.client_id === c.id && !u.seen_by_coach) && <span className="pill S">Akut genutzt</span>}
                  {unread && <span className="pill">Neue Nachricht</span>}
                  {p && (
                    <div title={p.count + " von " + p.total + " Schritten"}>
                      <div className="bar"><span style={{ width: p.percent + "%" }} /></div>
                      <div className="muted">{p.count}/{p.total} erledigt</div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="card" aria-labelledby="n">
        <h2 id="n">Klient anlegen</h2>
        <form action={createClient} className="stack">
          <label>Name<input name="name" required placeholder="z. B. Lena Hoffmann" /></label>
          <label>E-Mail<input name="email" type="email" placeholder="optional" /></label>
          <label>Anliegen in einem Satz<textarea name="goal" placeholder="Was will die Person in 8 Wochen anders haben?" /></label>
          <button type="submit">Klient anlegen</button>
        </form>
      </section>
    </div>
  );
}
