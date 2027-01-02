import Link from "next/link";
import type { Store } from "@/lib/store";

/** Der Weg vom leeren Studio bis zur ersten Journey. Verschwindet, sobald eine Journey zugewiesen ist. */
export function ErsteSchritte({ s }: { s: Store }) {
  if (s.assignments.length) return null;
  const c = s.clients[0], klient = c ? "/coach/clients/" + c.id : "/coach#n";
  const schritte = [
    { id: "profil", titel: "Profil ausfüllen", text: "Deine Fachrichtung legt fest, was du vergeben kannst.", href: "/coach/profil", da: !!s.coach_profile },
    { id: "klient", titel: "Ersten Klienten anlegen", text: "Ein Name reicht.", href: "/coach#n", da: !!c },
    { id: "link", titel: "Link schicken", text: "Du erstellst ihn im Überblick des Klienten. Erledigt, sobald dein Klient anfängt.", href: klient, da: s.assessments.some(a => a.e0.einwilligung) },
    { id: "journey", titel: "Erste Journey freigeben", text: "Antworten lesen, Ziele prüfen, freigeben.", href: c ? klient + "?tab=ziele" : klient, da: false },
  ];
  const jetzt = schritte.find(x => !x.da)!;
  return (
    <section className="card" style={{ marginBottom: "1.25rem" }} data-testid="erste-schritte" aria-labelledby="es">
      <h1 id="es">Deine ersten Schritte</h1>
      <ol className="list" style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {schritte.map(x => (
          <li key={x.id} className="row" style={{ padding: ".6rem 0", flexWrap: "nowrap" }} data-testid={"erst-" + x.id} data-da={x.da ? "ja" : "nein"}>
            <span style={{ flex: "0 0 1.5rem" }} aria-hidden="true">{x.da ? "✓" : x === jetzt ? "●" : "○"}</span>
            <span>{x === jetzt ? <Link href={x.href}><strong>{x.titel}</strong></Link> : <strong>{x.titel}</strong>}{x.da && <span className="muted"> erledigt</span>}<br /><span className="muted">{x.text}</span></span>
          </li>
        ))}
      </ol>
    </section>
  );
}
