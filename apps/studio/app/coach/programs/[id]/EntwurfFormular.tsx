"use client";

import { startTransition, useCallback, useEffect, useRef, useState } from "react";
import { beobachte, eigeneAenderungen, erledige, fuehreZusammen, gleich, liesAlte, merke, merkeAlte, uebernimm, vergiss, vergissAlle,
  type SpeicherErgebnis, type Werte, type Zettel } from "@/lib/merkzettel";
import styles from "../journey.module.css";

type Aktion = (f: FormData) => Promise<void>;
/** „fehlt“ heißt: Der Server hat die Stelle nicht gefunden, etwa weil der Entwurf woanders veröffentlicht wurde. */
type SpeicherAktion = (f: FormData) => Promise<SpeicherErgebnis>;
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

const felder = (form: HTMLFormElement) =>
  [...form.elements].filter((e): e is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement =>
    (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement || e instanceof HTMLSelectElement) && e.name !== "" && e.type !== "hidden");
const liesWerte = (form: HTMLFormElement): Werte => Object.fromEntries(felder(form).map(e => [e.name, e.value]));
/** Setzt nur, was sich ändert, damit der Cursor im getippten Feld bleibt. */
const setzeWerte = (form: HTMLFormElement, w: Werte) => { for (const e of felder(form)) if (w[e.name] !== undefined && e.value !== w[e.name]) e.value = w[e.name]; };
/** Eine Phase, die ein anderes Fenster gerade angelegt hat, fehlt hier in der Auswahl, bis die Seite neu gezeichnet ist. */
const kannZeigen = (form: HTMLFormElement, w: Werte) =>
  felder(form).every(e => !(e instanceof HTMLSelectElement) || w[e.name] === undefined || [...e.options].some(o => o.value === w[e.name]));
const dazu = (liste: Werte[], w: Werte) => [...liste.filter(x => !gleich(x, w)), w];

/** Beschriftet die Felder einer älteren Eingabe so wie im Formular. */
const zeilen = (form: HTMLFormElement, w: Werte) => felder(form).filter(e => w[e.name] !== undefined).map(e => ({
  name: e.labels?.[0]?.firstChild?.textContent ?? e.name,
  wert: (e instanceof HTMLSelectElement ? [...e.options].find(o => o.value === w[e.name])?.text : w[e.name]) || "(leer)",
}));
type Alte = { werte: Werte; zeilen: { name: string; wert: string }[] };

