// Eine Auskunft für alle Apps: ein Satz hinein, höchstens drei Vorschläge heraus (P33, Doc 110 Abschnitt 7). Reine Funktionen: kein Netz, kein Speicher.
// Original in coaching-platform, kdb/leser. Dieselben Regeln stehen in kdb/katalog/auskunft.py, beide laufen gegen auskunft-faelle.json.
// Die KDB sagt, was zusammenpasst. Den Kalender, laufende Ziele und das Einfügen in eine Journey rechnet die App.
import { normal, suche, type AnliegenDatei } from './anliegen.ts';
import { alternativen, type Beduerfnis, type Kandidat, type Lage as AlternativenLage } from './alternativen.ts';
import type { ArtikelDatei } from './artikel.ts';
import type { ProgrammDatei } from './programme.ts';
import type { SkillDatei } from './skills.ts';
import type { Eintrag, Stufe } from './stufen.ts';

export type Protokoll = Kandidat & { titel: string; area: string; gegenanzeige: string | null; hinweis: string | null };
// anliegen.json, skills.json, die Liste protokolle aus protokolle.v1_1.json, die Liste eintraege aus stufen.json. programme.json und artikel.json sind freiwillig, Apps ohne sie lassen sie weg.
export type Daten = { anliegen: AnliegenDatei; skills: SkillDatei; protokolle: Protokoll[]; stufen: Eintrag[]; programme?: ProgrammDatei; artikel?: ArtikelDatei };
export type Lage = {
  // Pflicht: je Protokoll der Grund, aus dem die App es für diesen Menschen sperrt (Gegenanzeigen, nicht geprüft). Die Auskunft prüft Gegenanzeigen nicht selbst.
  gesperrt: Record<string, string>;
  beduerfnis?: Beduerfnis | null; // Angetippt. Ohne Angabe zählt nur, was der Satz klar nennt.
  energie?: number | null; minuten?: number | null; im_weg?: string[]; geholfen?: Record<string, number>; sicher?: string[]; // Wie bei alternativen().
};
export type Vorschlag = {
  art: 'weg' | 'skill' | 'alternative' | 'ablauf' | 'protokoll' | 'programm';
  auf: string; // weg:<Weg>, methode:<Skill>/<Methode>, protokoll:<id> wie in stufen.json, dazu ablauf:<id> und programm:<id>.
  titel: string; area: string; grund: string; stufe: Stufe | null;
  zeit: { minuten: number; je: 'woche' | 'mal' };
  protokolle: { id: string; titel: string; dauer_min: number; pro_woche: number | null; gegenanzeige: string | null }[]; // Bei einem Programm alle, pro_woche nur für die erste Etappe.
  querbezuege: { id: string; art: 'muss' | 'hilft' | 'stoert' | 'braucht'; area: string; titel: string }[];
  baut_auf: { auf: string; art: 'muss' | 'hilft'; titel: string }[];
  methoden: string[]; // Nur bei Skills: alle Methoden, mit denen man anfangen kann. auf ist ein Startvorschlag, keine beste Methode.
  skills: string[]; // Nur bei Abläufen: passende Skills.
  hinweis: string | null;
};
export type Auskunft = {
  stand: 'notfall' | 'treffer' | 'gesperrt' | 'nicht_freigegeben' | 'unbekannt';
  notfall: string[]; vorsicht: string | null; vorschlaege: Vorschlag[]; weitere: number;
  gesperrt: { auf: string; titel: string; grund: string }[]; offen: string[]; zur_wahl: string[]; text: string | null;
  lesen: { auf: string; titel: string; area: string; minuten: number }[]; // Wissensartikel, auf ist artikel:<id>. Kommt nur etwas zum Lesen, ist stand 'treffer' und vorschlaege leer.
};

