"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { tagVon } from "@/lib/rhythmus";

/** Am Handy bleibt die Seite oft über Nacht offen. Beginnt ein neuer Tag, holt sie den neuen Stand, damit tägliche Schritte wieder offen sind. */
export function NeuerTag({ tag, zone }: { tag: string; zone: string }) {
  const router = useRouter();
  useEffect(() => {
    const pruefe = () => { if (document.visibilityState === "visible" && tagVon(new Date(), zone) !== tag) router.refresh(); };
    document.addEventListener("visibilitychange", pruefe);
    window.addEventListener("pageshow", pruefe);
    const takt = setInterval(pruefe, 60_000);
    return () => { document.removeEventListener("visibilitychange", pruefe); window.removeEventListener("pageshow", pruefe); clearInterval(takt); };
  }, [router, tag, zone]);
  return null;
}