const kennung = () => [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join("");

/**
 * Formular im Journey-Entwurf, das nichts verliert.
 * „speichern“: speichert von selbst nach einer kurzen Pause. „hinzufuegen“: merkt sich die Eingabe, bis der Coach hinzufügt.
 */
export function EntwurfFormular({ action, journeyId, name, art, testId, children }: {
  action: SpeicherAktion; journeyId: string; name: string; art: "speichern" | "hinzufuegen"; testId: string; children: React.ReactNode;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [stand, setStand] = useState<Stand>("ruhig");
  const [alte, setAlte] = useState<Alte[]>([]);
  /** Mögliche Stände auf dem Server, der wahrscheinlichste zuletzt. */
  const basis = useRef<Werte[]>([]);
  /** Etwas ist unterwegs oder die Antwort ging verloren. Dann ist offen, was auf dem Server steht, und es wird immer gesendet. */
  const unsicher = useRef(false);
  /** Der Entwurf wurde verworfen, dieses Formular speichert und merkt nichts mehr. */
  const beendet = useRef(false);
  const neu = useRef<{ id: string; werte: Werte } | null>(null);
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lauf = useRef<Promise<boolean> | null>(null);
  const aktion = useRef(action);
  useEffect(() => { aktion.current = action; }, [action]);

  const istOffen = useCallback((form: HTMLFormElement) => unsicher.current || !gleich(liesWerte(form), basis.current.at(-1) ?? {}), []);
  const istBeendet = useCallback(() => beendet.current || verworfen.has(journeyId), [journeyId]);
  const notiere = useCallback((form: HTMLFormElement) => {
    if (!istBeendet()) merke(journeyId, name, { werte: liesWerte(form), basis: basis.current });
  }, [istBeendet, journeyId, name]);
  const zeigeAlte = useCallback((form: HTMLFormElement) => {
    const liste = liesAlte(journeyId, name).map(werte => ({ werte, zeilen: zeilen(form, werte) }));
    setAlte(liste);
    if (liste.length) zeige(form);
  }, [journeyId, name]);

  /** Der Server hat einen anderen Stand als erwartet. Verschiedene Felder fügen sich zusammen, sonst entscheidet der Coach. */
  const gleicheAb = useCallback((form: HTMLFormElement, z: Zettel, server: Werte) => {
    const ziel = fuehreZusammen(z, server);
    if (!kannZeigen(form, ziel ?? server)) throw new Error("Auswahl noch nicht aktuell");
    if (!ziel) {
      const meine = eigeneAenderungen(z, server);
      const liste = liesAlte(journeyId, name);
      if (Object.keys(meine).length && !liste.some(x => gleich(x, meine))) merkeAlte(journeyId, name, [...liste, meine]);
    }
    setzeWerte(form, ziel ?? server);
    basis.current = [server];
    unsicher.current = false;
    zeigeAlte(form);
  }, [journeyId, name, zeigeAlte]);

  /** Schickt den aktuellen Stand und wiederholt das, solange während des Speicherns weitergetippt wurde. */
  const sende = useCallback((form: HTMLFormElement): Promise<boolean> => {
    clearTimeout(pause.current);
    lauf.current ??= (async () => {
      // Erst nach der Zuweisung loslaufen. Endet die Funktion ohne Warten, käme das null aus finally vor der Zuweisung,
      // und das fertige Promise bliebe für immer stehen.
      await null;
      try {
        for (;;) {
          if (istBeendet()) { vergiss(journeyId, name); return true; }
          if (!istOffen(form)) { vergiss(journeyId, name); setStand("gespeichert"); return true; }
          if (!form.checkValidity()) { notiere(form); setStand("unvollstaendig"); return false; }
          setStand("speichert");
          const werte = liesWerte(form);
          const davor = { basis: basis.current, unsicher: unsicher.current };
          const daten = new FormData(form);
          daten.set("basis", JSON.stringify(davor.basis));
          basis.current = dazu(davor.basis, werte);
          unsicher.current = true;
          notiere(form);
          const { status, server = werte } = await aktion.current(daten);
          if (status === "ok") {
            basis.current = gleich(server, werte) ? [werte] : [server, werte];
            unsicher.current = false;
          } else {
            // Sicher nicht gespeichert, also gilt wieder, was vorher bekannt war.
            basis.current = davor.basis;
            unsicher.current = davor.unsicher;
            if (status === "fehlt") { notiere(form); setStand("fehlt"); return false; }
            gleicheAb(form, { werte: liesWerte(form), basis: davor.basis }, server);
          }
          if (istOffen(form)) notiere(form);
        }
      } catch {
        if (istBeendet()) { vergiss(journeyId, name); return true; }
        setStand("fehler");
        pause.current = setTimeout(() => { if (form.isConnected) void sende(form); }, NEUER_VERSUCH_MS);
        return false;
      } finally {
        lauf.current = null;
      }
    })();
    return lauf.current;
  }, [gleicheAb, istBeendet, istOffen, journeyId, name, notiere]);

  useEffect(() => {
    verworfen.delete(journeyId);
    beendet.current = false;
    const form = ref.current!;
    const server = liesWerte(form);
    basis.current = [server];
    unsicher.current = false;
    const z = uebernimm(journeyId, name);
    if (z && (!gleich(z.werte, server) || z.basis.length > 1)) {
      if (z.basis.some(b => gleich(b, server))) {
        setzeWerte(form, z.werte);
        // Ein Speichern von vor dem Neuladen kann noch unterwegs sein. Seine Stände bleiben deshalb gültig.
        basis.current = z.basis;
        unsicher.current = art === "speichern" && z.basis.length > 1;
      } else {
        try { gleicheAb(form, z, server); } catch { setzeWerte(form, z.werte); basis.current = z.basis; unsicher.current = true; }
      }
      if (istOffen(form)) {
        notiere(form);
        zeige(form);
        if (art === "speichern") void sende(form); else setStand("gemerkt");
      }
    }
    zeigeAlte(form);

    const unbeobachtet = beobachte(journeyId, name, {
      genommen: () => { if (istOffen(form)) notiere(form); },
      erledigt: () => { if (!lauf.current) form.reset(); vergiss(journeyId, name); setStand("ruhig"); },
    });
    offene.set(name, { art, element: () => ref.current, sichern: async () => {
      const ok = !istOffen(form) || await sende(form);
      return ok && liesAlte(journeyId, name).length === 0;
    } });
    return () => {
      offene.delete(name);
      unbeobachtet();
      clearTimeout(pause.current);
      if (verworfen.has(journeyId)) beendet.current = true;
      // Verschwindet das Formular mitten im Tippen, etwa beim Seitenwechsel, geht der letzte Stand noch raus.
      else if (art === "speichern" && istOffen(form)) void sende(form);
    };
  }, [art, gleicheAb, istOffen, journeyId, name, notiere, sende, zeigeAlte]);

  const getippt = () => {
    const form = ref.current!;
    clearTimeout(pause.current);
    if (!istOffen(form)) { vergiss(journeyId, name); setStand("ruhig"); return; }
    notiere(form);
    if (art === "hinzufuegen") { setStand("gemerkt"); return; }
    setStand("offen");
    pause.current = setTimeout(() => void sende(form), PAUSE_MS);
  };

  const altWeg = (werte: Werte) => {
    merkeAlte(journeyId, name, liesAlte(journeyId, name).filter(x => !gleich(x, werte)));
    zeigeAlte(ref.current!);
  };

  const abschicken = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (art === "speichern") { void sende(form); return; }
    if (lauf.current) return;
    const werte = liesWerte(form);
    const daten = new FormData(form);
    // Dieselbe Kennung für dieselbe Eingabe: Ging nur die Antwort verloren, legt der zweite Versuch nichts doppelt an.
    // Steht inzwischen etwas anderes im Formular, ist es ein neuer Eintrag.
    if (!neu.current || !gleich(neu.current.werte, werte)) neu.current = { id: kennung(), werte };
    daten.set("neu_id", neu.current.id);
    setStand("speichert");
    lauf.current = (async () => {
      try {
        if ((await aktion.current(daten)).status !== "ok") { setStand("fehlt"); return false; }
        neu.current = null;
        // Nur leeren, was wirklich hinzugefügt wurde.
        if (gleich(liesWerte(form), werte)) { form.reset(); erledige(journeyId, name, werte); setStand("ruhig"); } else setStand("gemerkt");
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
      {alte.map((alt, i) => (
        <div key={i} className={styles.konflikt} role="alert" data-testid="konflikt">
          <p>Hier liegt noch eine ungespeicherte Eingabe aus diesem Browser. Inzwischen wurde diese Stelle geändert.</p>
          <dl>{alt.zeilen.map(z => <div key={z.name}><dt>{z.name}</dt><dd>{z.wert}</dd></div>)}</dl>
          <button type="button" onClick={() => { setzeWerte(ref.current!, alt.werte); altWeg(alt.werte); getippt(); }}>Meine Eingabe übernehmen</button>{" "}
          <button type="button" className="ghost" onClick={() => altWeg(alt.werte)}>Eingabe löschen</button>
        </div>
      ))}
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
      {hinweis === "speichern" && <p className={styles.fehler} role="alert" data-testid="hinweis-speichern">Noch nicht veröffentlicht. Eine Eingabe ist noch nicht gespeichert oder wartet auf deine Entscheidung. Die Stelle ist jetzt aufgeklappt.</p>}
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
