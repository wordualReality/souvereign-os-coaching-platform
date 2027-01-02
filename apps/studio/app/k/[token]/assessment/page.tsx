import { notFound, redirect } from "next/navigation";
import { gotoAssessmentStep, saveAssessmentStep } from "../../../actions";
import { schrittLabel } from "@/lib/einstieg";
import * as K from "@/lib/katalog";
import * as KDB from "@/lib/kdb/konstitution";
import * as P from "@/lib/profile";
import { gefragteBereiche, pfeilerFuer, STAND_FRAGE, type StandAntwort } from "@/lib/stand";
import type { Grundpfeiler } from "@/lib/stufen";
import { kdbLesen } from "@/lib/kdb/lesen";
import { emptyAssessment, schritteFuer } from "@/lib/store";
import { klientLies } from "@/lib/zugriff";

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

function StandFrage({ area, antwort, pfeiler, frage }: { area: K.AreaKey; antwort: StandAntwort | null | undefined; pfeiler: Grundpfeiler[]; frage?: string }) {
  const ar = K.AREAS.find(x => x.key === area)!;
  return (
    <fieldset className="scale" data-testid={"stand-" + area}><legend>{frage ?? ar.icon + " " + ar.label}</legend>
      <div style={{ display: "grid", gap: ".9rem", marginTop: ".3rem" }}>
        {pfeiler.length > 0 && <Chips name={"laeuft_" + area} multi value={antwort?.laeuft ?? []} options={pfeiler.map(p => ({ v: p.auf, l: p.kurz }))} />}
        {pfeiler.length > 0 && <span className="muted">Und insgesamt?</span>}
        <Chips name={"stufe_" + area} value={antwort?.stufe ?? ""} options={STAND_FRAGE} />
      </div>
    </fieldset>
  );
}

