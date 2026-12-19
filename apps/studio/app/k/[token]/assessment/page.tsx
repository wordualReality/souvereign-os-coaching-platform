import { notFound, redirect } from "next/navigation";
import { gotoAssessmentStep, saveAssessmentStep } from "../../../actions";
import * as K from "@/lib/katalog";
import { emptyAssessment, read, SCHRITTE } from "@/lib/store";

export const dynamic = "force-dynamic";

// Klienten-Durchlauf Etappen 0 bis 4 nach Doc 75 v2.0. Ein Thema je Bildschirm, jede Seite wird beim Weitergehen gespeichert.

function Scale({ name, value, lo = "0", hi = "10", legend }: { name: string; value: number | null; lo?: string; hi?: string; legend: string }) {
  return (
    <fieldset className="scale">
      <legend>{legend}</legend>
      <div className="scale-row">
        {Array.from({ length: 11 }, (_, i) => (
          <label key={i}><input type="radio" name={name} value={i} defaultChecked={value === i} /><span>{i}</span></label>
        ))}
      </div>
      <div className="scale-ends muted"><span>{lo}</span><span>{hi}</span></div>
    </fieldset>
  );
}

function Chips({ name, options, value, multi }: { name: string; options: readonly { v: string; l: string }[]; value: string | string[]; multi?: boolean }) {
  const on = (v: string) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <div className="chips">
      {options.map(o => (
        <label key={o.v} className="chip"><input type={multi ? "checkbox" : "radio"} name={name} value={o.v} defaultChecked={on(o.v)} />{o.l}</label>
      ))}
    </div>
  );
}

