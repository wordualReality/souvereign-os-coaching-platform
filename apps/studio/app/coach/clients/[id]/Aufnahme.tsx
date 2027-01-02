import { setzeVereinbarung } from "@/app/actions";
import type { Assessment, Client } from "@/lib/store";

const tag = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });

/** Geführte Aufnahme (ARC-NEU-23). Jeder Schritt ergibt sich aus gespeicherten Angaben, der Coach kann jederzeit aufhören und später weitermachen. */
export function Aufnahme({ client, assessment, children }: { client: Client; assessment?: Assessment; children: React.ReactNode }) {
  const v = client.vereinbarung, drin = Boolean(client.erster_login_am || assessment), eingeladen = Boolean(client.einladung_am || drin);
  const schritte = [
    { id: "person", da: true, titel: "Angelegt", text: "am " + tag(client.created_at) },
    { id: "vereinbarung", da: Boolean(v), titel: "Vereinbarung", text: v ? (v.stand === "liegt_vor" ? "liegt vor, eingetragen am " + tag(v.am) : "nicht nötig") + (v.notiz ? ". " + v.notiz : "") : "noch offen" },
    { id: "einladung", da: eingeladen, titel: "Einladung", text: client.einladung_am ? "Link erstellt am " + tag(client.einladung_am) : eingeladen ? "erledigt" : "noch kein Link" },
    { id: "login", da: drin, titel: "Erste Anmeldung", text: client.erster_login_am ? "am " + tag(client.erster_login_am) : drin ? "erledigt" : "noch nicht" },
  ], dran = schritte.find(x => !x.da)?.id;
  return (
    <div data-testid="aufnahme" data-dran={dran ?? "fertig"}>
      {dran && <ul className="list">{schritte.map(x => <li key={x.id} aria-current={x.id === dran ? "step" : undefined}><span>{x.da ? "✓" : "○"} <strong>{x.titel}</strong></span><span className="muted">{x.text}</span></li>)}</ul>}
      {v ? <form action={setzeVereinbarung} className="row" style={{ alignItems: "center" }}><input type="hidden" name="client_id" value={client.id} /><input type="hidden" name="stand" value="offen" />
        <span className="muted">Vereinbarung: {schritte[1].text}</span><button type="submit" className="ghost" style={{ flex: "0 0 auto" }}>Ändern</button></form> : (
        <form action={setzeVereinbarung} className="stack" data-testid="vereinbarung" style={{ margin: ".8rem 0" }}>
          <input type="hidden" name="client_id" value={client.id} />
          <label>Vereinbarung mit {client.name.split(" ")[0]}<input name="notiz" maxLength={200} placeholder="optional, z. B. 8 Wochen, unterschrieben auf Papier" /></label>
          <div className="row"><button type="submit" name="stand" value="liegt_vor">Liegt vor</button><button type="submit" name="stand" value="nicht_noetig" className="ghost">Nicht nötig</button></div>
          <p className="muted" style={{ margin: 0 }}>Arcava merkt sich nur deine Angabe und prüft keinen Vertrag.</p>
        </form>
      )}
      {children}
    </div>
  );
}
