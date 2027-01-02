import { speichereEigeneAngaben } from "@/app/actions";
import { ortFuer } from "@/lib/himmel";
import { linkArt } from "@/lib/journey";
import { rueckzugFuer } from "@/lib/material";
import { AGE_RANGE, FREE_WINDOWS, LEBENSPHASEN, WORK_MODEL } from "@/lib/profile";
import { assignedPrograms } from "@/lib/store";
import { klientLies } from "@/lib/zugriff";
import styles from "../klient.module.css";

export const dynamic = "force-dynamic";

/** Mitgliederbereich (ARC-C24): Material aus der Journey, Coach und eigene Angaben. */
export default async function Profil({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ ok?: string }> }) {
  const { token } = await params, sp = await searchParams, s = await klientLies(token), c = s.clients[0], a = s.assessments[0], co = s.coach_profile;
  const material = assignedPrograms(s, c.id).flatMap(({ program }) => program.steps.filter(st => st.video_url && ["video", "material"].includes(linkArt(st.video_url)) && !rueckzugFuer(s.material_zurueckgezogen, st.video_url)).map(st => ({ st, program })));
  const pp = a?.person_profile, angaben = pp ? [
    ["Lebensphase", pp.life_phase.map(x => LEBENSPHASEN.find(y => y.id === x)?.label).filter(Boolean).join(", ")],
    ["Arbeit", WORK_MODEL.find(x => x.v === pp.work_model)?.l], ["Alter", AGE_RANGE.find(x => x.v === pp.age_range)?.l],
    ["Freie Zeit", pp.free_windows.map(x => FREE_WINDOWS.find(y => y.v === x)?.l).filter(Boolean).join(", ")],
  ].filter(x => x[1]) : [];
  return (
    <>
      <nav className={"top " + styles.top}><span className="brand">Arcava</span><a className={styles.navLink} href={"/k/" + token}>Zurück</a><span>Profil</span><a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a></nav>
      <main className={"shell " + styles.fortschrittSeite}>
        <h1>Material und Profil</h1>
        <section className="card" data-testid="ressourcen">
          <h2>Dein Material</h2>
          {material.length === 0 ? <p className="empty">Noch kein Material. Videos und Unterlagen aus deiner Journey stehen dann hier.</p> : (
            <ul className={styles.liste}>{material.map(({ st, program }) => <li key={program.id + st.id} data-testid="ressource"><a href={st.video_url!} target="_blank" rel="noreferrer">{st.title}</a><span className="muted">{linkArt(st.video_url) === "video" ? "Video" : "Material"} aus {program.title}</span></li>)}</ul>
          )}
        </section>
        {co && <section className="card" data-testid="dein-coach"><h2>Dein Coach</h2><p><strong>{co.name || "Ohne Namen"}</strong>{co.praxis && ", " + co.praxis}</p>{co.methoden && <p>{co.methoden}</p>}</section>}
        <section className="card" data-testid="eigene-angaben">
          <h2>Deine Angaben</h2>
          {sp.ok && <p className="pill" role="status">Gespeichert.</p>}
          <p><strong>{c.name}</strong></p>
          {angaben.map(([k, v]) => <div key={k} className="qa"><dt>{k}</dt><dd>{v}</dd></div>)}
          <form action={speichereEigeneAngaben} className="stack" style={{ marginTop: "1rem" }}>
            <input type="hidden" name="token" value={token} />
            <label>E-Mail<input name="email" type="email" defaultValue={c.email} autoComplete="email" /></label>
            {a && <label>Wohnort<input name="wohnort" defaultValue={a.e1.wohnort} /></label>}
            {a && <label>Wetter am Wohnort nutzen<select name="wetter" defaultValue={a.wetter_erlaubt === true ? "ja" : "nein"}><option value="nein">Nein</option><option value="ja">Ja, für Vorschläge drinnen oder draußen</option></select></label>}
            {a && a.wetter_erlaubt === true && !ortFuer(a.e1.wohnort) && <p className="muted" data-testid="ort-unbekannt">Diesen Ort kennt Arcava nicht. Schreib die nächste größere Stadt dazu, dann gibt es Wetter.</p>}
            {a && <label>Zeitzone<select name="zeitzone" defaultValue={a.e1.zeitzone}>{[...new Set([a.e1.zeitzone, ...Intl.supportedValuesOf("timeZone")])].map(z => <option key={z}>{z}</option>)}</select></label>}
            <button type="submit" className={styles.knopf}>Speichern</button>
          </form>
          <p className="muted">Dein Coach sieht diese Angaben. Was er von deinen Antworten sieht, stellst du unter <a href={"/k/" + token + "/teilen"}>Was dein Coach sieht</a> ein.</p>
        </section>
      </main>
    </>
  );
}
