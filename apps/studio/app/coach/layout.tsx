import Link from "next/link";
import { werIstDa } from "@/lib/zugriff";
import { abmelden } from "../zugang-actions";

/** Das Menü zeigt nur, was das Konto darf. Geprüft wird auf jeder Seite selbst. */
export default async function CoachLayout({ children }: { children: React.ReactNode }) {
  const rollen = (await werIstDa())?.konto.rollen ?? [];
  return (
    <>
      <nav className="top coach-top" aria-label="Coach">
        <span className="brand">Arcava Studio</span>
        {rollen.includes("coach") && <><Link href="/coach">Klienten</Link>
        <Link href="/coach/programs">Journeys</Link>
        <Link href="/coach/lernen">Methoden</Link>
        <Link href="/coach/material">Material</Link>
        <Link href="/coach/akut">Akut-Protokolle</Link>
        <Link href="/coach/profil">Mein Profil</Link></>}
        {rollen.includes("admin") && <Link href="/coach/team">Team</Link>}
        {rollen.length > 0 && <form action={abmelden}><button type="submit" className="leise">Abmelden</button></form>}
      </nav>
      <main className="shell">{children}</main>
    </>
  );
}
