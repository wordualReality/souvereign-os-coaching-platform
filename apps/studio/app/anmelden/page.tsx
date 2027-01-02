import { redirect } from "next/navigation";
import { liesZugang } from "@/lib/zugang";
import { werIstDa } from "@/lib/zugriff";
import { anmelden, richteEin } from "../zugang-actions";
import { ZugangFormular } from "./Formular";

export const dynamic = "force-dynamic";

/** Anmeldung für Coach und Verwaltung. Beim allerersten Start legt man hier das erste Konto an (ARC-C43). */
export default async function Anmelden() {
  if (await werIstDa()) redirect("/coach");
  if ((await liesZugang()).konten.length) return (
    <>
      <h1>Anmelden</h1>
      <ZugangFormular tu={anmelden} felder={["email", "kennwort"]} knopf="Anmelden" />
      <p className="muted" style={{ marginTop: "1rem" }}>Kennwort vergessen? Die Verwaltung deiner Praxis erstellt dir im Reiter Team einen neuen Link. Bist du Klient, nutze den Anmeldelink von deinem Coach.</p>
    </>
  );
  if (process.env.ARCAVA_NETZ === "1") return <><h1>Noch nicht eingerichtet</h1><p data-testid="nur-am-rechner">Leg das erste Konto am Rechner an: Starte das Studio dort einmal mit npm start. Danach geht die Anmeldung auch im WLAN.</p></>;
  return (
    <>
      <h1>Studio einrichten</h1>
      <p className="muted">Mit diesem Konto meldest du dich künftig an. Vorhandene Klienten und Journeys gehören danach dazu.</p>
      <ZugangFormular tu={richteEin} felder={["name", "email", "neu"]} knopf="Konto anlegen" />
    </>
  );
}
