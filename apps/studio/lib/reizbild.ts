// Was die Einträge zu Reizen zeigen (Doc 105 Abschnitt 7). Klient und Coach rechnen mit derselben Funktion, der Coach nur mit Freigegebenem.
// Ein Muster gilt ab drei Fällen und nennt immer die Anzahl. Kein Vergleich mit anderen, keine Punktzahl.
import { alternativen, type Betreuung } from "./alternativen.ts";
import { plusTage, tagVon, wocheVon, type Zeit } from "./rhythmus.ts";
import { BEDUERFNISSE, bedName, geholfen, grenzeVon, TROTZDEM, type Beduerfnis, type Grenze, type Reiz, type ReizProtokoll } from "./reize.ts";

export const MUSTER_AB = 3, FLUSS_AB = 20, WOCHEN = 4, TOP = 5;
export const TAGESZEITEN = [{ v: "morgens", l: "Morgens", von: 4, bis: 11 }, { v: "tagsueber", l: "Tagsüber", von: 11, bis: 17 }, { v: "abends", l: "Abends", von: 17, bis: 22 }, { v: "nachts", l: "Nachts", von: 22, bis: 28 }] as const;
export type Tageszeit = (typeof TAGESZEITEN)[number]["v"];
export const WOCHENTAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] as const;
const stunde = (am: string, zone: string) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" }).format(new Date(am)));
export const tageszeit = (am: string, zone: string): Tageszeit => { const h = stunde(am, zone); return TAGESZEITEN.find(t => (h >= t.von && h < t.bis) || h + 24 < t.bis)!.v; };
export const wochentag = (am: string, zone: string) => (new Date(tagVon(am, zone) + "T00:00:00Z").getUTCDay() + 6) % 7;

/** Die letzten vier Wochen mit der laufenden, ohne Gedankengänge. */
export function zeitraum(reize: Reiz[], zeit: Zeit, wochen = WOCHEN): Reiz[] {
  const ab = plusTage(wocheVon(tagVon(zeit.jetzt, zeit.zone))[0], -7 * (wochen - 1));
  return reize.filter(r => r.art === "reiz" && r.beduerfnis && tagVon(r.am, zeit.zone) >= ab);
}
export const handlung = (r: Reiz) => (r.gewaehlt && r.gewaehlt !== TROTZDEM ? r.angebote.find(a => a.id === r.gewaehlt)?.titel : r.name) || "Nicht genannt";
export type Filter = { bed?: string; wann?: string; was?: string };
export const passt = (r: Reiz, f: Filter, zone: string) => (!f.bed || r.beduerfnis === f.bed) && (!f.wann || wochentag(r.am, zone) + "-" + tageszeit(r.am, zone) === f.wann) && (!f.was || handlung(r) === f.was || r.name === f.was || r.angebote.some(a => a.titel === f.was));

const ERGEBNIS = [{ v: "ja", l: "Hat geholfen" }, { v: "teils", l: "Teils" }, { v: "nein", l: "Hat nicht geholfen" }, { v: "offen", l: "Nicht bewertet" }] as const;
export type Ergebnis = (typeof ERGEBNIS)[number]["v"];
export const ERGEBNISSE = ERGEBNIS;
export const ergebnis = (r: Reiz): Ergebnis => r.erfuellt ?? "offen";
const zaehle = <T,>(l: T[], k: (x: T) => string) => { const m = new Map<string, number>(); for (const x of l) m.set(k(x), (m.get(k(x)) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "de")); };
const ohneErfolg = (l: Reiz[]) => ({ n: l.filter(r => r.erfuellt).length, lueck: l.filter(r => r.erfuellt === "nein" || r.erfuellt === "teils").length, nein: l.filter(r => r.erfuellt === "nein").length });

