import Link from "next/link";
import { notFound } from "next/navigation";
import { addCoachNote, assignProgram, upgradeAssignment, freigebenAssessment, markAcuteSeen, reopenAssessment, saveCoachArea, saveZiel, sendCoachMessage } from "../../../actions";
import { Aktivitaet } from "./Aktivitaet";
import { Fragen } from "./Fragen";
import { Lernen, type LernenSuche } from "./Lernen";
import { Anfragen, type AnfragenSuche } from "./Anfragen";
import { Gespraech } from "./Gespraech";
import { SchrittBegleitung } from "./SchrittBegleitung";
import { uebergebeneSeiten } from "@/lib/gespraech";
import { DOMAINS } from "@/lib/anliegen";
import * as K from "@/lib/katalog";
import * as KDB from "@/lib/kdb/konstitution";
import * as P from "@/lib/profile";
import { AREAS as ALT_AREAS, assignedPrograms, kadenzText, newId, progressFor, zeitFuer, type Assessment, type Ziel } from "@/lib/store";
import { coachLies } from "@/lib/zugriff";
import { abschluesseFuer } from "@/lib/fortschritt";
import { istWiederkehrend, rhythmusFuer } from "@/lib/rhythmus";
import { coachSicht, istGeteilt, nurGeteilte } from "@/lib/teilen";
import { Zugang } from "./Zugang";
import { Aufnahme } from "./Aufnahme";
import { Sov } from "./Sov";
import { Hilfreich, LageKarte, MusterCoach } from "@/app/Lage";
import { hilfeVon, lageVon, standWorte } from "@/lib/ueberblick";
import { StandJeBereich } from "./StandJeBereich";
import { Zuweisen } from "./Zuweisen";
import { hinweisFuer, offenePfeiler, standFuer, STUFEN_NAMEN } from "@/lib/stand";
import { kdbLesen } from "@/lib/kdb/lesen";
import { Gegenanzeigen } from "../../Gegenanzeigen";
import { VerlaufJeBereich } from "@/app/Verlauf";
import { MesswertBild } from "@/app/Messwerte";
import { RueckblickKarte } from "@/app/Rueckblick";
import bildStil from "@/app/bild.module.css";
import { bezugText, zuJourney } from "@/lib/bezug";
import { JourneyBild } from "@/app/JourneyBild";
import { auswerten } from "@/lib/reizbild";
import { bildFuer, zeitraumAus } from "@/lib/bild";
import { abgleichFuer } from "@/lib/gegenanzeige";
import { rueckzuege } from "@/lib/kdb/rueckzug";

export const dynamic = "force-dynamic";

const fmt = (iso: string) => new Date(iso).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });
const tageText = (n: number) => n + (n === 1 ? " Tag" : " Tagen");
const TABS = [["ueberblick", "Überblick"], ["assessment", "Assessment"], ["ziele", "Ziele"], ["journey", "Journey"], ["anfragen", "Anfragen"], ["aktivitaet", "Aktivität"], ["nachrichten", "Nachrichten"], ["notizen", "Notizen"]] as const;
type Tab = (typeof TABS)[number][0];
const PHASE_TEXT: Record<string, string> = { S: "Alarm, stabilisieren", O: "Stabil, ordnen", W: "Wachstum, wachsen" };
const FEHLER: Record<string, string> = {
  max3: "Pro Bereich sind höchstens 3 aktive Ziele erlaubt. Setz ein anderes Ziel auf später.",
  wminimal: "Solange ein Bereich auf Alarm steht, bekommen Wachstums-Bereiche nur ein Minimalziel: höchstens 15 Minuten am Tag, also 105 Minuten pro Woche.",
  kapazitaet: "Die aktiven Ziele brauchen mehr Zeit als die verfügbare Kapazität. Kürze Zeiten oder setz Ziele auf später.",
  keineziele: "Für die Freigabe braucht es mindestens ein aktives Ziel.",
  status: "Der Klient hat das Assessment noch nicht abgeschickt.",
  leer: "Bitte gib dem Ziel einen Namen.",
};

/** Vorschlag für die Phase aus Selbsteinschätzung und Last. Der Coach entscheidet. */
function phaseVorschlag(a: Assessment, k: K.AreaKey): "S" | "O" | "W" | "" {
  const t = a.areas[k];
  if (t.selbstphase === "alarm" || (t.last ?? 0) >= 7) return "S";
  if (t.selbstphase === "wachstum" && (t.last ?? 10) <= 3) return "W";
  if (t.selbstphase || t.last !== null) return "O";
  return "";
}

function QA({ q, a }: { q: string; a: string | null | undefined }) {
  return <div className="qa"><dt>{q}</dt><dd className={a ? "" : "leer"}>{a || "keine Angabe"}</dd></div>;
}

