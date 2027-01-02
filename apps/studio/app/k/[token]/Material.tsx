import { rueckzugFuer } from "@/lib/material";
import type { Store } from "@/lib/store";
import { Video } from "../../video";

/** Einziger Weg, auf dem der Klient Material sieht. Zurückgezogenes verlässt den Server nicht, auch nicht als Adresse. */
export function Material({ s, url, title }: { s: Store; url: string | null; title: string }) {
  const weg = rueckzugFuer(s.material_zurueckgezogen, url);
  if (!weg) return <Video url={url} title={title} />;
  return (
    <p className="muted" data-testid="material-zurueckgezogen">
      Dein Coach hat das Material zu diesem Schritt zurückgezogen.{weg.grund && " Grund: " + weg.grund}
    </p>
  );
}
