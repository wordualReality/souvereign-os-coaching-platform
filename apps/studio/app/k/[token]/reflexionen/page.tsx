import { notFound } from "next/navigation";
import { deleteReflection, setReflectionVisibility } from "../../../actions";
import { eigeneReflexionen } from "@/lib/reflexion";
import { klientLies } from "@/lib/zugriff";
import styles from "../klient.module.css";

export const dynamic = "force-dynamic";

const fmt = (iso: string) => new Date(iso).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });

/** Alle Reflexionen des Klienten, auch zu Schritten früherer Versionen. Hier ändert er die Sichtbarkeit und löscht. */
export default async function Reflexionen({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await klientLies(token);
  const c = s.clients.find(x => x.access_token === token);
  if (!c) notFound();
  const liste = eigeneReflexionen(s.step_reflections, c.id);
  return (
    <>
      <nav className={"top " + styles.top}>
        <span className="brand">Arcava</span>
        <a className={styles.navLink} href={"/k/" + token}>Zurück</a>
        <span>Reflexionen</span>
        <a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a>
      </nav>
      <main className={"shell " + styles.fortschrittSeite}>
        <h1>Deine Reflexionen</h1>
        <p className="muted">Private Einträge zeigt Arcava deinem Coach nicht. Du kannst das bei jedem Eintrag jederzeit ändern. Was dein Coach schon gelesen hat, kennt er danach trotzdem.</p>
        {liste.length === 0 ? (
          <p className="empty" data-testid="keine-reflexionen">Noch keine Reflexion. Du schreibst sie direkt unter einem Schritt.</p>
        ) : (
          <div className="card"><ul className={styles.liste} style={{ marginTop: 0 }}>
            {liste.map(r => {
              const geteilt = r.visibility === "coach";
              const kopf = <><input type="hidden" name="token" value={token} /><input type="hidden" name="reflection_id" value={r.id} /></>;
              return (
                <li key={r.id} data-testid="reflexion" data-sichtbarkeit={r.visibility}>
                  <strong>{r.step_title}</strong>
                  <span className="muted">{fmt(r.created_at)}</span>
                  <span className="pill">{geteilt ? "mit Coach geteilt" : "privat"}</span>
                  <p className={styles.eintrag}>{r.body}</p>
                  <div className={styles.eintragAktionen}>
                    <form action={setReflectionVisibility}>{kopf}
                      <input type="hidden" name="visibility" value={geteilt ? "privat" : "coach"} />
                      <button type="submit" className={"ghost " + styles.knopf}>{geteilt ? "Wieder privat machen" : "Mit Coach teilen"}</button>
                    </form>
                    <details>
                      <summary className={styles.navLink} style={{ color: "var(--soft)", cursor: "pointer" }}>Löschen</summary>
                      <form action={deleteReflection}>{kopf}<button type="submit" className={"ghost " + styles.knopf}>Endgültig löschen</button></form>
                    </details>
                  </div>
                </li>
              );
            })}
          </ul></div>
        )}
      </main>
    </>
  );
}
