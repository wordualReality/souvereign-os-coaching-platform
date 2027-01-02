import { notFound, redirect } from "next/navigation";
import { assignedPrograms, zeitFuer } from "@/lib/store";
import { klientLies } from "@/lib/zugriff";
import { fortschrittFuerKlient } from "@/lib/fortschritt";
import { VerlaufJeBereich } from "@/app/Verlauf";
import styles from "../klient.module.css";

export const dynamic = "force-dynamic";

const fmt = (iso: string) => new Date(iso).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });
const BEWERTUNG: Record<string, string> = { leicht: "Leicht", passend: "Passend", zu_viel: "Zu viel" };

export default async function FortschrittSeite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await klientLies(token);
  const c = s.clients.find(x => x.access_token === token);
  if (!c) notFound();
  const assessment = s.assessments.find(x => x.client_id === c.id);
  if (!assessment || (assessment.status === "in_arbeit" && !assessment.e0.einwilligung)) redirect("/k/" + token + "/assessment");
  const ap = assignedPrograms(s, c.id);
  const programme = fortschrittFuerKlient(ap, s.step_completions, c.id, zeitFuer(s, c.id));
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
        {programme.map(p => (
          <section key={p.programId} className={"card " + styles.programm} data-testid={"fortschritt-programm"} data-percent={p.percent}>
            <h2>{p.title}</h2>
            {p.ohneSchritte ? (
              <p className="empty" data-testid="fortschritt-ohne-schritte">Dieses Programm hat noch keine Schritte.</p>
            ) : (
              <>
                <p className={styles.anteil} data-testid="fortschritt-anteil">{p.percent} %</p>
                <div className="bar" aria-hidden="true"><span style={{ width: p.percent + "%" }} /></div>
                <p className="muted">{p.count} von {p.total} Schritten erledigt</p>
                {p.count === 0 && <p className="empty" data-testid="fortschritt-nichts">Noch nichts erledigt. Fang mit dem nächsten Schritt an.</p>}
                {p.percent === 100 && <p data-testid="fortschritt-alles">{p.wiederkehrend ? "Du hast jeden Schritt mindestens einmal gemacht. Was sich wiederholt, geht weiter." : "Alle Schritte sind erledigt."}</p>}
                <ul className={styles.meilen} data-testid="meilensteine">
                  {p.meilensteine.map(m => (
                    <li
                      key={m.percent}
                      className={styles.meile + (m.erreicht ? " " + styles.meileErreicht : "")}
                      data-testid={"meilenstein-" + m.percent}
                      data-erreicht={m.erreicht ? "ja" : "nein"}
                    >
                      <span className={styles.symbol} aria-hidden="true">{m.erreicht ? "✓" : "○"}</span>
                      {m.percent} %{m.erreicht ? ", erreicht" : ", offen"}
                    </li>
                  ))}
                </ul>
                {p.phasen.length > 0 && (
                  <ul className={styles.liste} data-testid="phasen-fortschritt">
                    {p.phasen.map(ph => (
                      <li key={ph.phase.id}>
                        <strong>{ph.phase.title}</strong>
                        <div className="bar" aria-hidden="true"><span style={{ width: (ph.count / ph.steps.length) * 100 + "%" }} /></div>
                        <span className="muted">{ph.count} von {ph.steps.length} erledigt</span>
                      </li>
                    ))}
                  </ul>
                )}
                {p.erledigt.length > 0 && (
                  <ul className={styles.liste} data-testid="erledigte-schritte">
                    {p.erledigt.map(st => (
                      <li key={st.stepId}>
                        <strong>{st.title}</strong>
                        <span className="muted">{st.tage > 1 ? "An " + st.tage + " Tagen, zuletzt " : ""}{fmt(st.completed_at)}</span>
                        <span className="pill">{st.rating ? BEWERTUNG[st.rating] : "noch ohne Bewertung"}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>
        ))}
        {ap.length > 0 && <VerlaufJeBereich s={s} clientId={c.id} programme={ap.map(x => x.program)} />}
      </main>
    </>
  );
}
