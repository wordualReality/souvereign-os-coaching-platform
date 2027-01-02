import { deleteProtocol, saveProtocol } from "../../actions";
import { akutGesperrt } from "@/lib/akut";
import { type AcuteProtocol } from "@/lib/store";
import { coachLies } from "@/lib/zugriff";

export const dynamic = "force-dynamic";

function ProtocolForm({ p }: { p?: AcuteProtocol }) {
  return (
    <form action={saveProtocol} className="stack">
      {p && <input type="hidden" name="id" value={p.id} />}
      <label>Titel<input name="title" required defaultValue={p?.title} placeholder="z. B. Wenn alles zu viel wird" /></label>
      <label>Wann einsetzen<input name="when" defaultValue={p?.when} placeholder="Auslöser in Worten des Klienten" /></label>
      <label>Schritte, einer pro Zeile<textarea name="steps" rows={5} defaultValue={p?.steps.join("\n")} /></label>
      <div className="row">
        <label>YouTube-Link (optional)<input name="video_url" defaultValue={p?.video_url ?? ""} /></label>
        <label>KDB-Protokoll (Kennung)<input name="kdb_ref" defaultValue={p?.kdb_ref ?? ""} placeholder="z. B. KDB-PROT-004" /></label>
      </div>
      <button type="submit">{p ? "Speichern" : "Protokoll anlegen"}</button>
    </form>
  );
}

export default async function AcutePage() {
  const s = await coachLies();
  return (
    <div className="grid">
      <section>
        <div className="card">
          <h1>Akut-Protokolle</h1>
          <p className="muted">Deine Klienten sehen diese Protokolle hinter dem Akut-Knopf. Jede Nutzung erscheint bei dir mit Wert vorher und nachher.</p>
        </div>
        {s.acute_protocols.map(p => (
          <details key={p.id} className="card">
            <summary><strong>{p.title}</strong> <span className="muted">· {p.when}</span> {p.kdb_ref && <span className="pill">{p.kdb_ref}</span>}{akutGesperrt(p) && <span className="pill">für Klienten ausgeblendet</span>}</summary>
            {akutGesperrt(p) && <p className="muted" data-testid="akut-gesperrt">Hier wird die Luft angehalten. Der Akut-Knopf fragt vorher nicht nach Schwangerschaft, Herz, Epilepsie oder Panik, deshalb sehen Klienten dieses Protokoll nicht. Ändere den Schritt, zum Beispiel: „Atme langsam ganz aus und lass die Luft von selbst wieder kommen.“</p>}
            <div style={{ marginTop: "1rem" }}><ProtocolForm p={p} /></div>
            <form action={deleteProtocol} style={{ marginTop: ".5rem" }}>
              <input type="hidden" name="id" value={p.id} />
              <button type="submit" className="ghost">Löschen</button>
            </form>
          </details>
        ))}
      </section>
      <section className="card"><h2>Neues Protokoll</h2><ProtocolForm /></section>
    </div>
  );
}
