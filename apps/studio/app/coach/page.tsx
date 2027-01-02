import Link from "next/link";
import { redirect } from "next/navigation";
import { KlientAnlegen } from "./KlientAnlegen";
import { ErsteSchritte } from "./ErsteSchritte";
import { assignedPrograms, progressFor, zeitFuer } from "@/lib/store";
import { rueckzuege } from "@/lib/kdb/rueckzug";
import { coachLies } from "@/lib/zugriff";
import { coachSicht, nurGeteilte } from "@/lib/teilen";
import {
  assessmentOffen,
  gruendeHeute,
  leseFilter,
  passtFilter,
  phaseS,
  type GrundArt,
} from "@/lib/risiko";
import { hakeWocheAb } from "@/app/woche-actions";
import { ErledigtKnopf } from "@/app/k/[token]/ErledigtKnopf";
import { wochenbild } from "@/lib/auffaellig";
import { Woche } from "./Woche";
import { journeyZeilen } from "@/lib/lage";
import { geteilteJourneys } from "@/lib/ueberblick";
import styles from "./dashboard.module.css";

export const dynamic = "force-dynamic";

const FILTER: { wert: ReturnType<typeof leseFilter>; label: string; zeichen: string }[] = [
  { wert: "alle", label: "Alle", zeichen: "◎" },
  { wert: "braucht", label: "Braucht dich", zeichen: "!" },
  { wert: "assessment", label: "Assessment offen", zeichen: "○" },
  { wert: "phase-s", label: "Phase S", zeichen: "S" },
];

const GRUND_ZEICHEN: Record<GrundArt, string> = {
  krise: "!",
  akut: "▲",
  risiko: "▲",
  termin: "◷",
};

function GrundZeichen({ art }: { art: GrundArt }) {
  return <span className={styles.grundIcon} aria-hidden="true">{GRUND_ZEICHEN[art]}</span>;
}

