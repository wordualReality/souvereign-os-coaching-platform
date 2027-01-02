import Link from "next/link";
import { entferneMethode, merkeLernLuecke, setzeAngebot, speichereMethode } from "../../lernen-actions";
import { Hilfe } from "../../AnfrageTeile";
import { MethodenKarte } from "../../Methoden";
import { kartenFuer, LEER, sucheLernen, type EigeneMethode } from "@/lib/lernen";
import { kdbLesen } from "@/lib/kdb/lesen";
import { darfHeilkunde } from "@/lib/profile";
import { AREAS } from "@/lib/katalog";
import { coachLies } from "@/lib/zugriff";
import styles from "../../lernen.module.css";

export const dynamic = "force-dynamic";

function Felder({ m }: { m?: EigeneMethode }) {
  return (
    <>
      <label>Name der Methode<input name="titel" required maxLength={120} defaultValue={m?.titel} placeholder="z. B. Handstand vom Kasten" /></label>
      <label>Schritte, einer je Zeile<textarea name="schritte" required maxLength={2000} defaultValue={m?.schritte.join("\n")} /></label>
      <div className="row">
        <label>Minuten je Einheit<input name="minuten" type="number" min={1} max={240} required defaultValue={m?.minuten ?? 15} /></label>
        <label>Einheiten pro Woche<input name="einheiten" type="number" min={1} max={7} required defaultValue={m?.einheiten ?? 3} /></label>
        <label>Wochen<input name="wochen" type="number" min={1} max={52} required defaultValue={m?.wochen ?? 4} /></label>
      </div>
      <label>Was sie anders macht (freiwillig)<input name="unterschied" maxLength={300} defaultValue={m?.unterschied} /></label>
      <label>Passt für (freiwillig)<input name="passt_fuer" maxLength={300} defaultValue={m?.passt_fuer} /></label>
      <label>Eher nicht für (freiwillig)<input name="nicht_fuer" maxLength={300} defaultValue={m?.nicht_fuer} /></label>
      <label>Quelle (freiwillig)<input name="quelle" maxLength={300} defaultValue={m?.quelle} placeholder="z. B. Buch, Ausbildung, eigene Erfahrung" /></label>
    </>
  );
}

