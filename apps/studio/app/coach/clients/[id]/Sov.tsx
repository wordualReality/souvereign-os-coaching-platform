import { SovBereichInhalt } from "@/app/SovStand";
import { AREAS } from "@/lib/katalog";
import { absichtText, type SovImport } from "@/lib/sovimport";

/** Coach-Sicht auf den Stand aus SOV. Nicht geteilte Bereiche kommen hier nicht an (lib/zugriff.ts). */
export function Sov({ sov, vorname }: { sov: SovImport; vorname: string }) {
  return (
    <section className="card" data-testid="sov-stand" style={{ marginBottom: "1.25rem" }}>
      <h2>Aus SOV</h2>
      <p className="muted">Von {vorname} freigegeben{sov.exportiert_am && ", Stand vom " + new Date(sov.exportiert_am).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })}. Eigene Angaben, nicht geprüft.</p>
      {sov.allgemein && <p>{[absichtText(sov.absicht), sov.belastung !== null ? "Belastung " + sov.belastung + " von 10" : ""].filter(Boolean).join(". ") || "Ohne Angabe zum Gesamtstand"}</p>}
      {AREAS.filter(a => sov.bereiche[a.key]).map(a => <div key={a.key} data-testid={"sov-" + a.key}><h3>{a.icon} {a.label}</h3><SovBereichInhalt b={sov.bereiche[a.key]!} /></div>)}
    </section>
  );
}
