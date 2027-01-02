"use client";

import { useState } from "react";
import { assignProgram } from "../../../actions";
import { NAMEN, STUFEN, type Stufe } from "@/lib/stufen";

type Zeile = { id: string; title: string; stufe: Stufe | null; hinweis: string | null };

/** Zuweisen mit Hinweis statt Sperre (P26 Punkt 3): Der Knopf bleibt derselbe, es gibt keinen zweiten Schritt. */
export function Zuweisen({ clientId, journeys }: { clientId: string; journeys: Zeile[] }) {
  const [id, setId] = useState("");
  const hinweis = journeys.find(j => j.id === id)?.hinweis;
  const gruppen = [...STUFEN.map(x => ({ name: NAMEN[x], zeilen: journeys.filter(j => j.stufe === x) })), { name: "Noch nicht eingeordnet", zeilen: journeys.filter(j => !j.stufe) }].filter(g => g.zeilen.length);
  return (
    <form action={assignProgram} className="row">
      <input type="hidden" name="client_id" value={clientId} />
      <label>Weiteres Programm zuweisen
        <select name="program_id" required value={id} onChange={e => setId(e.target.value)}>
          <option value="" disabled>Programm wählen</option>
          {gruppen.map(g => <optgroup key={g.name} label={g.name}>{g.zeilen.map(j => <option key={j.id} value={j.id}>{j.title}</option>)}</optgroup>)}
        </select>
      </label>
      <button type="submit" style={{ flex: "0 0 auto" }}>{hinweis ? "Trotzdem zuweisen" : "Zuweisen"}</button>
      {hinweis && <p className="warn" role="status" data-testid="stufen-hinweis" style={{ flex: "1 1 100%", margin: 0 }}>{hinweis}</p>}
    </form>
  );
}
