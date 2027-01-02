import Link from "next/link";
import { notFound } from "next/navigation";
import { Hilfreich, LageKarte, MusterCoach } from "@/app/Lage";
import { WochenBalken } from "@/app/JourneyBild";
import { bildFuer, satzFuer } from "@/lib/bild";
import { uebergebeneSeiten } from "@/lib/gespraech";
import { auswerten } from "@/lib/reizbild";
import { zeitFuer } from "@/lib/store";
import { coachSicht } from "@/lib/teilen";
import { geteilteJourneys, hilfeVon, lageVon, standWorte } from "@/lib/ueberblick";
import { coachLies } from "@/lib/zugriff";
import { Seite } from "../Gespraech";
import { Drucken } from "./Drucken";
import styles from "./druck.module.css";

export const dynamic = "force-dynamic";

/** Eine Seite vor dem Gespräch (Doc 106, P23 Punkt 5): dieselben Zahlen wie im Überblick, dazu „Zum Mitbringen“, soweit geteilt. */
export default async function Druckseite({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, s = coachSicht(await coachLies()), c = s.clients.find(x => x.id === id);
  if (!c) notFound();
  const vor = c.name.split(" ")[0], zeit = zeitFuer(s, c.id), journeys = geteilteJourneys(s, c.id), reize = s.reize.filter(r => r.client_id === c.id), weg = s.assessments.find(a => a.client_id === c.id)?.e0.widerrufen_am;
  const seite = uebergebeneSeiten(s.session_preps, c.id).find(p => p.status === "geteilt");
  return (
    <div className={styles.blatt} data-testid="druckseite">
      <p className={"muted " + styles.nurSchirm}><Link href="/coach">Klienten</Link> / <Link href={"/coach/clients/" + c.id}>{c.name}</Link> / Vor dem Gespräch</p>
      <div className={styles.kopf}><h1>{c.name}</h1><span className="muted">Stand {zeit.jetzt.toLocaleDateString("de-DE", { timeZone: zeit.zone })}</span><span className={styles.nurSchirm}><Drucken /></span></div>
      {weg ? <p className="warn">{vor} hat die Einwilligung widerrufen. Hier gibt es nichts zu zeigen.</p> : <>
        <LageKarte l={lageVon(s, c.id, vor)} vorname={vor} stand={standWorte(s, c.id)} />
        {journeys.map(j => { const b = bildFuer(j.assignment, j.program, j.versionen, s.step_completions, zeit); return !b.abgeschlossen && j.program.steps.length > 0 && (
          <section key={j.program.id} className="card"><h2>{j.program.title}</h2><p>{satzFuer(b, vor)}{!j.ganz && " Unvollständig, gezählt werden nur geteilte Schritte."}</p>{b.wochen.length >= 3 && <WochenBalken wochen={b.wochen.slice(-4)} />}</section>); })}
        <Hilfreich h={hilfeVon(s, c.id, journeys)} titel={"Was " + vor + " hilft"} />
        <MusterCoach liste={s.muster.filter(m => m.client_id === c.id)} vorname={vor} />
        {reize.length > 0 && <section className="card"><h2>Reize und Gewohnheiten</h2><p>{auswerten(reize, zeit).satz}</p></section>}
        {seite && <section className="card" data-testid="druck-mitbringen"><h2>Zum Mitbringen</h2><Seite p={seite} /></section>}
      </>}
    </div>
  );
}
