"use client";

import { useActionState } from "react";
import { createClient } from "../actions";

/** Klient anlegen. Bei gleichem Namen oder gleicher E-Mail fragt das Formular nach, statt still doppelt anzulegen. */
export function KlientAnlegen() {
  const [r, los, laeuft] = useActionState(createClient, null);
  const e = r?.eingabe;
  return (
    <form action={los} className="stack" key={e ? e.name + e.email + e.goal : "neu"}>
      <label>Name<input name="name" required defaultValue={e?.name} placeholder="z. B. Lena Hoffmann" /></label>
      <label>E-Mail<input name="email" type="email" defaultValue={e?.email} placeholder="optional" /></label>
      <label>Anliegen in einem Satz<textarea name="goal" defaultValue={e?.goal} placeholder="Was will die Person in 8 Wochen anders haben?" /></label>
      {r && <div className="warn" role="alert" data-testid="doppelt"><p style={{ margin: 0 }}>Das gibt es schon bei dir:</p><ul>{r.doppelt.map(d => <li key={d.id}><a href={"/coach/clients/" + d.id}>{d.name}</a>, {d.grund}</li>)}</ul></div>}
      <button type="submit" disabled={laeuft}>{r ? "Noch einmal prüfen und anlegen" : "Klient anlegen"}</button>
      {r && <button type="submit" name="trotzdem" value="1" className="ghost" disabled={laeuft}>Trotzdem als neue Person anlegen</button>}
    </form>
  );
}
