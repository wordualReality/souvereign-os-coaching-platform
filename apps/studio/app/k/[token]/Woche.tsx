import type { Rhythmus } from "@/lib/rhythmus";
import type { Kadenz } from "@/lib/store";
import styles from "./klient.module.css";

const TAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

/** Diese Woche auf einen Blick. Bewusst ohne Serie und ohne Rot für ausgelassene Tage. */
export function Woche({ cadence, r }: { cadence: Kadenz; r: Rhythmus }) {
  const n = r.woche.filter(t => t.gemacht).length;
  const satz = cadence === "woechentlich"
    ? (n ? "Diese Woche gemacht" : "Diese Woche noch offen")
    : n ? "Diese Woche an " + n + (n === 1 ? " Tag" : " Tagen") : "Diese Woche noch kein Tag";
  return (
    <div className={styles.woche} data-testid="woche">
      {cadence !== "woechentlich" && (
        <span className={styles.tage} aria-hidden="true">
          {r.woche.map((t, i) => <span key={t.tag} className={(t.gemacht ? styles.gemacht + " " : "") + (t.heute ? styles.heute : "")}>{TAGE[i]}</span>)}
        </span>
      )}
      <span className="muted">{satz}</span>
    </div>
  );
}
