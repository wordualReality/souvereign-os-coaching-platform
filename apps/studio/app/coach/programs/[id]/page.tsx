import Link from "next/link";
import { notFound } from "next/navigation";
import {
  holeVorbereitung,
  addKdbStep, ersetzeKdbStep, addPhase, addStep, cloneProgram, discardDraft, movePhase, moveStep, publishDraft, removePhase, removeStep,
  saveJourneyDraft, savePhase, saveStep, setzeJourneyStufe, startDraft, upgradeAssignment,
} from "../../../actions";
import { KADENZEN, kadenzText, progressFor, programInVersion, type JourneyDraft, type JourneyInhalt, type Phase, type Program, type Step, type Store } from "@/lib/store";
import { coachLies, coachNoetig } from "@/lib/zugriff";
import { coachSicht, nurGeteilte } from "@/lib/teilen";
import { rueckzugFuer } from "@/lib/material";
import { STUFEN, STUFEN_NAMEN } from "@/lib/stand";
import { linkArt, pruefeJourney, type Befund } from "@/lib/journey";
import { AREAS } from "@/lib/katalog";
import { abgleichFuer, ersatzFuer, hatTreffer } from "@/lib/gegenanzeige";
import { satz, VORLAUF, wannText } from "@/lib/vorbereitung";
import { kdbLesen, type KdbProtokoll } from "@/lib/kdb/lesen";
import { darfHeilkunde } from "@/lib/profile";
import { Gegenanzeigen, KdbKennzeichen } from "../../Gegenanzeigen";
import { Video } from "../../../video";
import { Zeitbudget } from "./Zeitbudget";
import { EntwurfFormular, VeroeffentlichenFormular, VerwerfenFormular } from "./EntwurfFormular";
import styles from "../journey.module.css";

export const dynamic = "force-dynamic";

const datum = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });

function Id({ id }: { id: string }) {
  return <input type="hidden" name="program_id" value={id} />;
}

function Fehler({ befunde }: { befunde: Befund[] }) {
  return befunde.map((b, i) => <p key={i} className={styles.fehler} role="alert" data-testid={"fehler-" + b.ort}>{b.text}</p>);
}

function Pfeile({ action, id, feld, wert, name, erster, letzter }: {
  action: (f: FormData) => Promise<void>; id: string; feld: "phase_id" | "step_id"; wert: string; name: string; erster: boolean; letzter: boolean;
}) {
  return (
    <div className={styles.pfeile}>
      {([["hoch", "↑", "nach oben", erster], ["runter", "↓", "nach unten", letzter]] as const).map(([r, z, l, aus]) => (
        <form key={r} action={action}>
          <Id id={id} /><input type="hidden" name={feld} value={wert} /><input type="hidden" name="richtung" value={r} />
          <button type="submit" className="ghost" disabled={aus} aria-label={name + " " + l}>{z}</button>
        </form>
      ))}
    </div>
  );
}