function ZielForm({ clientId, area, z }: { clientId: string; area: K.AreaKey; z?: Ziel }) {
  return (
    <form action={saveZiel} className="stack" data-testid={z ? "ziel-" + z.id : "neues-ziel-" + area}>
      <input type="hidden" name="client_id" value={clientId} />
      <input type="hidden" name="area" value={area} />
      {z && <input type="hidden" name="id" value={z.id} />}
      <label>Ziel<input name="ziel" defaultValue={z?.ziel} required placeholder="z. B. Bildschirmende 22 Uhr an 5 Abenden" /></label>
      <label>Warum (in Worten des Klienten)<input name="warum" defaultValue={z?.warum} /></label>
      <div className="row">
        <label>Horizont<select name="horizont" defaultValue={z?.horizont ?? "quartal"}><option value="akut">akut</option><option value="quartal">Quartal</option><option value="vision">Vision</option></select></label>
        <label>Minuten pro Woche<input type="number" name="zeit_pro_woche_min" min={0} step={1} defaultValue={z?.zeit_pro_woche_min ?? 30} /></label>
        <label>Entscheidung<select name="entscheidung" defaultValue={z?.entscheidung ?? "aktiv"}><option value="aktiv">aktiv</option><option value="spaeter">später</option><option value="verworfen">verworfen</option></select></label>
      </div>
      <label>Domain<select name="domain" defaultValue={z?.domain ?? ""} data-testid="domain">
        <option value="">noch offen</option>
        {Object.entries(DOMAINS).filter(([, d]) => d.area === area.toUpperCase()).map(([k, d]) => <option key={k} value={k}>{d.name}</option>)}
        {z?.domain && !Object.hasOwn(DOMAINS, z.domain) && <option value={z.domain}>{z.domain} (frei eingetragen)</option>}
      </select></label>
      <details>
        <summary className="muted">Weitere Felder: Modul, Voraussetzung, Unterstützung, Konflikt, Status</summary>
        <div className="stack" style={{ marginTop: ".6rem" }}>
          <div className="row">
            <label>Modul<input name="module" defaultValue={z?.module} /></label>
          </div>
          <label>Voraussetzung (muss vorher stehen)<input name="voraussetzung" defaultValue={z?.voraussetzung} /></label>
          <label>Unterstützung aus anderen Bereichen (hilft)<input name="unterstuetzung" defaultValue={z?.unterstuetzung} /></label>
          <label>Konflikt mit anderen Zielen (stört)<input name="konflikt" defaultValue={z?.konflikt} /></label>
          <label>Status<select name="status_tag" defaultValue={z?.status_tag ?? "USER_REPORTED"}><option value="USER_REPORTED">vom Klienten genannt</option><option value="VERIFIED">belegt</option><option value="UNKNOWN">unklar</option></select></label>
        </div>
      </details>
      <button type="submit" className={z ? "ghost" : ""}>{z ? "Ziel speichern" : "Ziel hinzufügen"}</button>
    </form>
  );
}

