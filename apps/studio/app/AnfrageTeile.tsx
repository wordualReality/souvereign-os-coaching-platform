import { HILFE, type Quelle } from "@/lib/anliegen";
import styles from "./anfrage.module.css";

/** Notrufnummern im Text werden antippbar. */
const MitNummern = ({ text }: { text: string }) => text.split(/(0800 111 0 \d{3}|\b116 \d{3}\b|\b11[02]\b)/).map((x, i) => i % 2 ? <a key={i} href={"tel:" + x.replaceAll(" ", "")}>{x}</a> : x);
/** Steht nach jeder gesendeten Anfrage da. Die Liste der Notfallworte kennt nicht jeden Satz. */
export const HilfeZeile = () => <p className={styles.hilfezeile} data-testid="hilfe-zeile"><MitNummern text={HILFE} /></p>;

const GESPEICHERT: Record<string, string> = {
  nachricht: "Deine Nachricht ist bei deinem Coach. Warte nicht auf die Antwort, hol dir jetzt Hilfe.",
  reflexion: "Dein Text ist gespeichert. Dein Coach sieht ihn nur, wenn du ihn geteilt hast. Hol dir jetzt Hilfe.",
  gespraech: "Dein Text ist gespeichert. Dein Coach sieht ihn nur, wenn du die Seite übergibst. Hol dir jetzt Hilfe.",
  konflikt: "Warte nicht auf deinen Coach, hol dir jetzt Hilfe.",
};
/** Steht sofort da, ohne Umweg über den Coach. */
export function Hilfe({ ids, texte, coach, gespeichert, da }: { ids: string; texte: { id: string; text: string }[]; coach: boolean; gespeichert?: boolean; /** Was vom Klienten trotzdem gespeichert ist. */ da?: string }) {
  const passend = texte.filter(t => ids.split(",").includes(t.id));
  if (!passend.length) return null;
  const ist = da && Object.hasOwn(GESPEICHERT, da) ? GESPEICHERT[da] : null;
  return (
    <section className={"card " + styles.hilfe} role="alert" data-testid="hilfe">
      {passend.map(t => <p key={t.id}><MitNummern text={t.text} /></p>)}
      <p className="muted">{ist ?? (gespeichert ? "Sprich jetzt direkt mit deinem Klienten. Vorschläge aus der KDB gibt es dazu nicht." : coach ? "Die Anfrage wurde nicht gespeichert. Sprich direkt mit deinem Klienten." : "Diese Worte wurden nicht gespeichert. Dein Coach hat sie nicht bekommen.")}</p>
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
