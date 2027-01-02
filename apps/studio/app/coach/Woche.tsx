import Link from "next/link";
import { hakeWocheAb } from "@/app/woche-actions";
import { ErledigtKnopf } from "@/app/k/[token]/ErledigtKnopf";
import type { WochenBild } from "@/lib/auffaellig";
import type { Client } from "@/lib/store";
import styles from "./dashboard.module.css";

const Namen = ({ l, titel, testId }: { l: Client[]; titel: string; testId: string }) => l.length > 0 && <p className={styles.namen} data-testid={testId}><strong>{titel}:</strong> {l.map((c, i) => <span key={c.id}>{i > 0 && ", "}<Link href={"/coach/clients/" + c.id}>{c.name}</Link></span>)}</p>;

/** Je auffälligem Klienten ein Satz und ein Vorschlag, alle anderen in einer Zeile (Doc 109, P32 Punkt 3). */
export function Woche({ bild }: { bild: WochenBild<Client> }) {
  return (
    <section className="card" aria-labelledby="diese-woche" data-testid="diese-woche" style={{ marginBottom: "1.25rem" }}>
      <h2 id="diese-woche">Diese Woche</h2>
      {bild.auffaellig.length > 0 && <ul className={styles.heuteListe}>{bild.auffaellig.map(({ klient, punkt, weitere }) => (
        <li key={klient.id} className={styles.heuteItem + " " + styles.wochenZeile} data-testid={"woche-" + klient.id} data-name={klient.name} data-art={punkt.art}>
          <div>
            <Link className={styles.klientName} href={"/coach/clients/" + klient.id}>{klient.name}</Link>
            <p>{punkt.satz} <Link href={"/coach/clients/" + klient.id + "?tab=" + punkt.tab}>{punkt.vorschlag}</Link></p>
            {weitere > 0 && <p className="muted">Danach {weitere === 1 ? "noch ein Punkt" : "noch " + weitere + " Punkte"}.</p>}
          </div>
          <form action={hakeWocheAb}><input type="hidden" name="client_id" value={klient.id} /><input type="hidden" name="schluessel" value={punkt.schluessel} /><ErledigtKnopf stand={punkt.schluessel} className="ghost" testId="woche-erledigt">Erledigt</ErledigtKnopf></form>
        </li>))}</ul>}
      {!bild.auffaellig.length && <p className="empty" data-testid="woche-leer">Gerade fällt nichts auf.</p>}
      <Namen l={bild.ruhig} titel="Läuft" testId="woche-laeuft" />
      <Namen l={bild.ohneDaten} titel="Keine Daten" testId="woche-ohne-daten" />
      <Namen l={bild.erledigt} titel="Erledigt" testId="woche-fertig" />
    </section>
  );
}