export default async function ClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; fehler?: string; art?: string; gegen?: string; zeit?: string; rueck?: string; woche?: string } & AnfragenSuche & LernenSuche> }) {
  const { id } = await params;
  const sp = await searchParams;
  const tab: Tab = (TABS.find(t => t[0] === sp.tab)?.[0] ?? "ueberblick") as Tab;
  const s = coachSicht(await coachLies());
  const c = s.clients.find(x => x.id === id);
  if (!c) notFound();
  const vor = c.name.split(" ")[0];
  const ap = assignedPrograms(s, c.id);
  const open = s.programs.filter(p => !ap.some(x => x.program.id === p.id));
  const msgs = s.messages.filter(m => m.client_id === c.id);
  const uses = s.acute_uses.filter(u => u.client_id === c.id).reverse();
  const notes = s.coach_notes.filter(n => n.client_id === c.id).reverse();
  const a = s.assessments.find(x => x.client_id === c.id);
  const altOb = s.onboarding_sessions.find(o => o.client_id === c.id);
  const RL: Record<string, string> = { leicht: "leicht", passend: "passend", zu_viel: "zu viel" };
  const statusText = !a ? "nicht begonnen" : a.status === "in_arbeit" ? "in Arbeit" : a.status === "abgeschlossen" ? "abgeschickt, wartet auf Auswertung" : "freigegeben";
  const sov = s.sov_importe.find(x => x.client_id === c.id), weg = (await rueckzuege(s)).filter(x => x.clientId === c.id);
  const gegen = sp.gegen ? s.programs.find(p => p.id === sp.gegen) : undefined, gegenZeilen = gegen ? abgleichFuer(s, c.id, gegen.steps) : [];
  const sichtbar = (k: K.AreaKey) => Boolean(a && a.areas[k].teilen);
  const kap = a ? Math.floor((a.e4.wochenzeit_min ?? 0) * (1 - K.KAPAZITAET_PUFFER)) : 0;
  const aktivMin = a ? a.ziele.filter(z => z.entscheidung === "aktiv").reduce((n, z) => n + z.zeit_pro_woche_min, 0) : 0;
  const offeneAkut = uses.filter(u => !u.seen_by_coach).length;
  const fr = s.coach_profile?.fachrichtungen ?? [];
  const stufen = tab === "journey" ? (await kdbLesen(P.darfHeilkunde(fr))).stufen : null;
  const heilkunde = P.darfHeilkunde(fr);
  const alleProbleme = [...K.PROBLEME, ...P.PROFIL_PROBLEME];
  const zweig = a ? K.AUSGANGSLAGEN.find(x => x.v === a.ausgangslage) : undefined;
  const prak = a ? KDB.prakritiAuswerten(a.prakriti) : null;
  const vik = a && Object.keys(a.vikriti).length ? KDB.vikritiAuswerten(a.vikriti) : null;
  const guna = a ? K.gunaVorschlag(a.feld, a.koerper_signal) : "";
  const fachFragenAlle = [...P.FACHRICHTUNGEN.flatMap(f => f.fragen), ...(s.coach_profile?.eigene_fragen ?? [])];

  const geteilteVersionen = (id: string) => s.journey_versions.filter(v => v.journey_id === id).map(v => ({ ...v, steps: v.steps.filter(st => istGeteilt(s.steps_nicht_geteilt, c.id, id, st.id)) }));
  const uebrige = s.messgroessen.filter(g => g.client_id === c.id && !ap.some(x => zuJourney(g, x.program.id)));

  return (
    <>
      <p className="muted"><Link href="/coach">Klienten</Link> / {c.name}</p>
      <div className="areahead">
        <h1>{c.name}</h1>
        <span className={"pill" + (a?.status === "abgeschlossen" ? " S" : "")} data-testid="assessment-status">Assessment: {statusText}</span>
        {offeneAkut > 0 && <span className="pill S">{offeneAkut} Akut ungesehen</span>}
        {s.kdb_anfragen.some(x => x.client_id === c.id && x.von === "client" && x.status === "neu") && <Link className="pill S" href={"/coach/clients/" + c.id + "?tab=anfragen"}>Neue Anfrage</Link>}
      </div>
      <nav className="tabs" aria-label="Bereiche des Klienten">
        {TABS.map(([k, l]) => <Link key={k} href={"/coach/clients/" + c.id + "?tab=" + k} className={k === tab ? "on" : ""}>{l}</Link>)}
      </nav>
      {sp.fehler && Object.hasOwn(FEHLER, sp.fehler) && <p className="warn" role="alert" data-testid="fehler">{FEHLER[sp.fehler]}</p>}

      {weg.length > 0 && <p className="warn" role="status" data-testid="quelle-zurueckgezogen">Die KDB hat eine Quelle zurückgezogen: {weg.map(x => "„" + x.wo + "“").join(", ")}. {vor} sieht einen Hinweis. Ersetz den Schritt oder beende den Weg.</p>}
      {a?.e0.widerrufen_am && <p className="warn" role="status" data-testid="einwilligung-widerrufen">{vor} hat die Einwilligung am {new Date(a.e0.widerrufen_am).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })} widerrufen. Antworten und Fortschritt siehst du nicht mehr, und Neues kommt nicht an. Nachrichten und vereinbarte Ziele bleiben.</p>}
      {tab === "assessment" && sov && <Sov sov={sov} vorname={vor} />}
      {tab === "ueberblick" && ap.length > 0 && !a?.e0.widerrufen_am && <LageKarte l={lageVon(s, c.id, vor)} vorname={vor} stand={standWorte(s, c.id)} kinder={<Link className="btn ghost" href={"/coach/clients/" + c.id + "/druck"}>Seite für das Gespräch drucken</Link>} />}
      {tab === "ueberblick" && ap.map(({ assignment, program }) => {
        const geteilt = nurGeteilte(s.steps_nicht_geteilt, c.id, program), zeit = zeitFuer(s, c.id);
        return (
          <section key={program.id} className="card" data-testid="klient-bild" style={{ marginBottom: "1.25rem" }}>
            <h2>{program.title}</h2>
            {geteilt.steps.length < program.steps.length && <p className="warn" data-testid="bild-unvollstaendig">Unvollständig: {vor} teilt {geteilt.steps.length} von {program.steps.length} Schritten mit dir. Gezählt werden nur die geteilten.</p>}
            {geteilt.steps.length ? <JourneyBild bild={bildFuer(assignment, geteilt, geteilteVersionen(program.id), s.step_completions, zeit)} program={geteilt} completions={s.step_completions} clientId={c.id} zeit={zeit} zeitraum={zeitraumAus(sp.zeit)} href={z => "?tab=ueberblick&zeit=" + z + (sp.rueck ? "&rueck=" + encodeURIComponent(sp.rueck) : "")} groessen={s.messgroessen.filter(g => g.client_id === c.id && zuJourney(g, program.id))} werte={s.messwerte} du={vor} woche={sp.woche} anker={"j-" + program.id} /> : <p className="empty">Hier gibt es gerade nichts zu zeigen.</p>}
          </section>
        );
      })}
      {tab === "ueberblick" && ap.length > 0 && <RueckblickKarte s={s} clientId={c.id} zeit={zeitFuer(s, c.id)} wunsch={sp.rueck} titel={"Rückblick mit " + vor} href={a => "?tab=ueberblick&zeit=" + zeitraumAus(sp.zeit) + "&rueck=" + a}
        unvollstaendig={s.steps_nicht_geteilt.some(x => x.client_id === c.id) ? "Unvollständig, gezählt wird nur Geteiltes." : undefined}
        journeys={ap.map(x => ({ assignment: x.assignment, program: nurGeteilte(s.steps_nicht_geteilt, c.id, x.program), versionen: geteilteVersionen(x.program.id) }))} />}
      {tab === "ueberblick" && <MusterCoach liste={s.muster.filter(m => m.client_id === c.id)} vorname={vor} />}
      {tab === "ueberblick" && <Hilfreich h={hilfeVon(s, c.id, ap.map(x => ({ assignment: x.assignment, program: x.program, versionen: [] })))} titel={"Was " + vor + " hilft"} />}
      {tab === "ueberblick" && s.reize.some(r => r.client_id === c.id) && <section className="card" data-testid="klient-reize" style={{ marginBottom: "1.25rem" }}><h2>Reize und Gewohnheiten</h2><p className={bildStil.satz}>{auswerten(s.reize.filter(r => r.client_id === c.id), zeitFuer(s, c.id)).satz}</p><Link className="btn" href={"/coach/clients/" + c.id + "/gewohnheiten"}>Bild und Vorschläge ansehen</Link></section>}
      {tab === "ueberblick" && uebrige.length > 0 && <section className="card" data-testid="klient-werte" style={{ marginBottom: "1.25rem" }}><h2>Messwerte</h2><div className={bildStil.messwerte}>{uebrige.map(g => <MesswertBild key={g.id} g={g} alle={s.messwerte} bezug={bezugText(s, g.bezug)} />)}</div></section>}
      {tab === "ueberblick" && <StandJeBereich s={s} clientId={c.id} vorname={vor} wichtig={[...(a?.ziele ?? []).filter(z => z.entscheidung === "aktiv").map(z => z.area), ...ap.flatMap(x => x.program.steps.map(st => st.area ?? ""))]} />}
      {tab === "ueberblick" && (
        <div className="grid">
          <section className="card">
            {c.email && <p className="muted">{c.email}</p>}
            {c.goal && <p><strong>Anliegen:</strong> {c.goal}</p>}
            <Aufnahme client={c} assessment={a}><Zugang client={c} betreuung={s.betreuung.find(b => b.client_id === c.id)!} /></Aufnahme>
            <h2 style={{ marginTop: "1.25rem" }}>Nächster Schritt</h2>
            <p>{!a || a.status === "in_arbeit" ? vor + " füllt das Assessment aus" + (a ? " (zuletzt " + fmt(a.updated_at) + ")." : ". Schick den Link.")
              : a.status === "abgeschlossen" ? (a.ausgangslage === "alarm" ? "Drei Akutprobleme prüfen und Woche 1 im Reiter Ziele freigeben." : "Assessment auswerten: Ziele prüfen, bei ausführlicher Fassung Phase je Bereich setzen, freigeben.")
              : "Journey begleiten, Rückmeldungen lesen."}</p>
            {a?.status === "abgeschlossen" && <Link className="btn" href={"/coach/clients/" + c.id + "?tab=assessment"}>Assessment auswerten</Link>}
          </section>
          <section className="card">
            {a && zweig && <p data-testid="ueberblick-zweig"><span className="pill">{zweig.buchstabe} {zweig.titel}</span> {a.belastung !== null && <span className={"pill" + (a.belastung >= K.ALARM_SCHWELLE ? " S" : "")}>Belastung {a.belastung}</span>} {guna && <span className="pill">Vorschlag {guna}</span>}</p>}
            {a?.ausgangslage === "alarm" && a.zweig_alarm.top.length > 0 && <ol>{a.zweig_alarm.top.map(id => <li key={id}>{alleProbleme.find(p => p.id === id)?.l}: {a.zweig_alarm.erleichterung[id] ?? "offen"}</li>)}</ol>}
            <h2>Last je Bereich</h2>
            {!a || !a.vollversion ? <p className="empty">Last je Bereich kommt mit der ausführlichen Fassung.</p> : (
              <>
                {K.AREAS.map(ar => {
                  const t = a.areas[ar.key]; const ph = a.coach[ar.key].phase;
                  return (
                    <div key={ar.key} className="lastbar">
                      <span>{ar.icon} {ar.label}</span>
                      <div className="bar"><span className={(t.last ?? 0) >= 7 ? "hoch" : ""} style={{ width: (t.last ?? 0) * 10 + "%" }} /></div>
                      <span>{t.last ?? "?"}</span>
                      <span className={"pill " + ph}>{ph || "?"}</span>
                    </div>
                  );
                })}
                <p className="muted">Zahl = Last 0 bis 10 laut Klient. Rechts die Phase, die du gesetzt hast: S Alarm (stabilisieren), O Stabil (ordnen), W Wachstum (wachsen).</p>
              </>
            )}
            <Gespraech seiten={uebergebeneSeiten(s.session_preps, c.id)} vorname={vor} />
            {uses.length > 0 && (
              <>
                <h2 style={{ marginTop: "1rem" }}>Akut-Nutzungen</h2>
                <ul className="list">
                  {uses.map(u => (
                    <li key={u.id}>
                      <span><strong>{s.acute_protocols.find(p => p.id === u.protocol_id)?.title ?? "Protokoll"}</strong><span className="muted"> · {fmt(u.started_at)}</span>{u.note && <><br />{u.note}</>}</span>
                      <span className={"pill" + (u.seen_by_coach ? "" : " S")}>{u.before} → {u.after ?? "abgebrochen"}</span>
                    </li>
                  ))}
                </ul>
                {offeneAkut > 0 && <form action={markAcuteSeen}><input type="hidden" name="client_id" value={c.id} /><button type="submit" className="ghost">Gesehen</button></form>}
              </>
            )}
          </section>
        </div>
      )}

      {tab === "assessment" && (
        !a ? <p className="empty">{vor} hat das Assessment noch nicht begonnen. Der Link im Überblick startet es.</p> : a.freigabe_widerrufen || a.e0.widerrufen_am ? <p className="empty" data-testid="widerrufen">{vor} teilt die Antworten gerade nicht mit dir. Sprich es an, wenn du sie brauchst.</p> : (
          <>
            {a.status === "in_arbeit" && <p className="warn">Noch in Arbeit. Du siehst den Zwischenstand.</p>}
            <section className="card" data-testid="einstieg" style={{ marginBottom: "1.25rem" }}>
              <h2>Einstieg</h2>
              <div className="grid">
                <dl>
                  <QA q={"Profil (" + (a.person_profile.suggested_by === "rule" ? "aus Satz vorgeschlagen, bestätigt" : "von Hand") + ")"} a={[...a.person_profile.life_phase.map(id => P.LEBENSPHASEN.find(x => x.id === id)?.label), P.WORK_MODEL.find(x => x.v === a.person_profile.work_model)?.l, P.DAY_PLACE.find(x => x.v === a.person_profile.day_place)?.l, P.HOUSEHOLD.find(x => x.v === a.person_profile.household)?.l, P.AGE_RANGE.find(x => x.v === a.person_profile.age_range)?.l, a.person_profile.life_event && a.person_profile.life_event !== "none" ? P.LIFE_EVENT.find(x => x.v === a.person_profile.life_event)?.l : ""].filter(Boolean).join(", ")} />
                  <QA q="In eigenen Worten" a={a.person_profile.self_description} />
                  {Object.keys(a.stand ?? {}).length > 0 && <QA q="Was schon läuft" a={K.AREAS.filter(x => a.stand?.[x.key]).map(x => x.label + ": " + STUFEN_NAMEN[a.stand![x.key]!.stufe]).join("\n")} />}
                  <QA q="Ausgangslage" a={zweig ? zweig.buchstabe + " " + zweig.titel : ""} />
                  <QA q="Belastung" a={a.belastung !== null ? a.belastung + " von 10" : ""} />
                  <QA q="Zustand (Energie, angenehm)" a={a.feld ? "Energie " + a.feld.energie + " von 4, angenehm " + a.feld.angenehm + " von 4" + (guna ? ". Vorschlag " + guna + " (Regel " + K.GUNA_REGEL_VERSION + ", vom Klienten noch nicht bestätigt)" : ". Kein eindeutiger Guna, im Gespräch klären.") : ""} />
                  <QA q="Körper" a={[...a.koerper_signal, ...a.koerper_karte.map(x => "zieht: " + x)].join(", ")} />
                  <QA q="Ort, Wetter" a={a.e1.wohnort ? a.e1.wohnort + (a.wetter_erlaubt ? ", Wetter erlaubt" : a.wetter_erlaubt === false ? ", Wetter nicht erlaubt" : "") : ""} />
                  <QA q="Kälte, Hitze" a={[a.e1.kaelte, a.e1.hitze].filter(Boolean).join(" / ")} />
                </dl>
                <dl>
                  <QA q={"Konstitution (" + (prak?.beantwortet ?? 0) + " von 30 Fragen, Tradition, keine Diagnose)"} a={prak && prak.beantwortet ? (prak.typ ? prak.typ + ": " : "noch kein Typ, zu wenige Antworten: ") + "Vata " + prak.anteil.vata + " %, Pitta " + prak.anteil.pitta + " %, Kapha " + prak.anteil.kapha + " %" : ""} />
                  {vik && <QA q="Gerade aus dem Gleichgewicht" a={vik.erhoeht.length ? vik.erhoeht.map(d => KDB.DOSHA_LABEL[d]).join(", ") : "nichts deutlich erhöht"} />}
                  {a.ausgangslage === "alarm" && <QA q="Drei Akutprobleme mit Wochenschritt" a={a.zweig_alarm.top.map((id, i) => (i + 1) + ". " + (alleProbleme.find(p => p.id === id)?.l ?? id) + ": " + (a.zweig_alarm.erleichterung[id] ?? "offen")).join("\n")} />}
                  {a.ausgangslage === "alarm" && <QA q="Weitere Probleme" a={a.zweig_alarm.probleme.filter(id => !a.zweig_alarm.top.includes(id)).map(id => alleProbleme.find(p => p.id === id)?.l ?? id).join(", ")} />}
                  {a.ausgangslage === "ziel" && <QA q="Ziel" a={[a.zweig_ziel.text, a.zweig_ziel.start || a.zweig_ziel.ziel ? "von " + (a.zweig_ziel.start || "?") + " auf " + (a.zweig_ziel.ziel || "?") + " " + a.zweig_ziel.einheit : "", a.zweig_ziel.wochen ? a.zweig_ziel.wochen + " Wochen" : "", a.zweig_ziel.tage ? a.zweig_ziel.tage + " Tage pro Woche" : ""].filter(Boolean).join(", ")} />}
                  {a.ausgangslage === "baseline" && <QA q="Früher besser" a={[a.zweig_baseline.besser.join(", "), a.zweig_baseline.wann, a.zweig_baseline.getragen.length ? "trug: " + a.zweig_baseline.getragen.join(", ") : ""].filter(Boolean).join("; ")} />}
                  {a.ausgangslage === "halten" && <QA q="Halten" a={["läuft gut: " + a.zweig_halten.gut.join(", "), "nicht wegbrechen: " + a.zweig_halten.non_negotiables, "Frühwarnzeichen: " + a.zweig_halten.fruehwarn.join(", ")].join("\n")} />}
                  {Object.entries(a.fach).map(([id, v]) => {
                    const q = fachFragenAlle.find(x => x.id === id);
                    return <QA key={id} q={"Fachfrage: " + (q?.frage ?? id)} a={q && "heilkunde" in q && q.heilkunde && !heilkunde ? "beantwortet, nur mit Heilkunde-Zulassung sichtbar" : v} />;
                  })}
                  {Object.keys(a.muster).length > 0 && K.MUSTER.filter(m => a.muster[m.id]).map(m => <QA key={m.id} q={"Muster: " + m.frage} a={a.muster[m.id]} />)}
                </dl>
              </div>
            </section>
            {a.vollversion && <div className="grid">
              <section className="card">
                <h2>Etappe 0 bis 2: Rahmen und Zustand</h2>
                <dl>
                  <QA q="Rolle" a={a.e0.rolle === "klient_und_selbst" ? "Klient und für sich selbst (Doppelrolle)" : a.e0.rolle ? "Klient" : ""} />
                  <QA q="Einwilligung" a={a.e0.einwilligung ? "erteilt" : "fehlt"} />
                  <QA q="Wohnort, Zeitzone" a={[a.e1.wohnort, a.e1.zeitzone].filter(Boolean).join(", ")} />
                  <QA q="Kälte / Hitze" a={a.e1.kaelte || a.e1.hitze ? "friert " + (a.e1.kaelte || "?") + ", zu warm " + (a.e1.hitze || "?") : ""} />
                  {K.ZUSTAND.map(q => <QA key={q.id} q={q.frage} a={a.e2.zustand[q.id] !== undefined ? q.stufen[a.e2.zustand[q.id]] : ""} />)}
                  <QA q="In einem Satz" a={a.e2.zustand_satz} />
                  <QA q="Lebenslage" a={a.e2.ausgangslage} />
                  <QA q="Aufbau oder Feuerlöschen" a={a.e2.ueberleben} />
                  <QA q="Stressoren" a={a.e2.stressoren.join(", ")} />
                  <QA q="Schlaf" a={a.e2.schlaf_bett || a.e2.schlaf_auf ? "Bett " + (a.e2.schlaf_bett || "?") + ", auf " + (a.e2.schlaf_auf || "?") + (a.e2.schlaf_qualitaet !== null ? ", Erholung " + a.e2.schlaf_qualitaet + " von 10" : "") : ""} />
                  {!a.e0.gesundheitsdaten ? <QA q="Gesundheitsangaben" a="vom Klienten nicht freigegeben" /> : heilkunde ? (
                    <>
                      <QA q="Beschwerden" a={a.e2.beschwerden} />
                      <QA q="Vorsicht, Kontraindikation" a={a.e2.warnzeichen} />
                      <QA q="Behandlung" a={a.e2.behandlung} />
                    </>
                  ) : (
                    <>
                      <QA q="Vorsicht, Kontraindikation" a={a.e2.warnzeichen} />
                      <QA q="Beschwerden und Behandlung" a={a.e2.beschwerden || a.e2.behandlung ? "Angaben vorhanden. Nur mit Heilkunde-Zulassung sichtbar. Bitte ärztlich abklären lassen." : ""} />
                    </>
                  )}
                </dl>
              </section>
              <section className="card">
                <h2>Etappe 4: Zeit und Vorlieben</h2>
                <dl>
                  <QA q="Minuten pro Woche für Veränderung" a={a.e4.wochenzeit_min !== null ? String(a.e4.wochenzeit_min) + " (davon planbar " + kap + ")" : ""} />
                  <QA q="Heilig, nicht antasten" a={a.e4.non_negotiables} />
                  <QA q="Lernvorlieben" a={a.e4.praeferenzen} />
                  <QA q="Veränderungstyp" a={a.e4.veraenderungstyp} />
                </dl>
              </section>
            </div>}
            {a.status === "abgeschlossen" && <form action={reopenAssessment} style={{ marginBottom: "1rem" }}><input type="hidden" name="client_id" value={c.id} /><button type="submit" className="ghost">Zur Ergänzung an {vor} zurückgeben</button></form>}
            {!a.vollversion && <p className="muted" data-testid="keine-vollversion">Die ausführliche Fassung mit allen neun Bereichen hat {vor} noch nicht ausgefüllt. Sie folgt, wenn es ruhiger ist.</p>}
            {a.vollversion && <>
            <h2 style={{ marginTop: "1.5rem" }}>Etappe 3: die neun Bereiche</h2>
            <p className="muted">Antworten wörtlich. Setz je Bereich die Phase mit Begründung und die Vision für drei Jahre. Der Vorschlag kommt aus Selbsteinschätzung und Last, du entscheidest.</p>
            {K.AREAS.map(ar => {
              const t = a.areas[ar.key]; const co = a.coach[ar.key]; const vs = phaseVorschlag(a, ar.key);
              return (
                <article key={ar.key} className="card" id={"area-" + ar.key} data-testid={"area-" + ar.key}>
                  <div className="areahead">
                    <h3>{ar.icon} {ar.label} <span className="muted">· {ar.gruppe}</span></h3>
                    <span className="pill">Last {t.last ?? "?"}</span>
                    {sichtbar(ar.key) && t.selbstphase && <span className="pill">selbst: {K.SELBSTPHASE.find(x => x.v === t.selbstphase)?.l}</span>}
                    {standFuer(s, c.id, ar.key) && <span className="pill">{STUFEN_NAMEN[standFuer(s, c.id, ar.key)!.stufe]}</span>}
                    {co.phase && <span className={"pill " + co.phase}>{co.phase} {PHASE_TEXT[co.phase]}</span>}
                  </div>
                  {!sichtbar(ar.key) ? <p className="empty" data-testid={"nicht-geteilt-" + ar.key}>{vor} hat diesen Bereich nicht geteilt.</p> : (
                    <div className="grid">
                      <dl>
                        {K.KERNFRAGEN.map(q => <QA key={q.id} q={q.kurz + ": " + q.frage} a={t[q.id]} />)}
                        {ar.impulse.filter(i => t.impulse[i.id]).map(i => <QA key={i.id} q={"Vertiefung: " + i.frage} a={t.impulse[i.id]} />)}
                      </dl>
                      <form action={saveCoachArea} className="stack">
                        <input type="hidden" name="client_id" value={c.id} />
                        <input type="hidden" name="area" value={ar.key} />
                        <fieldset className="scale"><legend>Phase {vs && !co.phase ? "(Vorschlag " + vs + ")" : ""}</legend>
                          <div className="chips">
                            {(["S", "O", "W"] as const).map(p => <label key={p} className="chip"><input type="radio" name="phase" value={p} defaultChecked={(co.phase || vs) === p} />{p} {PHASE_TEXT[p]}</label>)}
                          </div>
                        </fieldset>
                        <label>Begründung<textarea name="begruendung" defaultValue={co.begruendung} /></label>
                        <label>Vision in drei Jahren<textarea name="vision_3j" defaultValue={co.vision_3j || t.g1} /></label>
                        <button type="submit">Bereich speichern</button>
                      </form>
                    </div>
                  )}
                </article>
              );
            })}
            </>}
            {altOb && (
              <details className="card"><summary>Vorversion: Kurz-Onboarding vom {fmt(altOb.completed_at)}</summary>
                <ul className="list">{altOb.areas.map(x => <li key={x.key}><span>{ALT_AREAS.find(y => y.key === x.key)?.label ?? x.key}{x.note ? ": " + x.note : ""}</span><span className="pill">Zufriedenheit {x.satisfaction}, Last {x.load} von 5</span></li>)}</ul>
              </details>
            )}
          </>
        )
      )}

      {tab === "ziele" && (
        !a || a.status === "in_arbeit" ? <p className="empty">Ziele setzt du, sobald {vor} das Assessment abgeschickt hat.</p> : (
          <>
            <div className="card">
              <h2>Kapazität</h2>
              <div className="cap" data-testid="kapazitaet">
                <div><span className="muted">Angegeben pro Woche</span><strong>{a.e4.wochenzeit_min === null ? "nicht erhoben" : a.e4.wochenzeit_min + " Min"}</strong></div>
                <div><span className="muted">Planbar (minus 20 Prozent)</span><strong>{kap} Min</strong></div>
                <div className={aktivMin > kap ? "over" : ""}><span className="muted">Aktive Ziele</span><strong>{aktivMin} Min</strong></div>
                <div><span className="muted">Frei</span><strong>{kap - aktivMin} Min</strong></div>
              </div>
              <p className="muted">Regeln: höchstens 3 aktive Ziele je Bereich. Solange ein Bereich auf S steht, bekommen W-Bereiche nur ein Minimalziel bis 15 Minuten am Tag. Zuerst S-Bereiche stabilisieren.</p>
              {a.status === "freigegeben" ? (
                <p className="pill">Freigegeben {a.freigegeben_at && fmt(a.freigegeben_at)}. Journey siehe Reiter Journey.</p>
              ) : (
                <form action={freigebenAssessment}>
                  <input type="hidden" name="client_id" value={c.id} />
                  <button type="submit" data-testid="freigeben">Freigeben und erste Journey erzeugen</button>
                </form>
              )}
            </div>
            {[...K.AREAS].sort((x, y) => "SOW".indexOf(a.coach[x.key].phase || "W") - "SOW".indexOf(a.coach[y.key].phase || "W")).map(ar => {
              const zs = a.ziele.filter(z => z.area === ar.key);
              const ph = a.coach[ar.key].phase;
              const nAktiv = zs.filter(z => z.entscheidung === "aktiv").length;
              return (
                <article key={ar.key} className="card" id={"area-" + ar.key}>
                  <div className="areahead">
                    <h3>{ar.icon} {ar.label}</h3>
                    <span className={"pill " + ph}>{ph ? ph + " " + PHASE_TEXT[ph] : "Phase offen"}</span>
                    <span className="pill">{nAktiv} von 3 aktiv</span>
                  </div>
                  {sichtbar(ar.key) && a.areas[ar.key].g1 && <p className="muted">Wunsch: {a.areas[ar.key].g1}</p>}
                  {zs.map(z => (
                    <details key={z.id} className="card">
                      <summary><strong>{z.ziel}</strong> <span className="pill">{z.entscheidung === "spaeter" ? "später" : z.entscheidung}</span> <span className="muted">{z.zeit_pro_woche_min} Min/Woche{z.domain && ", " + (DOMAINS[z.domain]?.name ?? z.domain)}</span></summary>
                      <ZielForm clientId={c.id} area={ar.key} z={z} />
                    </details>
                  ))}
                  {a.status !== "freigegeben" && (
                    <details className="card" open={zs.length === 0 && (ph === "S" || ph === "O")}>
                      <summary>Ziel-Kandidat hinzufügen</summary>
                      <ZielForm clientId={c.id} area={ar.key} />
                    </details>
                  )}
                </article>
              );
            })}
          </>
        )
      )}

      {tab === "journey" && (
        <section className="card">
          <h2>Journey und Programme</h2>
          {gegen && gegenZeilen.length > 0 && (
            <div id="gegenanzeigen" className="card" data-testid="gegenanzeigen" style={{ marginBottom: "1rem" }}>
              <h3>Erst prüfen: {gegen.title}</h3>
              <Gegenanzeigen zeilen={gegenZeilen} />
              <form action={ap.some(x => x.program.id === gegen.id) ? upgradeAssignment : assignProgram} className="row" style={{ marginTop: ".8rem" }}>
                <input type="hidden" name="client_id" value={c.id} /><input type="hidden" name="program_id" value={gegen.id} /><input type="hidden" name="geprueft" value="1" />
                <button type="submit" style={{ flex: "0 1 auto" }} data-testid="geprueft">Geprüft, {ap.some(x => x.program.id === gegen.id) ? "umstellen" : "zuweisen"}</button>
                <Link href={"/coach/clients/" + c.id + "?tab=journey"}>Abbrechen</Link>
              </form>
            </div>
          )}
          {ap.length === 0 && <p className="empty">Noch keine Journey. Sie entsteht mit der Freigabe im Reiter Ziele, oder du weist ein Programm zu.</p>}
          {ap.map(({ program }) => {
            const neueste = s.programs.find(p => p.id === program.id)?.version ?? program.version;
            const geteilt = nurGeteilte(s.steps_nicht_geteilt, c.id, program);
            const pr = progressFor(s, c.id, geteilt);
            return (
              <div key={program.id} style={{ marginBottom: "1rem" }}>
                <h3>{program.title} <span className="pill">{pr.count}/{pr.total}</span> {a?.journey_program_id === program.id && <span className="pill">aus Assessment</span>} <span className="pill" data-testid="klient-version">Version {program.version}{neueste > program.version ? ", neu: Version " + neueste : ""}</span></h3>
                <div className="bar"><span style={{ width: pr.percent + "%" }} /></div>
                {geteilt.steps.length < program.steps.length && <p className="muted" data-testid="teilweise-geteilt">{vor} teilt {geteilt.steps.length} von {program.steps.length} Schritten mit dir. Gezählt werden nur die geteilten.</p>}
                <ul className="list">
                  {program.steps.map(st => {
                    if (!istGeteilt(s.steps_nicht_geteilt, c.id, program.id, st.id)) return <li key={st.id} data-testid="klient-schritt" data-geteilt="nein"><span>{st.title}</span><span className="pill">nicht geteilt</span></li>;
                    const r = rhythmusFuer(st.cadence, abschluesseFuer(s.step_completions, c.id, program.id, st.id), zeitFuer(s, c.id), st.pro_woche);
                    const comp = r.letzter;
                    const oft = istWiederkehrend(st.cadence);
                    return <li key={st.id} data-testid="klient-schritt"><span>{st.title}<span className="muted">{oft || st.minutes ? " · " : ""}{[oft && kadenzText(st.cadence, st.pro_woche), st.minutes && st.minutes + " Min"].filter(Boolean).join(", ")}{oft && comp ? " · diese Woche an " + tageText(r.woche.filter(t => t.gemacht).length) + ", insgesamt an " + tageText(r.tage) : ""}</span></span><span className="pill">{comp ? (oft ? "zuletzt " : "erledigt ") + fmt(comp.completed_at) + (comp.rating ? " · " + RL[comp.rating] : "") : "offen"}</span></li>;
                  })}
                </ul>
                <Gegenanzeigen zeilen={abgleichFuer(s, c.id, program.steps)} />
                <SchrittBegleitung s={s} clientId={c.id} vorname={vor} program={program} />
                <Link href={"/coach/programs/" + program.id}>Journey bearbeiten und Version umstellen</Link>
              </div>
            );
          })}
          {open.length > 0 && <Zuweisen clientId={c.id} journeys={open.map(p => ({ id: p.id, title: p.title, stufe: p.stufe ?? null, hinweis: hinweisFuer(p, vor, k => standFuer(s, c.id, k), k => offenePfeiler(s, stufen, c.id, k, ap.map(x => x.program), s.step_completions, zeitFuer(s, c.id))) }))} />}
        </section>
      )}

      {tab === "journey" && <Lernen s={s} clientId={c.id} vorname={vor} sp={sp} />}

      {tab === "anfragen" && <Anfragen s={s} clientId={c.id} vorname={vor} sp={sp} />}

      {tab === "aktivitaet" && <VerlaufJeBereich s={s} clientId={c.id} programme={ap.map(x => nurGeteilte(s.steps_nicht_geteilt, c.id, x.program))} />}
      {tab === "aktivitaet" && <Aktivitaet s={s} clientId={c.id} vorname={vor} art={sp.art} />}

      {tab === "nachrichten" && (
        <section className="card" aria-labelledby="chat">
          <h2 id="chat">Nachrichten</h2>
          <div className="chat">
            {msgs.length === 0 && <p className="muted">Noch keine Nachrichten.</p>}
            {msgs.map(m => <div key={m.id} className={"bubble " + (m.author === "coach" ? "me" : "them")}>{m.step && <strong className="bezug">Zu „{m.step.title}“</strong>}{m.body}<small>{m.author === "coach" ? "Du" : c.name} · {fmt(m.sent_at)}</small></div>)}
          </div>
          <form action={sendCoachMessage} className="stack">
            <input type="hidden" name="eingabe_id" value={newId()} />
            <input type="hidden" name="client_id" value={c.id} />
            <textarea name="body" required placeholder={"Nachricht an " + c.name} />
            <button type="submit">Senden</button>
          </form>
        </section>
      )}

      {tab === "nachrichten" && <Fragen s={s} clientId={c.id} vorname={vor} />}

      {tab === "notizen" && (
        <section className="card">
          <h2>Notizen</h2>
          <p className="muted">Nur für dich. {vor} sieht diese Notizen nicht.</p>
          <form action={addCoachNote} className="stack">
            <input type="hidden" name="client_id" value={c.id} />
            <textarea name="body" required placeholder="Beobachtung, Hypothese, nächste Sitzung" />
            <button type="submit">Notiz speichern</button>
          </form>
          <ul className="list" style={{ marginTop: "1rem" }}>{notes.map(n => <li key={n.id}><span style={{ whiteSpace: "pre-wrap" }}>{n.body}</span><span className="muted">{fmt(n.created_at)}</span></li>)}</ul>
        </section>
      )}
    </>
  );
}
