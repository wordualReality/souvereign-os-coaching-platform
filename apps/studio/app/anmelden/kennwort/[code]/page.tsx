import { findeLink, liesZugang } from "@/lib/zugang";
import { legeKennwortFest } from "../../../zugang-actions";
import { ZugangFormular } from "../../Formular";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kennwort festlegen", referrer: "no-referrer" };

export default async function Kennwort({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params, z = await liesZugang(), link = findeLink(z, "kennwort", code, new Date());
  const konto = link && z.konten.find(k => k.id === link.id && k.aktiv);
  if (!konto) return <><h1>Dieser Link gilt nicht mehr</h1><p>Lass dir von der Verwaltung deiner Praxis einen neuen geben.</p><p><a href="/anmelden">Zur Anmeldung</a></p></>;
  return (
    <>
      <h1>Hallo {konto.name.split(" ")[0]}</h1>
      <p className="muted">Leg dein Kennwort fest. Danach meldest du dich mit {konto.email} an.</p>
      <ZugangFormular tu={legeKennwortFest} felder={["neu"]} knopf="Kennwort speichern" versteckt={{ code }} />
    </>
  );
}