/** Der Coach wählt je Skill, welche Methoden er anbietet, und ergänzt eigene (Doc 104, P17). */
export default async function Methoden({ searchParams }: { searchParams: Promise<{ q?: string; gespeichert?: string; fehler?: string; entfernt?: string; luecke?: string; weg?: string }> }) {
  const sp = await searchParams, s = await coachLies(), l = s.coach_profile?.lernen ?? LEER, kdb = await kdbLesen(darfHeilkunde(s.coach_profile?.fachrichtungen ?? [])), skills = kdb.skills;
  const q = sp.q?.trim() ?? "", fund = q ? sucheLernen(kdb.daten, skills, q) : null;
  const alle = [...(skills?.skills ?? []).map(x => ({ id: x.id, titel: x.titel, skill: x })), ...l.themen.map(t => ({ id: t.id, titel: t.titel, skill: null }))];
  // Eigene Methoden zu einem Skill, den die KDB inzwischen gesperrt hat, bleiben auffindbar.
  const verwaist = l.eigene.filter(m => !alle.some(x => x.id === m.skill));
  const klein = q.toLocaleLowerCase("de"), zeigen = fund?.notfall.length ? [] : q ? alle.filter(x => fund?.treffer.includes(x.id) || x.titel.toLocaleLowerCase("de").includes(klein)) : alle;
  const gesperrt = (skills?.ungeprueft ?? []).filter(x => !q || fund?.gesperrt.includes(x.id));
  const eigeneListe = (liste: EigeneMethode[]) => liste.map(m => (
    <details key={m.id} className={styles.feld} data-testid="eigene-aendern"><summary className={styles.haken}>{m.titel} ändern</summary>
      <form action={speichereMethode} className="stack"><input type="hidden" name="id" value={m.id} /><input type="hidden" name="skill" value={m.skill} /><Felder m={m} /><button type="submit" className={styles.hoch}>Änderung speichern</button></form>
      <form action={entferneMethode} className={styles.knoepfe}><input type="hidden" name="id" value={m.id} /><button type="submit" className={"ghost " + styles.hoch}>Nicht mehr anbieten und entfernen</button></form>
    </details>
  ));
  return (
    <>
      <section className="card" aria-labelledby="m">
        <h1 id="m">Methoden</h1>
        <p className="muted">Wähle, womit du arbeitest. Klienten sehen nur, was du ihnen anbietest.</p>
        {!s.coach_profile && <p className="warn">Leg zuerst <Link href="/coach/profil">dein Profil</Link> an. Dort hängt dein Angebot.</p>}
        {kdb.fehler.length > 0 && <p className="warn" role="alert">{kdb.fehler.join(" ")}</p>}
        {sp.gespeichert && <p className="pill" role="status">Gespeichert</p>}
        {sp.entfernt && <p className="muted" role="status">Entfernt. Laufende Journeys bleiben, wie sie sind.</p>}
        {sp.luecke && <p className="muted" role="status">Notiert. Das Thema steht auf der Liste für die KDB.</p>}
        {sp.weg && <p className="warn" role="alert">Dieser Skill ist gerade nicht freigegeben. Es wurde nichts gespeichert.</p>}
        <form className="row"><label>Was soll jemand lernen?<input name="q" defaultValue={q} placeholder="z. B. Handstand" /></label><button type="submit" className={styles.hoch} style={{ flex: "0 0 auto" }}>Suchen</button></form>
        {q && <p><Link href="/coach/lernen">Alle zeigen</Link></p>}
        {!q && alle.length === 0 && <p className="empty">Noch kein freigegebener Skill in der KDB. Eigene Methoden kannst du unten schon eintragen.</p>}
        {fund && fund.notfall.length > 0 && <Hilfe ids={fund.notfall.join(",")} texte={kdb.daten.notfall} coach />}
        {q && zeigen.length === 0 && !fund?.notfall.length && (
          <div className="empty" data-testid="kein-skill">
            <p>{gesperrt.length ? "Dazu ist in der KDB noch nichts freigegeben." : "Dazu kennt die KDB noch nichts."} Du kannst eine eigene Methode eintragen.</p>
            {!gesperrt.length && <form action={merkeLernLuecke}><input type="hidden" name="thema" value={q} /><button type="submit" className={"ghost " + styles.hoch}>„{q}“ für die KDB vormerken</button></form>}
          </div>
        )}
        {zeigen.map(({ id, titel, skill }) => {
          const eigene = l.eigene.filter(m => m.skill === id), an = l.an[id] ?? [];
          const ausKdb = skill ? kartenFuer(skills, { an: { [id]: skill.methoden.map(m => m.id) }, eigene: [], themen: [] }, id, null, null) : [];
          const zahl = ausKdb.filter(k => an.includes(k.id)).length + eigene.length;
          return (
            <details key={id} id={"skill-" + id} className={styles.skill} open={Boolean(q) || sp.gespeichert === id} data-testid={"skill-" + id}>
              <summary><strong>{titel}</strong>{!skill && <span className="pill">eigenes Thema</span>}<span className={zahl ? "pill" : "muted"} data-testid="angeboten">{zahl ? zahl + (zahl === 1 ? " Methode" : " Methoden") + " im Angebot" : "nicht im Angebot"}</span></summary>
              {skill && <><p>{skill.kurz}</p>{skill.abklaeren && <p className="warn">{skill.abklaeren}</p>}</>}
              {ausKdb.length > 0 && (
                <form action={setzeAngebot}>
                  <input type="hidden" name="skill" value={id} />
                  <div className={styles.vergleich}>{ausKdb.map(k => <MethodenKarte key={k.id} k={k} oben={<label className={styles.haken}><input type="checkbox" name="methode" value={k.id} defaultChecked={an.includes(k.id)} disabled={!s.coach_profile} />Biete ich an</label>} />)}</div>
                  <button type="submit" className={styles.hoch} disabled={!s.coach_profile}>Angebot speichern</button>
                </form>
              )}
              {skill?.keine_zweite && <p className="muted">{skill.keine_zweite}</p>}
              {skill && skill.methoden_offen.length > 0 && <p className="muted">Noch nicht freigegeben: {skill.methoden_offen.join(", ")}</p>}
              {eigene.length > 0 && <><div className={styles.vergleich}>{kartenFuer(skills, { ...l, an: {} }, id, null, null).map(k => <MethodenKarte key={k.id} k={k} />)}</div>{eigeneListe(eigene)}</>}
            </details>
          );
        })}
        {gesperrt.length > 0 && <details className={styles.skill} open={Boolean(q)} data-testid="gesperrt"><summary><strong>Noch gesperrt</strong><span className="muted">{gesperrt.length}</span></summary><ul>{gesperrt.map(g => <li key={g.id}>{g.titel}: <span className="muted">{g.grund}</span></li>)}</ul></details>}
      </section>
      <section className="card" id="eigene" aria-labelledby="e">
        <h2 id="e">Eigene Methode eintragen</h2>
        <p className="muted">Sie ist sofort in deinem Angebot und trägt für Klienten deinen Namen, nicht den der KDB.</p>
        {sp.fehler && <p className="warn" role="alert">Nicht gespeichert. Es braucht einen Namen, mindestens einen Schritt und ein Thema.</p>}
        <form action={speichereMethode} className={"stack " + styles.feld} data-testid="eigene-neu">
          {alle.length > 0 && <label>Gehört zu<select name="skill" defaultValue=""><option value="">Neues Thema</option>{alle.map(x => <option key={x.id} value={x.id}>{x.titel}</option>)}</select></label>}
          <div className="row"><label>Neues Thema, falls es oben fehlt<input name="thema" maxLength={120} defaultValue={q && zeigen.length === 0 && !fund?.notfall.length ? q : ""} placeholder="z. B. Trommeln" /></label><label>Lebensbereich<select name="area">{AREAS.map(a => <option key={a.key} value={a.key}>{a.label}</option>)}</select></label></div>
          <Felder />
          <button type="submit" className={styles.hoch} disabled={!s.coach_profile}>Eigene Methode speichern</button>
        </form>
        {verwaist.length > 0 && <><h3 style={{ marginTop: "1rem" }}>Gerade nicht anbietbar</h3><p className="muted">Der Skill dazu ist in der KDB zurzeit nicht freigegeben.</p>{eigeneListe(verwaist)}</>}
      </section>
    </>
  );
}
