import { notFound } from "next/navigation";
import { leseFelder, offeneSeite, uebergebeneSeiten, type PrepFelder } from "@/lib/gespraech";
import { klientLies } from "@/lib/zugriff";
import styles from "../klient.module.css";
import { GespraechFormular } from "./GespraechFormular";

export const dynamic = "force-dynamic";

const datum = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { dateStyle: "medium", timeZone: "Europe/Berlin" });

/** „Zum Mitbringen“, Feld für Feld wie im Workbook. Privat, bis der Klient sie übergibt. */
export default async function GespraechSeite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await klientLies(token);
  const c = s.clients.find(x => x.access_token === token);
  if (!c) notFound();
  const p = offeneSeite(s.session_preps, c.id);
  const geteilt = p?.status === "geteilt";
  const letzte = uebergebeneSeiten(s.session_preps, c.id).find(x => x.status === "abgeschlossen");
  return (
    <>
      <nav className={"top " + styles.top}>
        <span className="brand">Arcava</span>
        <a className={styles.navLink} href={"/k/" + token}>Zurück</a>
        <span>Gespräch</span>
        <a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a>
      </nav>
      <main className={"shell " + styles.fortschrittSeite}>
        <h1>Zum Mitbringen</h1>
        {letzte && (letzte.vereinbart || letzte.naechster_schritt || letzte.naechstes_am) && (
          <section className="card" style={{ marginBottom: "1.25rem" }} data-testid="letztes-gespraech">
            <h2>Aus dem letzten Gespräch</h2>
            {letzte.vereinbart && <p className={styles.eintrag}><strong>Vereinbart:</strong> {letzte.vereinbart}</p>}
            {letzte.naechster_schritt && <p className={styles.eintrag}><strong>Dein nächster Schritt:</strong> {letzte.naechster_schritt}</p>}
            {letzte.naechstes_am && <p><strong>Nächstes Gespräch:</strong> {datum(letzte.naechstes_am)}</p>}
          </section>
        )}
        <GespraechFormular token={token} seite={p ? { id: p.id, stand: p.updated_at, geteilt, felder: leseFelder(k => p[k as keyof PrepFelder] ?? "") } : null} />
      </main>
    </>
  );
}