function SchrittFelder({ phases, phaseId, st }: { phases: Phase[]; phaseId: string; st?: Step }) {
  return (
    <>
      <label>Titel<input name="title" required defaultValue={st?.title} placeholder="z. B. Bestandsaufnahme" /></label>
      <label>Anleitung<textarea name="body" defaultValue={st?.body} placeholder="Was soll der Klient tun? Eine Zeile je Punkt" /></label>
      <label>Aufgabe zum Schluss<textarea name="aufgabe" defaultValue={st?.aufgabe ?? ""} placeholder="z. B. Schreib einen Satz auf, was dir leichtfiel." /></label>
      <label>Vorbereitung, eine Zeile je Punkt, höchstens drei<textarea name="vorbereitung" defaultValue={st?.vorbereitung?.schritte.join("\n") ?? ""} placeholder="z. B. Tasche am Vorabend packen" /></label>
      <div className={styles.felder}>
        <label>Wann vorbereiten<select name="vorlauf" defaultValue={st?.vorbereitung?.vorlauf ?? "vorabend"}>{VORLAUF.map(v => <option key={v.v} value={v.v}>{v.l}</option>)}</select></label>
        <label>Minuten dafür<input name="vorbereitung_min" type="number" min="1" defaultValue={st?.vorbereitung?.dauer_min ?? ""} placeholder="2" /></label>
      </div>
      <div className={styles.felder}>
        <label>Wenn …<input name="wenn" maxLength={160} defaultValue={st?.wenn_dann?.wenn ?? ""} placeholder="ich spät aus dem Training komme" /></label>
        <label>… dann …<input name="dann" maxLength={160} defaultValue={st?.wenn_dann?.dann ?? ""} placeholder="mache ich nur die kurze Fassung" /></label>
      </div>
      <label>Link zu Video oder Material<input name="video_url" inputMode="url" defaultValue={st?.video_url ?? ""} placeholder="https://youtu.be/..." /></label>
      <div className={styles.felder}>
        <label>Wie oft<select name="cadence" defaultValue={st?.cadence ?? "einmalig"}>{KADENZEN.map(k => <option key={k.v} value={k.v}>{k.l}</option>)}</select></label>
        <label>Bei mehrmals: an wie vielen Tagen<select name="pro_woche" defaultValue={st?.pro_woche ?? ""}><option value="">ohne Zahl, zählt als 2</option>{[2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n} Tage</option>)}</select></label>
        <label>Dauer in Minuten<input name="minutes" type="number" min="1" defaultValue={st?.minutes ?? ""} placeholder="15" /></label>
        <label>Lebensbereich<select name="area" defaultValue={st?.area ?? ""}><option value="">Ohne</option>{AREAS.map(a => <option key={a.key} value={a.key}>{a.label}</option>)}</select></label>
        <label>Ort<select name="ort" defaultValue={st?.ort ?? ""}><option value="">Egal</option><option value="draussen">Draußen</option><option value="drinnen">Drinnen</option></select></label>
        {st
          ? <label>Phase<select name="phase_id" defaultValue={phaseId}>{phases.map((ph, i) => <option key={ph.id} value={ph.id}>{ph.title || "Phase " + (i + 1)}</option>)}</select></label>
          : <input type="hidden" name="phase_id" value={phaseId} />}
      </div>
    </>
  );
}

function SchrittInhalt({ s, st }: { s: Store; st: Step }) {
  const art = linkArt(st.video_url);
  return (
    <>
      {st.body && <p className={styles.text}>{st.body}</p>}
      {st.aufgabe && <p className={styles.text}><strong>Aufgabe:</strong> {st.aufgabe}</p>}
      {st.vorbereitung && <p className={styles.text} data-testid="schritt-vorbereitung"><strong>Vorbereitung, {wannText(st.vorbereitung)}:</strong> {st.vorbereitung.schritte.join(" · ")}</p>}
      {st.wenn_dann && <p className={styles.text} data-testid="schritt-satz"><strong>Satz:</strong> {satz(st.wenn_dann)}</p>}
      {st.kdb && <KdbKennzeichen kdb={st.kdb} />}
      {(art === "video" || art === "material") && <Video url={st.video_url} title={st.title} />}
      {rueckzugFuer(s.material_zurueckgezogen, st.video_url) && <p className="muted"><span className="pill S">zurückgezogen</span> Klienten sehen dieses Material nicht.</p>}
    </>
  );
}

function SchrittKopf({ st, nr, children }: { st: Step; nr: number; children?: React.ReactNode }) {
  return (
    <div className={styles.schrittKopf}>
      <h3>{nr}. {st.title || "Ohne Titel"}</h3>
      <span className="pill">{kadenzText(st.cadence, st.pro_woche)}</span>
      {st.minutes && <span className="pill">{st.minutes} Min</span>}
      {st.ort && <span className="pill">{st.ort === "draussen" ? "draußen" : "drinnen"}</span>}
      {children}
    </div>
  );
}

const SCHWER: Record<string, string> = { kochen: "Kochen", denken: "Denken", bewegung: "Bewegung", atemuebung_mit_anstrengung: "Atemübungen mit Anstrengung", gespraech: "schwierige Gespräche", einschlafen: "Einschlafen" };
/** Was die KDB zur Vorbereitung weiß (Doc 108, P29 Punkt 1). Übernommen wird erst mit einem Klick. */
function AusKdb({ id, st, p }: { id: string; st: Step; p: KdbProtokoll | undefined }) {
  const v = st.vorbereitung ? undefined : p?.vorbereitung, schwer = p?.danach_schwer?.map(x => SCHWER[x]).filter(Boolean) ?? [];
  return (
    <>
      {v && <form action={holeVorbereitung} className="warn" style={{ display: "flex", gap: ".6rem", alignItems: "center", flexWrap: "wrap" }} data-testid="vorbereitung-kdb"><Id id={id} /><input type="hidden" name="step_id" value={st.id} /><span style={{ flex: "1 1 14rem" }}>Vorschlag aus der KDB, {wannText(v)}: {v.schritte.join(" ")}</span><button type="submit" className="ghost">Übernehmen</button></form>}
      {schwer.length > 0 && <p className="muted" data-testid="danach-schwer">Danach fällt oft schwer: {schwer.join(", ")}. Das ist Erfahrung, kein Beleg. Ein Wenn-dann-Satz kann das auffangen.</p>}
    </>
  );
}

