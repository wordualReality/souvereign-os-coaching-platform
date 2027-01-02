"use client";

import { startTransition, useActionState, useState } from "react";
import type { Meldung } from "../zugang-actions";

type Tu = (v: Meldung, f: FormData) => Promise<Meldung>;

/** Anmelden, Einrichten und Kennwort festlegen. Nach einem Fehler bleibt die Eingabe stehen. */
export function ZugangFormular({ tu, felder, knopf, versteckt }: { tu: Tu; felder: ("name" | "email" | "neu" | "kennwort")[]; knopf: string; versteckt?: Record<string, string> }) {
  const [m, los, laeuft] = useActionState(tu, null), [sehen, setSehen] = useState(false);
  const neu = felder.includes("neu");
  return (
    <form className="stack" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); startTransition(() => los(f)); }} action={los}>
      {Object.entries(versteckt ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {felder.includes("name") && <label>Dein Name<input name="name" required maxLength={120} autoComplete="name" /></label>}
      {felder.includes("email") && <label>E-Mail<input name="email" type="email" required maxLength={200} autoComplete="username" /></label>}
      <label>{neu ? "Kennwort, mindestens 10 Zeichen" : "Kennwort"}
        <input name="kennwort" type={sehen ? "text" : "password"} required minLength={neu ? 10 : undefined} autoComplete={neu ? "new-password" : "current-password"} />
      </label>
      <button type="button" className="leise" style={{ justifySelf: "start", minHeight: 44 }} onClick={() => setSehen(!sehen)}>{sehen ? "Kennwort verbergen" : "Kennwort anzeigen"}</button>
      {m?.fehler && <p className="warn" role="alert" data-testid="fehler">{m.fehler}</p>}
      <button type="submit" disabled={laeuft}>{laeuft ? "Einen Moment" : knopf}</button>
    </form>
  );
}
