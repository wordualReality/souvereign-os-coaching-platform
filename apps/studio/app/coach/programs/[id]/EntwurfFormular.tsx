"use client";

import { startTransition, useCallback, useEffect, useRef, useState } from "react";
import { gleich, lies, merke, vergiss, vergissAlle, type Werte } from "@/lib/merkzettel";
import styles from "../journey.module.css";

type Aktion = (f: FormData) => Promise<void>;
/** false heißt: Der Server hat die Stelle nicht gefunden, etwa weil der Entwurf woanders veröffentlicht wurde. */
type SpeicherAktion = (f: FormData) => Promise<boolean>;
type Stand = "ruhig" | "fehlt" | "offen" | "speichert" | "gespeichert" | "unvollstaendig" | "fehler" | "gemerkt";

const PAUSE_MS = 800;
const NEUER_VERSUCH_MS = 5000;

const TEXT: Record<Stand, string> = {
  ruhig: "",
  offen: "Wird gleich gespeichert",
  speichert: "Speichert",
  gespeichert: "Gespeichert",
  unvollstaendig: "Noch nicht gespeichert, ein Pflichtfeld fehlt. Deine Eingabe bleibt in diesem Browser.",
  fehler: "Speichern klappt gerade nicht. Deine Eingabe bleibt in diesem Browser, der nächste Versuch kommt von selbst.",
  gemerkt: "Noch nicht hinzugefügt. Deine Eingabe bleibt in diesem Browser.",
  fehlt: "Diese Stelle gibt es im Entwurf nicht mehr. Deine Eingabe bleibt in diesem Browser.",
};

/** Offene Formulare dieser Seite. Vor dem Veröffentlichen wird alles gespeichert, was noch wartet. */
const offene = new Map<string, { art: "speichern" | "hinzufuegen"; sichern: () => Promise<boolean>; element: () => HTMLFormElement | null }>();

/** Journeys, deren Entwurf gerade verworfen wird. Dort geht beim Schließen der Formulare nichts mehr raus. */
const verworfen = new Set<string>();
/** Ältere Eingabe, die nicht mehr zum Stand auf dem Server passt. Sie bleibt liegen, bis der Coach entscheidet. */
const ALT = ":alt";

const felder = (form: HTMLFormElement) =>
  [...form.elements].filter((e): e is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement =>
    (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement || e instanceof HTMLSelectElement) && e.name !== "" && e.type !== "hidden");
const liesWerte = (form: HTMLFormElement): Werte => Object.fromEntries(felder(form).map(e => [e.name, e.value]));
const setzeWerte = (form: HTMLFormElement, w: Werte) => { for (const e of felder(form)) if (w[e.name] !== undefined) e.value = w[e.name]; };

/**
 * Formular im Journey-Entwurf, das nichts verliert.
 * „speichern“: speichert von selbst nach einer kurzen Pause. „hinzufuegen“: merkt sich die Eingabe, bis der Coach hinzufügt.
 */
