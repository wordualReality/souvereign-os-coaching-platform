import Link from "next/link";
import { AKTIVITAET_ARTEN, aktivitaetFuer, leseArt, nachTagen } from "@/lib/aktivitaet";
import type { Store } from "@/lib/store";

const HOECHSTENS = 200;
const uhr = (iso: string) => new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });

/** Zeitleiste eines Klienten (ARC-C10, ARC-C11). Private Reflexionen kommen hier nicht an. */
export function Aktivitaet({ s, clientId, vorname, art: roh }: { s: Store; clientId: string; vorname: string; art?: string }) {
  const art = leseArt(roh);
  const alle = aktivitaetFuer(s, clientId, art);
  const href = "/coach/clients/" + clientId + "?tab=aktivitaet";
  return (
    <section className="card" data-testid="aktivitaet">
      <h2>Aktivität</h2>
      <p className="muted">Neueste zuerst. Schritte und Reflexionen stehen hier nur, wenn {vorname} sie mit dir teilt.</p>
      <nav className="chips" aria-label="Aktivität filtern" style={{ margin: ".8rem 0" }}>
        <Link className={"chip" + (art ? "" : " on")} aria-current={art ? undefined : "true"} href={href}>Alles</Link>
        {AKTIVITAET_ARTEN.map(a => <Link key={a.v} className={"chip" + (art === a.v ? " on" : "")} aria-current={art === a.v ? "true" : undefined} href={href + "&art=" + a.v}>{a.l}</Link>)}
      </nav>
      {alle.length === 0 && <p className="empty" data-testid="aktivitaet-leer">{art ? "Dazu gibt es noch nichts." : "Noch keine Aktivität."}</p>}
      {nachTagen(alle.slice(0, HOECHSTENS)).map(t => (
        <div key={t.tag} style={{ marginTop: "1.2rem" }}>
          <h3>{t.tag}</h3>
          <ul className="list">
            {t.eintraege.map((x, i) => (
              <li key={i} data-testid="aktivitaet-eintrag" data-art={x.art}>
                <span style={{ flex: "1 1 14rem", overflowWrap: "anywhere" }}><strong>{x.titel}</strong>{x.text && <span style={{ display: "block", whiteSpace: "pre-wrap" }}>{x.text}</span>}</span>
                <span className={"pill" + (x.ton === "achtung" ? " S" : "")}>{uhr(x.zeit)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {alle.length > HOECHSTENS && <p className="muted">Gezeigt werden die neuesten {HOECHSTENS} von {alle.length} Einträgen.</p>}
    </section>
  );
}
