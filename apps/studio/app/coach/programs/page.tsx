import Link from "next/link";
import { createProgram } from "../../actions";
import { read } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function Programs() {
  const s = await read();
  return (
    <div className="grid">
      <section className="card" aria-labelledby="p">
        <h1 id="p">Programme</h1>
        {s.programs.length === 0 ? (
          <p className="empty">Noch kein Programm. Lege rechts eins an und füge Schritte mit Video hinzu.</p>
        ) : (
          <ul className="list">
            {s.programs.map(p => (
              <li key={p.id}>
                <div>
                  <Link href={"/coach/programs/" + p.id}><strong>{p.title}</strong></Link>
                  <div className="muted">{p.description}</div>
                </div>
                <span className="pill">{p.steps.length} Schritte</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="card" aria-labelledby="np">
        <h2 id="np">Programm anlegen</h2>
        <form action={createProgram} className="stack">
          <label>Titel<input name="title" required placeholder="z. B. 8 Wochen Klarheit" /></label>
          <label>Worum geht es<textarea name="description" placeholder="Ein bis zwei Sätze für den Klienten" /></label>
          <button type="submit">Programm anlegen</button>
        </form>
      </section>
    </div>
  );
}
