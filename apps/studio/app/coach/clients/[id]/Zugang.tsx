import { LinkKnopf } from "@/app/LinkKnopf";
import { erstelleKlientLink, setzeVertretung } from "@/app/zugang-actions";
import { heute } from "@/lib/anfrage";
import type { Betreuung } from "@/lib/sicht";
import { coachNamen, coachNoetig } from "@/lib/zugriff";
import type { Client } from "@/lib/store";

const tag = (t: string) => t.split("-").reverse().join(".");

/** Anmeldelink für den Klienten, Haupt-Coach und Vertretung (ARC-C43, ARC-C56, ARC-NEU-15). */
export async function Zugang({ client, betreuung }: { client: Client; betreuung: Betreuung }) {
  const { konto } = await coachNoetig(), alle = await coachNamen(), name = (id: string) => alle.find(k => k.id === id)?.name ?? "gesperrtes Konto";
  const meins = betreuung.coach === konto.id, andere = alle.filter(k => k.id !== betreuung.coach);
  return (
    <div className="stack" style={{ display: "grid", gap: ".8rem" }}>
      <LinkKnopf tu={erstelleKlientLink} versteckt={{ client_id: client.id }} knopf="Anmeldelink erstellen" wofuer={"Schick diesen Link an " + client.name.split(" ")[0] + ", zum Beispiel per Nachricht. Öffne ihn nicht selbst."} />
      {(alle.length > 1 || betreuung.vertretung.length > 0) && <div data-testid="betreuung">
        <p style={{ margin: 0 }}><strong>Haupt-Coach:</strong> {name(betreuung.coach)}{meins && " (du)"}</p>
        {betreuung.vertretung.map(v => (
          <form key={v.coach} action={setzeVertretung} className="row" style={{ alignItems: "center" }}>
            <input type="hidden" name="client_id" value={client.id} /><input type="hidden" name="coach" value={v.coach} /><input type="hidden" name="weg" value="1" />
            <span>Vertretung: {name(v.coach)}{v.bis && (v.bis < heute() ? ", beendet am " : ", bis ") + tag(v.bis)}</span>
            {meins && <button type="submit" className="ghost" style={{ flex: "0 0 auto" }}>Beenden</button>}
          </form>
        ))}
        {meins && andere.length > 0 && <details><summary className="muted">Vertretung eintragen</summary>
          <form action={setzeVertretung} className="stack" style={{ marginTop: ".6rem" }}>
            <input type="hidden" name="client_id" value={client.id} />
            <label>Wer vertritt dich?<select name="coach">{andere.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label>
            <label>Letzter Tag<input type="date" name="bis" min={heute()} /></label>
            <p className="muted" style={{ margin: 0 }}>Die Vertretung sieht und bearbeitet alles, was du bei diesem Klienten siehst. Ohne Datum gilt sie, bis du sie beendest.</p>
            <button type="submit">Vertretung eintragen</button>
          </form></details>}
      </div>}
    </div>
  );
}
