"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { planStart, suche, wegAusProtokoll, type Anliegen, type Weg } from "@/lib/anliegen";
import { beende, bestandFuer, freieWochenzeit, gibFrei, hakeEinkauf, heute, lesePlan, MELDUNG, merkeMittel, seitherZu, setzeEigenes, setzeGericht, setzeHaken, uebernimm, waehleRolle, type KdbAnfrage, type VorschlagProtokoll } from "@/lib/anfrage";
import { eintragId } from "@/lib/eingabe";
import { KAPAZITAET_PUFFER } from "@/lib/katalog";
import { notfallIn } from "@/lib/kdb/erst";
import { kdbLesen, type Kdb } from "@/lib/kdb/lesen";
import { darfHeilkunde } from "@/lib/profile";
import { newId, now, type Client, type Store } from "@/lib/store";
import { coachLies, coachSchreibt, klientLies, klientSchreibt as schreibAlsKlient } from "@/lib/zugriff";

export type Antwort = { fehler: string } | null;

const text = (f: FormData, k: string, laenge = 600) => String(f.get(k) ?? "").trim().slice(0, laenge);
const coachPfad = (clientId: string, mehr = "") => "/coach/clients/" + clientId + "?tab=anfragen" + mehr;
const kdbFuer = (s: Store) => kdbLesen(darfHeilkunde(s.coach_profile?.fachrichtungen ?? []));

/** Notfallworte gehen vor: Dann steht sofort Hilfe da, und die Anfrage wird nicht gespeichert. */
async function stelle(clientVon: (s: Store) => Client | undefined, von: KdbAnfrage["von"], form: FormData): Promise<{ client: Client; notfall: string[]; id: string } | null> {
  const token = text(form, "token"), body = text(form, "body"), s = await (von === "client" ? klientLies(token) : coachLies()), client = clientVon(s);
  if (!client || !body) return null;
  const fund = suche((await kdbFuer(s)).daten, body);
  if (fund.notfall.length) return { client, notfall: fund.notfall, id: "" };
  const roh = text(form, "eingabe_id"), zeit = now();
  const merke = (st: Store) => {
    const neu = eintragId(st.kdb_anfragen, client.id, roh, body, newId());
    if (!neu) return roh;
    st.kdb_anfragen.push({ id: neu, client_id: client.id, von, body, created_at: zeit, updated_at: zeit, status: "neu", vorsicht: fund.vorsicht,
      vorschlag: null, absage: null, uebernommen: null, bewertung: null, beendet_at: null });
    return neu;
  };
  const id = await (von === "client" ? schreibAlsKlient(token, merke) : coachSchreibt(merke));
  return { client, notfall: [], id };
}

// Klient

const klientVon = (s: Store, form: FormData) => s.clients.find(x => x.access_token === text(form, "token"));
const klientPfad = (form: FormData, seite: string) => "/k/" + encodeURIComponent(text(form, "token")) + "/" + seite;

/** Jede Änderung des Klienten sucht die Anfrage zusätzlich über seinen Link. Eine fremde Kennung ändert nichts. */
async function klientSchreibt<T>(form: FormData, tu: (s: Store, c: Client, a: KdbAnfrage | undefined) => T): Promise<T | null> {
  const r = await schreibAlsKlient(text(form, "token"), s => {
    const c = klientVon(s, form);
    return c ? tu(s, c, s.kdb_anfragen.find(a => a.id === text(form, "anfrage_id") && a.client_id === c.id)) : null;
  });
  revalidatePath("/k/[token]", "layout");
  return r;
}

