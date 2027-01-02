import { seheAnders } from "@/app/stand-actions";
import bild from "@/app/bild.module.css";
import { AREAS } from "@/lib/katalog";
import { KLIENT_WORTE, offenerEinwand, standFuer } from "@/lib/stand";
import type { Store } from "@/lib/store";
import styles from "../klient.module.css";

/** Stand je Bereich in freundlichen Worten (Doc 107, P26 Punkt 5). Ohne Einstufung steht hier nichts. */
export function WoDuStehst({ s, clientId, token }: { s: Store; clientId: string; token: string }) {
  const l = AREAS.flatMap(a => { const stand = standFuer(s, clientId, a.key); return stand ? [{ a, stand }] : []; });
  if (!l.length) return null;
  return (
    <section className="card" data-testid="wo-du-stehst" style={{ marginBottom: "1.25rem" }}>
      <h2>Wo du stehst</h2>
      <ul className={bild.worte}>{l.map(({ a, stand }) => (
        <li key={a.key} data-testid={"worte-" + a.key}>
          <strong>{a.icon} {a.label}</strong><p style={{ margin: ".2rem 0 0" }}>{KLIENT_WORTE[stand.stufe]} <span className="muted">{stand.herkunft === "coach" ? "So sieht es dein Coach." : "So hast du es selbst angegeben."}</span></p>
          {offenerEinwand(s, clientId, a.key) ? <p className="muted" role="status" data-testid="einwand-gesendet">Dein Coach liest, dass du das anders siehst.</p>
            : <details><summary>Das sehe ich anders</summary><form action={seheAnders} className="stack"><input type="hidden" name="token" value={token} /><input type="hidden" name="area" value={a.key} /><label>Magst du sagen, warum? Freiwillig.<input name="text" maxLength={300} /></label><button type="submit" className={styles.knopf}>An meinen Coach</button></form></details>}
        </li>))}</ul>
    </section>
  );
}
