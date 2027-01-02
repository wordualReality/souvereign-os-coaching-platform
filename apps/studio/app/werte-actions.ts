"use server";

import { revalidatePath } from "next/cache";
import { ZEITEN } from "@/lib/draussen";
import { bestaetigteZiele } from "@/lib/gespraech";
import { leseBezug, leseTag, leseWert, richtungFuer } from "@/lib/messwerte";
import { tagVon } from "@/lib/rhythmus";
import { newId, now, zeitFuer } from "@/lib/store";
import { klientSchreibt } from "@/lib/zugriff";

// Messwerte und freie Zeit trägt nur der Klient ein (Doc 103, P14).

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
/** Kennung aus dem Formular: Ein zweites Abschicken legt nichts doppelt an. */
const kennung = (f: FormData) => { const id = text(f, "eingabe_id"); return /^[\w-]{16,64}$/.test(id) ? id : newId(); };
const fertig = (token: string) => revalidatePath("/k/" + token, "layout");

export async function legeMessgroesseAn(form: FormData) {
  const token = text(form, "token"), name = text(form, "name").slice(0, 80), id = kennung(form);
  if (!name) return;
  await klientSchreibt(token, s => {
    const c = s.clients[0];
    if (s.messgroessen.some(g => g.id === id)) return;
    s.messgroessen.push({ id, client_id: c.id, name, einheit: text(form, "einheit").slice(0, 20), richtung: richtungFuer(name, text(form, "richtung")),
      bezug: leseBezug(text(form, "bezug"), bestaetigteZiele(s.assessments[0]), s.assignments), geteilt: form.get("geteilt") === "1", created_at: now() });
  });
  fertig(token);
}

export async function trageWertEin(form: FormData) {
  const token = text(form, "token"), groesse = text(form, "groesse_id"), wert = leseWert(text(form, "wert")), id = kennung(form);
  if (wert === null) return;
  await klientSchreibt(token, s => {
    const c = s.clients[0], z = zeitFuer(s, c.id), am = leseTag(text(form, "am"), tagVon(z.jetzt, z.zone));
    if (!am || !s.messgroessen.some(g => g.id === groesse) || s.messwerte.some(w => w.id === id)) return;
    s.messwerte.push({ id, client_id: c.id, groesse_id: groesse, wert, am, eingetragen_am: now() });
  });
  fertig(token);
}

/** Korrigieren oder löschen. Der Bestwert ergibt sich danach neu. */
export async function aendereWert(form: FormData) {
  const token = text(form, "token"), id = text(form, "wert_id"), wert = leseWert(text(form, "wert")), weg = form.get("weg") === "1";
  await klientSchreibt(token, s => {
    const w = s.messwerte.find(x => x.id === id);
    if (!w) return;
    if (weg) s.messwerte = s.messwerte.filter(x => x !== w);
    else if (wert !== null) w.wert = wert;
  }, weg);
  fertig(token);
}

export async function setzeMessTeilen(form: FormData) {
  const token = text(form, "token"), id = text(form, "groesse_id"), an = form.get("an") === "1";
  await klientSchreibt(token, s => { const g = s.messgroessen.find(x => x.id === id); if (g) g.geteilt = an; }, !an);
  fertig(token);
}

export async function loescheMessgroesse(form: FormData) {
  const token = text(form, "token"), id = text(form, "groesse_id");
  await klientSchreibt(token, s => {
    s.messgroessen = s.messgroessen.filter(g => g.id !== id);
    s.messwerte = s.messwerte.filter(w => w.groesse_id !== id);
  }, true);
  fertig(token);
}

/** minuten 0 heißt „heute voll“, leer nimmt die Angabe zurück. */
export async function setzeFreieZeit(form: FormData) {
  const token = text(form, "token"), roh = text(form, "minuten"), minuten = Number(roh);
  if (roh && minuten !== 0 && !(ZEITEN as readonly number[]).includes(minuten)) return;
  await klientSchreibt(token, s => { s.freie_zeit = roh ? [{ client_id: s.clients[0].id, minuten, seit: now() }] : []; });
  fertig(token);
}