export type Balken = { bed: Beduerfnis; l: string; n: number; je: Record<Ergebnis, number> };
export type Auswertung = {
  n: number; satz: string;
  /** Was wird gesucht? */ balken: Balken[]; fluss: { von: [string, string, number][]; nach: [string, Ergebnis, number][] } | null;
  /** Wann? */ waerme: number[][]; wann: string;
  /** Wird es besser? */ wochen: { montag: string; n: number; lueck: number }[]; verlauf: string;
  /** Was hilft? */ ausloeser: { name: string; n: number }[]; alternativen: { titel: string; gezeigt: number; angenommen: number; abgelehnt: number; geholfen: number; bewertet: number }[]; hilft: string;
};

export function auswerten(alle: Reiz[], zeit: Zeit, filter: Filter = {}): Auswertung {
  const { zone } = zeit, l = zeitraum(alle, zeit), n = l.length, tz = (r: Reiz) => tageszeit(r.am, zone), lab = (v: Tageszeit) => TAGESZEITEN.find(t => t.v === v)!.l;
  const beds = zaehle(l, r => r.beduerfnis!) as [Beduerfnis, number][];
  const balken = beds.map(([bed, m]): Balken => ({ bed, l: bedName(bed), n: m, je: Object.fromEntries(ERGEBNIS.map(e => [e.v, l.filter(r => r.beduerfnis === bed && ergebnis(r) === e.v).length])) as Record<Ergebnis, number> }));

  const gross = zaehle(l, handlung).slice(0, TOP).map(x => x[0]), h = (r: Reiz) => (gross.includes(handlung(r)) ? handlung(r) : "Übriges");
  const oben = beds.slice(0, TOP).map(x => x[0]), b = (r: Reiz) => (oben.includes(r.beduerfnis!) ? bedName(r.beduerfnis!) : "Übriges ");
  const paare = (k: (r: Reiz) => string) => zaehle(l, k).map(([x, m]) => [...x.split("\u0000"), m]);
  const fluss = n < FLUSS_AB ? null : { von: paare(r => b(r) + "\u0000" + h(r)) as [string, string, number][], nach: paare(r => h(r) + "\u0000" + ergebnis(r)) as [string, Ergebnis, number][] };

  const inKarte = l.filter(r => !filter.bed || r.beduerfnis === filter.bed);
  const waerme = TAGESZEITEN.map(t => WOCHENTAGE.map((_, i) => inKarte.filter(r => tz(r) === t.v && wochentag(r.am, zone) === i).length));
  const [zeitTop] = zaehle(inKarte, tz) as [Tageszeit, number][];
  const wann = zeitTop && zeitTop[1] >= MUSTER_AB ? lab(zeitTop[0]) + " am häufigsten, " + zeitTop[1] + " von " + inKarte.length + " Einträgen." : "Noch kein Muster. Es gilt ab " + MUSTER_AB + " Einträgen zur gleichen Tageszeit.";

  const start = wocheVon(tagVon(zeit.jetzt, zone))[0];
  const wochen = Array.from({ length: WOCHEN }, (_, i) => plusTage(start, -7 * (WOCHEN - 1 - i))).map(montag => { const w = ohneErfolg(l.filter(r => wocheVon(tagVon(r.am, zone))[0] === montag)); return { montag, n: w.n, lueck: w.lueck }; });
  const genug = wochen.filter(w => w.n >= MUSTER_AB), e = genug[0], z = genug.at(-1);
  const anteil = (w: { n: number; lueck: number }) => w.lueck / w.n, text = (w: { n: number; lueck: number }) => w.lueck + " von " + w.n;
  const verlauf = genug.length < 2 || !e || !z ? "Noch nicht zu sagen. Es braucht zwei Wochen mit mindestens " + MUSTER_AB + " bewerteten Einträgen."
    : (Math.abs(anteil(e) - anteil(z)) < 0.1 ? "Kaum verändert" : anteil(z) < anteil(e) ? "Es wird besser" : "Es fehlt öfter") + ". Das Gesuchte blieb zuerst bei " + text(e) + " ganz oder teils aus, zuletzt bei " + text(z) + ".";

  const titel = [...new Set(l.flatMap(r => r.angebote.map(a => a.titel)))];
  const alt = titel.map(t => { const g = l.filter(r => r.angebote.some(a => a.titel === t)), an = g.filter(r => r.gewaehlt !== TROTZDEM && handlung(r) === t && r.gewaehlt), ab = g.filter(r => r.gewaehlt && !an.includes(r));
    return { titel: t, gezeigt: g.length, angenommen: an.length, abgelehnt: ab.length, geholfen: an.filter(r => r.erfuellt === "ja").length, bewertet: an.filter(r => r.erfuellt).length }; }).sort((x, y) => y.geholfen - x.geholfen || y.angenommen - x.angenommen || y.gezeigt - x.gezeigt).slice(0, TOP);
  const gut = alt.find(x => x.geholfen >= MUSTER_AB);
  const hilft = gut ? "„" + gut.titel + "“ hat in " + gut.geholfen + " von " + gut.bewertet + " Fällen geholfen." : "Noch keine Alternative hat mindestens " + MUSTER_AB + "-mal geholfen.";

  return { n, satz: satz(l, tz, lab), balken, fluss, waerme, wann, wochen, verlauf, ausloeser: zaehle(l.filter(r => r.name), r => r.name).slice(0, TOP).map(([name, m]) => ({ name, n: m })), alternativen: alt, hilft };
}