/** Ersatz mit einem Klick (ARC-NEU-31, ARC-NEU-38). Die KDB nennt keinen festen Ersatz je Protokoll, deshalb kommt der Vorschlag aus demselben Bereich. */
function Ersatz({ id, st, grund, liste }: { id: string; st: Step; grund: string; liste: KdbProtokoll[] }) {
  return (
    <div className="warn" data-testid="ersatz">
      <p style={{ margin: 0 }}>{grund} {liste.length ? "Aus demselben Bereich, ohne Treffer bei deinen Klienten:" : "In der KDB ist im selben Bereich gerade nichts Passendes freigegeben. Entferne den Schritt oder schreib einen eigenen."}</p>
      {liste.map(p => <form key={p.id} action={ersetzeKdbStep} style={{ marginTop: ".5rem" }}><Id id={id} /><input type="hidden" name="step_id" value={st.id} /><input type="hidden" name="protokoll" value={p.id} /><button type="submit" className="ghost" data-testid={"ersatz-" + p.id}>Durch „{p.titel}“ ersetzen, {p.dauer_min} Min</button></form>)}
    </div>
  );
}

/** Bearbeitbarer Entwurf. Änderungen speichern sich selbst, neue Phasen und Schritte merkt sich der Browser bis zum Hinzufügen. */
function Entwurf({ s, d, zeigeFehler, protokolle, quelleWeg }: { s: Store; d: JourneyDraft; zeigeFehler: boolean; protokolle: KdbProtokoll[]; quelleWeg: Set<string> }) {
  const id = d.journey_id;
  const befunde = pruefeJourney(d, url => Boolean(rueckzugFuer(s.material_zurueckgezogen, url)), x => quelleWeg.has(x));
  const betroffen = s.assignments.filter(a => a.program_id === id).map(a => a.client_id);
  const trifft = (probe: Step) => betroffen.some(c => hatTreffer(abgleichFuer(s, c, [probe])));
  const an = (ort: Befund["ort"], bid: string) => (zeigeFehler ? befunde.filter(b => b.ort === ort && b.id === bid) : []);
  return (
    <div className={styles.spalte}>
      {zeigeFehler && befunde.length > 0 && (
        <section id="pruefung" className={"card " + styles.pruefung} data-testid="pruefung">
          <h2>Noch nicht veröffentlicht</h2>
          <p>{befunde.length === 1 ? "Eine Stelle fehlt noch:" : befunde.length + " Stellen fehlen noch:"}</p>
          <ul>{befunde.map((b, i) => <li key={i}><a href={"#" + b.ort + "-" + (b.ort === "journey" ? "angaben" : b.id)}>{b.text}</a></li>)}</ul>
        </section>
      )}
      <section className="card" id="journey-angaben">
        <h2>Titel und Beschreibung</h2>
        <EntwurfFormular action={saveJourneyDraft} journeyId={id} name="angaben" art="speichern" testId="angaben">
          <label>Titel<input name="title" defaultValue={d.title} /></label>
          <Fehler befunde={an("journey", "titel")} />
          <label>Worum geht es<textarea name="description" defaultValue={d.description} /></label>
          <button type="submit" className="ghost">Angaben speichern</button>
        </EntwurfFormular>
      </section>
      <Fehler befunde={an("journey", "phasen")} />
      {d.phases.map((ph, i) => {
        const steps = d.steps.filter(st => st.phase_id === ph.id);
        const name = ph.title || "Phase " + (i + 1);
        return (
          <section key={ph.id} id={"phase-" + ph.id} className={"card " + styles.phase} data-testid="phase">
            <div className={styles.phaseKopf}>
              <span className="pill">Phase {i + 1}</span>
              <h2>{ph.title || "Ohne Titel"}</h2>
              <Pfeile action={movePhase} id={id} feld="phase_id" wert={ph.id} name={name} erster={i === 0} letzter={i === d.phases.length - 1} />
            </div>
            {ph.goal && <p className="muted">{ph.goal}</p>}
            <Fehler befunde={an("phase", ph.id)} />
            <details className={styles.auf}>
              <summary>Phase umbenennen oder entfernen</summary>
              <EntwurfFormular action={savePhase} journeyId={id} name={"phase-" + ph.id} art="speichern" testId="phase-form">
                <input type="hidden" name="phase_id" value={ph.id} />
                <label>Name der Phase<input name="phase_title" defaultValue={ph.title} /></label>
                <label>Ziel der Phase<input name="goal" defaultValue={ph.goal} placeholder="Was ist danach anders?" /></label>
                <button type="submit" className="ghost">Phase speichern</button>
              </EntwurfFormular>
              <form action={removePhase}>
                <Id id={id} /><input type="hidden" name="phase_id" value={ph.id} />
                <button type="submit" className="ghost">{steps.length ? "Phase mit " + (steps.length === 1 ? "1 Schritt" : steps.length + " Schritten") + " entfernen" : "Phase entfernen"}</button>
              </form>
            </details>
            <ol className={styles.schritte}>
              {steps.map((st, j) => (
                <li key={st.id} id={"schritt-" + st.id} className={styles.schritt} data-testid="schritt">
                  <SchrittKopf st={st} nr={d.steps.indexOf(st) + 1}>
                    <Pfeile action={moveStep} id={id} feld="step_id" wert={st.id} name={st.title || "Schritt"} erster={j === 0} letzter={j === steps.length - 1} />
                  </SchrittKopf>
                  <SchrittInhalt s={s} st={st} />
                  {st.kdb && (quelleWeg.has(st.kdb.id) || trifft(st)) && <Ersatz id={id} st={st} grund={quelleWeg.has(st.kdb.id) ? "Die KDB hat diese Quelle zurückgezogen." : "Passt zu einer Gegenanzeige bei einem Klienten."} liste={ersatzFuer(st, d.steps, protokolle, trifft)} />}
                  <AusKdb id={id} st={st} p={protokolle.find(p => p.id === st.kdb?.id)} />
                  <Fehler befunde={an("schritt", st.id)} />
                  <details className={styles.auf}>
                    <summary>Schritt bearbeiten</summary>
                    <EntwurfFormular action={saveStep} journeyId={id} name={"schritt-" + st.id} art="speichern" testId="schritt-form">
                      <input type="hidden" name="step_id" value={st.id} />
                      <SchrittFelder phases={d.phases} phaseId={ph.id} st={st} />
                      <button type="submit">Schritt speichern</button>
                    </EntwurfFormular>
                    <form action={removeStep}>
                      <Id id={id} /><input type="hidden" name="step_id" value={st.id} />
                      <button type="submit" className="ghost">Schritt entfernen</button>
                    </form>
                  </details>
                </li>
              ))}
            </ol>
            <details className={styles.auf} open={steps.length === 0}>
              <summary>Schritt hinzufügen</summary>
              <EntwurfFormular action={addStep} journeyId={id} name={"neuer-schritt-" + ph.id} art="hinzufuegen" testId="neuer-schritt">
                <SchrittFelder phases={d.phases} phaseId={ph.id} />
                <button type="submit">Schritt hinzufügen</button>
              </EntwurfFormular>
            </details>
            <details className={styles.auf} data-testid="aus-kdb">
              <summary>Aus der KDB einfügen</summary>
              {protokolle.length === 0 ? <p className="muted">In der KDB ist für deine Fachrichtung gerade nichts freigegeben.</p> : (
                <form action={addKdbStep} className="stack"><Id id={id} /><input type="hidden" name="phase_id" value={ph.id} />
                  <label>Protokoll<select name="protokoll" required defaultValue=""><option value="" disabled>Protokoll wählen</option>{protokolle.map(p => <option key={p.id} value={p.id}>{p.titel}, {p.dauer_min} Min</option>)}</select></label>
                  <button type="submit">Einfügen</button>
                </form>
              )}
            </details>
          </section>
        );
      })}
      <section className="card">
        <h2>Neue Phase</h2>
        <EntwurfFormular action={addPhase} journeyId={id} name="neue-phase" art="hinzufuegen" testId="neue-phase">
          <label>Name der Phase<input name="phase_title" required placeholder="z. B. Ankommen" /></label>
          <label>Ziel der Phase<input name="goal" placeholder="Was ist danach anders?" /></label>
          <button type="submit" className="ghost">Phase hinzufügen</button>
        </EntwurfFormular>
      </section>
    </div>
  );
}

