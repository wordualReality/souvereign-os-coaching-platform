// Eine Auskunft für alle Apps: ein Satz hinein, höchstens drei Vorschläge heraus (P33, Doc 110 Abschnitt 7). Reine Funktionen: kein Netz, kein Speicher.
// Original in coaching-platform, kdb/leser. Dieselben Regeln stehen in kdb/katalog/auskunft.py, beide laufen gegen auskunft-faelle.json.
// Die KDB sagt, was zusammenpasst. Den Kalender, laufende Ziele und das Einfügen in eine Journey rechnet die App.
import { normal, suche, type Anliegen, type AnliegenDatei } from './anliegen.ts';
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
  protokolle: { id: string; titel: string; dauer_min: number; pro_woche: number | null; gegenanzeige: string | null; hinweis: string | null }[]; // Bei einem Programm alle, pro_woche nur für die erste Etappe.
  querbezuege: { id: string; art: 'muss' | 'hilft' | 'stoert' | 'braucht'; area: string; titel: string; gesperrt: string | null }[]; // gesperrt: Der Grund, wenn das Protokoll dahinter zu ist. Dann nicht anbieten.
  baut_auf: { auf: string; art: 'muss' | 'hilft'; titel: string }[];
  methoden: string[]; // Nur bei Skills: alle Methoden, mit denen man anfangen kann. auf ist ein Startvorschlag, keine beste Methode.
  skills: string[]; // Nur bei Abläufen: passende Skills.
  hinweis: string | null;
  warnungen: string[]; // Immer zeigen: wann erst abklären, für wen nicht, was später gesperrt ist. Dazu die Hinweise in protokolle.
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
// nur_im_weg (Doc 105, Abschnitt 5): schnelles Atmen und Luftanhalten nie von selbst, im Weg erst nach den Sicherheitsfragen.
const FRAGEN_OFFEN = 'Erst die Sicherheitsfragen beantworten', NUR_IM_WEG = 'Nur als Teil eines gewählten Wegs und nach den Sicherheitsfragen', GERADE_ZU_VIEL = 'Passt gerade nicht zu deiner Energie oder Zeit', TEIL_GESPERRT = 'Gehört zu etwas, das für dich gesperrt ist';
const ZUR_WAHL = ['gestalten', 'bauen'];
// Nur Worte, die ein Bedürfnis klar nennen. Bei allem anderen fragt die App oder der Mensch tippt es an.
const BEDUERFNIS_WORTE: Record<string, string[]> = {
  anregung: ['langweilig', 'langeweile'], ausruhen: ['muede', 'erschoepft', 'ausruhen'], naehrung: ['hungrig', 'durstig', 'hunger', 'durst'],
  beruhigung: ['gestresst', 'unruhig', 'angespannt', 'nervoes'], verbindung: ['einsam'], belohnung: ['belohnen', 'belohnung'],
};
const BEDUERFNIS_NAME: Record<Beduerfnis, string> = { anregung: 'Anregung', ablenkung: 'Ablenkung', beruhigung: 'Beruhigung', belohnung: 'eine Belohnung', verbindung: 'Verbindung', ausruhen: 'Ausruhen', naehrung: 'Essen oder Trinken' };
// Häufige Worte. Sie stehen in Titeln, sagen aber nichts über das Thema. Dieselbe Liste steht in auskunft.py, ein Test vergleicht beide.
export const FUELLWORTE = [
    'abend', 'abends', 'allein', 'alles', 'alten', 'andere', 'anderen', 'aufnehmen', 'beide', 'beiden', 'beispiel', 'bewusst', 'bleibe', 'bleiben', 'bleibt', 'brauche',
    'brauchen', 'bringen', 'danach', 'davon', 'denken', 'diese', 'diesem', 'diesen', 'dieser', 'dieses', 'dinge', 'direkt', 'durch', 'eigene', 'eigenem', 'eigenen',
    'eigener', 'einem', 'einen', 'einer', 'eines', 'einfach', 'einmal', 'etwas', 'feste', 'festen', 'finde', 'finden', 'findet', 'fragen', 'freue', 'fuehlen', 'fuenf',
    'ganze', 'ganzen', 'geben', 'gehen', 'gemacht', 'gerade', 'gerne', 'gesagt', 'gestern', 'gleich', 'gleichen', 'grosse', 'grossem', 'grossen', 'guten', 'haben', 'halte',
    'halten', 'hatte', 'heute', 'hinter', 'immer', 'jeden', 'jemand', 'jemandem', 'jemanden', 'jetzt', 'keine', 'keinen', 'klein', 'kleine', 'kleinen', 'koennen', 'komme',
    'kommen', 'kommst', 'kommt', 'kurze', 'kurzen', 'lange', 'langsam', 'lassen', 'leicht', 'leichtes', 'letzte', 'loesen', 'mache', 'machen', 'macht', 'manchmal', 'meine',
    'meinem', 'meinen', 'meiner', 'minute', 'minuten', 'moechte', 'moment', 'morgen', 'muessen', 'nachfragen', 'naechste', 'nehmen', 'neuen', 'nicht', 'nichts', 'nochmal',
    'nutzen', 'passt', 'richtig', 'richtigen', 'ruhig', 'ruhiger', 'runde', 'runterkommst', 'sache', 'sachen', 'sagen', 'schauen', 'schnell', 'schon', 'schwer', 'seine',
    'seite', 'sicher', 'sofort', 'sollen', 'sollte', 'spaeter', 'stelle', 'stellen', 'stunde', 'stunden', 'suche', 'suchen', 'ueben', 'ueber', 'unter', 'viele', 'vielen',
    'vorstellen', 'waehlen', 'waere', 'warum', 'wechsel', 'wechseln', 'weiter', 'wenig', 'werden', 'werfen', 'wieder', 'wiederholen', 'wissen', 'woche', 'wochen', 'wollen',
    'wuerde', 'zuegig', 'zurueck', 'zuviel', 'zwanzig', 'zwischen',
];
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
const warnungen = (abklaeren?: string | null, nichtFuer?: string | null, ...weitere: (string | null | undefined)[]) =>
  [abklaeren, nichtFuer && `Nicht geeignet: ${nichtFuer}`, ...weitere].filter((w): w is string => !!w);
