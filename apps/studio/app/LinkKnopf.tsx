"use client";

import { useActionState, useState } from "react";
import type { Meldung } from "./zugang-actions";

/** Erstellt einen einmaligen Link und zeigt ihn genau dieses eine Mal. Danach lässt er sich nicht mehr nachlesen. */
export function LinkKnopf({ tu, versteckt, knopf, wofuer }: { tu: (v: Meldung, f: FormData) => Promise<Meldung>; versteckt: Record<string, string>; knopf: string; wofuer: string }) {
  const [m, los, laeuft] = useActionState(tu, null), [kopiert, setKopiert] = useState("");
  return (
    <form action={los} className="stack">
      {Object.entries(versteckt).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <div><button type="submit" className={m?.link ? "ghost" : ""} disabled={laeuft} style={{ minHeight: 44 }}>{laeuft ? "Einen Moment" : m?.link ? "Neuen Link erstellen" : knopf}</button></div>
      <div aria-live="polite">
        {m?.fehler && <p className="warn">{m.fehler}</p>}
        {m?.link && <>
          <p className="muted">{wofuer} Er gilt einmal und sieben Tage.</p>
          <p className="copy" data-testid="neuer-link">{m.link}</p>
          <button type="button" className="ghost" style={{ minHeight: 44 }} onClick={() => navigator.clipboard?.writeText(m.link!).then(() => setKopiert(m.link!), () => setKopiert(""))}>{kopiert === m.link ? "Kopiert" : "Link kopieren"}</button>
        </>}
      </div>
    </form>
  );
}
