import Link from "next/link";

export default function CoachLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <nav className="top coach-top" aria-label="Coach">
        <span className="brand">Arcava Studio</span>
        <Link href="/coach">Klienten</Link>
        <Link href="/coach/programs">Journeys</Link>
        <Link href="/coach/material">Material</Link>
        <Link href="/coach/akut">Akut-Protokolle</Link>
        <Link href="/coach/profil">Mein Profil</Link>
      </nav>
      <main className="shell">{children}</main>
    </>
  );
}