type Quelle = { rang: [number, number]; nr: number; liste: Vorschlag[] };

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
      if (p.einsatz?.nur_im_weg && !lage.sicher?.includes(i)) return FRAGEN_OFFEN;
    }
    return null;
  };
  // Für ein Protokoll, das ohne Weg vorgeschlagen würde.
  const sperrgrundAllein = (p: Protokoll): string | null => {
    const e = p.einsatz, energie = lage.energie ?? null, minuten = lage.minuten ?? null;
    if (p.heilkunde_bezug || p.status === 'zurueckgezogen' || p.id in lage.gesperrt) return sperrgrund([p.id]);
    if (e?.nur_im_weg) return NUR_IM_WEG;
    const zuViel = energie !== null && !!e && (e.bereitschaft_min > energie || (energie <= 2 && e.wirkung.includes('aktivierend')));
    return zuViel || (minuten !== null && p.dauer_min > minuten) ? GERADE_ZU_VIEL : null;
  };
  // Was der Weg unbedingt braucht, sperrt ihn mit. Was nur hilft, steht gekennzeichnet in querbezuege.
  const wegZu = (a: Anliegen, w: Anliegen['wege'][number]) => sperrgrund([...w.protokolle.map((p) => p.protokoll), ...w.auswirkungen.flatMap((c) => (c.protokoll && c.art === 'muss' ? [c.protokoll] : []))], a.heilkunde_bezug);
  const programmZu = (p: ProgrammDatei['programme'][number]) => sperrgrund([...p.etappen.flatMap((e) => e.protokolle.map((x) => x.protokoll)), p.an_schweren_tagen.protokoll], p.heilkunde_bezug);
  // Teile von Gesperrtem nie einzeln: teile aus dem, was zum Satz passt, nurGesperrt aus allem, was in keinem offenen Ganzen steckt.
  const teile = new Set<string>(), nurGesperrt = new Set<string>(), offeneTeile = new Set<string>();
  const ganzes = (ids: string[], grund: string | null) => ids.forEach((i) => (grund ? nurGesperrt : offeneTeile).add(i));
  for (const a of anliegen.anliegen) if (a.status !== 'zurueckgezogen') for (const w of a.wege) ganzes(w.protokolle.map((p) => p.protokoll), wegZu(a, w));
  for (const s of skills.skills) if (s.status !== 'zurueckgezogen') for (const m of s.methoden) ganzes(m.techniken.map((t) => t.protokoll), sperrgrund(m.techniken.filter((t) => t.stufen.includes(s.stufen[0].id)).map((t) => t.protokoll), s.heilkunde_bezug));
  for (const p of daten.programme?.programme ?? []) if (p.status !== 'zurueckgezogen') ganzes(p.etappen.flatMap((e) => e.protokolle.map((x) => x.protokoll)), programmZu(p));
  offeneTeile.forEach((i) => nurGesperrt.delete(i));
  const sperre = (auf: string, titel: string, grund: string) => { if (!r.gesperrt.some((g) => g.auf === auf)) r.gesperrt.push({ auf, titel, grund }); };
  const vorschlag = (v: Pick<Vorschlag, 'art' | 'auf' | 'titel' | 'area' | 'grund' | 'zeit'> & Partial<Vorschlag>, ids: string[], proWoche: Record<string, number> = {}): Vorschlag => ({
    stufe: stufe.get(v.auf)?.stufe ?? null, querbezuege: [], baut_auf: (stufe.get(v.auf)?.baut_auf ?? []).map(({ auf, art, titel }) => ({ auf, art, titel })), methoden: [], skills: [], hinweis: null, warnungen: [], ...v,
    protokolle: ids.map((id) => { const p = protokoll.get(id)!; return { id, titel: p.titel, dauer_min: p.dauer_min, pro_woche: proWoche[id] ?? null, gegenanzeige: p.gegenanzeige, hinweis: p.hinweis }; }),
  });
  const kurz = (c: { id: string; art: string; area: string; titel: string; protokoll?: string | null }) => ({ id: c.id, art: c.art as Vorschlag['querbezuege'][number]['art'], area: c.area, titel: c.titel, gesperrt: c.protokoll ? sperrgrund([c.protokoll]) : null });
  const grundZu = (wort: string) => `Passt zu „${ausDemSatz(satz, wort)}“.`;
  const einzeln = (art: Vorschlag['art'], id: string, grund: string) => {
    const p = protokoll.get(id)!;
    return vorschlag({ art, auf: `protokoll:${id}`, titel: p.titel, area: p.area, grund, zeit: { minuten: p.dauer_min, je: 'mal' }, hinweis: p.hinweis }, [id]);
  };
  const allein = (p: Protokoll, grund: string): Vorschlag[] => {
    const g = sperrgrundAllein(p) ?? (teile.has(p.id) || nurGesperrt.has(p.id) ? TEIL_GESPERRT : null);
    if (g) { sperre(`protokoll:${p.id}`, p.titel, g); return []; }
    return [einzeln('protokoll', p.id, grund)];
  };
  const quellen: Quelle[] = [];
  const dazu = (nr: number, erster: [number, number] | undefined, liste: Vorschlag[]) => { if (erster && liste.length) quellen.push({ rang: erster, nr, liste }); };

  const gefundeneAnliegen = rang(text, anliegen.anliegen.filter((a) => a.status !== 'zurueckgezogen'));
  dazu(0, gefundeneAnliegen[0]?.rang, gefundeneAnliegen.flatMap(({ wort, e: a }) => a.wege.flatMap((w) => {
    const auf = `weg:${w.id}`, ids = w.protokolle.map((p) => p.protokoll);
    const grund = wegZu(a, w);
    if (grund) { sperre(auf, w.titel, grund); ids.forEach((i) => teile.add(i)); return []; }
    const minuten = w.protokolle.reduce((s, p) => s + p.tage_pro_woche * protokoll.get(p.protokoll)!.dauer_min, 0);
    return [vorschlag({ art: 'weg', auf, titel: w.titel, area: a.area, grund: grundZu(wort), zeit: { minuten, je: 'woche' }, querbezuege: w.auswirkungen.map(kurz), hinweis: a.hinweis, warnungen: warnungen(a.abklaeren) },
      ids, Object.fromEntries(w.protokolle.map((p) => [p.protokoll, p.tage_pro_woche])))];
  })));

  // Je Skill ein Vorschlag mit einer Methode für den Start: niedrigste Stufe, dann wenigste Zeit. Die anderen stehen in methoden zur Wahl.
  const gefundeneSkills = rang(text, skills.skills.filter((s) => s.status !== 'zurueckgezogen'));
  dazu(1, gefundeneSkills[0]?.rang, gefundeneSkills.flatMap(({ wort, e: s }) => {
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
    if (!starts.length) { sperre(`skill:${s.id}`, s.titel, grund ?? 'Noch kein Weg vorhanden'); s.methoden.forEach((m) => m.techniken.forEach((t) => teile.add(t.protokoll))); return []; }
    const { auf, m, w, ids } = [...starts].sort((a, b) => a.rang - b.rang || a.w.minuten_pro_woche - b.w.minuten_pro_woche)[0];
    const aenderungen = (w.weg as { aenderungen: { id: string; art: string; area: string; titel: string }[] }).aenderungen;
    const zu = [...new Set(m.techniken.map((t) => t.protokoll).filter((i) => !ids.includes(i) && sperrgrund([i])).map((i) => protokoll.get(i)?.titel ?? i))];
    return [vorschlag({ art: 'skill', auf, titel: `${s.titel}: ${m.titel}`, area: s.area, grund: grundZu(wort), zeit: { minuten: w.minuten_pro_woche, je: 'woche' },
      querbezuege: aenderungen.filter((c) => !c.id.startsWith('protokoll:')).map(kurz), hinweis: s.hinweis, methoden: starts.map((x) => x.auf),
      warnungen: warnungen(s.abklaeren, m.nicht_fuer, m.vorsicht, zu.length ? `Später kommen Übungen, die für dich gesperrt sind: ${zu.join(', ')}.` : null) }, ids)];
  }));

  const ablaeufe = (skills.ablaeufe ?? []).filter((a) => a.status !== 'zurueckgezogen'), gefundeneAblaeufe = rang(text, ablaeufe);
  dazu(2, gefundeneAblaeufe[0]?.rang, gefundeneAblaeufe.map(({ wort, e: a }) => vorschlag({ art: 'ablauf', auf: `ablauf:${a.id}`, titel: `${a.titel}: ${a.versuch.titel}`, area: a.area,
    grund: grundZu(wort), zeit: { minuten: a.versuch.minuten, je: 'mal' }, hinweis: a.vorsicht, skills: a.passende_skills }, [])));

  // Gezeigt wird die erste Etappe. Gesperrt ist ein Programm, sobald eines seiner Protokolle gesperrt ist.
  const gefundeneProgramme = rang(text, (daten.programme?.programme ?? []).filter((p) => p.status !== 'zurueckgezogen'));
  dazu(4, gefundeneProgramme[0]?.rang, gefundeneProgramme.flatMap(({ wort, e: p }) => {
    const auf = `programm:${p.id}`, start = p.etappen[0], ids = [...new Set(p.etappen.flatMap((e) => e.protokolle.map((x) => x.protokoll)))];
    const grund = programmZu(p);
    if (grund) { sperre(auf, p.titel, grund); ids.forEach((i) => teile.add(i)); return []; }
    const querbezuege = ids.map((i) => protokoll.get(i)!).filter((x) => x.area !== p.area).map((x) => ({ id: `protokoll:${x.id}`, art: 'hilft' as const, area: x.area, titel: x.titel, gesperrt: null }));
    return [vorschlag({ art: 'programm', auf, titel: p.titel, area: p.area, grund: grundZu(wort), zeit: { minuten: start.minuten_pro_woche, je: 'woche' }, querbezuege, hinweis: p.hinweis },
      ids, Object.fromEntries(start.protokolle.map((x) => [x.protokoll, x.mal_pro_woche])))];
  }));

  const genannt = rang(text, Object.entries(BEDUERFNIS_WORTE).map(([id, stichworte]) => ({ id, stichworte })));
  const beduerfnis = lage.beduerfnis ?? (genannt[0]?.e.id as Beduerfnis | undefined);
  if (beduerfnis) {
    const frage: AlternativenLage = { beduerfnis, energie: lage.energie ?? null, minuten: lage.minuten ?? null, gesperrt: [...Object.keys(lage.gesperrt), ...teile], im_weg: lage.im_weg, geholfen: lage.geholfen, sicher: lage.sicher };
    const ids = alternativen(daten.protokolle, frage);
    if (!ids.length) for (const i of alternativen(daten.protokolle, { ...frage, gesperrt: [] })) sperre(`protokoll:${i}`, protokoll.get(i)!.titel, lage.gesperrt[i] ?? TEIL_GESPERRT);
    dazu(3, genannt.find((g) => g.e.id === beduerfnis)?.rang ?? [-1, 0], ids.map((i) => einzeln('alternative', i, `Passt, wenn du ${BEDUERFNIS_NAME[beduerfnis]} suchst.`)));
  }

  // Protokolle mit eigenen Stichworten, etwa für den Moment, in dem es zu viel wird.
  const mitStichworten = rang(text, daten.protokolle.filter((p) => p.status !== 'zurueckgezogen' && p.einsatz?.stichworte?.length).map((p) => ({ id: p.id, stichworte: p.einsatz!.stichworte!, p })));
  dazu(5, mitStichworten[0]?.rang, mitStichworten.flatMap(({ wort, e }) => allein(e.p, grundZu(wort))));

  // Aus jeder Suche zuerst das Beste, dann das Zweitbeste. So verdrängt ein Anliegen mit drei Wegen nicht den passenden Skill.
  quellen.sort((a, b) => a.rang[0] - b.rang[0] || a.rang[1] - b.rang[1] || a.nr - b.nr);
  const alle: Vorschlag[] = [];
  for (let i = 0; quellen.some((q) => i < q.liste.length); i++) for (const q of quellen) if (i < q.liste.length) alle.push(q.liste[i]);
  if (!alle.length) { // Erst wenn sonst nichts passt. Ein ganzes Wort aus dem Titel muss im Satz stehen, häufige Worte zählen nicht.
    const worte = text.split(' ').filter((w) => w.length >= KURZ && !FUELLWORTE.includes(w));
    for (const p of [...daten.protokolle].sort((a, b) => vor(a.id, b.id))) {
      const wort = normal(p.titel).split(' ').find((w) => worte.includes(w));
      if (!wort || p.status === 'zurueckgezogen') continue;
      alle.push(...allein(p, `Im Titel steht „${wort}“.`));
    }
  }
  // Was schon in einem Weg, Skill oder Programm steckt, kommt nicht noch einmal allein, und jedes nur einmal.
  const enthalten = new Set(alle.filter((v) => ['weg', 'skill', 'programm'].includes(v.art)).flatMap((v) => v.protokolle.map((p) => p.id)));
  const vorschlaege = alle.filter((v, i) => alle.findIndex((x) => x.auf === v.auf) === i && (!['alternative', 'protokoll'].includes(v.art) || !enthalten.has(v.protokolle[0].id)));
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
