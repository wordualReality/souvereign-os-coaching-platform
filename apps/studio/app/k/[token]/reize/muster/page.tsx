import { notFound } from "next/navigation";
import { filterAus, Reizbild } from "@/app/Reizbild";
import { zeitFuer } from "@/lib/store";
import { klientLies } from "@/lib/zugriff";
import styles from "../../klient.module.css";

export const dynamic = "force-dynamic";

/** Dasselbe Bild wie beim Coach, hier aus allen eigenen Einträgen. */
export default async function Muster({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ bed?: string; wann?: string; was?: string }> }) {
  const { token } = await params, s = await klientLies(token), c = s.clients[0], pfad = "/k/" + token + "/reize";
  if (!c) notFound();
  return (
    <>
      <nav className={"top " + styles.top}><span className="brand">Arcava</span><a className={styles.navLink} href={pfad}>Zurück</a><a className="btn akut" href={"/k/" + token + "/akut"}>Akut</a></nav>
      <main className="shell"><Reizbild reize={s.reize} zeit={zeitFuer(s, c.id)} filter={filterAus(await searchParams)} basis={pfad + "/muster"} ueberschrift="Dein Muster" hinweis={s.reize.every(r => r.geteilt) ? "Dein Coach sieht dasselbe Bild." : "Dein Coach sieht nur, was du teilst."} /></main>
    </>
  );
}
