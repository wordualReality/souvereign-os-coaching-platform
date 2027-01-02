import { redirect } from "next/navigation";
import { findeLink, liesZugang } from "@/lib/zugang";
import { klientMeldetAn } from "../../../zugang-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Arcava", referrer: "no-referrer" };

/** Einmaliger Anmeldelink. Die Seite nennt keinen Namen, falls der Link in falsche Hände gerät. */
export default async function KlientLink({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!findeLink(await liesZugang(), "klient", code, new Date())) redirect("/anmelden/klient?alt=1");
  return (
    <>
      <h1>Willkommen bei Arcava</h1>
      <p>Mit einem Tipp bist du auf diesem Gerät angemeldet. Ein Kennwort brauchst du nicht.</p>
      <form action={klientMeldetAn}><input type="hidden" name="code" value={code} /><button type="submit" style={{ width: "100%", minHeight: 48 }}>Anmelden</button></form>
      <p className="muted" style={{ marginTop: "1rem" }}>Mach das nur auf deinem eigenen Gerät. Der Link funktioniert danach nicht noch einmal.</p>
    </>
  );
}
