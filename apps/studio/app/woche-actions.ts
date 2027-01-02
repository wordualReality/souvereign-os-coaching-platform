"use server";

import { revalidatePath } from "next/cache";
import { newId, now } from "@/lib/store";
import { coachSchreibt } from "@/lib/zugriff";

/** „Erledigt“ in der Wochenübersicht und „Ich habe mich gemeldet“ bei einem Krisenhinweis. Zweimal dasselbe ändert nichts. */
export async function hakeWocheAb(form: FormData) {
  const client_id = String(form.get("client_id") ?? ""), schluessel = String(form.get("schluessel") ?? "").slice(0, 300);
  await coachSchreibt(s => {
    if (!schluessel || !s.clients.some(c => c.id === client_id) || s.woche_erledigt.some(x => x.client_id === client_id && x.schluessel === schluessel)) return;
    s.woche_erledigt.push({ id: newId(), client_id, schluessel, am: now() });
  });
  revalidatePath("/coach", "layout");
}
