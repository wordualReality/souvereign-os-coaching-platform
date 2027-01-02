"use client";

import { startTransition, useActionState } from "react";
import { importiereSov } from "@/app/actions";
import { SovBereichInhalt } from "@/app/SovStand";
import { AREAS } from "@/lib/katalog";

/** Datei wählen, ansehen, je Bereich entscheiden, dann übernehmen. */
export function SovHochladen({ token, ersetzt }: { token: string; ersetzt: boolean }) {
  const [r, los, laeuft] = useActionState(importiereSov, null);
  if (r?.stand) return (
    <form action={los} className="stack" data-testid="sov-vorschau">
      <input type="hidden" name="token" value={token} /><input type="hidden" name="bestaetigt" value="1" /><input type="hidden" name="datei" value={r.datei} />
      <h3>Was soll dein Coach sehen?</h3>
      <label className="choice small"><input type="checkbox" name="allgemein" value="1" defaultChecked /><span><strong>Wie es dir insgesamt geht</strong><br />{r.stand.belastung !== null ? "Belastung " + r.stand.belastung + " von 10" : "Ohne Angabe"}</span></label>
      {AREAS.filter(a => r.stand!.bereiche[a.key]).map(a => (
        <label key={a.key} className="choice small" data-testid={"sov-wahl-" + a.key}><input type="checkbox" name="bereich" value={a.key} defaultChecked /><span><strong>{a.label}</strong><SovBereichInhalt b={r.stand!.bereiche[a.key]!} /></span></label>
      ))}
      <p className="muted">Mehr als hier steht, wird nicht gespeichert. Du kannst jeden Bereich später wieder abschalten.</p>
      <button type="submit" disabled={laeuft} style={{ minHeight: 44 }}>Übernehmen und Auswahl teilen</button>
    </form>
  );
  return (
    <form action={los} className="stack" data-testid="sov-hochladen">
      <input type="hidden" name="token" value={token} />
      {r?.fertig && <p className="pill" role="status" data-testid="sov-fertig">Übernommen.</p>}
      <label>{ersetzt ? "Neueren Stand aus SOV laden" : "Datei SOV-Einstieg.json"}<input type="file" name="datei" accept=".json,application/json" required onChange={e => { const f = e.currentTarget.form; if (f && e.currentTarget.files?.length) { const d = new FormData(f); startTransition(() => los(d)); } }} /></label>
      {laeuft && <p className="muted" role="status">Datei wird gelesen</p>}
      {r?.fehler && <p className="warn" role="alert" data-testid="sov-fehler">{r.fehler}</p>}
    </form>
  );
}
