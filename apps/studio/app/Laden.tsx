"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/** Zeigt „Lädt“, wenn ein Seitenwechsel länger als eine halbe Sekunde dauert (ARC-C44). Schnelle Wechsel flackern nicht. */
export function Laden() {
  const ort = usePathname() + "?" + useSearchParams(), [an, setAn] = useState("");
  useEffect(() => {
    let uhr: ReturnType<typeof setTimeout> | undefined, ende: ReturnType<typeof setTimeout> | undefined;
    const aus = () => { clearTimeout(uhr); clearTimeout(ende); setAn(""); };
    const klick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || e.defaultPrevented && !a.href || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.target || a.hasAttribute("download") || a.origin !== location.origin) return;
      if (a.pathname === location.pathname && a.search === location.search) return;
      aus();
      uhr = setTimeout(() => setAn(ort), 500);
      ende = setTimeout(aus, 15_000);
    };
    document.addEventListener("click", klick);
    addEventListener("pageshow", aus);
    return () => { aus(); document.removeEventListener("click", klick); removeEventListener("pageshow", aus); };
  }, [ort]);
  return an === ort ? <div className="laedt" role="status" data-testid="laedt">Lädt</div> : null;
}