export default async function AssessmentPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ fehler?: string }> }) {
  const { token } = await params;
  const { fehler } = await searchParams;
  const s = await read();
  const c = s.clients.find(x => x.access_token === token);
  if (!c) notFound();
  const a = s.assessments.find(x => x.client_id === c.id) ?? emptyAssessment(c.id);
  if (a.status !== "in_arbeit") redirect("/k/" + token);
  const schritt = a.schritt;
  const key = SCHRITTE[schritt];
  const vor = c.name.split(" ")[0];
  const areaKey = key.startsWith("area:") ? (key.slice(5) as K.AreaKey) : null;
  const areaIdx = areaKey ? K.AREAS.findIndex(x => x.key === areaKey) : -1;
  const etappe = key === "e0" ? 0 : key === "e1" ? 1 : key.startsWith("e2") ? 2 : areaKey ? 3 : 4;
  const pct = Math.round((schritt / (SCHRITTE.length - 1)) * 100);
  const area = areaKey ? K.AREAS[areaIdx] : null;
  const t = areaKey ? a.areas[areaKey] : null;

  return (
    <>
      <nav className="top"><span className="brand">Arcava</span><span>Erste Schritte</span>{a.e0.einwilligung && <a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a>}</nav>
      <main className="shell assessment" style={{ maxWidth: "40rem" }}>
        <div className="etappen" aria-label="Fortschritt">
          {K.ETAPPEN.map(e => <span key={e.n} className={e.n === etappe ? "on" : e.n < etappe ? "done" : ""}>{e.n}</span>)}
          <span className="muted">Etappe {etappe}: {K.ETAPPEN[etappe].titel}</span>
        </div>
        <div className="bar" style={{ marginBottom: "1rem" }}><span style={{ width: pct + "%" }} /></div>
        <form action={saveAssessmentStep} className="card stack" data-testid={"schritt-" + key}>
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="schritt" value={schritt} />

          {key === "e0" && (
            <>
              <h1>Willkommen, {vor}</h1>
              <p>Bevor dein Coach mit dir arbeitet, lernt ihr euch hier kennen. Du gehst neun Lebensbereiche durch, einen nach dem anderen. Es gibt keine falschen Antworten, und du kannst jederzeit unterbrechen. Jede Seite wird gespeichert, sobald du weitergehst.</p>
              <p className="muted">Rechne mit etwa 45 bis 60 Minuten, gern verteilt auf mehrere Tage.</p>
              <fieldset className="scale"><legend>Wie nutzt du Arcava?</legend>
                <div className="stack">
                  <label className="choice"><input type="radio" name="rolle" value="klient" defaultChecked={a.e0.rolle !== "klient_und_selbst"} /><span><strong>Als Klient</strong><br /><span className="muted">Dein Coach begleitet dich.</span></span></label>
                  <label className="choice"><input type="radio" name="rolle" value="klient_und_selbst" defaultChecked={a.e0.rolle === "klient_und_selbst"} /><span><strong>Als Klient und für mich selbst</strong><br /><span className="muted">Du nutzt zusätzlich SOV für dich. Du entscheidest je Bereich, was der Coach sieht.</span></span></label>
                </div>
              </fieldset>
              {fehler === "einwilligung" && <p className="warn" role="alert">Bitte bestätige die Einwilligung, damit du weitergehen kannst.</p>}
              <label className="choice"><input type="checkbox" name="einwilligung" defaultChecked={a.e0.einwilligung} /><span>Ich bin einverstanden, dass meine Antworten gespeichert werden und mein Coach sie für unsere Zusammenarbeit nutzt. Arcava ersetzt keine ärztliche oder therapeutische Behandlung.</span></label>
              <label className="choice"><input type="checkbox" name="gesundheitsdaten" defaultChecked={a.e0.gesundheitsdaten} /><span>Ich möchte auch Angaben zu Beschwerden und Behandlungen machen. Freiwillig, du kannst es später ändern.</span></label>
              <label className="choice"><input type="checkbox" name="teilen_standard" defaultChecked={a.e0.teilen_standard} /><span>Meine Antworten standardmäßig mit meinem Coach teilen. Du kannst das bei jedem Bereich einzeln ändern.</span></label>
            </>
          )}

          {key === "e1" && (
            <>
              <h1>Wo und wie du lebst</h1>
              <p className="muted">Ort, Klima und Konstitution helfen deinem Coach, Rhythmus und Empfehlungen passend zu machen.</p>
              <label>Wo wohnst du (Stadt oder Region)?<input name="wohnort" defaultValue={a.e1.wohnort} /></label>
              <label>Zeitzone<input name="zeitzone" defaultValue={a.e1.zeitzone} /></label>
              <fieldset className="scale"><legend>Frierst du schnell?</legend>
                <Chips name="kaelte" value={a.e1.kaelte} options={[{ v: "selten", l: "selten" }, { v: "manchmal", l: "manchmal" }, { v: "oft", l: "oft" }]} />
              </fieldset>
              <fieldset className="scale"><legend>Wird dir schnell zu warm?</legend>
                <Chips name="hitze" value={a.e1.hitze} options={[{ v: "selten", l: "selten" }, { v: "manchmal", l: "manchmal" }, { v: "oft", l: "oft" }]} />
              </fieldset>
            </>
          )}

          {key === "e2a" && (
            <>
              <h1>Wie geht es dir heute?</h1>
              <p className="muted">Sechs kurze Fragen in Alltagssprache. Nimm das erste, was passt.</p>
              {K.ZUSTAND.map(q => (
                <fieldset key={q.id} className="scale"><legend>{q.frage}</legend>
                  <Chips name={"z_" + q.id} value={String(a.e2.zustand[q.id] ?? "")} options={q.stufen.map((l, i) => ({ v: String(i), l }))} />
                </fieldset>
              ))}
              <label>Wie geht es dir gerade, in einem Satz?<input name="zustand_satz" defaultValue={a.e2.zustand_satz} /></label>
              <label>Was ist gerade deine Lebenslage, kurz beschrieben?<textarea name="ausgangslage" defaultValue={a.e2.ausgangslage} /></label>
              <fieldset className="scale"><legend>Baust du gerade etwas auf, oder löschst du vor allem Feuer?</legend>
                <Chips name="ueberleben" value={a.e2.ueberleben} options={K.UEBERLEBEN.map(v => ({ v, l: v }))} />
              </fieldset>
              <fieldset className="scale"><legend>Was belastet dich gerade? Mehrere möglich.</legend>
                <Chips name="stressoren" multi value={a.e2.stressoren} options={K.STRESSOREN.map(v => ({ v, l: v }))} />
              </fieldset>
            </>
          )}

          {key === "e2b" && (
            <>
              <h1>Last und Schlaf</h1>
              <p className="muted">Wie sehr belastet dich jeder Bereich gerade? 0 heißt gar nicht, 10 heißt kaum auszuhalten.</p>
              {K.AREAS.map(ar => <Scale key={ar.key} name={"last_" + ar.key} value={a.areas[ar.key].last} legend={ar.icon + " " + ar.label} lo="keine Last" hi="sehr hoch" />)}
              <div className="row">
                <label>Meist im Bett um<input type="time" name="schlaf_bett" defaultValue={a.e2.schlaf_bett} /></label>
                <label>Meist auf um<input type="time" name="schlaf_auf" defaultValue={a.e2.schlaf_auf} /></label>
              </div>
              <Scale name="schlaf_qualitaet" value={a.e2.schlaf_qualitaet} legend="Wie erholsam ist dein Schlaf?" lo="gar nicht" hi="sehr" />
              {a.e0.gesundheitsdaten ? (
                <>
                  <label>Welche Beschwerden hast du gerade?<textarea name="beschwerden" defaultValue={a.e2.beschwerden} /></label>
                  <label>Gibt es etwas, das du nicht darfst oder vermeiden sollst (z. B. Schwangerschaft, Medikamente, Herz)?<textarea name="warnzeichen" defaultValue={a.e2.warnzeichen} /></label>
                  <label>Bist du gerade in ärztlicher oder therapeutischer Behandlung?<textarea name="behandlung" defaultValue={a.e2.behandlung} /></label>
                </>
              ) : <p className="muted">Angaben zu Beschwerden hast du ausgelassen. Du kannst sie auf der ersten Seite einschalten.</p>}
            </>
          )}

          {area && t && (
            <>
              <p className="muted">Bereich {areaIdx + 1} von 9 · {area.gruppe}</p>
              <h1>{area.icon} {area.label}</h1>
              {K.KERNFRAGEN.map(q => (
                <label key={q.id}>{q.frage}<textarea name={q.id} defaultValue={t[q.id]} /></label>
              ))}
              <fieldset className="scale"><legend>Wo stehst du in diesem Bereich gerade?</legend>
                <Chips name="selbstphase" value={t.selbstphase} options={K.SELBSTPHASE} />
              </fieldset>
              <details className="impulse" open={Object.keys(t.impulse).length > 0}>
                <summary>Vertiefen (freiwillig)</summary>
                <div className="stack">
                  {area.impulse.map(i => <label key={i.id}>{i.frage}<textarea name={"i_" + i.id} defaultValue={t.impulse[i.id] ?? ""} /></label>)}
                </div>
              </details>
              <label className="choice"><input type="checkbox" name="teilen" defaultChecked={t.teilen} /><span>Antworten zu {area.label} mit meinem Coach teilen</span></label>
            </>
          )}

          {key === "e4" && (
            <>
              <h1>Zeit und Vorlieben</h1>
              <label>Wie viele Minuten pro Woche willst du ehrlich in Veränderung stecken?<input type="number" min={0} max={3000} step={1} name="wochenzeit_min" defaultValue={a.e4.wochenzeit_min ?? ""} /></label>
              <p className="muted">Dein Coach plant davon nur 80 Prozent ein. 20 Prozent bleiben Puffer.</p>
              <label>Was ist dir heilig und darf nicht angetastet werden?<textarea name="non_negotiables" defaultValue={a.e4.non_negotiables} /></label>
              <label>Wann und wie lernst du am liebsten (Tageszeit, Video, Text, Gespräch)?<textarea name="praeferenzen" defaultValue={a.e4.praeferenzen} /></label>
              <fieldset className="scale"><legend>Wie veränderst du dich am liebsten?</legend>
                <Chips name="veraenderungstyp" value={a.e4.veraenderungstyp} options={[{ v: "klein", l: "kleine Schritte" }, { v: "mittel", l: "gemischt" }, { v: "sprung", l: "großer Sprung" }]} />
              </fieldset>
            </>
          )}

          {key === "fertig" && (
            <>
              <h1>Fast geschafft</h1>
              <p>Prüf kurz, ob alles drin ist. Du kannst jeden Bereich noch einmal öffnen.</p>
              <ul className="list">
                {K.AREAS.map(ar => (
                  <li key={ar.key}>
                    <span>{ar.icon} {ar.label} {!a.areas[ar.key].teilen && <span className="pill">nicht geteilt</span>}</span>
                    <span className={"pill" + (a.areas[ar.key].beantwortet ? "" : " S")}>{a.areas[ar.key].beantwortet ? "beantwortet" : "offen"}</span>
                  </li>
                ))}
              </ul>
              <p className="muted">Mit dem Abschicken geht alles an deinen Coach. Danach stellt dein Coach deine erste Journey zusammen.</p>
            </>
          )}

          <div className="row nav-row">
            {schritt > 0 && <button type="submit" name="richtung" value="zurueck" className="ghost" formNoValidate>Zurück</button>}
            {key === "fertig"
              ? <button type="submit" name="richtung" value="abschicken">An meinen Coach schicken</button>
              : <button type="submit" name="richtung" value="weiter">{areaKey ? "Speichern und weiter" : "Weiter"}</button>}
          </div>
        </form>
        {a.e0.einwilligung && (
          <details className="card">
            <summary>Zu einem Abschnitt springen</summary>
            <div className="chips" style={{ marginTop: ".7rem" }}>
              {SCHRITTE.map((k, i) => {
                const l = k === "e0" ? "Willkommen" : k === "e1" ? "Ort" : k === "e2a" ? "Zustand" : k === "e2b" ? "Last und Schlaf" : k === "e4" ? "Zeit" : k === "fertig" ? "Abschluss" : K.AREAS.find(x => "area:" + x.key === k)!.label;
                return (
                  <form key={k} action={gotoAssessmentStep}>
                    <input type="hidden" name="token" value={token} /><input type="hidden" name="schritt" value={i} />
                    <button type="submit" className={i === schritt ? "" : "ghost"}>{l}</button>
                  </form>
                );
              })}
            </div>
            <p className="muted">Ungespeicherte Eingaben auf dieser Seite gehen beim Springen verloren. Nutze vorher Weiter.</p>
          </details>
        )}
      </main>
    </>
  );
}
