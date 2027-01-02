import { notFound } from "next/navigation";
import { schrittTitel } from "@/lib/aktivitaet";
import { assignedPrograms } from "@/lib/store";
import { klientLies } from "@/lib/zugriff";
import { teilenZeilen } from "@/lib/teilen";
import { Freigaben } from "./Freigaben";
import { TeilenKnopf } from "../Teilen";
import styles from "../klient.module.css";

export const dynamic = "force-dynamic";

/** Was der Coach vom Fortschritt sieht, je Schritt. Auch Schritte früherer Versionen, damit nichts Geteiltes ohne Widerruf bleibt. */
export default async function TeilenSeite({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ einwilligung?: string }> }) {
  const { token } = await params, sp = await searchParams;
  const s = await klientLies(token);
  const c = s.clients.find(x => x.access_token === token);
  if (!c) notFound();
  const zeilen = teilenZeilen(s, c.id, assignedPrograms(s, c.id).map(x => x.program),
    (programId, stepId) => ({ programTitle: s.programs.find(p => p.id === programId)?.title ?? "Frühere Journey", title: schrittTitel(s, programId, stepId) }));
  const ohne = Boolean(s.assessments[0]?.e0.widerrufen_am);
  return (
    <>
      <nav className={"top " + styles.top}>
        <span className="brand">Arcava</span>
        <a className={styles.navLink} href={"/k/" + token}>Zurück</a>
        <span>Teilen</span>
        <a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a>
      </nav>
      <main className={"shell " + styles.fortschrittSeite}>
        <h1>Was dein Coach sieht</h1>
        {!ohne && <p className="muted">Bei geteilten Schritten sieht dein Coach, wann du sie gemacht hast und wie du sie bewertest. Du kannst das bei jedem Schritt jederzeit ändern. Was dein Coach schon gelesen hat, kennt er danach trotzdem.</p>}
        {sp.einwilligung && <p className="warn" role="alert" data-testid="nicht-gespeichert">Das wurde nicht gespeichert, weil du deine Einwilligung widerrufen hast.</p>}
        <Freigaben s={s} token={token} />
        {!ohne && <>
        <h2 id="schritte" style={{ marginTop: "1.5rem" }}>Deine Schritte</h2>
        {zeilen.length === 0 ? (
          <p className="empty" data-testid="keine-schritte">Noch keine Schritte. Dein Coach stellt dir die ersten zusammen.</p>
        ) : (
          <div className="card"><ul className={styles.liste} style={{ marginTop: 0 }}>
            {zeilen.map(z => (
              <li key={z.programId + z.stepId} data-testid="teilen-zeile" data-geteilt={z.geteilt ? "ja" : "nein"}>
                <strong>{z.title}</strong>
                <span className="muted">{z.programTitle}{z.frueher ? ", nicht mehr in deiner Journey" : ""}{z.gemacht ? "" : ", noch nicht gemacht"}</span>
                <span className="pill">{z.geteilt ? "mit Coach geteilt" : "nicht geteilt"}</span>
                <div className={styles.eintragAktionen}><TeilenKnopf token={token} programId={z.programId} stepId={z.stepId} geteilt={z.geteilt} /></div>
              </li>
            ))}
          </ul></div>
        )}
        </>}
      </main>
    </>
  );
}
