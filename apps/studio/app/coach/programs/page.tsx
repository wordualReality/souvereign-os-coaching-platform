import Link from "next/link";
import { createProgram } from "../../actions";
import { coachLies } from "@/lib/zugriff";
import { leseStufe, STUFEN, STUFEN_NAMEN } from "@/lib/stand";
import styles from "./journey.module.css";

export const dynamic = "force-dynamic";

const zahl = (n: number, eins: string, viele: string) => n + " " + (n === 1 ? eins : viele);

export default async function Journeys({ searchParams }: { searchParams: Promise<{ stufe?: string }> }) {
  const roh = (await searchParams).stufe, filter = roh === "offen" ? "offen" : leseStufe(roh);
  const s = await coachLies();
  // Eine Zeile je Journey. Gibt es nur einen Entwurf, zählt sein Inhalt, sonst die neueste Version.
  const zeilen = [
    ...s.programs.map(p => ({ id: p.id, inhalt: p, stufe: p.stufe ?? null, version: p.version, entwurf: s.journey_drafts.some(d => d.journey_id === p.id) })),
    ...s.journey_drafts.filter(d => !s.programs.some(p => p.id === d.journey_id)).map(d => ({ id: d.journey_id, inhalt: d, stufe: d.stufe ?? null, version: null, entwurf: true })),
  ];
  const passt = (f: string | null) => zeilen.filter(z => !f || (z.stufe ?? "offen") === f);
  const gezeigt = passt(filter);
  const wahl = [[null, "Alle"], ...STUFEN.map(x => [x, STUFEN_NAMEN[x]]), ["offen", "Noch nicht eingeordnet"]] as [string | null, string][];
  return (
    <div className="grid">
      <section className="card" aria-labelledby="p">
        <h1 id="p">Journeys</h1>
        {zeilen.length > 0 && <nav className="chips" aria-label="Nach Stufe filtern" data-testid="stufen-filter" style={{ margin: ".8rem 0" }}>
          {wahl.map(([v, l]) => <Link key={l} className={"chip" + (filter === v ? " on" : "")} aria-current={filter === v ? "true" : undefined} href={"/coach/programs" + (v ? "?stufe=" + v : "")}>{l} ({passt(v).length})</Link>)}
        </nav>}
        {zeilen.length > 0 && gezeigt.length === 0 && <p className="empty">In dieser Stufe hast du noch keine Journey.</p>}
        {zeilen.length === 0 ? (
          <p className="empty">Noch keine Journey. Leg die erste an und füge Phasen und Schritte hinzu.</p>
        ) : (
          <ul className={styles.liste} data-testid="journeys">
            {gezeigt.map(z => {
              const klienten = s.assignments.filter(a => a.program_id === z.id).length;
              return (
                <li key={z.id} className={styles.zeile}>
                  <div>
                    <Link href={"/coach/programs/" + z.id}><strong>{z.inhalt.title || "Ohne Titel"}</strong></Link>
                    <div className="muted">
                      {zahl(z.inhalt.phases.length, "Phase", "Phasen")}, {zahl(z.inhalt.steps.length, "Schritt", "Schritte")}
                      {klienten > 0 && ", " + zahl(klienten, "Klient", "Klienten")}
                    </div>
                  </div>
                  <span className={styles.kopf}>
                    {z.stufe && <span className="pill" data-testid="stufe">{STUFEN_NAMEN[z.stufe]}</span>}
                    {z.version !== null && <span className="pill">Version {z.version}</span>}
                    {z.entwurf && <span className={"pill " + styles.entwurf}>Entwurf</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="card" aria-labelledby="np">
        <h2 id="np">Journey anlegen</h2>
        <form action={createProgram} className="stack">
          <label>Titel<input name="title" required placeholder="z. B. 8 Wochen Klarheit" /></label>
          <label>Worum geht es<textarea name="description" placeholder="Ein bis zwei Sätze für den Klienten" /></label>
          <button type="submit">Journey anlegen</button>
        </form>
        <p className="muted">Sie startet als Entwurf. Klienten sehen sie erst, wenn du sie veröffentlichst und zuweist.</p>
      </section>
    </div>
  );
}