export function EntwurfFormular({ action, journeyId, name, art, testId, children }: {
  action: SpeicherAktion; journeyId: string; name: string; art: "speichern" | "hinzufuegen"; testId: string; children: React.ReactNode;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [stand, setStand] = useState<Stand>("ruhig");
  const [alt, setAlt] = useState<Werte | null>(null);
  const basis = useRef<Werte[]>([]);
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lauf = useRef<Promise<boolean> | null>(null);
  const aktion = useRef(action);
  useEffect(() => { aktion.current = action; }, [action]);

  /** Schickt den aktuellen Stand und wiederholt das, solange während des Speicherns weitergetippt wurde. */
  const sende = useCallback((form: HTMLFormElement): Promise<boolean> => {
    clearTimeout(pause.current);
    lauf.current ??= (async () => {
      try {
        for (;;) {
          const werte = liesWerte(form);
          if (gleich(werte, basis.current.at(-1) ?? {})) { vergiss(journeyId, name); setStand("gespeichert"); return true; }
          if (!form.checkValidity()) { setStand("unvollstaendig"); return false; }
          setStand("speichert");
          merke(journeyId, name, { werte, basis: [...basis.current, werte] });
          if (!await aktion.current(new FormData(form))) { merke(journeyId, name, { werte: liesWerte(form), basis: basis.current }); setStand("fehlt"); return false; }
          basis.current = [werte];
          const danach = liesWerte(form);
          if (!gleich(danach, werte)) merke(journeyId, name, { werte: danach, basis: basis.current });
        }
      } catch {
        setStand("fehler");
        pause.current = setTimeout(() => { if (form.isConnected) void sende(form); }, NEUER_VERSUCH_MS);
        return false;
      } finally {
        lauf.current = null;
      }
    })();
    return lauf.current;
  }, [journeyId, name]);

  useEffect(() => {
    verworfen.delete(journeyId);
    const form = ref.current!;
    const server = liesWerte(form);
    basis.current = [server];
    const z = lies(journeyId, name);
    if (z && gleich(z.werte, server)) vergiss(journeyId, name);
    else if (z && z.basis.some(b => gleich(b, server))) {
      setzeWerte(form, z.werte);
      zeige(form);
      if (art === "speichern") void sende(form); else setStand("gemerkt");
    } else if (z) { merke(journeyId, name + ALT, z); vergiss(journeyId, name); }
    const frueher = lies(journeyId, name + ALT);
    if (frueher) { setAlt(frueher.werte); zeige(form); }

    offene.set(name, { art, element: () => ref.current,
      sichern: async () => !lies(journeyId, name + ALT) && gleich(liesWerte(form), basis.current.at(-1) ?? {}) || sende(form) });
    return () => {
      offene.delete(name);
      clearTimeout(pause.current);
      // Verschwindet das Formular mitten im Tippen, etwa beim Seitenwechsel, geht der letzte Stand noch raus.
      if (art === "speichern" && !verworfen.has(journeyId) && !gleich(liesWerte(form), basis.current.at(-1) ?? {})) void sende(form);
    };
  }, [art, journeyId, name, sende]);

  const getippt = () => {
    const form = ref.current!;
    const werte = liesWerte(form);
    clearTimeout(pause.current);
    if (gleich(werte, basis.current.at(-1) ?? {}) && !lauf.current) { vergiss(journeyId, name); setStand("ruhig"); return; }
    merke(journeyId, name, { werte, basis: lauf.current ? lies(journeyId, name)?.basis ?? basis.current : basis.current });
    if (art === "hinzufuegen") { setStand("gemerkt"); return; }
    setStand("offen");
    pause.current = setTimeout(() => void sende(form), PAUSE_MS);
  };

  const altWeg = () => { vergiss(journeyId, name + ALT); setAlt(null); };

  const abschicken = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (art === "speichern") { void sende(form); return; }
    if (lauf.current) return;
    const werte = liesWerte(form);
    setStand("speichert");
    lauf.current = (async () => {
      try {
        if (!await aktion.current(new FormData(form))) { setStand("fehlt"); return false; }
        // Nur leeren, was wirklich hinzugefügt wurde.
        if (gleich(liesWerte(form), werte)) { form.reset(); vergiss(journeyId, name); setStand("ruhig"); } else setStand("gemerkt");
        return true;
      } catch {
        setStand("fehler");
        return false;
      } finally {
        lauf.current = null;
      }
    })();
  };

  return (
    <form ref={ref} action={action as unknown as Aktion} onSubmit={abschicken} onInput={getippt} className="stack" data-testid={testId}>
      <input type="hidden" name="program_id" value={journeyId} />
      {alt && (
        <div className={styles.konflikt} role="alert" data-testid="konflikt">
          <p>Hier liegt noch eine ungespeicherte Eingabe aus diesem Browser. Inzwischen wurde diese Stelle geändert.</p>
          <dl>{Object.entries(alt).filter(([n, w]) => w && w !== basis.current.at(-1)?.[n]).map(([n, w]) => <dd key={n}>{w}</dd>)}</dl>
          <button type="button" onClick={() => { setzeWerte(ref.current!, alt); altWeg(); getippt(); }}>Meine Eingabe übernehmen</button>{" "}
          <button type="button" className="ghost" onClick={altWeg}>Eingabe löschen</button>
        </div>
      )}
      {children}
      <p className={stand === "fehler" || stand === "fehlt" || stand === "unvollstaendig" ? styles.fehler : "muted " + styles.speicherstand} role="status" data-testid="speicherstand" data-stand={stand}>
        {stand === "fehler" && art === "hinzufuegen" ? "Hinzufügen klappt gerade nicht. Deine Eingabe bleibt in diesem Browser, versuch es gleich noch einmal." : TEXT[stand]}
      </p>
    </form>
  );
}

