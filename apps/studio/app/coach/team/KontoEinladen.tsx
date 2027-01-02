"use client";

import { useActionState } from "react";
import { ladeKontoEin } from "@/app/zugang-actions";

export function KontoEinladen() {
  const [m, los, laeuft] = useActionState(ladeKontoEin, null);
  return (
    <form action={los} className="stack">
      <label>Name<input name="name" required maxLength={120} /></label>
      <label>E-Mail<input name="email" type="email" required maxLength={200} /></label>
      <div className="chips"><label className="chip"><input type="checkbox" name="rolle" value="coach" defaultChecked />Betreut Klienten</label><label className="chip"><input type="checkbox" name="rolle" value="admin" />Verwaltet das Studio</label></div>
      <button type="submit" disabled={laeuft}>Einladen</button>
      <div aria-live="polite">
        {m?.fehler && <p className="warn">{m.fehler}</p>}
        {m?.link && <><p className="muted">Schick diesen Link an {m.name}. Er gilt einmal und sieben Tage.</p><p className="copy" data-testid="neuer-link">{m.link}</p></>}
      </div>
    </form>
  );
}
