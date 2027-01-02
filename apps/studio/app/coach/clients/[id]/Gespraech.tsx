import { NACH_FELDER, NICHT_SPRECHEN, PROGRAMM_GEFUEHL, VOR_FELDER } from "@/lib/gespraech";
import type { SessionPrep } from "@/lib/store";

const datum = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { dateStyle: "medium", timeZone: "Europe/Berlin" });

export function Seite({ p }: { p: SessionPrep }) {
  const zeilen = [
    ...VOR_FELDER.map(f => [f.l, p[f.k]] as const),
    ["So geht es mit dem Programm", PROGRAMM_GEFUEHL.find(g => g.v === p.programm)?.l ?? ""] as const,
    [NICHT_SPRECHEN.l, p.nicht_sprechen] as const,
    ...NACH_FELDER.map(f => [f.l, p[f.k]] as const),
    ["Nächstes Gespräch am", p.naechstes_am ? datum(p.naechstes_am) : ""] as const,
  ].filter(([, v]) => v);
  return zeilen.length === 0 ? <p className="muted">Ohne Einträge übergeben.</p>
    : <dl>{zeilen.map(([l, v]) => <div key={l} className="qa"><dt>{l}</dt><dd style={{ overflowWrap: "anywhere" }}>{v}</dd></div>)}</dl>;
}

/** Übergebene Seiten „Zum Mitbringen“ im Überblick. Entwürfe des Klienten kommen hier nicht an. */
export function Gespraech({ seiten, vorname }: { seiten: SessionPrep[]; vorname: string }) {
  const [neueste, ...aeltere] = seiten;
  if (!neueste) return null;
  return (
    <div style={{ margin: "1rem 0" }} data-testid="gespraech-coach">
      <h2>Zum Gespräch mitgebracht</h2>
      <p className="muted">{vorname}, übergeben am {datum(neueste.shared_at!)}{neueste.status === "abgeschlossen" ? ", Gespräch abgeschlossen" : ""}</p>
      <Seite p={neueste} />
      {aeltere.length > 0 && <details><summary>Frühere Gespräche ({aeltere.length})</summary>{aeltere.map(p => <div key={p.id}><h3 style={{ marginTop: "1rem" }}>{datum(p.shared_at!)}</h3><Seite p={p} /></div>)}</details>}
    </div>
  );
}
