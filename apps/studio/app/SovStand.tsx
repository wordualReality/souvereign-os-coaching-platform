import { THEMEN } from "@/lib/gegenanzeige";
import { bereichLeer, type SovBereich } from "@/lib/sovimport";

/** Zusammenfassung eines Lebensbereichs aus SOV. Klient und Coach sehen dieselbe Darstellung. */
export function SovBereichInhalt({ b }: { b: SovBereich }) {
  if (bereichLeer(b)) return <p className="muted" style={{ margin: 0 }}>{b.gesundheit ? "Gesundheitsfragen: nichts mit Ja beantwortet." : "Dazu steht in SOV noch nichts."}</p>;
  return (
    <ul style={{ margin: ".3rem 0", paddingLeft: "1.1rem" }}>
      {b.laeuft_gut && <li>Läuft gerade gut</li>}
      {b.probleme.map((p, i) => <li key={"p" + i}>Brennt: {p.titel}{p.schritt && ". Diese Woche: " + p.schritt}</li>)}
      {b.ziele.map((z, i) => <li key={"z" + i}>Ziel: {z.titel}{z.minuten > 0 && ", " + z.minuten + " Min pro Woche"}{z.entscheidung === "spaeter" && ", später"}{z.warum && ". Warum: " + z.warum}</li>)}
      {b.wege.map((w, i) => <li key={"w" + i}>Zielweg: {w.titel}, {w.wochen} Wochen, {w.erledigt} Einheiten gemacht{w.tests > 0 && ", " + w.tests + (w.tests === 1 ? " Test" : " Tests")}</li>)}
      {b.gesundheit && <li>Gesundheitsfragen mit Ja: {b.gesundheit.map(k => THEMEN.find(t => t.key === k)?.label).filter(Boolean).join(", ") || "keine"}</li>}
    </ul>
  );
}