/** „Abends wird meist Ausruhen gesucht, in 7 von 10 Fällen hat es nicht geholfen.“ */
function satz(l: Reiz[], tz: (r: Reiz) => Tageszeit, lab: (v: Tageszeit) => string): string {
  if (l.length < MUSTER_AB) return l.length ? "Noch zu wenig für ein Muster: " + l.length + (l.length === 1 ? " Eintrag" : " Einträge") + " in vier Wochen." : "In den letzten vier Wochen gibt es keine Einträge.";
  const ende = (x: Reiz[]) => { const o = ohneErfolg(x); return o.n < MUSTER_AB ? "." : ", in " + o.nein + " von " + o.n + " Fällen hat es nicht geholfen."; };
  const [paar] = zaehle(l, r => tz(r) + ":" + r.beduerfnis), [t, b] = paar[0].split(":") as [Tageszeit, Beduerfnis], dann = l.filter(r => tz(r) === t);
  if (paar[1] >= MUSTER_AB && paar[1] * 2 > dann.length) return lab(t) + " wird meist " + bedName(b) + " gesucht" + ende(dann.filter(r => r.beduerfnis === b));
  const [oben] = zaehle(l, r => r.beduerfnis!);
  return oben[1] >= MUSTER_AB ? "Am häufigsten wird " + bedName(oben[0] as Beduerfnis) + " gesucht, " + oben[1] + " von " + l.length + "-mal" + ende(l.filter(r => r.beduerfnis === oben[0])) : "Noch kein Muster. Die " + l.length + " Einträge verteilen sich.";
}

export type Entscheidung = { id: string; client_id: string; auf: string; titel: string; entscheidung: "uebernommen" | "gemerkt" | "verworfen"; am: string; /** Aus der Stufenlogik. Davon kommt höchstens einer je Woche. */ stufe: boolean };
export type Betreuungsvorschlag = { auf: string; titel: string; muster: string; betreuung: Betreuung | null; ausserhalb: boolean; gemerkt: boolean; stufe: boolean };
export type Abgabe = { muster: string; text: string; grenze: Grenze | null };
export type Betreuungshilfe = { vorschlaege: Betreuungsvorschlag[]; abgeben: Abgabe[]; luecken: { bed: Beduerfnis; n: number }[] };