function VersionAnsicht({ s, j }: { s: Store; j: JourneyInhalt }) {
  return (
    <div className={styles.spalte} data-testid="version-ansicht">
      {j.phases.map((ph, i) => (
        <section key={ph.id} className={"card " + styles.phase} data-testid="phase">
          <div className={styles.phaseKopf}><span className="pill">Phase {i + 1}</span><h2>{ph.title}</h2></div>
          {ph.goal && <p className="muted">{ph.goal}</p>}
          {!j.steps.some(st => st.phase_id === ph.id) && <p className="empty">Diese Phase hat keine Schritte.</p>}
          <ol className={styles.schritte}>
            {j.steps.filter(st => st.phase_id === ph.id).map(st => (
              <li key={st.id} className={styles.schritt} data-testid="schritt"><SchrittKopf st={st} nr={j.steps.indexOf(st) + 1} /><SchrittInhalt s={s} st={st} /></li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

function Klienten({ s, kopf }: { s: Store; kopf: Program }) {
  const zu = s.assignments.filter(a => a.program_id === kopf.id);
  return (
    <section className="card" data-testid="klienten">
      <h2>Klienten</h2>
      {zu.length === 0 ? <p className="muted">Noch niemandem zugewiesen. Das machst du beim Klienten im Reiter Journey.</p> : (
        <ul className={styles.liste}>
          {zu.map(a => {
            const c = s.clients.find(x => x.id === a.client_id);
            const p = programInVersion(s, kopf.id, a.version);
            if (!c || !p) return null;
            const pr = progressFor(s, c.id, nurGeteilte(s.steps_nicht_geteilt, c.id, p));
            return (
              <li key={a.id} className={styles.zeile}>
                <span><Link href={"/coach/clients/" + c.id + "?tab=journey"}>{c.name}</Link> <span className="muted">Version {a.version}, {pr.count} von {pr.total} {pr.total < p.steps.length ? "geteilten Schritten " : ""}erledigt</span></span>
                {a.version < kopf.version && (
                  <form action={upgradeAssignment}>
                    <Id id={kopf.id} /><input type="hidden" name="client_id" value={c.id} />
                    <button type="submit" className="ghost">Auf Version {kopf.version} umstellen</button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {zu.some(a => a.version < kopf.version) && <p className="muted">Klienten behalten ihre Version, bis du umstellst. Erledigte Schritte bleiben erhalten.</p>}
    </section>
  );
}

export default async function JourneyPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ version?: string; pruefung?: string; veroeffentlicht?: string; gegen?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const s = coachSicht(await coachLies());
  const kopf = s.programs.find(x => x.id === id);
  const d = s.journey_drafts.find(x => x.journey_id === id);
  const versionen = s.journey_versions.filter(v => v.journey_id === id).sort((a, b) => b.version - a.version);
  const gewaehlt = sp.version ? versionen.find(v => v.version === Number(sp.version)) : d ? undefined : versionen[0];
  if ((!kopf && !d) || (sp.version && !gewaehlt)) notFound();
  const zeigt = gewaehlt ?? d;
  if (!zeigt) notFound();
  const { konto } = await coachNoetig(), meine = s.journey_besitzer[id] === konto.id;
  const kdb = gewaehlt ? null : await kdbLesen(darfHeilkunde(s.coach_profile?.fachrichtungen ?? [])), protokolle = kdb?.protokolle.filter(p => !p.gesperrt) ?? [], quelleWeg = new Set(kdb?.zurueckgezogen ?? []);
  const abgleiche = s.assignments.filter(a => a.program_id === id).map(a => ({ client: s.clients.find(c => c.id === a.client_id)!, zeilen: abgleichFuer(s, a.client_id, zeigt.steps) })).filter(x => x.zeilen.length);
  const stufe = (kopf ?? d)?.stufe ?? null;
  const naechste = (kopf?.version ?? 0) + 1;
  return (
    <>
      <p className="muted"><Link href="/coach/programs">Journeys</Link> / {zeigt.title || "Ohne Titel"}</p>
      {sp.veroeffentlicht && kopf && !d && <p className={styles.gruen} role="status" data-testid="veroeffentlicht">Version {kopf.version} ist veröffentlicht.</p>}
      <section className="card" data-testid="kopf">
        <div className={styles.kopf}>
          <h1>{zeigt.title || "Ohne Titel"}</h1>
          {gewaehlt
            ? <span className="pill" data-testid="zustand">Veröffentlicht, Version {gewaehlt.version}</span>
            : <span className={"pill " + styles.entwurf} data-testid="zustand">Entwurf für Version {naechste}</span>}
        </div>
        {zeigt.description && <p className="muted">{zeigt.description}</p>}
        {meine ? (
          <form action={setzeJourneyStufe} className="chips" data-testid="journey-stufe" aria-label="Stufe der Journey">
            <Id id={id} />
            <span className="muted">Stufe</span>
            {STUFEN.map(x => <button key={x} type="submit" name="stufe" value={x} className={"chip" + (stufe === x ? " on" : "")} aria-pressed={stufe === x}>{STUFEN_NAMEN[x]}</button>)}
            {stufe ? <button type="submit" name="stufe" value="" className="chip">Einordnung entfernen</button> : <span className="muted">noch nicht eingeordnet</span>}
          </form>
        ) : stufe && <p><span className="pill">{STUFEN_NAMEN[stufe]}</span></p>}
        {!gewaehlt && d?.cloned_from && <p className="muted" data-testid="herkunft">Geklont aus „{d.cloned_from.title}“, Version {d.cloned_from.version}.</p>}
        <div className={styles.aktionen}>
          {gewaehlt ? (
            <>
              {d
                ? <Link className="btn" href={"/coach/programs/" + id}>Zum Entwurf</Link>
                : gewaehlt.version < naechste - 1
                ? <Link className="btn" href={"/coach/programs/" + id}>Zur neuesten Version</Link>
                : meine && <form action={startDraft}><Id id={id} /><button type="submit">Bearbeiten</button></form>}
              <form action={cloneProgram}>
                <Id id={id} /><input type="hidden" name="version" value={gewaehlt.version} />
                <button type="submit" className="ghost">Als Vorlage klonen</button>
              </form>
            </>
          ) : (
            <VeroeffentlichenFormular action={publishDraft} journeyId={id} />
          )}
        </div>
        {gewaehlt && !d && gewaehlt.version === naechste - 1 && <p className="muted">{meine ? "Bearbeiten öffnet einen neuen Entwurf. Diese Version bleibt, wie sie ist." : "Diese Journey gehört einem anderen Coach. Du siehst sie, weil du einen Klienten damit betreust. Zum Ändern kannst du sie klonen."}</p>}
      </section>
      {abgleiche.length > 0 && (
        <section id="gegenanzeigen" className="card" data-testid="gegenanzeigen" style={{ marginBottom: "1.25rem" }}>
          <h2>Gegenanzeigen bei deinen Klienten</h2>
          {abgleiche.map(x => <div key={x.client.id}><h3>{x.client.name}</h3><Gegenanzeigen zeilen={x.zeilen} /></div>)}
          {sp.gegen && !gewaehlt && <form action={publishDraft} style={{ marginTop: "1rem" }}><p>Noch nicht veröffentlicht. Klär die Treffer, ändere den Schritt oder bestätige, dass du sie geprüft hast.</p><Id id={id} /><input type="hidden" name="geprueft" value="1" /><button type="submit" data-testid="geprueft">Geprüft, trotzdem veröffentlichen</button></form>}
        </section>
      )}
      <div className={styles.layout}>
        {gewaehlt ? <VersionAnsicht s={s} j={gewaehlt} /> : <Entwurf s={s} d={d!} zeigeFehler={sp.pruefung === "1"} protokolle={protokolle} quelleWeg={quelleWeg} />}
        <aside className={styles.spalte}>
          <Zeitbudget id={id} j={zeigt} bearbeitbar={!gewaehlt} />
          {versionen.length > 0 && (
            <section className="card" data-testid="versionen">
              <h2>Versionen</h2>
              <ul className={styles.versionen}>
                {d && <li><Link href={"/coach/programs/" + id} aria-current={gewaehlt ? undefined : "page"}><span>Entwurf</span><span className="muted">{datum(d.updated_at)}</span></Link></li>}
                {versionen.map(v => (
                  <li key={v.version}><Link href={"/coach/programs/" + id + "?version=" + v.version} aria-current={gewaehlt === v ? "page" : undefined}><span>Version {v.version}</span><span className="muted">{datum(v.published_at)}</span></Link></li>
                ))}
              </ul>
            </section>
          )}
          {kopf && <Klienten s={s} kopf={kopf} />}
          {!gewaehlt && (
            <details className="card">
              <summary>Entwurf verwerfen</summary>
              <p className="muted">{kopf ? "Die veröffentlichten Versionen bleiben." : "Diese Journey hat noch keine Version. Sie verschwindet damit ganz."}</p>
              <VerwerfenFormular action={discardDraft} journeyId={id} />
            </details>
          )}
        </aside>
      </div>
    </>
  );
}
