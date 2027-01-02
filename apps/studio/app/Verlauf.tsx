import { zeitFuer, type Program, type Store } from "@/lib/store";
import { verlaufJeBereich } from "@/lib/verlauf";

const kurz = (tag: string) => tag.slice(8) + "." + tag.slice(5, 7) + ".";

/** Acht Wochen als Zahlen je Bereich. Beim Coach zählen nur geteilte Schritte, das steckt schon in s und programme. */
export function VerlaufJeBereich({ s, clientId, programme }: { s: Store; clientId: string; programme: Program[] }) {
  const zeilen = verlaufJeBereich(programme, s.journey_versions, s.step_completions, clientId, zeitFuer(s, clientId));
  if (!zeilen.length) return null;
  return (
    <section className="card" data-testid="verlauf" style={{ marginBottom: "1.25rem" }}>
      <h2>Verlauf je Bereich</h2>
      <p className="muted">An wie vielen Tagen der Woche etwas gemacht wurde, die letzten acht Wochen.</p>
      {zeilen.map(z => (
        <div key={z.area || "ohne"} data-testid={"verlauf-" + (z.area || "ohne")} style={{ marginTop: "1rem" }}>
          <strong>{z.label}</strong>
          <ol style={{ display: "grid", gridTemplateColumns: "repeat(8, 1fr)", gap: "4px", listStyle: "none", padding: 0, margin: ".4rem 0" }}>
            {z.wochen.map(w => (
              <li key={w.montag} aria-label={"Woche ab " + kurz(w.montag) + ": " + w.tage + (w.tage === 1 ? " Tag" : " Tage")} style={{ textAlign: "center", borderRadius: 8, padding: ".35rem 0", border: "1px solid var(--line)", background: w.tage >= 5 ? "var(--soft)" : w.tage ? "var(--mint)" : "#fff", color: w.tage >= 5 ? "var(--mint)" : "var(--ink)" }}>
                <strong style={{ display: "block" }}>{w.tage}</strong><span style={{ fontSize: ".68rem" }}>{kurz(w.montag)}</span>
              </li>
            ))}
          </ol>
          {z.leicht + z.passend + z.zu_viel > 0 && <p className="muted" style={{ margin: 0 }}>Bewertet: {[z.leicht && z.leicht + "-mal leicht", z.passend && z.passend + "-mal passend", z.zu_viel && z.zu_viel + "-mal zu viel"].filter(Boolean).join(", ")}</p>}
        </div>
      ))}
    </section>
  );
}
