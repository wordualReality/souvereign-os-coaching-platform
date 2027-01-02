/** Für Klienten ohne Anmeldung auf diesem Gerät. Falsche und fremde Adressen landen auf derselben Seite. */
export default async function KlientAnmelden({ searchParams }: { searchParams: Promise<{ alt?: string; ab?: string }> }) {
  const sp = await searchParams;
  return (
    <div data-testid="klient-nicht-angemeldet">
      <h1>{sp.ab ? "Du bist abgemeldet" : sp.alt ? "Dieser Link gilt nicht mehr" : "Hier bist du noch nicht angemeldet"}</h1>
      <p>Bitte deinen Coach um einen neuen Anmeldelink. Bist du auf einem anderen Gerät noch angemeldet, erstellst du ihn dort selbst: unter „Deine Geräte“.</p>
      <p className="muted">In einer akuten Notlage wähle 112. Die Telefonseelsorge erreichst du kostenlos unter 0800 111 0 111.</p>
    </div>
  );
}
