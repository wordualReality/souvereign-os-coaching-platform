"use client";

/** Fehler in einer Seite. Eingaben im Entwurf und in der Gesprächsseite bleiben im Browser gemerkt. */
export default function Fehler({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="shell" style={{ maxWidth: "34rem" }}>
      <section className="card" role="alert" data-testid="seite-fehler">
        <h1>Das hat nicht geklappt</h1>
        <p>Die Seite konnte nicht geladen werden. Was schon gespeichert war, ist noch da.</p>
        <p><button type="button" onClick={() => { reset(); location.reload(); }}>Noch einmal versuchen</button></p>
        <p className="muted">In einer akuten Notlage wähle 112. Die Telefonseelsorge erreichst du kostenlos unter 0800 111 0 111.</p>
      </section>
    </main>
  );
}
