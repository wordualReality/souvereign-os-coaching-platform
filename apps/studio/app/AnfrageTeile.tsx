import type { Quelle } from "@/lib/anliegen";
import styles from "./anfrage.module.css";

/** Steht sofort da, ohne Umweg über den Coach. Telefonnummern im Text werden anwählbar. */
export function Hilfe({ ids, texte, coach }: { ids: string; texte: { id: string; text: string }[]; coach: boolean }) {
  const passend = texte.filter(t => ids.split(",").includes(t.id));
  if (!passend.length) return null;
  return (
    <section className={"card " + styles.hilfe} role="alert" data-testid="hilfe">
      {passend.map(t => <p key={t.id}>{t.text.split(/(0800 111 0 \d{3}|\b112\b)/).map((x, i) => i % 2 ? <a key={i} href={"tel:" + x.replaceAll(" ", "")}>{x}</a> : x)}</p>)}
      <p className="muted">{coach ? "Die Anfrage wurde nicht gespeichert. Sprich direkt mit deinem Klienten." : "Diese Worte wurden nicht gespeichert. Dein Coach hat sie nicht bekommen."}</p>
    </section>
  );
}

const adresse = (k: Quelle["kennung"]) => k.art === "doi" ? "https://doi.org/" + k.wert : k.art === "pmid" ? "https://pubmed.ncbi.nlm.nih.gov/" + k.wert + "/" : /^https:\/\//.test(k.wert) ? k.wert : undefined;
export function Quellen({ quellen }: { quellen: Quelle[] }) {
  if (!quellen.length) return null;
  return (
    <details className={styles.neben}><summary>Quellen ({quellen.length})</summary>
      <ul>{quellen.map(q => <li key={q.id}><a href={adresse(q.kennung)} target="_blank" rel="noreferrer">{q.titel}</a>{q.jahr && <span className="muted"> ({q.jahr})</span>}</li>)}</ul>
    </details>
  );
}
