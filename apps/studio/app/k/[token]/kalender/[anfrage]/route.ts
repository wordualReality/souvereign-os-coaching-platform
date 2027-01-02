import { kalenderdatei } from "@/lib/anliegen";
import { seitherZu } from "@/lib/anfrage";
import { kdbLesen } from "@/lib/kdb/lesen";
import { darfHeilkunde } from "@/lib/profile";
import { klientLies } from "@/lib/zugriff";

/** Kalenderdatei zum Import in Apple, Google oder Outlook. Enthält nur Titel und Zeiten des übernommenen Wegs. */
export async function GET(_anfrage: Request, { params }: { params: Promise<{ token: string; anfrage: string }> }) {
  const { token, anfrage } = await params, s = await klientLies(token);
  const c = s.clients.find(x => x.access_token === token);
  const a = c && s.kdb_anfragen.find(x => x.id === anfrage && x.client_id === c.id && x.status === "uebernommen");
  const zu = a?.vorschlag ? seitherZu(a.vorschlag, await kdbLesen(darfHeilkunde(s.coach_profile?.fachrichtungen ?? []))) : new Map(), serien = a?.uebernommen?.serien.filter(x => !zu.has(x.protokoll)) ?? [];
  if (!a || !serien.length) return new Response("Nicht gefunden", { status: 404 });
  return new Response(kalenderdatei(serien, a.id, new Date()), {
    headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="arcava-weg.ics"', "cache-control": "no-store" },
  });
}