const HOECHSTENS = 3, LESEN = 2, KURZ = 5;
const STUFEN: Stufe[] = ['einstieg', 'mittel', 'fortgeschritten'];
const HEILKUNDE = 'Heilkunde, bis zur Rechtsprüfung gesperrt', FEHLT = 'Ein Protokoll fehlt oder ist zurückgezogen';
const ZUR_WAHL = ['gestalten', 'bauen'];
// Nur Worte, die ein Bedürfnis klar nennen. Bei allem anderen fragt die App oder der Mensch tippt es an.
const BEDUERFNIS_WORTE: Record<string, string[]> = {
  anregung: ['langweilig', 'langeweile'], ausruhen: ['muede', 'erschoepft', 'ausruhen'], naehrung: ['hungrig', 'durstig', 'hunger', 'durst'],
  beruhigung: ['gestresst', 'unruhig', 'angespannt', 'nervoes'], verbindung: ['einsam'], belohnung: ['belohnen', 'belohnung'],
};
const BEDUERFNIS_NAME: Record<Beduerfnis, string> = { anregung: 'Anregung', ablenkung: 'Ablenkung', beruhigung: 'Beruhigung', belohnung: 'eine Belohnung', verbindung: 'Verbindung', ausruhen: 'Ausruhen', naehrung: 'Essen oder Trinken' };
// Diese Worte stehen in Titeln, sagen aber nichts über das Thema.
const FUELLWORTE = ['abend', 'abends', 'danach', 'direkt', 'einen', 'einer', 'etwas', 'heute', 'immer', 'jemandem', 'lassen', 'machen', 'minuten', 'morgen', 'sagen', 'woche', 'wochen'];
const TEXT: Record<string, string> = {
  gesperrt: 'Dazu gibt es etwas, es ist für dich gerade gesperrt.',
  nicht_freigegeben: 'Dazu gibt es etwas, es ist aber noch nicht freigegeben.',
  unbekannt: 'Dazu kenne ich nichts.',
  nur_lesen: 'Dazu gibt es etwas zum Lesen.',
};

type Treffer<T> = { rang: [number, number]; wort: string; e: T };
const passt = (text: string, stichwort: string) => { const w = normal(stichwort); return !!w && ` ${text} `.includes(` ${w}${w.length < KURZ ? ' ' : ''}`); };
const vor = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
// Mehr Stichworte zuerst, dann das längste, dann die Kennung. Dazu das Wort, das gepasst hat.
function rang<T extends { id: string; stichworte: string[] }>(text: string, liste: T[]): Treffer<T>[] {
  return liste.flatMap((e) => {
    const worte = e.stichworte.filter((s) => passt(text, s));
    const lang = Math.max(0, ...worte.map((s) => normal(s).length));
    return worte.length ? [{ rang: [-worte.length, -lang] as [number, number], wort: worte.find((s) => normal(s).length === lang)!, e }] : [];
  }).sort((a, b) => a.rang[0] - b.rang[0] || a.rang[1] - b.rang[1] || vor(a.e.id, b.e.id));
}
// Das Stichwort so, wie der Mensch es gesagt hat: „jonglieren“ statt „jonglier“.
function ausDemSatz(satz: string, stichwort: string): string {
  const worte = satz.split(/\s+/).filter(Boolean), gesucht = normal(stichwort), n = gesucht.split(' ').length;
  const fund = worte.map((_, i) => worte.slice(i, i + n).join(' ')).find((x) => normal(x).startsWith(gesucht));
  return fund?.replace(/^[^\p{L}\p{N}_]+|[^\p{L}\p{N}_]+$/gu, '') ?? stichwort;
}
type Quelle = { rang: [number, number]; liste: Vorschlag[] };

