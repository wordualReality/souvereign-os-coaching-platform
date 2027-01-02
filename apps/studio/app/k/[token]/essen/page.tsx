import { notFound } from "next/navigation";
import { ergaenzeEinkauf, hakeEinkaufAb, speichereGericht } from "../../../anfrage-actions";
import { einkauf, MAHLZEIT, normal, wochentag, type Mahlzeit } from "@/lib/anliegen";
import { essenVon, heute, rezepte } from "@/lib/anfrage";
import { newId } from "@/lib/store";
import { klientLies } from "@/lib/zugriff";
import styles from "../../../anfrage.module.css";
import klient from "../klient.module.css";

export const dynamic = "force-dynamic";

const LANG = ["", "Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];

export default async function EssenSeite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, s = await klientLies(token);
  const c = s.clients.find(x => x.access_token === token);
  if (!c) notFound();
  const e = essenVon(s, c.id), jetzt = wochentag(heute());
  const reihe = [2, 3, 4, 5, 6, 7, 1], liste = einkauf(rezepte([...e.gerichte].sort((a, b) => reihe.indexOf(a.tag) - reihe.indexOf(b.tag))));
  const posten = [...liste.map(t => ({ text: t, id: null as string | null })), ...e.eigenes.filter(x => !liste.some(t => normal(t) === normal(x.text))).map(x => ({ text: x.text, id: x.id as string | null }))];
  const versteckt = <input type="hidden" name="token" value={token} />;
  return (
    <>
      <nav className={"top " + klient.top}><span className="brand">Arcava</span><a href={"/k/" + token}>Start</a><a href={"/k/" + token + "/anfragen"}>Anfragen</a><a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a></nav>
      <main className="shell">
        <h1>Essen und Einkauf</h1>
        <p className="muted">Tipp auf einen Tag, um ein Gericht einzutragen. Die Einkaufsliste folgt dem Plan. Dein Coach sieht diese Seite nicht.</p>
        <div className="grid">
          <section className="card" data-testid="essensplan">
            <h2>Deine Woche</h2>
            {reihe.map(tag => {
              const am = (Object.keys(MAHLZEIT) as Mahlzeit[]).map(m => ({ m, g: e.gerichte.find(x => x.tag === tag && x.mahlzeit === m) })), da = am.filter(x => x.g);
              const weg = (id: string | null) => id && s.kdb_anfragen.find(a => a.id === id && a.client_id === c.id)?.vorschlag?.titel;
              return (
                <details key={tag} className={styles.neben} data-testid={"essen-" + tag}>
                  <summary><span><strong>{LANG[tag]}{tag === jetzt && ", heute"}</strong>{!da.length && ": noch frei"}{da.map(({ m, g }) => <span key={m} className={styles.zeile}>{MAHLZEIT[m]}: {g!.titel}{weg(g!.herkunft) && <span className="muted"> aus „{weg(g!.herkunft)}“</span>}</span>)}</span></summary>
                  {am.map(({ m, g }) => <form action={speichereGericht} className={"stack " + styles.termin} key={m + (g?.titel ?? "")} data-testid={"essen-" + tag + "-" + m}>{versteckt}<input type="hidden" name="tag" value={tag} /><input type="hidden" name="mahlzeit" value={m} />
                    <label>{MAHLZEIT[m]}<input name="titel" maxLength={120} defaultValue={g?.titel} placeholder="leer heißt frei" /></label>
                    <label>Zutaten, mit Komma getrennt<input name="zutaten" defaultValue={g?.zutaten.join(", ")} /></label>
                    <button type="submit" className={"ghost " + styles.hoch}>Speichern</button>
                  </form>)}
                </details>
              );
            })}
          </section>
          <section className="card" data-testid="einkauf">
            <h2>Einkaufsliste</h2>
            {posten.length === 0 && <p className="empty">Noch leer. Trag ein Gericht ein oder ergänze etwas.</p>}
            <ul className={styles.liste}>
              {posten.map(p => {
                const da = e.erledigt.includes(normal(p.text));
                return (
                  <li key={p.text} className={styles.posten}><span className={da ? styles.fertig : ""}>{p.text}</span>
                    <span className="chips">
                      {p.id && <form action={ergaenzeEinkauf}>{versteckt}<input type="hidden" name="weg" value={p.id} /><button type="submit" className="ghost" aria-label={p.text + " entfernen"}>Entfernen</button></form>}
                      <form action={hakeEinkaufAb}>{versteckt}<input type="hidden" name="text" value={p.text} /><input type="hidden" name="an" value={da ? "0" : "1"} /><button type="submit" className={da ? "done" : "ghost"} aria-label={p.text + (da ? " wieder offen" : " gekauft")}>{da ? "Gekauft ✓" : "Gekauft"}</button></form>
                    </span>
                  </li>
                );
              })}
            </ul>
            <form action={ergaenzeEinkauf} className="row" style={{ marginTop: "1rem" }}>{versteckt}<input type="hidden" name="eingabe_id" value={newId()} />
              <label>Noch etwas?<input name="text" required maxLength={120} placeholder="z. B. Spülmittel" /></label>
              <button type="submit" className={styles.hoch} style={{ flex: "0 0 auto" }}>Ergänzen</button>
            </form>
          </section>
        </div>
      </main>
    </>
  );
}
