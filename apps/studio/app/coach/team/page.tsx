import { LinkKnopf } from "@/app/LinkKnopf";
import { neuerKennwortLink, setzeHauptCoach, setzeKontoAktiv } from "@/app/zugang-actions";
import { doppeltePaare } from "@/lib/doppelt";
import { letzteVerwaltung, liesZugang } from "@/lib/zugang";
import { teamLies } from "@/lib/zugriff";
import { KontoEinladen } from "./KontoEinladen";

export const dynamic = "force-dynamic";

/** Konten und Zuordnung (ARC-C43, ARC-C56, ARC-NEU-15). Die Verwaltung sieht hier Namen, aber keine Inhalte der Klienten. */
export default async function Team({ searchParams }: { searchParams: Promise<{ fehler?: string }> }) {
  const { da, konten, klienten } = await teamLies(), z = await liesZugang(), sp = await searchParams;
  const coaches = konten.filter(k => k.aktiv && k.rollen.includes("coach")), name = (id: string) => konten.find(k => k.id === id)?.name ?? "unbekannt";
  const paare = doppeltePaare(klienten);
  return (
    <>
      <h1>Team</h1>
      <p className="muted">Wer im Studio arbeitet und wer welche Klienten betreut. Inhalte der Klienten siehst du hier nicht.</p>
      {sp.fehler === "letzte" && <p className="warn" role="alert">Mindestens ein Konto muss verwalten können. Lade zuerst ein zweites ein.</p>}
      <div className="grid">
        <section className="card">
          <h2>Konten</h2>
          <ul className="list">
            {konten.map(k => (
              <li key={k.id} data-testid="konto" data-name={k.name}>
                <div><strong>{k.name}{k.id === da.konto.id && " (du)"}</strong><div className="muted" style={{ overflowWrap: "anywhere" }}>{k.email}</div></div>
                <div>{k.rollen.includes("coach") && <span className="pill">Coach</span>} {k.rollen.includes("admin") && <span className="pill">Verwaltung</span>} {!k.aktiv ? <span className="pill S">gesperrt</span> : !k.kennwort && <span className="pill S">eingeladen</span>}</div>
                <details style={{ flexBasis: "100%" }}><summary className="muted">Zugang ändern</summary>
                  <div className="stack" style={{ marginTop: ".6rem" }}>
                    {k.aktiv && <LinkKnopf tu={neuerKennwortLink} versteckt={{ konto_id: k.id }} knopf="Link für neues Kennwort" wofuer={"Gib diesen Link nur " + k.name + "."} />}
                    {(!k.aktiv || !letzteVerwaltung(z, k.id)) && <form action={setzeKontoAktiv}><input type="hidden" name="konto_id" value={k.id} /><input type="hidden" name="aktiv" value={k.aktiv ? "0" : "1"} /><button type="submit" className="ghost">{k.aktiv ? "Konto sperren" : "Konto entsperren"}</button></form>}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>
        <section className="card"><h2>Konto einladen</h2><KontoEinladen /></section>
      </div>
      {paare.length > 0 && <section className="card" style={{ marginTop: "1.25rem" }} data-testid="doppelte"><h2>Vielleicht doppelt</h2><ul>{paare.map(p => <li key={p.a.id + p.b.id}>{p.a.name} (bei {name(p.a.betreuung.coach)}) und {p.b.name} (bei {name(p.b.betreuung.coach)}): {p.grund}</li>)}</ul><p className="muted">Klärt zu zweit, wer die Person betreut. Zusammengeführt wird nichts von selbst.</p></section>}
      <section className="card" style={{ marginTop: "1.25rem" }}>
        <h2>Haupt-Coach je Klient</h2>
        {klienten.length === 0 ? <p className="empty">Noch keine Klienten.</p> : (
          <ul className="list">
            {klienten.map(c => (
              <li key={c.id} data-testid="zuordnung" data-name={c.name}>
                <div><strong>{c.name}</strong>{c.betreuung.vertretung.length > 0 && <div className="muted">Vertretung: {c.betreuung.vertretung.map(v => name(v.coach)).join(", ")}</div>}</div>
                <form action={setzeHauptCoach} className="row"><input type="hidden" name="client_id" value={c.id} />
                  <select name="coach" defaultValue={c.betreuung.coach} aria-label={"Haupt-Coach für " + c.name}>{!coaches.some(k => k.id === c.betreuung.coach) && <option value={c.betreuung.coach}>{name(c.betreuung.coach)} (kein Zugang)</option>}{coaches.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</select>
                  <button type="submit" className="ghost">Speichern</button></form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
