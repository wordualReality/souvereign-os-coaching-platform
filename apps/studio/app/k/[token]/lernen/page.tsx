import { notFound } from "next/navigation";
import { waehleMethode } from "@/app/lernen-actions";
import { MethodenKarte } from "@/app/Methoden";
import lernen from "@/app/lernen.module.css";
import { offeneWahl } from "@/lib/lernen";
import { klientLies } from "@/lib/zugriff";
import styles from "../klient.module.css";

export const dynamic = "force-dynamic";

/** Methoden vergleichen und eine wählen. Hier steht nur, was der Coach angeboten hat (Doc 104, P17). */
export default async function LernenSeite({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ gewaehlt?: string; fehler?: string }> }) {
  const { token } = await params, sp = await searchParams, s = await klientLies(token), c = s.clients[0];
  if (!c) notFound();
  const offen = offeneWahl(s.lernwahlen, c.id), coach = s.coach_profile?.name || "deinem Coach";
  return (
    <>
      <nav className={"top " + styles.top}><span className="brand">Arcava</span><a className={styles.navLink} href={"/k/" + token}>Zurück</a><span>Lernen</span><a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a></nav>
      <main className={"shell " + styles.fortschrittSeite}>
        <h1>Dein Weg zum Lernen</h1>
        {sp.fehler && <p className="warn" role="alert">Diese Auswahl ist nicht mehr offen. Es wurde nichts geändert.</p>}
        {offen.length === 0 && <p className="empty">Gerade steht nichts zur Wahl.</p>}
        {offen.map(w => {
          const laeuft = s.assignments.some(a => a.client_id === c.id && a.program_id === w.journey_id), k = w.karten.find(x => x.id === w.gewaehlt);
          const fest = Boolean(w.journey_id) || w.gewaehlt_von === "coach";
          return (
            <section key={w.id} className="card" data-testid="lernwahl">
              <h2>{w.titel}</h2>
              {w.kurz && <p>{w.kurz}</p>}
              {w.stufe && <p className="muted">Du startest bei: {w.stufe.titel}.{w.karten.length > 1 && " Dein Stand bleibt, auch wenn du die Methode wechselst."}</p>}
              {w.abklaeren && <p className="warn">{w.abklaeren}</p>}
              <p role="status" data-testid="wahl-stand"><strong>{laeuft ? "Läuft schon als Journey auf deiner Startseite." : w.journey_id ? "Dein Coach bereitet daraus gerade deine Journey vor." : !k ? "Such dir eine aus. Du kannst noch wechseln, bis dein Coach die Journey anlegt." : w.gewaehlt_von === "coach" ? "Dein Coach hat diese Methode für dich ausgesucht." : "Gewählt: " + k.titel + ". Dein Coach macht daraus deine Journey."}</strong></p>
              <div className={lernen.vergleich}>
                {w.karten.filter(x => !fest || x.id === w.gewaehlt).map(x => (
                  <div key={x.id} className={x.id === w.gewaehlt ? lernen.gewaehlt : undefined} style={{ display: "grid" }}>
                    <MethodenKarte k={x} coach={coach}>
                      {!fest && (x.id === w.gewaehlt ? <p className="pill" style={{ alignSelf: "start" }}>Deine Wahl</p> : <form action={waehleMethode}><input type="hidden" name="token" value={token} /><input type="hidden" name="wahl_id" value={w.id} /><input type="hidden" name="methode" value={x.id} /><button type="submit">{w.gewaehlt ? "Lieber diese" : "Diese wählen"}</button></form>)}
                    </MethodenKarte>
                  </div>
                ))}
              </div>
              {w.hinweis && <p className="muted">{w.hinweis}</p>}
            </section>
          );
        })}
      </main>
    </>
  );
}
