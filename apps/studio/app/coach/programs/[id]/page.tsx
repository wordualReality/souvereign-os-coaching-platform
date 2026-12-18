import Link from "next/link";
import { notFound } from "next/navigation";
import { addStep, removeStep } from "../../../actions";
import { read } from "@/lib/store";
import { Video } from "../../../video";

export const dynamic = "force-dynamic";

export default async function ProgramPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await read();
  const p = s.programs.find(x => x.id === id);
  if (!p) notFound();
  return (
    <>
      <p className="muted"><Link href="/coach/programs">Programme</Link> / {p.title}</p>
      <div className="grid">
        <section aria-labelledby="t">
          <div className="card">
            <h1 id="t">{p.title}</h1>
            <p className="muted">{p.description}</p>
          </div>
          {p.steps.length === 0 && <div className="card"><p className="empty">Noch keine Schritte.</p></div>}
          {p.steps.map((st, i) => (
            <article key={st.id} className="card step">
              <h3>{i + 1}. {st.title} {st.minutes && <span className="pill">{st.minutes} Min</span>}</h3>
              {st.body && <p>{st.body}</p>}
              <Video url={st.video_url} title={st.title} />
              <form action={removeStep}>
                <input type="hidden" name="program_id" value={p.id} />
                <input type="hidden" name="step_id" value={st.id} />
                <button className="ghost" type="submit">Schritt entfernen</button>
              </form>
            </article>
          ))}
        </section>
        <section className="card" aria-labelledby="ns">
          <h2 id="ns">Schritt hinzufügen</h2>
          <form action={addStep} className="stack">
            <input type="hidden" name="program_id" value={p.id} />
            <label>Titel<input name="title" required placeholder="z. B. Woche 1: Bestandsaufnahme" /></label>
            <label>Anleitung<textarea name="body" placeholder="Was soll der Klient tun?" /></label>
            <label>YouTube-Link<input name="video_url" placeholder="https://youtu.be/..." /></label>
            <label>Dauer in Minuten<input name="minutes" type="number" min="1" placeholder="15" /></label>
            <button type="submit">Schritt hinzufügen</button>
          </form>
        </section>
      </div>
    </>
  );
}
