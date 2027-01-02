"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { suche } from "@/lib/anliegen";
import { AREAS } from "@/lib/katalog";
import { kdbLesen } from "@/lib/kdb/lesen";
import { standFuer } from "@/lib/stand";
import { newId, now } from "@/lib/store";
import { klientLies, klientSchreibt } from "@/lib/zugriff";

/** „Das sehe ich anders“ (P26 Punkt 5). Die Einstufung bleibt, der Coach bekommt den Hinweis. Notfallworte gehen vor. */
export async function seheAnders(form: FormData) {
  const token = String(form.get("token") ?? ""), text = String(form.get("text") ?? "").trim().slice(0, 300), area = AREAS.find(a => a.key === form.get("area"))?.key;
  const s = await klientLies(token), not = text ? suche((await kdbLesen(false)).daten, text).notfall : [];
  if (not.length) redirect("/k/" + encodeURIComponent(token) + "?hilfe=" + not.join(","));
  const stand = area && standFuer(s, s.clients[0].id, area);
  if (!area || !stand) return;
  await klientSchreibt(token, d => {
    const client_id = d.clients[0].id;
    d.stand_einwaende = [...d.stand_einwaende.filter(x => x.area !== area), { id: newId(), client_id, area, stufe: stand.stufe, text, am: now(), gesehen_am: null }];
  });
  revalidatePath("/k/" + token, "layout");
}