export function auskunft(daten: Daten, satz: string, lage: Lage): Auskunft {
  const text = normal(satz), { anliegen, skills } = daten;
  const r: Auskunft = { stand: 'unbekannt', notfall: [], vorsicht: null, vorschlaege: [], weitere: 0, gesperrt: [], offen: [], zur_wahl: [], lesen: [], text: null };
  // Den Notfall erkennt nur suche() in anliegen.ts, damit es dafür genau eine Regel gibt.
  const notfall = suche(anliegen, satz).notfall;
  r.notfall = anliegen.notfall.filter((n) => notfall.includes(n.id)).map((n) => n.text);
  if (r.notfall.length) return { ...r, stand: 'notfall' };
  if (anliegen.vorsicht.stichworte.some((s) => passt(text, s))) r.vorsicht = anliegen.vorsicht.text;

  const protokoll = new Map(daten.protokolle.map((p) => [p.id, p])), stufe = new Map(daten.stufen.map((e) => [e.auf, e]));
  const sperrgrund = (ids: string[], heilkunde = false): string | null => {
    if (heilkunde || ids.some((i) => protokoll.get(i)?.heilkunde_bezug)) return HEILKUNDE;
    for (const i of ids) {
      const p = protokoll.get(i);
      if (!p || p.status === 'zurueckgezogen') return FEHLT;
      if (i in lage.gesperrt) return lage.gesperrt[i];
    }
    return null;
  };
  const sperre = (auf: string, titel: string, grund: string) => { if (!r.gesperrt.some((g) => g.auf === auf)) r.gesperrt.push({ auf, titel, grund }); };
  const vorschlag = (v: Pick<Vorschlag, 'art' | 'auf' | 'titel' | 'area' | 'grund' | 'zeit'> & Partial<Vorschlag>, ids: string[], proWoche: Record<string, number> = {}): Vorschlag => ({
    stufe: stufe.get(v.auf)?.stufe ?? null, querbezuege: [], baut_auf: (stufe.get(v.auf)?.baut_auf ?? []).map(({ auf, art, titel }) => ({ auf, art, titel })), methoden: [], skills: [], hinweis: null, ...v,
    protokolle: ids.map((id) => { const p = protokoll.get(id)!; return { id, titel: p.titel, dauer_min: p.dauer_min, pro_woche: proWoche[id] ?? null, gegenanzeige: p.gegenanzeige }; }),
  });
  const kurz = (c: { id: string; art: string; area: string; titel: string }) => ({ id: c.id, art: c.art as Vorschlag['querbezuege'][number]['art'], area: c.area, titel: c.titel });
  const grundZu = (wort: string) => `Passt zu „${ausDemSatz(satz, wort)}“.`;
  const einzeln = (art: Vorschlag['art'], id: string, grund: string) => {
    const p = protokoll.get(id)!;
    return vorschlag({ art, auf: `protokoll:${id}`, titel: p.titel, area: p.area, grund, zeit: { minuten: p.dauer_min, je: 'mal' }, hinweis: p.hinweis }, [id]);
  };
  const quellen: Quelle[] = [];
  const dazu = (erster: [number, number] | undefined, liste: Vorschlag[]) => { if (erster && liste.length) quellen.push({ rang: erster, liste }); };

  const gefundeneAnliegen = rang(text, anliegen.anliegen.filter((a) => a.status !== 'zurueckgezogen'));
  dazu(gefundeneAnliegen[0]?.rang, gefundeneAnliegen.flatMap(({ wort, e: a }) => a.wege.flatMap((w) => {
    const auf = `weg:${w.id}`, ids = w.protokolle.map((p) => p.protokoll), grund = sperrgrund(ids, a.heilkunde_bezug);
    if (grund) { sperre(auf, w.titel, grund); return []; }
    const minuten = w.protokolle.reduce((s, p) => s + p.tage_pro_woche * protokoll.get(p.protokoll)!.dauer_min, 0);
    return [vorschlag({ art: 'weg', auf, titel: w.titel, area: a.area, grund: grundZu(wort), zeit: { minuten, je: 'woche' }, querbezuege: w.auswirkungen.map(kurz), hinweis: a.hinweis },
      ids, Object.fromEntries(w.protokolle.map((p) => [p.protokoll, p.tage_pro_woche])))];
  })));

  // Je Skill ein Vorschlag mit einer Methode für den Start: niedrigste Stufe, dann wenigste Zeit. Die anderen stehen in methoden zur Wahl.
  const gefundeneSkills = rang(text, skills.skills.filter((s) => s.status !== 'zurueckgezogen'));
  dazu(gefundeneSkills[0]?.rang, gefundeneSkills.flatMap(({ wort, e: s }) => {
    let grund: string | null = null;
    const start = s.stufen[0].id;
    const starts = s.methoden.flatMap((m) => {
      const auf = `methode:${s.id}/${m.id}`;
      const wege = skills.wege.filter((w) => w.skill === s.id && w.methode === m.id && w.stufe === start).sort((a, b) => a.minuten_pro_woche - b.minuten_pro_woche);
      if (!wege.length) return [];
      const ids = [...new Set(m.techniken.filter((t) => t.stufen.includes(start)).map((t) => t.protokoll))], g = sperrgrund(ids, s.heilkunde_bezug);
      if (g) { grund ??= g; return []; }
      const e = stufe.get(auf);
      return [{ rang: e ? STUFEN.indexOf(e.stufe) : STUFEN.length, auf, m, w: wege[0], ids }];
    });
    if (!starts.length) { sperre(`skill:${s.id}`, s.titel, grund ?? 'Noch kein Weg vorhanden'); return []; }
    const { auf, m, w, ids } = [...starts].sort((a, b) => a.rang - b.rang || a.w.minuten_pro_woche - b.w.minuten_pro_woche)[0];
    const aenderungen = (w.weg as { aenderungen: { id: string; art: string; area: string; titel: string }[] }).aenderungen;
    return [vorschlag({ art: 'skill', auf, titel: `${s.titel}: ${m.titel}`, area: s.area, grund: grundZu(wort), zeit: { minuten: w.minuten_pro_woche, je: 'woche' },
      querbezuege: aenderungen.filter((c) => !c.id.startsWith('protokoll:')).map(kurz), hinweis: s.hinweis, methoden: starts.map((x) => x.auf) }, ids)];
  }));

  const ablaeufe = (skills.ablaeufe ?? []).filter((a) => a.status !== 'zurueckgezogen'), gefundeneAblaeufe = rang(text, ablaeufe);
  dazu(gefundeneAblaeufe[0]?.rang, gefundeneAblaeufe.map(({ wort, e: a }) => vorschlag({ art: 'ablauf', auf: `ablauf:${a.id}`, titel: `${a.titel}: ${a.versuch.titel}`, area: a.area,
    grund: grundZu(wort), zeit: { minuten: a.versuch.minuten, je: 'mal' }, hinweis: a.vorsicht, skills: a.passende_skills }, [])));

  const genannt = rang(text, Object.entries(BEDUERFNIS_WORTE).map(([id, stichworte]) => ({ id, stichworte })));
  const beduerfnis = lage.beduerfnis ?? (genannt[0]?.e.id as Beduerfnis | undefined);
  if (beduerfnis) {
    const frage: AlternativenLage = { beduerfnis, energie: lage.energie ?? null, minuten: lage.minuten ?? null, gesperrt: Object.keys(lage.gesperrt), im_weg: lage.im_weg, geholfen: lage.geholfen, sicher: lage.sicher };
    const ids = alternativen(daten.protokolle, frage);
    if (!ids.length) for (const i of alternativen(daten.protokolle, { ...frage, gesperrt: [] })) sperre(`protokoll:${i}`, protokoll.get(i)!.titel, lage.gesperrt[i]);
    dazu(genannt.find((g) => g.e.id === beduerfnis)?.rang ?? [-1, 0], ids.map((i) => einzeln('alternative', i, `Passt, wenn du ${BEDUERFNIS_NAME[beduerfnis]} suchst.`)));
  }

  // Gezeigt wird die erste Etappe. Gesperrt ist ein Programm, sobald eines seiner Protokolle gesperrt ist.
  const gefundeneProgramme = rang(text, (daten.programme?.programme ?? []).filter((p) => p.status !== 'zurueckgezogen'));
  dazu(gefundeneProgramme[0]?.rang, gefundeneProgramme.flatMap(({ wort, e: p }) => {
    const auf = `programm:${p.id}`, start = p.etappen[0], ids = [...new Set(p.etappen.flatMap((e) => e.protokolle.map((x) => x.protokoll)))];
    const grund = sperrgrund([...ids, p.an_schweren_tagen.protokoll], p.heilkunde_bezug);
    if (grund) { sperre(auf, p.titel, grund); return []; }
    const querbezuege = ids.map((i) => protokoll.get(i)!).filter((x) => x.area !== p.area).map((x) => ({ id: `protokoll:${x.id}`, art: 'hilft' as const, area: x.area, titel: x.titel }));
    return [vorschlag({ art: 'programm', auf, titel: p.titel, area: p.area, grund: grundZu(wort), zeit: { minuten: start.minuten_pro_woche, je: 'woche' }, querbezuege, hinweis: p.hinweis },
      ids, Object.fromEntries(start.protokolle.map((x) => [x.protokoll, x.mal_pro_woche])))];
  }));

  // Aus jeder Suche zuerst das Beste, dann das Zweitbeste. So verdrängt ein Anliegen mit drei Wegen nicht den passenden Skill.
  quellen.sort((a, b) => a.rang[0] - b.rang[0] || a.rang[1] - b.rang[1]);
  const alle: Vorschlag[] = [];
  for (let i = 0; quellen.some((q) => i < q.liste.length); i++) for (const q of quellen) if (i < q.liste.length) alle.push(q.liste[i]);
  if (!alle.length) { // Erst wenn sonst nichts passt. Ein ganzes Wort aus dem Titel muss im Satz stehen.
    const worte = text.split(' ').filter((w) => w.length >= KURZ && !FUELLWORTE.includes(w));
    for (const p of [...daten.protokolle].sort((a, b) => vor(a.id, b.id))) {
      const wort = normal(p.titel).split(' ').find((w) => worte.includes(w));
      if (!wort || p.status === 'zurueckgezogen') continue;
      const grund = sperrgrund([p.id]);
      if (grund) sperre(`protokoll:${p.id}`, p.titel, grund);
      else alle.push(einzeln('protokoll', p.id, `Im Titel steht „${wort}“.`));
    }
  }
  // Eine Alternative, die schon in einem Weg, Skill oder Programm steckt, kommt nicht noch einmal allein.
  const enthalten = new Set(alle.filter((v) => ['weg', 'skill', 'programm'].includes(v.art)).flatMap((v) => v.protokolle.map((p) => p.id)));
  const vorschlaege = alle.filter((v) => v.art !== 'alternative' || !enthalten.has(v.protokolle[0].id));
  r.offen = [...new Set(rang(text, [...(anliegen.ungeprueft ?? []), ...skills.ungeprueft, ...(skills.ablaeufe_ungeprueft ?? []), ...(daten.programme?.ungeprueft ?? []), ...(daten.artikel?.ungeprueft ?? [])]).map((x) => x.e.titel))];
  r.vorschlaege = vorschlaege.slice(0, HOECHSTENS);
  r.weitere = Math.max(0, vorschlaege.length - HOECHSTENS);
  // Heilkunde bleibt auch beim Lesen zu. Ein Artikel verdrängt nie einen Vorschlag.
  r.lesen = rang(text, (daten.artikel?.artikel ?? []).filter((a) => a.status !== 'zurueckgezogen' && !a.heilkunde_bezug)).slice(0, LESEN)
    .map(({ e: a }) => ({ auf: `artikel:${a.id}`, titel: a.titel, area: a.area, minuten: a.lesedauer_min }));
  r.stand = vorschlaege.length ? 'treffer' : r.gesperrt.length ? 'gesperrt' : r.offen.length ? 'nicht_freigegeben' : r.lesen.length ? 'treffer' : 'unbekannt';
  r.text = r.stand === 'treffer' && !vorschlaege.length ? TEXT.nur_lesen : TEXT[r.stand] ?? null;
  if (r.stand === 'unbekannt') r.zur_wahl = ZUR_WAHL.filter((i) => ablaeufe.some((a) => a.id === i));
  return r;
}
