import { cookies } from "next/headers";
import { LinkKnopf } from "@/app/LinkKnopf";
import { linkFuerZweitesGeraet, meldeGeraetAb } from "@/app/zugang-actions";
import { liesZugang, pruefwert } from "@/lib/zugang";
import { klientCookie, klientLies } from "@/lib/zugriff";
import styles from "../klient.module.css";

export const dynamic = "force-dynamic";

const fmt = (iso: string) => new Date(iso).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" });

/** Der Klient sieht jede Anmeldung mit seinem Link, auch eine, die er nicht selbst gemacht hat. */
export default async function Geraete({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, c = (await klientLies(token)).clients[0];
  const hier = pruefwert((await cookies()).get(klientCookie(token))?.value ?? ""), jetzt = new Date().toISOString();
  const geraete = (await liesZugang()).sitzungen.filter(s => s.art === "klient" && s.id === c.id && s.ablauf > jetzt).reverse();
  const ab = (wert: string, knopf: string) => <form action={meldeGeraetAb}><input type="hidden" name="token" value={token} /><input type="hidden" name="geraet" value={wert} /><button type="submit" className="ghost" style={{ minHeight: 44 }}>{knopf}</button></form>;
  return (
    <>
      <nav className={"top " + styles.top}><span className="brand">Arcava</span><a className={styles.navLink} href={"/k/" + token}>Zurück</a><span>Geräte</span><a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a></nav>
      <main className={"shell " + styles.fortschrittSeite}>
        <h1>Deine Geräte</h1>
        <p className="muted">Hier bist du angemeldet. Kennst du ein Gerät nicht, melde es ab.</p>
        <div className="card"><ul className={styles.liste} style={{ marginTop: 0 }}>
          {geraete.map(g => (
            <li key={g.hash} data-testid="geraet">
              <strong>{g.geraet}{g.hash === hier && " (dieses Gerät)"}</strong>
              <span className="muted">angemeldet seit {fmt(g.created_at)}</span>
              {ab(g.hash.slice(0, 16), "Abmelden")}
            </li>
          ))}
        </ul></div>
        <section className="card"><h2>Weiteres Gerät</h2><LinkKnopf tu={linkFuerZweitesGeraet} versteckt={{ token }} knopf="Link erstellen" wofuer="Öffne diesen Link auf deinem anderen Gerät. Gib ihn nicht weiter." /></section>
        <section className="card"><h2>Überall abmelden</h2><p className="muted">Danach brauchst du einen neuen Link von deinem Coach.</p>{ab("alle", "Alle Geräte abmelden")}</section>
      </main>
    </>
  );
}