/** Klappt den Bereich auf, in dem eine wiederhergestellte Eingabe steht. */
function zeige(form: HTMLFormElement | null) {
  for (let d = form?.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
}

export function VeroeffentlichenFormular({ action, journeyId }: { action: Aktion; journeyId: string }) {
  const [hinweis, setHinweis] = useState<"" | "speichern" | "hinzufuegen">("");
  const [laeuft, setLaeuft] = useState(false);

  const los = async (form: HTMLFormElement, trotzdem: boolean) => {
    setLaeuft(true);
    try {
      const eintraege = [...offene.values()];
      const gesichert = await Promise.all(eintraege.filter(o => o.art === "speichern").map(async o => ({ o, ok: await o.sichern() })));
      const haengt = gesichert.find(x => !x.ok)?.o;
      const rest = haengt ?? (trotzdem ? undefined : eintraege.find(o => o.art === "hinzufuegen" && o.element()?.querySelector("[data-stand=gemerkt], [data-stand=fehler], [data-stand=fehlt], [data-testid=konflikt]")));
      if (rest) {
        zeige(rest.element());
        rest.element()?.scrollIntoView({ block: "center" });
        setHinweis(rest.art);
        return;
      }
      setHinweis("");
      startTransition(() => action(new FormData(form)));
    } finally {
      setLaeuft(false);
    }
  };

  return (
    <form action={action} onSubmit={e => { e.preventDefault(); if (!laeuft) void los(e.currentTarget, false); }}>
      <input type="hidden" name="program_id" value={journeyId} />
      <button type="submit" data-testid="veroeffentlichen" aria-busy={laeuft}>Prüfen und veröffentlichen</button>
      {hinweis === "speichern" && <p className={styles.fehler} role="alert" data-testid="hinweis-speichern">Noch nicht veröffentlicht. Eine Eingabe ist noch nicht gespeichert. Die Stelle ist jetzt aufgeklappt.</p>}
      {hinweis === "hinzufuegen" && (
        <div className={styles.fehler} role="alert" data-testid="hinweis-hinzufuegen">
          <p>Noch nicht veröffentlicht. In einem Formular steht etwas, das noch nicht hinzugefügt ist.</p>
          <button type="button" className="ghost" onClick={e => void los(e.currentTarget.form!, true)}>Ohne diese Eingabe veröffentlichen</button>
        </div>
      )}
    </form>
  );
}

/** Wer den Entwurf verwirft, verwirft auch die gemerkten Eingaben dazu. */
export function VerwerfenFormular({ action, journeyId }: { action: Aktion; journeyId: string }) {
  return (
    <form action={action} onSubmit={() => { verworfen.add(journeyId); vergissAlle(journeyId); }}>
      <input type="hidden" name="program_id" value={journeyId} />
      <button type="submit" className="ghost">Entwurf endgültig verwerfen</button>
    </form>
  );
}
