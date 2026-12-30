const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * Kennung für einen neuen Eintrag, oder null, wenn er schon gespeichert ist (zweimal getippt).
 * Jede Formularausgabe trägt eine eigene Kennung. Derselbe Text mit derselben Kennung ist eine Wiederholung.
 * Anderer Text mit derselben Kennung kommt aus einem alten Fenster und bleibt als eigener Eintrag erhalten.
 */
export function eintragId(liste: { id: string; client_id: string; body: string }[], clientId: string, roh: string, body: string, neueId: string): string | null {
  if (!UUID.test(roh)) return neueId;
  const da = liste.filter(x => x.id === roh);
  if (da.some(x => x.client_id === clientId && x.body === body)) return null;
  return da.length ? neueId : roh;
}