export default async function CoachHome({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string | string[]; spaeter?: string }>;
}) {
  const s = coachSicht(await coachLies());
  const sp = await searchParams;
  // Beim ersten Start zuerst das Profil (75A v1.2 P1), auf Wunsch später. Mit dem ersten Klienten gibt es keinen Umweg mehr.
  if (!s.coach_profile && !s.clients.length && !sp.spaeter) redirect("/coach/profil");
  const filter = leseFilter(sp.filter);
  const jetzt = new Date();
  const braucht = s.clients
    .map(c => ({ client: c, gruende: gruendeHeute(s, c.id, jetzt) }))
    .filter(x => x.gruende.length > 0);
  const weg = await rueckzuege(s);
  const zeilen = journeyZeilen(s.clients.flatMap(client => geteilteJourneys(s, client.id).map(journey => ({ client, journey, ganz: journey.ganz, zeit: zeitFuer(s, client.id) }))), s.step_completions);
  const woche = wochenbild(s.clients, s, id => geteilteJourneys(s, id), id => zeitFuer(s, id), s.woche_erledigt);
  const sichtbar = s.clients.filter(c => passtFilter(s, c.id, filter, jetzt));

  return (
    <div>
      <ErsteSchritte s={s} />
      {weg.length > 0 && <section className="warn" data-testid="quelle-zurueckgezogen" style={{ marginBottom: "1.25rem" }}><strong>Die KDB hat Quellen zurückgezogen.</strong> Betroffen: {weg.map((x, i) => <span key={x.clientId + x.wo}>{i > 0 && ", "}<Link href={"/coach/clients/" + x.clientId + "?tab=" + (x.anfrage ? "anfragen" : "journey")}>{s.clients.find(c => c.id === x.clientId)?.name}</Link> („{x.wo}“)</span>)}</section>}
      <section className={"card " + styles.heute} aria-labelledby="heute" data-testid="braucht-heute">
        <div className={styles.heuteKopf}>
          <h1 id="heute">Braucht dich heute</h1>
          {s.clients.length > 0 && (
            <span className={styles.zaehler} data-testid="braucht-zaehler">
              <span aria-hidden="true">!</span>
              {braucht.length === 1 ? "1 Klient" : braucht.length + " Klienten"}
            </span>
          )}
        </div>
        {s.clients.length === 0 ? (
          <p className="empty" data-testid="keine-klienten-heute">Noch keine Klienten. Lege unten den ersten an.</p>
        ) : braucht.length === 0 ? (
          <p className="empty" data-testid="niemand-braucht">Niemand braucht dich heute.</p>
        ) : (
          <ul className={styles.heuteListe}>
            {braucht.map(({ client, gruende }) => (
              <li key={client.id} className={styles.heuteItem} data-testid={"braucht-" + client.id} data-name={client.name}>
                <Link className={styles.klientName} href={"/coach/clients/" + client.id}>
                  <span aria-hidden="true">▸</span>
                  {client.name}
                </Link>
                <ul className={styles.gruende}>
                  {gruende.map((g, i) => (
                    <li key={g.art + i} className={g.art === "krise" ? styles.krise : styles.grund + (g.art === "risiko" ? " " + styles.grundRisiko : "")} data-testid={"grund-" + g.art}>
                      {g.art !== "krise" && <GrundZeichen art={g.art} />}
                      <span className={styles.grundText}>{g.text}</span>
                      {g.schluessel && <form action={hakeWocheAb}><input type="hidden" name="client_id" value={client.id} /><input type="hidden" name="schluessel" value={g.schluessel} /><ErledigtKnopf stand={g.schluessel} className="">Ich habe mich gemeldet</ErledigtKnopf></form>}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>

      {s.clients.length > 0 && <Woche bild={woche} />}
      {zeilen.length > 0 && <section className="card" aria-labelledby="je-journey" data-testid="je-journey" style={{ marginBottom: "1.25rem" }}>
        <h2 id="je-journey">Laufende Journeys</h2>
        <ul className={styles.jeJourney}>{zeilen.map(z => (
          <li key={z.id} data-testid="journey-zeile">
            <strong>{z.titel}</strong>
            {z.zahlen ? <p>{z.klienten.length} Klienten{z.zahlen.phasen.length > 0 && ": " + z.zahlen.phasen.map(p => p.n + " in „" + p.titel + "“").join(", ")}. {z.zahlen.zuViel ? "Am häufigsten zu viel: „" + z.zahlen.zuViel.titel + "“, bei " + z.zahlen.zuViel.n + "." : "Kein Schritt war zu viel."}{z.zahlen.unvollstaendig && " Unvollständig, gezählt wird nur Geteiltes."}</p>
              : <p>{z.klienten.map((c, i) => <span key={c.id}>{i > 0 && ", "}<Link href={"/coach/clients/" + c.id}>{c.name}</Link></span>)}</p>}
          </li>))}</ul>
      </section>}

      <div className="grid">
        <section className="card" aria-labelledby="k">
          <h2 id="k">Meine Klienten</h2>
          <nav className={styles.filter} aria-label="Klienten filtern" data-testid="filter">
            {FILTER.map(f => (
              <Link
                key={f.wert}
                href={f.wert === "alle" ? "/coach" : "/coach?filter=" + f.wert}
                aria-current={filter === f.wert ? "page" : undefined}
                data-testid={"filter-" + f.wert}
              >
                <span aria-hidden="true">{f.zeichen}</span>
                {f.label}
              </Link>
            ))}
          </nav>
          {s.clients.length === 0 ? (
            <p className="empty">Noch keine Klienten. Lege rechts den ersten an.</p>
          ) : sichtbar.length === 0 ? (
            <p className="empty" data-testid="filter-leer">Keine Klienten in diesem Filter.</p>
          ) : (
            <div className={styles.liste}>
              <ul className="list" data-testid="klienten-liste">
                {sichtbar.map(c => {
                  const ap = assignedPrograms(s, c.id);
                  const first = ap[0];
                  const p = first ? progressFor(s, c.id, nurGeteilte(s.steps_nicht_geteilt, c.id, first.program)) : null;
                  const as = s.assessments.find(o => o.client_id === c.id);
                  const unread = s.messages.filter(m => m.client_id === c.id).at(-1)?.author === "client";
                  return (
                    <li key={c.id} data-testid={"klient-" + c.id} data-name={c.name}>
                      <div>
                        <Link href={"/coach/clients/" + c.id}><strong>{c.name}</strong></Link>
                        <div className="muted">{first ? first.program.title : "Kein Programm zugewiesen"}</div>
                      </div>
                      <div className={styles.pills}>
                        {assessmentOffen(s, c.id) && <span className="pill">Assessment offen</span>}
                        {as?.status === "abgeschlossen" && <span className="pill S">Assessment auswerten</span>}
                        {s.acute_uses.some(u => u.client_id === c.id && !u.seen_by_coach) && <span className="pill S">Akut genutzt</span>}
                        {unread && <span className="pill">Neue Nachricht</span>}
                        {phaseS(s, c.id) && <span className="pill S">Phase S</span>}
                      </div>
                      {p && (
                        <div title={p.count + " von " + p.total + (p.total < first.program.steps.length ? " geteilten" : "") + " Schritten"}>
                          <div className="bar"><span style={{ width: p.percent + "%" }} /></div>
                          <div className="muted">{p.count}/{p.total} erledigt</div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
        <section className="card" aria-labelledby="n">
          <h2 id="n">Klient anlegen</h2>
          <KlientAnlegen />
        </section>
      </div>
    </div>
  );
}