export async function stelleAnfrage(form: FormData) {
  const r = await stelle(s => klientVon(s, form), "client", form);
  redirect(klientPfad(form, "anfragen") + (!r ? "" : r.notfall.length ? "?hilfe=" + r.notfall.join(",") : "?gesendet=1"));
}
export async function zieheAnfrageZurueck(form: FormData) {
  await klientSchreibt(form, (_s, _c, a) => {
    if (a?.status !== "neu" || a.von !== "client") return;
    a.status = "zurueckgezogen";
    a.updated_at = now();
  });
}
export async function lehneVorschlagAb(form: FormData) {
  // Auch eine Begründung kann ein Hilferuf sein. Dann steht Hilfe da, und nichts wird gespeichert.
  const notfall = await notfallIn(text(form, "grund"));
  if (notfall.length) redirect(klientPfad(form, "anfragen") + "?hilfe=" + notfall.join(","));
  await klientSchreibt(form, (_s, _c, a) => {
    if (a?.status !== "freigegeben") return;
    a.status = "abgelehnt";
    a.absage = { von: "client", text: text(form, "grund") };
    a.updated_at = now();
  });
  redirect(klientPfad(form, "anfragen"));
}
export async function uebernimmVorschlag(_vorher: Antwort, form: FormData): Promise<Antwort> {
  const kdb = await kdbFuer(await klientLies(text(form, "token")));
  const fehler = await klientSchreibt(form, (s, c, a) => {
    if (a?.vorschlag && seitherZu(a.vorschlag, kdb).size) return MELDUNG.seither;
    const assessment = s.assessments.find(x => x.client_id === c.id), datum = heute(), zeit = freieWochenzeit(assessment, KAPAZITAET_PUFFER);
    return uebernimm(s, a, a?.vorschlag ? lesePlan(String(form.get("plan") ?? ""), a.vorschlag.plan) : null, form.getAll("ids").map(String),
      String(form.get("stand") ?? ""), bestandFuer(s, c.id, datum, zeit), now(), datum, assessment?.status === "freigegeben" ? assessment.ziele : [], form.getAll("spaeter").map(String), text(form, "rolle")) ?? "";
  });
  if (fehler !== "") return { fehler: fehler ?? MELDUNG.weg };
  redirect(klientPfad(form, "anfragen") + "?uebernommen=1");
}
export async function antworteMittel(form: FormData) {
  await klientSchreibt(form, (_s, _c, a) => merkeMittel(a, text(form, "mittel_id"), form.get("hat") === "1", now()));
}
export async function wechsleRolle(form: FormData) {
  await klientSchreibt(form, (_s, _c, a) => waehleRolle(a, text(form, "rolle"), now()));
}
export async function beendeWeg(form: FormData) {
  const wert = text(form, "bewertung");
  await klientSchreibt(form, (s, c, a) => { beende(s, a, form.get("essen") === "behalten", wert === "leicht" || wert === "passend" || wert === "zu_viel" ? wert : null, now(), s.assessments.find(x => x.client_id === c.id)?.ziele); });
  redirect(klientPfad(form, "anfragen") + "?beendet=1");
}
export async function hakeTermin(form: FormData) {
  await klientSchreibt(form, (_s, _c, a) => setzeHaken(a, text(form, "protokoll"), heute(), form.get("an") === "1", now()));
}
export async function hakeAufgabe(form: FormData) {
  await klientSchreibt(form, (_s, _c, a) => {
    const x = a?.status === "uebernommen" ? a.uebernommen?.aufgaben.find(y => y.id === text(form, "aufgabe_id")) : undefined;
    if (x) x.erledigt_at = form.get("an") === "1" ? now() : null;
  });
}
export async function speichereGericht(form: FormData) {
  const zutaten = text(form, "zutaten", 1500).split(/[\n,]/).map(z => z.trim()).filter(Boolean);
  await klientSchreibt(form, (s, c) => setzeGericht(s, c.id, Number(form.get("tag")), text(form, "mahlzeit"), text(form, "titel", 120), zutaten));
}
export async function ergaenzeEinkauf(form: FormData) {
  const was = text(form, "text", 120), id = text(form, "eingabe_id") || newId();
  await klientSchreibt(form, (s, c) => setzeEigenes(s, c.id, was ? { id, text: was } : null, text(form, "weg") || null));
}
export async function hakeEinkaufAb(form: FormData) {
  await klientSchreibt(form, (s, c) => hakeEinkauf(s, c.id, text(form, "text"), form.get("an") === "1"));
}

