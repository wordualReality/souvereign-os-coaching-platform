export default function KeinZugriff() {
  return (
    <main className="shell" style={{ maxWidth: "34rem" }}>
      <section className="card" data-testid="kein-zugriff">
        <h1>Diesen Bereich kannst du nicht öffnen</h1>
        <p>Dein Konto ist dafür nicht freigeschaltet. Die Verwaltung deiner Praxis kann das ändern.</p>
        <p><a className="btn" href="/coach">Zurück zum Studio</a></p>
      </section>
    </main>
  );
}