export default async function AssessmentPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ fehler?: string; rolle?: string; teilen?: string; gesund?: string }> }) {
  const { token } = await params;
  const sp = await searchParams, fehler = sp.fehler;
  const s = await klientLies(token);
  const c = s.clients.find(x => x.access_token === token);
  if (!c) notFound();
  const a = s.assessments.find(x => x.client_id === c.id) ?? emptyAssessment(c.id);
  if (a.status !== "in_arbeit") redirect("/k/" + token);
  // Ohne Einwilligung ist nichts gespeichert. Die Auswahl der ersten Seite kommt deshalb über die Adresse zurück.
  if (fehler === "einwilligung" && !a.e0.einwilligung) { a.e0.rolle = sp.rolle ?? ""; a.e0.teilen_standard = sp.teilen !== "0"; a.e0.gesundheitsdaten = sp.gesund === "1"; }
  const fachFragen = P.fragenVon(s.coach_profile);
  const liste = schritteFuer(a, fachFragen.length > 0);
  const pp = a.person_profile;
  const zuerst = P.problemeZuerst(pp);
  const probleme = [...K.PROBLEME, ...P.PROFIL_PROBLEME.filter(p => p.fuer.some(f => pp.life_phase.includes(f)))]
    .sort((x, y) => (zuerst.includes(x.id) ? 0 : 1) - (zuerst.includes(y.id) ? 0 : 1));
  const key = liste.includes(a.schritt_key) ? a.schritt_key : liste[0];
  const schritt = liste.indexOf(key);
  const vor = c.name.split(" ")[0];
  const areaKey = key.startsWith("area:") ? (key.slice(5) as K.AreaKey) : null;
  const areaIdx = areaKey ? K.AREAS.findIndex(x => x.key === areaKey) : -1;
  const pct = Math.round((schritt / (liste.length - 1)) * 100);
  const area = areaKey ? K.AREAS[areaIdx] : null;
  const t = areaKey ? a.areas[areaKey] : null;
  const zweig = K.AUSGANGSLAGEN.find(x => x.v === a.ausgangslage);
  const label = schrittLabel;
  const stufen = key === "stufen" || areaKey ? (await kdbLesen(false)).stufen : null;
  const topProbleme = a.zweig_alarm.top.map(id => probleme.find(p => p.id === id)!).filter(Boolean);

  return (
    <>
      <nav className="top"><span className="brand">Arcava</span><span>Erste Schritte</span>{a.e0.einwilligung && <a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a>}</nav>
      <main className="shell assessment" style={{ maxWidth: "40rem" }}>
        <p className="muted schrittinfo">{zweig ? zweig.buchstabe + " " + zweig.titel + " · " : ""}{label(key)} · {schritt + 1} von {liste.length}</p>
        <div className="bar" style={{ marginBottom: "1rem" }}><span style={{ width: pct + "%" }} /></div>
        {a.alarm_angeboten && (
          <div className="card angebot" data-testid="alarm-angebot">
            <p><strong>Deine Belastung ist hoch.</strong> Willst du lieber mit „Raus aus dem Alarm“ starten? Dann geht es nur um das, was gerade brennt.</p>
            <div className="row">
              <form action={saveAssessmentStep}><input type="hidden" name="token" value={token} /><input type="hidden" name="schritt_key" value="angebot_ablehnen" /><button type="submit" className="ghost">Nein, weiter so</button></form>
              <form action={saveAssessmentStep}><input type="hidden" name="token" value={token} /><input type="hidden" name="schritt_key" value="wechsel_alarm" /><button type="submit">Zu Alarm wechseln</button></form>
            </div>
          </div>
        )}
        <form action={saveAssessmentStep} className="card stack" data-testid={"schritt-" + key}>
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="schritt_key" value={key} />

          {key === "e0" && (
            <>
              <h1>Willkommen, {vor}</h1>
              <p className="muted">Ein paar Fragen zum Antippen, etwa 5 Minuten. Jede Frage kannst du überspringen, jede Seite wird gespeichert, du kannst jederzeit aufhören.</p>
              <fieldset className="scale"><legend>Wie nutzt du Arcava?</legend>
                <div className="stack">
                  <label className="choice"><input type="radio" name="rolle" value="klient" defaultChecked={a.e0.rolle !== "klient_und_selbst"} /><span><strong>Als Klient</strong><br /><span className="muted">Dein Coach begleitet dich.</span></span></label>
                  <label className="choice"><input type="radio" name="rolle" value="klient_und_selbst" defaultChecked={a.e0.rolle === "klient_und_selbst"} /><span><strong>Als Klient und für mich selbst</strong><br /><span className="muted">Du nutzt zusätzlich SOV für dich. Du entscheidest je Bereich, was der Coach sieht.</span></span></label>
                </div>
              </fieldset>
              {fehler === "einwilligung" && <p className="warn" role="alert">Bitte bestätige die Einwilligung, damit wir deine Antworten speichern dürfen. Oder sieh dich erst um.</p>}
              <label className="choice"><input type="checkbox" name="einwilligung" defaultChecked={a.e0.einwilligung} /><span>Ich bin einverstanden, dass meine Antworten gespeichert werden und mein Coach sie für unsere Zusammenarbeit nutzt. Arcava ersetzt keine ärztliche oder therapeutische Behandlung.</span></label>
              <label className="choice"><input type="checkbox" name="gesundheitsdaten" defaultChecked={a.e0.gesundheitsdaten} /><span>Ich möchte auch Angaben zu Beschwerden und Behandlungen machen. Freiwillig, du kannst es später ändern.</span></label>
              <label className="choice"><input type="checkbox" name="teilen_standard" defaultChecked={a.e0.teilen_standard} /><span>Meine Antworten standardmäßig mit meinem Coach teilen. Du kannst das bei jedem Bereich einzeln ändern.</span></label>
            </>
          )}

          {key === "profil" && (
            <>
              <h1>Wer bist du?</h1>
              {fehler === "profil" && <p className="warn" role="alert">Tipp deine Lebensphase an oder überspring die Seite.</p>}
              <label>Erzähl in einem Satz, wer du bist und was du machst<textarea name="satz" defaultValue={pp.self_description ?? ""} placeholder="z. B. Ich bin 38, arbeite im Büro und habe zwei Kinder." /></label>
              <button type="submit" name="richtung" value="vorschlag" className="ghost" formNoValidate>Vorschlag aus meinem Satz</button>
              {a.profil_vorschlag_gezeigt && <p className="muted" data-testid="profil-vorschlag">Vorschlag eingetragen. Prüf und korrigier mit einem Tipp.</p>}
              <fieldset className="scale"><legend>Lebensphase (bis zu zwei)</legend>
                <div className="kacheln klein">
                  {P.LEBENSPHASEN.map(x => <label key={x.id} className="kachel"><input type="checkbox" name="life_phase" value={x.id} defaultChecked={pp.life_phase.includes(x.id)} /><span className="k-icon">{x.icon}</span><strong>{x.label}</strong></label>)}
                </div>
              </fieldset>
              <fieldset className="scale"><legend>Arbeitszeiten</legend><Chips name="work_model" value={pp.work_model} options={P.WORK_MODEL} /></fieldset>
              <fieldset className="scale"><legend>Arbeitstage</legend><Chips name="work_days" multi value={pp.work_days} options={P.WORK_DAYS} /></fieldset>
              <fieldset className="scale"><legend>Tagsüber meist</legend><Chips name="day_place" value={pp.day_place} options={P.DAY_PLACE} /></fieldset>
              <fieldset className="scale"><legend>Freie Zeit am ehesten</legend><Chips name="free_windows" multi value={pp.free_windows} options={P.FREE_WINDOWS} /></fieldset>
              <fieldset className="scale"><legend>Du lebst</legend><Chips name="household" value={pp.household} options={P.HOUSEHOLD} /></fieldset>
              <fieldset className="scale"><legend>Alter</legend><Chips name="age_range" value={pp.age_range} options={P.AGE_RANGE} /></fieldset>
              <fieldset className="scale"><legend>Gerade besonders</legend><Chips name="life_event" value={pp.life_event ?? ""} options={P.LIFE_EVENT} /></fieldset>
            </>
          )}

          {key === "fach" && (
            <>
              <h1>Fragen deines Coaches</h1>
              <p className="muted">Passend zu {s.coach_profile?.praxis || "deinem Coach"}. Alles freiwillig.</p>
              {fachFragen.map(q => (
                q.art === "text"
                  ? <label key={q.id}>{q.frage}<input name={"f_" + q.id} defaultValue={a.fach[q.id] ?? ""} /></label>
                  : <fieldset key={q.id} className="scale"><legend>{q.frage}</legend>
                      <Chips name={"f_" + q.id} multi={q.art === "mehr"} value={q.art === "mehr" ? (a.fach[q.id] ?? "").split(", ") : a.fach[q.id] ?? ""} options={(q.optionen ?? []).map(v => ({ v, l: v }))} />
                    </fieldset>
              ))}
            </>
          )}

          {key === "start" && (
            <>
              <h1>Was willst du gerade?</h1>
              {fehler === "ausgangslage" && <p className="warn" role="alert">Tipp eine Kachel an oder überspring die Seite.</p>}
              <div className="kacheln">
                {K.AUSGANGSLAGEN.map(x => (
                  <label key={x.v} className="kachel"><input type="radio" name="ausgangslage" value={x.v} defaultChecked={a.ausgangslage === x.v} />
                    <span className="k-icon">{x.icon}</span><strong>{x.titel}</strong><span className="muted">{x.beispiel}</span></label>
                ))}
              </div>
            </>
          )}

          {key === "lage" && (
            <>
              <h1>Wie geht es dir?</h1>
              <Scale name="belastung" value={a.belastung} legend="Wie belastet bist du gerade?" lo="gar nicht" hi="am Limit" />
              <fieldset className="scale"><legend>Tipp, wo du gerade bist</legend>
                <div className="feld" role="radiogroup" aria-label="Energie und angenehm">
                  <span className="feld-y">Energie ↑</span>
                  <div className="feld-grid">
                    {Array.from({ length: K.FELD_STUFEN }, (_, r) => K.FELD_STUFEN - 1 - r).map(e => Array.from({ length: K.FELD_STUFEN }, (_, an) => (
                      <label key={e + "-" + an} className="feld-zelle" title={"Energie " + e + ", angenehm " + an}>
                        <input type="radio" name="feld" value={e + "-" + an} defaultChecked={a.feld?.energie === e && a.feld?.angenehm === an} /><span />
                      </label>
                    )))}
                  </div>
                  <span className="feld-x">unangenehm ← → angenehm</span>
                </div>
              </fieldset>
              <fieldset className="scale"><legend>Was meldet dein Körper?</legend>
                <Chips name="koerper_signal" multi value={a.koerper_signal} options={K.KOERPER_SIGNAL.map(v => ({ v, l: v }))} />
              </fieldset>
              <fieldset className="scale"><legend>Wo zieht es?</legend>
                <Chips name="koerper_karte" multi value={a.koerper_karte} options={K.KOERPER_KARTE.map(v => ({ v, l: v }))} />
              </fieldset>
            </>
          )}

          {key === "ort" && (
            <>
              <h1>Wo lebst du?</h1>
              <label>Stadt oder Region<input name="wohnort" defaultValue={a.e1.wohnort} placeholder="z. B. Köln" /></label>
              <input type="hidden" name="zeitzone" value={a.e1.zeitzone || "Europe/Berlin"} />
              <fieldset className="scale"><legend>Darf die App das Wetter dort nutzen?</legend>
                <Chips name="wetter" value={a.wetter_erlaubt === null ? "" : a.wetter_erlaubt ? "ja" : "nein"} options={[{ v: "ja", l: "ja" }, { v: "nein", l: "nein" }]} />
              </fieldset>
              <fieldset className="scale"><legend>Kälte</legend>
                <Chips name="kaelte" value={a.e1.kaelte} options={["mag ich", "geht", "friere schnell", "halte ich kaum aus"].map(v => ({ v, l: v }))} />
              </fieldset>
              <fieldset className="scale"><legend>Hitze</legend>
                <Chips name="hitze" value={a.e1.hitze} options={["mag ich", "geht", "wird mir schnell zu viel", "halte ich kaum aus"].map(v => ({ v, l: v }))} />
              </fieldset>
            </>
          )}

          {(key === "dosha_kurz" || key === "dosha_voll") && (
            <>
              <h1>{key === "dosha_kurz" ? "Deine Konstitution" : "Konstitution komplett"}</h1>
              <p className="muted">{key === "dosha_kurz" ? "10 Fragen. " : "Die übrigen 20 Fragen und 5 zum Gleichgewicht. "}Wie bist du meistens, über dein Leben gesehen?</p>
              {KDB.PRAKRITI.filter(f => (key === "dosha_kurz") === f.kurz).map(f => (
                <fieldset key={f.id} className="scale"><legend>{f.frage}</legend>
                  <div className="stack">
                    {(["vata", "pitta", "kapha"] as const).map(d => (
                      <label key={d} className="choice small"><input type="radio" name={f.id} value={d} defaultChecked={a.prakriti[f.id] === d} /><span>{f.antworten[d]}</span></label>
                    ))}
                  </div>
                </fieldset>
              ))}
              {key === "dosha_voll" && (
                <>
                  <h2>Was ist gerade aus dem Gleichgewicht?</h2>
                  {KDB.VIKRITI.map(q => (
                    <fieldset key={q.id} className="scale"><legend>{q.frage}</legend>
                      <Chips name={q.id} value={String(a.vikriti[q.id] ?? "")} options={["gar nicht", "etwas", "deutlich", "stark"].map((l, i) => ({ v: String(i), l }))} />
                    </fieldset>
                  ))}
                </>
              )}
            </>
          )}

          {key === "zweig_ziel" && (
            <>
              <h1>Dein Ziel</h1>
              {fehler === "ziel" && <p className="warn" role="alert">Tipp ein Beispiel an, schreib dein Ziel oder überspring die Seite.</p>}
              <fieldset className="scale"><legend>Antippen oder eingeben</legend>
                <Chips name="ziel_beispiel" value={K.ZIEL_BEISPIELE.some(x => x.text === a.zweig_ziel.text) ? a.zweig_ziel.text : ""} options={K.ZIEL_BEISPIELE.map(x => ({ v: x.text, l: x.text }))} />
              </fieldset>
              <label>Eigenes Ziel<input name="ziel_text" defaultValue={K.ZIEL_BEISPIELE.some(x => x.text === a.zweig_ziel.text) ? "" : a.zweig_ziel.text} placeholder="z. B. 100 Klimmzüge" /></label>
              <label>Bereich<select name="area" defaultValue={a.zweig_ziel.area || "body"}>{K.AREAS.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}</select></label>
              <div className="row">
                <label>Heute<input name="start" defaultValue={a.zweig_ziel.start} placeholder="z. B. 5" /></label>
                <label>Ziel<input name="zielwert" defaultValue={a.zweig_ziel.ziel} placeholder="z. B. 100" /></label>
                <label>Einheit<input name="einheit" defaultValue={a.zweig_ziel.einheit} placeholder="Wiederholungen" /></label>
              </div>
              <fieldset className="scale"><legend>In wie vielen Wochen?</legend>
                <Chips name="wochen" value={String(a.zweig_ziel.wochen ?? "")} options={K.ZEITRAUM_WOCHEN.map(w => ({ v: String(w), l: w + " Wochen" }))} />
              </fieldset>
              <fieldset className="scale"><legend>Wie viele Tage pro Woche hast du dafür?</legend>
                <Chips name="tage" value={String(a.zweig_ziel.tage ?? "")} options={[1, 2, 3, 4, 5, 6, 7].map(d => ({ v: String(d), l: String(d) }))} />
              </fieldset>
            </>
          )}

          {key === "zweig_baseline" && (
            <>
              <h1>Was war früher besser?</h1>
              <div className="kacheln klein">
                {K.BASELINE_KACHELN.map(x => <label key={x.v} className="kachel"><input type="checkbox" name="besser" value={x.v} defaultChecked={a.zweig_baseline.besser.includes(x.v)} /><span className="k-icon">{x.icon}</span><strong>{x.l}</strong></label>)}
              </div>
              <fieldset className="scale"><legend>Wann war das?</legend>
                <Chips name="wann" value={a.zweig_baseline.wann} options={K.BASELINE_WANN.map(v => ({ v, l: v }))} />
              </fieldset>
              <fieldset className="scale"><legend>Was hat damals getragen?</legend>
                <Chips name="getragen" multi value={a.zweig_baseline.getragen} options={K.BASELINE_GETRAGEN.map(v => ({ v, l: v }))} />
              </fieldset>
            </>
          )}

          {key === "probleme" && (
            <>
              <h1>Was belastet dich gerade?</h1>
              <p className="muted">Tipp alles an, was zutrifft.</p>
              {fehler === "probleme" && <p className="warn" role="alert">Tipp mindestens ein Problem an oder überspring die Seite.</p>}
              {K.AREAS.filter(ar => probleme.some(p => p.area === ar.key)).map(ar => (
                <fieldset key={ar.key} className="scale"><legend>{ar.icon} {ar.label}</legend>
                  <Chips name="problem" multi value={a.zweig_alarm.probleme} options={probleme.filter(p => p.area === ar.key).map(p => ({ v: p.id, l: p.icon + " " + p.l }))} />
                </fieldset>
              ))}
            </>
          )}

          {key === "top3" && (
            <>
              <h1>Was brennt am meisten?</h1>
              <p className="muted">Wähl bis zu drei, das Wichtigste zuerst.</p>
              {fehler === "top" && <p className="warn" role="alert">Wähl mindestens eins oder überspring die Seite.</p>}
              {[1, 2, 3].map(i => (
                <fieldset key={i} className="scale"><legend>Platz {i}</legend>
                  <Chips name={"rang" + i} value={a.zweig_alarm.top[i - 1] ?? ""} options={a.zweig_alarm.probleme.map(id => { const p = probleme.find(x => x.id === id)!; return { v: id, l: p.icon + " " + p.l }; })} />
                </fieldset>
              ))}
            </>
          )}

          {key === "erleichterung" && (
            <>
              <h1>Was wäre diese Woche schon Erleichterung?</h1>
              {topProbleme.map((p, i) => (
                <fieldset key={p.id} className="scale"><legend>{i + 1}. {p.icon} {p.l}</legend>
                  <Chips name={"e_" + p.id} value={p.erleichterung.includes(a.zweig_alarm.erleichterung[p.id] ?? "") ? a.zweig_alarm.erleichterung[p.id] : ""} options={p.erleichterung.map(v => ({ v, l: v }))} />
                  <input name={"eigen_" + p.id} placeholder="oder eigener Schritt" defaultValue={p.erleichterung.includes(a.zweig_alarm.erleichterung[p.id] ?? "") ? "" : a.zweig_alarm.erleichterung[p.id] ?? ""} style={{ marginTop: ".5rem", width: "100%" }} />
                </fieldset>
              ))}
            </>
          )}

          {key === "zweig_halten" && (
            <>
              <h1>Was läuft gut?</h1>
              <Chips name="gut" multi value={a.zweig_halten.gut} options={K.HALTEN_GUT.map(v => ({ v, l: v }))} />
              <label>Was soll auf keinen Fall wegbrechen?<input name="non_negotiables" defaultValue={a.zweig_halten.non_negotiables} placeholder="z. B. Training 3 mal pro Woche" /></label>
              <fieldset className="scale"><legend>Woran merkst du früh, dass es kippt?</legend>
                <Chips name="fruehwarn" multi value={a.zweig_halten.fruehwarn} options={K.FRUEHWARN.map(v => ({ v, l: v }))} />
              </fieldset>
            </>
          )}

          {key === "stufen" && (
            <>
              <h1>Was läuft schon von selbst?</h1>
              <p className="muted">Damit dein Coach nicht bei null anfängt. Es gibt kein Richtig und Falsch.</p>
              {gefragteBereiche(a).map(k => <StandFrage key={k} area={k} antwort={a.stand?.[k]} pfeiler={pfeilerFuer(stufen, k)} />)}
            </>
          )}

          {key === "vertiefen" && (
            <>
              <h1>Das reicht für den Start</h1>
              <p className="muted">Du kannst jetzt abschicken. Oder du gehst alle neun Lebensbereiche ausführlich durch, etwa 45 Minuten, auch später möglich.</p>
            </>
          )}

          {key === "e5" && (
            <>
              <h1>Muster (freiwillig)</h1>
              <p className="muted">Nur was du teilen magst. Leer lassen ist in Ordnung.</p>
              {K.MUSTER.map(m => <label key={m.id}>{m.frage}<textarea name={"m_" + m.id} defaultValue={a.muster[m.id] ?? ""} /></label>)}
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
              <StandFrage area={area.key} antwort={t && a.stand?.[area.key]} pfeiler={pfeilerFuer(stufen, area.key)} frage="Was läuft hier schon von selbst?" />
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
              <h1>Fertig für den Start</h1>
              <ul className="list">
                {!zweig && <li><span>Ausgangslage</span><span className="pill">offen</span></li>}
                {zweig && <li><span>Ausgangslage</span><span className="pill">{zweig.buchstabe} {zweig.titel}</span></li>}
                {a.belastung !== null && <li><span>Belastung</span><span className={"pill" + (a.belastung >= K.ALARM_SCHWELLE ? " S" : "")}>{a.belastung} von 10</span></li>}
                {topProbleme.map((p, i) => <li key={p.id}><span>{i + 1}. {p.l}</span><span className="pill">{a.zweig_alarm.erleichterung[p.id] ?? "offen"}</span></li>)}
                {a.ausgangslage === "ziel" && <li><span>Ziel</span><span className="pill">{a.zweig_ziel.text || "offen"}</span></li>}
                {Object.keys(a.prakriti).length > 0 && <li><span>Konstitution</span><span className="pill">{Object.keys(a.prakriti).length} von 30 Fragen</span></li>}
                {a.vollversion && K.AREAS.map(ar => (
                  <li key={ar.key}>
                    <span>{ar.icon} {ar.label} {!a.areas[ar.key].teilen && <span className="pill">nicht geteilt</span>}</span>
                    <span className={"pill" + (a.areas[ar.key].beantwortet ? "" : " S")}>{a.areas[ar.key].beantwortet ? "beantwortet" : "offen"}</span>
                  </li>
                ))}
              </ul>
              <p className="muted">Mit dem Abschicken geht alles an deinen Coach. Danach stellt dein Coach deine erste Woche zusammen.</p>
            </>
          )}

          <div className="row nav-row">
            {schritt > 0 && <button type="submit" name="richtung" value="zurueck" className="ghost" formNoValidate>Zurück</button>}
            {key === "vertiefen" ? (
              <>
                <button type="submit" name="richtung" value="vollversion" className="ghost">Ausführlich weitermachen</button>
                <button type="submit" name="richtung" value="kurz">Weiter zum Abschicken</button>
              </>
            ) : key === "fertig"
              ? <button type="submit" name="richtung" value="abschicken">An meinen Coach schicken</button>
              : <button type="submit" name="richtung" value="weiter">{areaKey ? "Speichern und weiter" : "Weiter"}</button>}
          </div>
          {/* Der Einstieg blockiert nie: jede Seite lässt sich überspringen oder später fortsetzen. */}
          <div className="neben">
            {key === "e0" && !a.e0.einwilligung ? <a href={"/k/" + token + "?umsehen=1"} data-testid="umsehen">Erst umsehen</a> : (
              <>
                {key !== "e0" && key !== "vertiefen" && key !== "fertig" && <button type="submit" name="richtung" value="ueberspringen" className="leise" formNoValidate data-testid="ueberspringen">Überspringen</button>}
                <button type="submit" name="richtung" value="spaeter" className="leise" formNoValidate data-testid="spaeter">Später weitermachen</button>
              </>
            )}
          </div>
        </form>
        {a.e0.einwilligung && (
          <details className="card">
            <summary>Zu einem Abschnitt springen</summary>
            <div className="chips" style={{ marginTop: ".7rem" }}>
              {liste.map(k => (
                <form key={k} action={gotoAssessmentStep}>
                  <input type="hidden" name="token" value={token} /><input type="hidden" name="schritt_key" value={k} />
                  <button type="submit" className={k === key ? "" : "ghost"}>{label(k)}</button>
                </form>
              ))}
            </div>
            <p className="muted">Ungespeicherte Eingaben auf dieser Seite gehen beim Springen verloren. Nutze vorher Weiter.</p>
          </details>
        )}
      </main>
    </>
  );
}
