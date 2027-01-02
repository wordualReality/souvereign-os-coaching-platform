import { hakeTermin } from "../../anfrage-actions";
import { ErledigtKnopf } from "./ErledigtKnopf";
import { MAHLZEIT, serienAm, wochentag, type Mahlzeit } from "@/lib/anliegen";
import { abgelaufen, essenVon, fuerKlient, heute, impulse, laufende, seitherZu } from "@/lib/anfrage";
import { kdbLesen } from "@/lib/kdb/lesen";
import { darfHeilkunde } from "@/lib/profile";
import type { Store } from "@/lib/store";
import styles from "../../anfrage.module.css";

/** Startseite: was aus übernommenen Wegen heute dran ist, und der Weg zur Anfrage. */
export async function Heute({ s, clientId, token }: { s: Store; clientId: string; token: string }) {
  const datum = heute(), meine = fuerKlient(s.kdb_anfragen, clientId), pfad = "/k/" + token;
  const kdb = await kdbLesen(darfHeilkunde(s.coach_profile?.fachrichtungen ?? []));
  // Was die KDB seither gesperrt hat, ruht. Warum, steht unter Anfragen.
  const termine = laufende(s.kdb_anfragen, clientId).flatMap(a => serienAm(a.uebernommen!.serien.filter(x => !seitherZu(a.vorschlag!, kdb).has(x.protokoll)), datum).map(x => ({ a, x }))).sort((p, q) => p.x.uhrzeit.localeCompare(q.x.uhrzeit));
  const gerichte = (Object.keys(MAHLZEIT) as Mahlzeit[]).flatMap(m => essenVon(s, clientId).gerichte.filter(g => g.tag === wochentag(datum) && g.mahlzeit === m));
  const neu = meine.filter(a => a.status === "freigegeben").length, vorbei = meine.filter(a => abgelaufen(a, datum)).length, wartet = meine.some(a => a.status === "neu" && a.von === "client");
  const worte = impulse(s.kdb_anfragen, clientId, datum);
  return (
    <section className={"card " + (neu ? styles.an : "")} style={{ marginBottom: "1.25rem" }} data-testid="heute">
      {neu > 0 && <p><strong>Dein Coach hat dir einen Vorschlag geschickt.</strong> Sieh dir an, was sich ändert, und wähl aus.</p>}
      {vorbei > 0 && <p><strong>Ein Weg ist zu Ende.</strong> Sag kurz, wie es war.</p>}
      {(termine.length > 0 || gerichte.length > 0 || worte.length > 0) && <h2>Heute</h2>}
      {worte.map(x => <p key={x.id} className={styles.folge} data-testid="impuls"><strong>„{x.satz}“</strong><br /><span className="muted">Wort für heute:</span> <b>{x.wort}</b>{worte.length > 1 && <span className="muted">, {x.titel}</span>}</p>)}
      <ul className={styles.liste}>
        {termine.map(({ a, x }) => {
          const da = a.uebernommen!.haken.some(h => h.protokoll === x.protokoll && h.datum === datum);
          return (
            <li key={a.id + x.protokoll} className={styles.posten} data-testid="termin-heute"><span><strong>{x.uhrzeit}</strong> {x.titel}<br /><span className="muted">{x.minuten} Minuten</span></span>
              <form action={hakeTermin}><input type="hidden" name="token" value={token} /><input type="hidden" name="anfrage_id" value={a.id} /><input type="hidden" name="protokoll" value={x.protokoll} /><input type="hidden" name="an" value={da ? "0" : "1"} />
                <ErledigtKnopf stand={String(da)} className={da ? "done" : ""}>{da ? "Erledigt ✓" : "Erledigt"}</ErledigtKnopf></form></li>
          );
        })}
        {gerichte.map(g => <li key={g.mahlzeit} className={styles.posten}><span><strong>{MAHLZEIT[g.mahlzeit]}</strong> {g.titel}</span></li>)}
      </ul>
      {wartet && <p className="muted">Deine Anfrage ist beim Coach.</p>}
      <div className={styles.knoepfe}><a className={neu || vorbei ? "btn" : ""} href={pfad + "/anfragen"} data-testid="link-anfragen">{neu ? "Vorschlag ansehen" : vorbei ? "Weg abschließen" : "Etwas anfragen"}</a><a href={pfad + "/essen"}>Essen und Einkauf</a></div>
    </section>
  );
}