// Coach

export async function stelleAnfrageFuerKlient(form: FormData) {
  const id = text(form, "client_id");
  const r = await stelle(s => s.clients.find(c => c.id === id), "coach", form);
  redirect(coachPfad(id, !r ? "" : r.notfall.length ? "&hilfe=" + r.notfall.join(",") : "&anfrage=" + r.id));
}

/** Findet den gewählten Weg in der KDB. Was dort gesperrt ist, lässt sich auch mit einer selbst gebauten Adresse nicht wählen. */
function findeWeg(kdb: Kdb, anliegenId: string, wegId: string): { a: Anliegen | null; w: Weg } | null {
  const a = kdb.daten.anliegen.find(x => x.id === anliegenId), w = a?.wege.find(x => x.id === wegId);
  if (a && w) return { a, w };
  const p = kdb.protokolle.find(x => "protokoll:" + x.id === anliegenId && !x.gesperrt);
  return p ? { a: null, w: wegAusProtokoll(p) } : null;
}
export async function gibAnfrageFrei(_vorher: Antwort, form: FormData): Promise<Antwort> {
  const clientId = text(form, "client_id"), kdb = await kdbFuer(await coachLies());
  const gewaehlt = findeWeg(kdb, text(form, "anliegen_id"), text(form, "weg_id"));
  if (!gewaehlt) return { fehler: MELDUNG.gesperrt };
  const { a, w } = gewaehlt, datum = heute(), plan = lesePlan(String(form.get("plan") ?? ""), planStart(w, datum));
  if (!plan) return { fehler: MELDUNG.plan };
  const protokolle = kdb.protokolle.map(({ gegenanzeige_offen: _, ...p }): VorschlagProtokoll => p);
  const eins = a ? null : protokolle.find(p => p.id === w.protokolle[0].protokoll)!;
  const fehler = await coachSchreibt(s => gibFrei(s.kdb_anfragen.find(x => x.id === text(form, "anfrage_id") && x.client_id === clientId), {
    ...(a ? { anliegen_id: a.id } : {}), titel: w.titel, kurz: a?.kurz ?? "", abklaeren: a?.abklaeren ?? "", hinweis: a?.hinweis ?? eins?.hinweis ?? null, tradition: a?.tradition ?? null, quellen: a?.quellen ?? [],
    weg: w, plan, protokolle, nachricht: text(form, "nachricht", 1500) }, form.getAll("behalten").map(String), now(), datum));
  if (fehler) return { fehler };
  revalidatePath("/k/[token]", "layout");
  redirect(coachPfad(clientId, "&frei=1"));
}
export async function lehneAnfrageAb(form: FormData) {
  const clientId = text(form, "client_id");
  await coachSchreibt(s => {
    const a = s.kdb_anfragen.find(x => x.id === text(form, "anfrage_id") && x.client_id === clientId);
    if (a?.status !== "neu" && a?.status !== "freigegeben") return;
    a.status = "abgelehnt";
    a.absage = { von: "coach", text: text(form, "nachricht", 1500) };
    a.updated_at = now();
  });
  revalidatePath("/k/[token]", "layout");
  redirect(coachPfad(clientId));
}
/** Der Coach formuliert das Thema selbst. Name und Anfrage des Klienten gehen nicht mit. */
export async function merkeLuecke(form: FormData) {
  const thema = text(form, "thema", 120);
  if (thema) await coachSchreibt(s => { if (!s.kdb_luecken.some(l => l.text === thema)) s.kdb_luecken.push({ id: newId(), text: thema, created_at: now() }); });
  redirect(coachPfad(text(form, "client_id"), "&luecke=1"));
}
