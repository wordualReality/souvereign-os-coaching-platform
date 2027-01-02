export default function NichtGefunden() {
  return (
    <main className="shell" style={{ maxWidth: "34rem" }}>
      <section className="card" data-testid="nicht-gefunden">
        <h1>Diese Seite gibt es nicht</h1>
        <p>Der Eintrag wurde entfernt, oder du hast keinen Zugriff darauf.</p>
        <p><a className="btn" href="/">Zum Start</a></p>
      </section>
    </main>
  );
}
