"use client";

import { useState } from "react";
import { completeOnboarding } from "../../actions";

type Area = { key: string; label: string };

const LOAD = ["", "kaum", "etwas", "spürbar", "hoch", "sehr hoch"];

export function Onboarding({ token, name, areas, goal }: { token: string; name: string; areas: Area[]; goal: string }) {
  const groups = [areas.slice(0, 3), areas.slice(3, 6), areas.slice(6, 9)];
  const total = 3 + groups.length;
  const [step, setStep] = useState(0);
  const [sat, setSat] = useState<Record<string, number>>(Object.fromEntries(areas.map(a => [a.key, 5])));
  const [load, setLoad] = useState<Record<string, number>>(Object.fromEntries(areas.map(a => [a.key, 3])));
  const [focus, setFocus] = useState<string[]>([]);
  const toggle = (k: string) => setFocus(f => f.includes(k) ? f.filter(x => x !== k) : f.length < 3 ? [...f, k] : f);
  const nav = (
    <div className="row" style={{ marginTop: "1rem" }}>
      {step > 0 && <button key="back" type="button" className="ghost" onClick={e => { e.preventDefault(); setStep(step - 1); }}>Zurück</button>}
      {step < total - 1
        ? <button key="next" type="button" onClick={e => { e.preventDefault(); setStep(step + 1); }}>Weiter</button>
        : <button key="submit" type="submit">Abschließen</button>}
    </div>
  );
  return (
    <form action={completeOnboarding} className="card onboarding">
      <input type="hidden" name="token" value={token} />
      <p className="muted">Schritt {step + 1} von {total}</p>
      <div className="bar" style={{ marginBottom: "1rem" }}><span style={{ width: ((step + 1) / total) * 100 + "%" }} /></div>

      <section hidden={step !== 0}>
        <h1>Willkommen, {name}</h1>
        <p>Bevor es losgeht, schauen wir kurz, wo du gerade stehst. Das dauert etwa 10 Minuten. Es gibt keine falschen Antworten.</p>
        <label>Was soll in 8 Wochen anders sein?
          <textarea name="wish" defaultValue={goal} placeholder="In deinen eigenen Worten" />
        </label>
      </section>

      {groups.map((g, gi) => (
        <section key={gi} hidden={step !== gi + 1}>
          <h2>Wie geht es dir gerade mit …</h2>
          {g.map(a => (
            <fieldset key={a.key} className="area">
              <legend>{a.label}</legend>
              <label><span>Zufriedenheit: <strong>{sat[a.key]}</strong> von 10</span>
                <input type="range" min="1" max="10" name={"sat_" + a.key} value={sat[a.key]}
                  onChange={e => setSat({ ...sat, [a.key]: Number(e.target.value) })} />
              </label>
              <label><span>Wie sehr belastet dich das gerade? <strong>{LOAD[load[a.key]]}</strong></span>
                <input type="range" min="1" max="5" name={"load_" + a.key} value={load[a.key]}
                  onChange={e => setLoad({ ...load, [a.key]: Number(e.target.value) })} />
              </label>
              <label>Ein Satz dazu (optional)<input name={"note_" + a.key} /></label>
            </fieldset>
          ))}
        </section>
      ))}

      <section hidden={step !== total - 2}>
        <h2>Worauf willst du dich konzentrieren?</h2>
        <p className="muted">Wähle bis zu drei Bereiche. Weniger ist mehr.</p>
        <div className="chips">
          {areas.map(a => (
            <label key={a.key} className={"chip" + (focus.includes(a.key) ? " on" : "")}>
              <input type="checkbox" name="focus" value={a.key} checked={focus.includes(a.key)} onChange={() => toggle(a.key)} />
              {a.label}
              <span className="muted"> {sat[a.key]}/10</span>
            </label>
          ))}
        </div>
      </section>

      <section hidden={step !== total - 1}>
        <h2>Wie viel Zeit hast du realistisch?</h2>
        <label>Minuten pro Tag für dein Programm
          <input type="number" name="daily_minutes" min="5" max="240" defaultValue={15} />
        </label>
        <label>Wann passt es dir am besten?
          <select name="best_time" defaultValue="morgens">
            <option value="morgens">Morgens</option><option value="mittags">Mittags</option>
            <option value="abends">Abends</option><option value="wechselnd">Wechselnd</option>
          </select>
        </label>
        <label>Was hilft dir, dranzubleiben?
          <select name="support_style" defaultValue="sanft">
            <option value="sanft">Sanfte Erinnerung</option><option value="klar">Klare Ansage</option>
            <option value="selbst">Lieber selbst, nur bei Bedarf melden</option>
          </select>
        </label>
      </section>
      {nav}
    </form>
  );
}