/** Höchstens drei Vorschläge für den Coach, jeder mit dem Muster, auf das er sich stützt. Der Klient sieht davon nichts. */
export function betreuungFuer(alle: Reiz[], zeit: Zeit, x: { protokolle: ReizProtokoll[]; gesperrt: string[]; imAngebot: (id: string) => boolean; imPlan: string[]; entschieden: Entscheidung[]; stufe: { auf: string; titel: string; grund: string } | null }): Betreuungshilfe {
  const l = zeitraum(alle, zeit), frei = l.filter(r => grenzeVon(r) !== "sucht"), stand = new Map(x.entschieden.map(e => [e.auf, e.entscheidung]));
  const abgeben: Abgabe[] = [];
  for (const g of ["sucht", "rauchen"] as const) { const m = l.filter(r => grenzeVon(r) === g); if (m.length) abgeben.push({ grenze: g, muster: [...new Set(m.map(r => r.name))].filter(Boolean).slice(0, 3).join(", ") + ", " + m.length + (m.length === 1 ? " Eintrag" : " Einträge"),
    text: g === "sucht" ? "Hier gibt es keinen Inhalt. Sprich es an und gib an eine ärztliche Praxis oder eine Suchtberatung ab. Rate nicht zum plötzlichen Aufhören, das kann gefährlich sein." : "Ein Programm zum Aufhören gibt es hier nicht. Verweise auf die Beratung zum Rauchstopp." }); }
  const schub = BEDUERFNISSE.map(b => ({ b: b.v, ...ohneErfolg(frei.filter(r => r.beduerfnis === b.v)) })).filter(m => m.lueck >= MUSTER_AB).sort((p, q) => q.lueck - p.lueck);
  const reihen = schub.map(m => {
    const muster = bedName(m.b) + " gesucht, in " + m.lueck + " von " + m.n + " Fällen ganz oder teils ausgeblieben", energien = frei.filter(r => r.beduerfnis === m.b && r.energie).map(r => r.energie!).sort((p, q) => p - q);
    const zu = x.protokolle.filter(p => p.heilkunde_bezug && p.status === "geprueft" && p.einsatz?.beduerfnis.includes(m.b));
    if (zu.length) abgeben.push({ grenze: null, muster, text: zu.find(p => p.einsatz?.betreuung?.abgeben)?.einsatz!.betreuung!.abgeben ?? "Das berührt die Heilkunde. Gib an eine ärztliche oder therapeutische Praxis ab." });
    const weg = [...x.gesperrt, ...x.imPlan, ...x.entschieden.filter(e => e.entscheidung !== "gemerkt").map(e => e.auf.replace("protokoll:", ""))];
    return alternativen(x.protokolle, { beduerfnis: m.b, energie: energien[Math.floor((energien.length - 1) / 2)] ?? null, minuten: null, gesperrt: weg, geholfen: geholfen(frei) })
      .map((id): Betreuungsvorschlag => { const p = x.protokolle.find(q => q.id === id)!; return { auf: "protokoll:" + id, titel: p.titel, muster, betreuung: p.einsatz?.betreuung ?? null, ausserhalb: !x.imAngebot(id), gemerkt: stand.get("protokoll:" + id) === "gemerkt", stufe: false }; });
  });
  // Reihum, damit ein häufiges Bedürfnis nicht alle drei Plätze nimmt. Ein Platz gehört dem nächsten Schritt aus der Stufenlogik.
  const s = x.stufe, woche = plusTage(tagVon(zeit.jetzt, zeit.zone), -7), darf = s && stand.get(s.auf) !== "verworfen" && stand.get(s.auf) !== "uebernommen" && !x.entschieden.some(e => e.stufe && e.auf !== s.auf && tagVon(e.am, zeit.zone) > woche);
  const aus: Betreuungsvorschlag[] = [];
  for (let i = 0; i < 3; i++) for (const r of reihen) if (r[i] && aus.length < 3 && !aus.some(a => a.auf === r[i].auf)) aus.push(r[i]);
  if (s && darf && !aus.some(a => a.auf === s.auf)) aus.splice(2, aus.length, { auf: s.auf, titel: s.titel, muster: s.grund, betreuung: x.protokolle.find(p => "protokoll:" + p.id === s.auf)?.einsatz?.betreuung ?? null, ausserhalb: s.auf.startsWith("protokoll:") && !x.imAngebot(s.auf.slice(10)), gemerkt: stand.get(s.auf) === "gemerkt", stufe: true });
  const leer = zaehle(frei.filter(r => r.luecke), r => r.beduerfnis!) as [Beduerfnis, number][];
  return { vorschlaege: aus, abgeben, luecken: leer.map(([bed, n]) => ({ bed, n })) };
}
