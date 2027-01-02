// KDB-Werkstatt. Kein Framework, kein Netz: spricht nur mit dem kleinen Server auf diesem Rechner.
const $ = (id) => document.getElementById(id);
const SVG = "http://www.w3.org/2000/svg";
let S; // Stand vom Server
let N; // deutsche Bezeichnungen
let geaendert = false; // Formular mit ungespeicherten Änderungen

const AREA_SYMBOL = { ADMIN: "landmark", BODY: "heart-pulse", FINANCE: "wallet", HOME: "house", MIND: "brain", RELATIONSHIPS: "users", RHYTHM: "clock", SPIRIT: "sparkles", WORK: "briefcase-business" };
const HERKUNFT = { forschung: "Forschung", tradition: "Tradition", erfahrung: "Erfahrung" };
const TYP = { review: "Übersichtsarbeit", rct: "Randomisierte Studie", studie: "Studie", leitlinie: "Leitlinie", monographie: "Monographie", register: "Register", buch: "Buch", webseite: "Webseite" };
const LIZENZ = { cc0: "CC0", gemeinfrei: "Gemeinfrei", "cc-by": "CC BY", "cc-by-sa": "CC BY-SA", "cc-by-nc": "CC BY-NC", "cc-by-nc-sa": "CC BY-NC-SA", "cc-by-nd": "CC BY-ND", "cc-by-nc-nd": "CC BY-NC-ND", "alle-rechte-vorbehalten": "Alle Rechte vorbehalten", unbekannt: "Noch nicht geklärt" };
const NUTZUNG = { zusammenfassen: "In eigenen Worten zusammenfassen", volltext: "Volltext speichern" };
const KENNUNG = { doi: "DOI", pmid: "PubMed-Nummer", url: "Webadresse" };
const STUFE = { 1: "1, systematische Übersicht", 2: "2, randomisierte Studie", 3: "3, Kohorte oder ohne Zufall", 4: "4, Fallserie", 5: "5, Expertenmeinung" };
const NOTE = { A: "A, stark und einheitlich", B: "B, gut", C: "C, erste Hinweise", D: "D, schwach oder widersprüchlich" };
const LEICHTER = { leichter: "Leichter", kleinste: "Kleinste Stufe" };
const MITTEL = { geraet: "Geräte und Hilfsmittel", vorrat: "Essen und Vorräte", mobilitaet: "Mobilität", draussen: "Umgebung draußen", mensch: "Menschen und Gemeinschaften", technik: "Technik", geld: "Geld und Rücklagen", zeit: "Zeitfenster", wissen: "Können und Wissen", unterlagen: "Unterlagen und Zugänge", fachperson: "Fachleute und Dienste", abo: "Abos und Software", raum: "Räume und Orte", kraft: "Kraft und Gesundheit", gewohnheit: "Laufende Gewohnheiten", werk: "Eigene Werke" };
const mittelText = (m) => `${m.titel}${m.pflicht ? m.ersatz ? ` (${m.ersatz} geht auch)` : "" : " (hilft, geht auch ohne)"}`;
const STATUS = { entwurf: "Entwurf", geprueft: "Freigegeben", zurueckgezogen: "Zurückgezogen" };
const FELD = { titel: "Titel", area: "Bereich", modul: "Modul", schritte: "Schritte", leichtere_stufen: "Leichter an schweren Tagen", dauer_min: "Dauer in Minuten", haeufigkeit: "Häufigkeit", mittel: "Was man braucht", einsatz: "Als Alternative", vorbereitung: "Vorbereitung", danach_schwer: "Danach oft schwer", angaben: "Weitere Angaben", voraussetzung: "Voraussetzung", gegenanzeige: "Gegenanzeige", hinweis: "Hinweis", evidenz: "Evidenz", quellen: "Quellen", aussagen: "Aussagen", heilkunde_bezug: "Heilkunde-Bezug", status: "Status", version: "Version" };

// Bausteine. Text kommt immer als Textknoten in die Seite, nie als HTML.
function h(tag, eig = {}, ...kinder) {
  const e = document.createElement(tag);
  for (const [k, w] of Object.entries(eig)) {
    if (w === null || w === undefined || w === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), w);
    else if (k === "value") e.value = w;
    else e.setAttribute(k, w === true ? "" : w);
  }
  e.append(...kinder.flat(9).filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
function sym(name) {
  const s = document.createElementNS(SVG, "svg");
  s.setAttribute("class", "sym");
  s.setAttribute("aria-hidden", "true");
  const u = document.createElementNS(SVG, "use");
  u.setAttribute("href", `/symbole.svg#${name}`);
  s.append(u);
  return s;
}
const knopf = (text, symbol, onclick, klasse = "") => h("button", { type: "button", class: klasse, onclick }, sym(symbol), text);
const marker = (text, symbol, klasse = "") => h("span", { class: `marker ${klasse}` }, symbol && sym(symbol), text);
const heute = () => new Date().toLocaleDateString("sv-SE");
const datum = (d) => (d ? d.slice(0, 10).split("-").reverse().join(".") : "");
const mehr = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;
function auswahl(werte, wert, leer) {
  const s = h("select", {}, leer !== undefined && h("option", { value: "" }, leer), Object.entries(werte).map(([k, t]) => h("option", { value: k }, t)));
  s.value = wert ?? "";
  return s;
}
const feld = (text, eingabe, hilfe) => h("label", {}, text, eingabe, hilfe && h("span", { class: "leise" }, hilfe));

function melde(text) {
  $("meldung").textContent = text;
  clearTimeout(melde.uhr);
  melde.uhr = setTimeout(() => ($("meldung").textContent = ""), 5000);
}
async function api(pfad, daten) {
  let antwort;
  try {
    antwort = await fetch(`/api/${pfad}`, daten && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(daten) });
  } catch {
    throw { fehler: ["Die Werkstatt antwortet nicht. Läuft das Programm im Terminal noch?"] };
  }
  const inhalt = await antwort.json();
  if (!antwort.ok) throw inhalt;
  return inhalt;
}
// Macht aus Feldnamen der Prüfung lesbare Wörter.
function klartext(t) {
  const paare = [["im hinweis:", "im Hinweis:"], ["Area BODY", "Der Bereich Körper"], ["Status geprueft braucht", "Für die Freigabe fehlt:"], ["fachfreigabe_von", "Name der Fachperson"], ["fachfreigabe_am", "Datum der Fachfreigabe"], ["eine gegenanzeige", "eine Gegenanzeige"], ["stufe_cebm", "Evidenzstufe"], ["heikler Bereich:", "Heikler Bereich:"], ["heikler Bereich braucht", "Ein heikler Bereich braucht"], ["dauer_min", "Dauer"], ["haeufigkeit", "Häufigkeit"], ["braucht quelle", "braucht eine Quelle"], ["fehlt: quelle", "fehlt: Quelle"], ["fehlt: note", "fehlt: Note"], ["bei Herkunft forschung", "bei Herkunft Forschung"]];
  return paare.reduce((s, [a, b]) => s.replaceAll(a, b), t).replace(/^([a-z_]+)(\[\d+\])?(\.[a-z_]+)?: /, (g, a, i, c) => `${FELD[a] || a}${i ? ` ${+i.slice(1, -1) + 1}` : ""}${c ? `, ${FELD[c.slice(1)] || c.slice(1)}` : ""}: `);
}
const fehlerbox = (liste, titel) => h("div", { class: "fehler", role: "alert" }, h("strong", {}, sym("triangle-alert"), " ", titel), h("ul", {}, [...new Set(liste)].map((f) => h("li", {}, klartext(f)))));
// Führt eine Aktion aus und zeigt eine Ablehnung direkt an der Stelle der Handlung.
async function versuche(ort, titel, aktion) {
  ort.replaceChildren();
  try {
    return await aktion();
  } catch (e) {
    if (!e.fehler) throw e;
    ort.replaceChildren(fehlerbox(e.fehler, titel));
    ort.scrollIntoView({ block: "center" });
    return null;
  }
}

const domainVon = (modul) => S.katalog.module.find((m) => m.key === modul)?.domain;
function heikel(area, modul) {
  const d = domainVon(modul);
  return S.katalog.domains.filter((x) => (d ? x.key === d : x.area === area)).some((x) => x.heikel !== false);
}
const ortsname = (e) => `${N.areas[e.area]}${e.modul ? `, ${N.module[e.modul]}` : ""}`;
function zaehle(liste) {
  return { entwurf: liste.filter((e) => e.entwurf).length, geprueft: liste.filter((e) => e.gueltig === "geprueft").length, zurueckgezogen: liste.filter((e) => e.gueltig === "zurueckgezogen").length };
}
function staende(liste) {
  const z = zaehle(liste);
  return h("div", { class: "staende" },
    marker(mehr(z.entwurf, "Entwurf", "Entwürfe"), "file-text", z.entwurf ? "offen" : "null"),
    marker(`${z.geprueft} freigegeben`, "check", z.geprueft ? "gut" : "null"),
    marker(`${z.zurueckgezogen} zurückgezogen`, "undo-2", "null"));
}
const eintragZeile = (e, ...rest) => h("li", {}, h("div", { class: "weit" }, h("a", { class: "titel", href: `#/eintrag/${e.id}` }, e.titel), h("div", { class: "leise" }, ortsname(e))),
  e.fehler.length ? marker("Fehler", "triangle-alert", "warn") : null, e.entwurf && marker("Entwurf", "file-text", "offen"), e.gueltig === "geprueft" && marker(`Version ${e.version}`, "check", "gut"), e.gueltig === "zurueckgezogen" && marker("Zurückgezogen", "undo-2"), rest);
const kopf = (titel, text, ...rechts) => h("div", { class: "reihe" }, h("div", { class: "weit" }, h("h1", {}, titel), text && h("p", { class: "leise" }, text)), rechts);

// Seiten
function uebersicht() {
  const module = new Set(S.eintraege.map((e) => e.modul).filter(Boolean));
  return [
    kopf("Übersicht", `${module.size} von ${S.katalog.module.length} Modulen ${module.size === 1 ? "hat" : "haben"} einen Eintrag.`, h("a", { class: "knopf", href: "#/stufen" }, sym("list-checks"), "Stufen und Lücken"), h("a", { class: "knopf", href: "#/artikel" }, sym("library"), "Artikel"), h("a", { class: "knopf", href: "#/pflanzen" }, sym("clock"), "Pflanzen"), h("a", { class: "knopf haupt", href: "#/neu" }, sym("plus"), "Neues Protokoll")),
    S.defekt.length > 0 && fehlerbox(S.defekt.map((d) => `${d.id}: ${d.fehler.join(", ")}`), "Diese Dateien sind nicht lesbar"),
    h("div", { class: "areas" }, S.katalog.areas.map(({ key }) => {
      const eigene = S.eintraege.filter((e) => e.area === key);
      const alle = S.katalog.module.filter((m) => m.area === key);
      return h("a", { class: "karte area", href: `#/bereich/${key}` },
        h("div", { class: "kopfzeile" }, sym(AREA_SYMBOL[key]), h("h2", {}, N.areas[key]), h("span", { class: "leise" }, `${alle.filter((m) => module.has(m.key)).length} von ${alle.length} Modulen`)),
        staende(eigene));
    })),
  ];
}
function bereich(key) {
  if (!N.areas[key]) return nichtGefunden();
  const ohne = S.eintraege.filter((e) => e.area === key && !e.modul);
  return [
    kopf(N.areas[key], "Füllstand je Modul", h("a", { class: "knopf", href: "#/" }, sym("arrow-left"), "Übersicht")),
    S.katalog.domains.filter((d) => d.area === key).map((d) => h("section", { class: "karte" },
      h("div", { class: "reihe" }, h("h2", { class: "weit" }, N.domains[d.key]), d.heikel && marker("Fachprüfer nötig", "shield-alert", "warn")),
      h("ul", { class: "liste" }, S.katalog.module.filter((m) => m.domain === d.key).map((m) => {
        const liste = S.eintraege.filter((e) => e.modul === m.key);
        const themen = S.themen.filter((t) => t.offen && t.modul === m.key).length;
        return h("li", {}, h("div", { class: "weit" }, h("h3", { title: m.name }, N.module[m.key]), themen > 0 && h("div", { class: "leise" }, mehr(themen, "offenes Thema", "offene Themen"))),
          liste.length ? staende(liste) : marker("Noch leer"),
          liste.length > 0 && h("ul", { class: "unter" }, liste.map((e) => h("li", {}, h("a", { href: `#/eintrag/${e.id}` }, e.titel)))));
      })))),
    ohne.length > 0 && h("section", { class: "karte" }, h("h2", {}, "Ohne Modul"), h("ul", { class: "liste" }, ohne.map((e) => eintragZeile(e)))),
  ];
}

function ortswahl(area, modul, beiWechsel) {
  const a = auswahl(N.areas, area || "RHYTHM");
  const m = h("select");
  const fuelle = (wert) => {
    m.replaceChildren(h("option", { value: "" }, "Noch kein Modul"), ...S.katalog.domains.filter((d) => d.area === a.value).map((d) => h("optgroup", { label: N.domains[d.key] }, S.katalog.module.filter((x) => x.domain === d.key).map((x) => h("option", { value: x.key }, N.module[x.key])))));
    m.value = wert || "";
  };
  fuelle(modul);
  a.addEventListener("change", () => { fuelle(); beiWechsel?.(); });
  m.addEventListener("change", () => beiWechsel?.());
  return { a, m, felder: [feld("Bereich", a), feld("Modul", m)] };
}

function themen() {
  const offen = S.themen.filter((t) => t.offen);
  const gruppe = (reihe, titel) => {
    const liste = offen.filter((t) => t.reihe === reihe);
    return h("section", { class: "karte" }, h("h2", {}, titel), liste.length ? h("ul", { class: "liste" }, liste.map((t) => h("li", {},
      h("div", { class: "weit" }, h("h3", {}, t.titel), h("p", {}, t.frage), h("p", { class: "leise" }, ortsname(t))),
      heikel(t.area, t.modul) && marker("Fachprüfer nötig", "shield-alert", "warn"),
      knopf("Auftrag kopieren", "copy", () => kopiere(t), "haupt"),
      h("a", { class: "knopf", href: `#/neu/${t.id}` }, sym("pencil"), "Selbst schreiben")))) : h("p", { class: "leise" }, "Hier ist gerade nichts offen."));
  };
  const auftrag = h("div");
  async function kopiere(t) {
    const r = await versuche(auftrag, "Der Auftrag konnte nicht erstellt werden", () => api(`recherche/${t.id}`));
    if (!r) return;
    try {
      await navigator.clipboard.writeText(r.text);
      melde("Auftrag kopiert. In Claude Code im Repository einfügen.");
    } catch {
      const t2 = h("textarea", { readonly: true, rows: 8 });
      t2.value = r.text;
      auftrag.replaceChildren(h("div", { class: "karte" }, feld("Bitte von Hand kopieren", t2)));
      t2.select();
    }
  }
  const titel = h("input", { required: true, maxlength: 120 }), frage = h("textarea", { required: true }), reihe = auswahl({ breite: "Danach, in die Breite", sov: "Zuerst, für SOV" }, "breite");
  const ort = ortswahl(), fehler = h("div");
  const leer = S.katalog.module.filter((m) => !S.eintraege.some((e) => e.modul === m.key) && !offen.some((t) => t.modul === m.key));
  return [
    kopf("Offene Themen", "Auftrag kopieren und in Claude Code einfügen. Claude sucht Quellen und legt einen Entwurf unter Prüfen ab."),
    auftrag,
    (S.luecken.length > 0 || S.luecken_fehler) && h("section", { class: "karte", id: "luecken" }, h("h2", {}, "Fragen ohne Antwort"),
      h("p", { class: "leise" }, S.luecken_fehler || "Coaches haben das in Arcava notiert, weil die KDB nichts dazu hat. Themen stehen im öffentlichen Repository, deshalb Namen und Persönliches vorher herausnehmen."),
      h("ul", { class: "liste" }, S.luecken.map((l) => h("li", {}, h("div", { class: "weit" }, h("h3", {}, l.text), h("p", { class: "leise" }, `Notiert am ${l.am.split("-").reverse().join(".")}`)),
        knopf("Als Thema übernehmen", "plus", () => { titel.value = frage.value = l.text; titel.closest("form").scrollIntoView(); titel.focus(); }))))),
    gruppe("sov", "Zuerst, für SOV"), gruppe("breite", "Danach, in die Breite"),
    h("form", { class: "karte", onsubmit: async (ev) => {
      ev.preventDefault();
      if (await versuche(fehler, "Das Thema wurde nicht angelegt", () => api("thema", { titel: titel.value, frage: frage.value, area: ort.a.value, modul: ort.m.value || null, reihe: reihe.value }))) { await neuLaden(); melde("Thema angelegt"); }
    } }, h("h2", {}, "Neues Thema"), feld("Titel", titel), feld("Frage", frage, "Was soll die Recherche beantworten?"), h("div", { class: "zwei" }, ort.felder, feld("Reihenfolge", reihe)), fehler, h("div", {}, h("button", { class: "haupt" }, sym("plus"), "Thema anlegen"))),
    leer.length > 0 && h("details", { class: "karte" }, h("summary", {}, `${mehr(leer.length, "Modul", "Module")} ohne Eintrag und ohne Thema`), h("ul", { class: "liste" }, S.katalog.areas.map(({ key }) => [key, leer.filter((m) => m.area === key)]).filter(([, l]) => l.length).map(([key, l]) => h("li", {}, h("strong", {}, N.areas[key]), h("span", { class: "weit leise" }, l.map((m) => N.module[m.key]).join(", ")))))),
  ];
}

const quellLink = (q) => ({ doi: `https://doi.org/${q.kennung.wert}`, pmid: `https://pubmed.ncbi.nlm.nih.gov/${q.kennung.wert}/`, url: q.kennung.wert })[q.kennung.art];
const quellKopf = (q) => h("div", { class: "quellkopf" }, h("h3", {}, q.titel),
  h("p", { class: "leise" }, [TYP[q.typ], q.jahr, LIZENZ[q.lizenz], NUTZUNG[q.nutzung]].filter(Boolean).join(" · ")),
  q.interessenkonflikt && h("p", { class: "leise" }, `Interessenkonflikt laut Quelle: ${q.interessenkonflikt}`),
  h("a", { href: /^https?:/.test(quellLink(q)) ? quellLink(q) : null, target: "_blank", rel: "noreferrer noopener" }, `${KENNUNG[q.kennung.art]} ${q.kennung.wert}`));
function quellen() {
  const titel = h("input", { required: true }), art = auswahl(KENNUNG, "doi"), wert = h("input", { required: true, placeholder: "10.1371/journal.pone.0245066" });
  const typ = auswahl(TYP, "review"), jahr = h("input", { type: "number", inputmode: "numeric", min: 1000, max: 2100 });
  const lizenz = auswahl(LIZENZ, "alle-rechte-vorbehalten"), nutzung = auswahl(NUTZUNG, "zusammenfassen"), konflikt = h("input", { maxlength: 400 }), fehler = h("div");
  art.addEventListener("change", () => (wert.placeholder = { doi: "10.1371/journal.pone.0245066", pmid: "33428644", url: "https://" }[art.value]));
  return [
    kopf("Quellen", "Hier gesammelte Quellen lassen sich in jedes Protokoll übernehmen."),
    h("section", { class: "karte" }, S.quellen.length ? h("ul", { class: "liste" }, S.quellen.map((q) => h("li", {}, h("div", { class: "weit" }, quellKopf(q))))) : h("p", { class: "leise" }, "Noch keine Quelle erfasst.")),
    h("form", { class: "karte", onsubmit: async (ev) => {
      ev.preventDefault();
      const quelle = { titel: titel.value.trim(), typ: typ.value, kennung: { art: art.value, wert: wert.value.trim() }, jahr: jahr.value ? +jahr.value : null, lizenz: lizenz.value, nutzung: nutzung.value, ...(konflikt.value.trim() && { interessenkonflikt: konflikt.value.trim() }) };
      if (await versuche(fehler, "Die Quelle wurde nicht gespeichert", () => api("neue_quelle", { quelle }))) { await neuLaden(); melde("Quelle gespeichert"); }
    } }, h("h2", {}, "Quelle erfassen"), feld("Titel", titel),
    h("div", { class: "zwei" }, feld("Art der Kennung", art), feld("Kennung", wert), feld("Art der Quelle", typ), feld("Jahr", jahr), feld("Rechte", lizenz, "Steht keine Lizenz dabei, gelten alle Rechte vorbehalten."), feld("Nutzung", nutzung)), feld("Interessenkonflikt", konflikt, "Was die Arbeit selbst angibt. Leer heißt: nicht nachgesehen."), fehler,
    h("div", {}, h("button", { class: "haupt" }, sym("plus"), "Quelle speichern"))),
  ];
}

function belegt(p) {
  if (p.evidenz.herkunft === "tradition") return "Überliefert";
  if (p.evidenz.herkunft === "erfahrung") return "Aus Erfahrung";
  return { A: "Gut belegt", B: "Gut belegt", C: "Erste Hinweise", D: "Schwach belegt" }[p.evidenz.note] || "Noch nicht bewertet";
}
const stufeBelegt = (s) => !!(s.quelle_id && (s.fundstelle || "").trim());
const vorschau = (p) => h("article", { class: "app", "aria-label": "Vorschau wie in der App" },
  h("h2", {}, p.titel || "Ohne Titel"),
  h("div", { class: "staende" }, p.dauer_min > 0 && marker(`${p.dauer_min} Minuten`, "clock"), marker(belegt(p), "library", "gut")),
  p.haeufigkeit && h("p", { class: "leise" }, p.haeufigkeit),
  p.voraussetzung && h("p", {}, h("strong", {}, "Du brauchst: "), p.voraussetzung),
  p.mittel?.length > 0 && h("p", {}, h("strong", {}, "Dafür nötig: "), p.mittel.map(mittelText).join(", ")),
  p.vorbereitung && h("details", {}, h("summary", {}, vorlaufText(p.vorbereitung)), h("ul", {}, p.vorbereitung.schritte.map((s) => h("li", {}, s)))),
  h("ol", {}, p.schritte.filter(Boolean).map((s) => h("li", {}, s))),
  (p.leichtere_stufen || []).map((s) => h("details", {}, h("summary", {}, `${LEICHTER[s.stufe]}, ${mehr(s.dauer_min, "Minute", "Minuten")}`),
    !stufeBelegt(s) && h("p", { class: "leise" }, "Ohne Beleg. Diese Stufe bleibt offen und geht nicht in den Export."),
    h("ol", {}, s.schritte.map((nr) => h("li", {}, p.schritte[nr - 1], s.pflicht.includes(nr) && h("strong", {}, " Pflicht")))))),
  p.gegenanzeige && h("p", {}, h("strong", {}, "Nicht geeignet: "), p.gegenanzeige),
  p.danach_schwer && h("p", { class: "leise" }, `Danach oft schwer: ${p.danach_schwer.map((x) => SCHWER[x]).join(", ")}. Aus Erfahrung, kein Beleg.`),
  p.einsatz && h("details", {}, h("summary", {}, "Als Alternative und für Coaches"), einsatzText(p.einsatz).map(([name, wert]) => h("p", {}, h("strong", {}, `${name}: `), wert))),
  p.angaben && h("details", {}, h("summary", {}, "Mehr dazu"), angabenText(p.angaben).map(([name, wert]) => h("p", {}, h("strong", {}, `${name}: `), wert))),
  p.hinweis && h("p", { class: "fuss" }, p.hinweis));

// Freiwillige Angaben (KDB-C28 und Lücken aus dem Archiv). Leeres wird nicht gespeichert.
const ANGABE = { beschreibung: "Worum es geht", warum_enthalten: "Warum der Eintrag hier steht", grenzen: "Grenzen", zielzustand: "Geschafft, wenn", kpi: "Was man zählen kann", phasen: "Passt zur Phase", intensitaet: "Anstrengung", kosten: "Kosten", tageszeit: "Tageszeit", abstand: "Abstand", monate: "Monate", regionen: "Regionen", lebenslagen: "Lebenslage", berufe: "Beruf", subdomains: "Thema darunter", zusammenhang: "Hängt zusammen mit", gruppen: "Für bestimmte Gruppen", punkte: "Akupressurpunkte", lehre: "Überlieferte Lehre", grenze: "Nicht belegt daran", dosha: "Dosha", guna: "Guna", tcm: "TCM", pruefen_nach_monaten: "Neu prüfen nach Monaten", strittig: "Strittig" };
const WERT = {
  intensitaet: { leicht: "leicht", mittel: "mittel", hoch: "hoch" }, kosten: { keine: "keine", einmalig: "einmalig", laufend: "laufend" },
  tageszeit: { morgens: "morgens", mittags: "mittags", nachmittags: "nachmittags", abends: "abends" }, monate: Object.fromEntries(["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"].map((m, i) => [i + 1, m])),
  lebenslagen: { schichtarbeit: "Schichtarbeit", kleine_kinder: "kleine Kinder", pflege_von_angehoerigen: "Pflege von Angehörigen", alleinlebend: "alleinlebend", alleinerziehend: "alleinerziehend", ausbildung_oder_studium: "Ausbildung oder Studium", arbeitssuche: "Arbeitssuche", selbststaendig: "selbstständig", viel_unterwegs: "viel unterwegs", ruhestand: "Ruhestand", umzug: "Umzug", trennung: "Trennung" },
  dosha: { vata: "Vata", pitta: "Pitta", kapha: "Kapha" }, guna: { sattva: "Sattva", rajas: "Rajas", tamas: "Tamas" }, lage: { vor: "vor", nach: "nach" }, zu: { schlafen: "dem Schlafen", aufstehen: "dem Aufstehen", essen: "dem Essen", anstrengung: "einer Anstrengung" },
  art: { hilft: "hilft dabei", ergaenzt: "ergänzt es", statt: "geht stattdessen", nicht_zugleich: "nicht zugleich" }, gruppe: { kinder: "Kinder", jugendliche: "Jugendliche", aeltere: "Ältere", schwangere: "Schwangere", einsteiger: "Einsteiger" },
};
const subdomainName = (key) => (S.katalog.subdomains || []).find((x) => x.key === key)?.name || key;
const verweisName = (auf) => { const [art, id] = auf.split(":"); return (art === "modul" ? N.module[id] : S.eintraege.find((e) => e.id === id)?.titel) || id; };
function angabenText(a) {
  const liste = (key, w) => w?.length && [ANGABE[key], w.map((x) => WERT[key][x]).join(", ")], zeit = a.zeitpunkt || {}, t = a.tradition;
  const beleg = (x) => (x.quelle_id ? ` (${x.quelle_id}, ${x.fundstelle})` : " (Startwert ohne Beleg)");
  return [...["strittig", "beschreibung", "warum_enthalten", "grenzen", "zielzustand", "kpi"].map((k) => a[k] && [ANGABE[k], a[k]]),
    a.phasen && [ANGABE.phasen, a.phasen.map((k) => S.katalog.phasen.find((x) => x.key === k).name).join(", ")], a.intensitaet && [ANGABE.intensitaet, a.intensitaet], a.kosten && [ANGABE.kosten, a.kosten],
    liste("tageszeit", zeit.tageszeit), zeit.abstand && [ANGABE.abstand, zeit.abstand.map((x) => `mindestens ${mehr(x.minuten, "Minute", "Minuten")} ${x.lage} ${WERT.zu[x.zu]}${beleg(x)}`).join("; ")],
    liste("monate", a.monate), a.regionen && [ANGABE.regionen, a.regionen.join(", ")], liste("lebenslagen", a.lebenslagen),
    ...["berufe", "subdomains"].map((k) => a[k] && [ANGABE[k], a[k].map(subdomainName).join(", ")]),
    a.zusammenhang && [ANGABE.zusammenhang, a.zusammenhang.map((x) => `${verweisName(x.auf)}, ${WERT.art[x.art]}: ${x.warum}`).join(" ")],
    a.gruppen && [ANGABE.gruppen, a.gruppen.map((x) => `${WERT.gruppe[x.gruppe]}: ${x.anpassung}${beleg(x)}`).join(" ")], a.punkte && [ANGABE.punkte, a.punkte.map((x) => `${x.kennung} in Schritt ${x.schritt}: ${x.lage}`).join(" ")],
    ...(t ? [["Tradition, nicht Forschung", t.lehre], [ANGABE.grenze, t.grenze], liste("dosha", t.dosha), liste("guna", t.guna), t.tcm && [ANGABE.tcm, t.tcm.join(", ")]] : []),
    a.pruefen_nach_monaten && [ANGABE.pruefen_nach_monaten, String(a.pruefen_nach_monaten)]].filter(Boolean);
}
// an: bindet ein Feld an das Protokoll. neu: nach jeder Änderung, die keine Texteingabe ist.
function angabenFormular(p, an, neu) {
  const a = p.angaben || {}, quellen = Object.fromEntries(p.quellen.map((q) => [q.id, q.titel]));
  const leer = (w) => w === null || w === undefined || w === "" || (typeof w === "object" && !Object.keys(w).length);
  const setze = (ziel, k, w) => { if (leer(w)) delete ziel[k]; else ziel[k] = w; if (leer(a)) delete p.angaben; else p.angaben = a; };
  const text = (k, hilfe, ziel = a) => feld(ANGABE[k], an(h("textarea", { rows: 2, maxlength: 400, value: ziel[k] || "" }), (w) => setze(ziel, k, w.trim())), hilfe);
  const haken = (k, werte, ziel = a, danach = () => {}) => h("fieldset", { class: "block" }, h("legend", {}, ANGABE[k]), h("div", { class: "reihe" }, Object.entries(werte).map(([key, name]) => {
    const w = k === "monate" ? +key : key, e = h("input", { type: "checkbox" });
    e.checked = (ziel[k] || []).includes(w);
    e.addEventListener("change", () => { const alt = (ziel[k] || []).filter((x) => x !== w); setze(ziel, k, e.checked ? [...alt, w].sort((x, y) => Object.keys(werte).indexOf(String(x)) - Object.keys(werte).indexOf(String(y))) : alt); danach(); neu(false); });
    return h("label", { class: "haken" }, e, name);
  })));
  const reihe = (k, ziel, vorlage, zeile, danach = () => {}) => h("fieldset", { class: "block" }, h("legend", {}, ANGABE[k]), (ziel[k] || []).map((x, i) => h("div", { class: "block" }, zeile(x), h("div", {}, knopf("Entfernen", "trash-2", () => { setze(ziel, k, ziel[k].filter((_, nr) => nr !== i)); danach(); neu(true); })))),
    h("div", {}, knopf(ANGABE[k], "plus", () => { setze(ziel, k, [...(ziel[k] || []), vorlage()]); danach(); neu(true); })));
  const wahl = (name, x, k, werte, leerText) => feld(name, an(auswahl(werte, x[k], leerText), (w) => (x[k] = w || null), "change"));
  const zeileText = (name, x, k, hilfe) => feld(name, an(h("input", { value: x[k] || "" }), (w) => (x[k] = w.trim() || null)), hilfe);
  const zahl = (name, x, k, max) => feld(name, an(h("input", { type: "number", min: 1, max, inputmode: "numeric", value: x[k] }), (w) => (x[k] = Math.trunc(+w))));
  const beleg = (x) => [wahl("Quelle", x, "quelle_id", quellen, "Ohne Beleg"), zeileText("Fundstelle", x, "fundstelle")];
  const zeit = a.zeitpunkt || {}, mitZeit = () => setze(a, "zeitpunkt", zeit), t = a.tradition || {};
  const sub = S.katalog.subdomains || [], themen = Object.fromEntries(sub.filter((x) => x.area === p.area && !x.key.startsWith("WORK_K")).map((x) => [x.key, x.name])), berufe = Object.fromEntries(sub.filter((x) => x.key.startsWith("WORK_K")).map((x) => [x.key, x.name]));
  const verweise = { ...Object.fromEntries(S.eintraege.filter((e) => e.id !== p.id).map((e) => [`protokoll:${e.id}`, e.titel])), ...Object.fromEntries(S.katalog.module.map((m) => [`modul:${m.key}`, `Modul ${N.module[m.key]}`])) };
  const gruppe = (titel, ...kinder) => h("details", {}, h("summary", {}, titel), h("div", { class: "felder" }, kinder));
  return [
    gruppe("Worum es geht", text("beschreibung"), text("warum_enthalten"), text("grenzen", "Was der Eintrag nicht kann. Gefahren gehören in die Gegenanzeige."), text("zielzustand"), text("kpi")),
    gruppe("Wann und für wen", haken("phasen", Object.fromEntries(S.katalog.phasen.map((x) => [x.key, x.name]))), h("div", { class: "zwei" }, ["intensitaet", "kosten"].map((k) => feld(ANGABE[k], an(auswahl(WERT[k], a[k], "Nicht angegeben"), (w) => setze(a, k, w), "change")))),
      haken("tageszeit", WERT.tageszeit, zeit, mitZeit), reihe("abstand", zeit, () => ({ lage: "vor", zu: "schlafen", minuten: 60, quelle_id: null, fundstelle: null }), (x) => [h("div", { class: "zwei" }, zahl("Minuten mindestens", x, "minuten", 720), wahl("Lage", x, "lage", WERT.lage), wahl("Wovon", x, "zu", WERT.zu)), beleg(x)], mitZeit),
      haken("monate", WERT.monate), feld(ANGABE.regionen, an(h("input", { value: (a.regionen || []).join(", "), placeholder: "DE, DE-BY" }), (w) => setze(a, "regionen", w.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean)))), haken("lebenslagen", WERT.lebenslagen),
      reihe("gruppen", a, () => ({ gruppe: "einsteiger", anpassung: "", quelle_id: p.quellen[0]?.id || "", fundstelle: "" }), (x) => [wahl("Gruppe", x, "gruppe", WERT.gruppe), zeileText("Was für sie anders ist", x, "anpassung", "Wer es gar nicht machen soll, gehört in die Gegenanzeige. Nur die sperrt."), beleg(x)])),
    gruppe("Womit es zusammenhängt", Object.keys(themen).length > 0 && haken("subdomains", themen), Object.keys(berufe).length > 0 && haken("berufe", berufe),
      reihe("zusammenhang", a, () => ({ auf: Object.keys(verweise)[0], art: "hilft", warum: "" }), (x) => [wahl("Womit", x, "auf", verweise), wahl("Wie", x, "art", WERT.art), zeileText("Warum", x, "warum")])),
    gruppe("Tradition", h("p", { class: "leise" }, "Erscheint immer mit dem Hinweis „Tradition, nicht Forschung“. Lehre und Grenze gehören zusammen."),
      ["lehre", "grenze"].map((k) => feld(ANGABE[k], an(h("textarea", { rows: 2, maxlength: 400, value: t[k] || "" }), (w) => { setze(t, k, w.trim()); setze(a, "tradition", t); }))),
      haken("dosha", WERT.dosha, t, () => setze(a, "tradition", t)), haken("guna", WERT.guna, t, () => setze(a, "tradition", t)), feld(ANGABE.tcm, an(h("input", { value: (t.tcm || []).join(", ") }), (w) => { setze(t, "tcm", w.split(",").map((x) => x.trim()).filter(Boolean)); setze(a, "tradition", t); })),
      p.heilkunde_bezug && reihe("punkte", a, () => ({ kennung: "", lage: "", schritt: 1 }), (x) => [zeileText("Kennung, zum Beispiel PC6", x, "kennung"), zeileText("Lage", x, "lage"), zahl("Schritt", x, "schritt", p.schritte.length)])),
    gruppe("Prüfung", feld(ANGABE.pruefen_nach_monaten, an(h("input", { type: "number", min: 1, max: 60, inputmode: "numeric", value: a.pruefen_nach_monaten || "" }), (w) => setze(a, "pruefen_nach_monaten", w ? Math.trunc(+w) : null)), "Nach der Freigabe erinnert die Seite Prüfen daran."), text("strittig", "Solange hier etwas steht, lässt sich der Eintrag nicht freigeben.")),
  ];
}

// Was vorher zu tun ist und was danach schwerfällt (P27).
const SCHWER = { kochen: "Kochen", denken: "Denken", bewegung: "Bewegung", atemuebung_mit_anstrengung: "Atemübung mit Anstrengung", gespraech: "ein Gespräch", einschlafen: "Einschlafen" };
const vorlaufText = (v) => `Vorbereiten, ${{ vorabend: "am Vorabend", gleicher_tag: "am selben Tag", tage_vorher: `${mehr(v.tage, "Tag", "Tage")} vorher` }[v.vorlauf]}, ${mehr(v.dauer_min, "Minute", "Minuten")}`;

// Wann der Eintrag statt eines Reizes passt (P18) und was ein Coach dazu wissen soll.
const EINSATZ = { anregung: "Anregung", ablenkung: "Ablenkung", beruhigung: "Beruhigung", belohnung: "Belohnung", verbindung: "Verbindung", ausruhen: "Ausruhen", naehrung: "Nährung", aktivierend: "aktivierend", beruhigend: "beruhigend", erdend: "erdend", naehrend: "nährend", verbindend: "verbindend", klaerend: "klärend", allein: "allein", zu_zweit: "zu zweit", gruppe: "in der Gruppe", drinnen: "drinnen", draussen: "draußen", ueberall: "überall" };
function einsatzText(e) {
  const liste = (w) => w.map((x) => EINSATZ[x]).join(", ") || "offen", b = e.betreuung;
  return [["Passt, wenn man sucht", liste(e.beduerfnis)], ["Energie", `ab ${e.bereitschaft_min} von 5`], ["Soll sein", liste(e.wirkung)], ["Im Moment nutzbar", e.akut_tauglich ? "Ja" : "Nein"], ["Mit wem", liste(e.sozial)], ["Ort", EINSATZ[e.ort]],
    ...(e.stichworte ? [["Kommt bei diesen Worten", e.stichworte.join(", ")]] : []),
    ...(e.nur_im_weg ? [["Nie von selbst", "nur im gewählten Weg und nach den Sicherheitsfragen"]] : []),
    ...(b ? [["Für Coaches", b.worum], ["Fragen", b.fragen.join(" ")], ["Erster Schritt", b.erster_schritt], ["Woran man es merkt", b.woran], ["Abgeben", b.abgeben], ["Quelle dazu", `${b.quelle_id}, ${b.fundstelle}`]] : [["Für Coaches", "noch kein Betreuungshinweis"]])];
}
// Nimmt einen Schritt heraus und zieht die Nummern in den leichteren Stufen nach.
function ohneSchritt(p, nr) {
  p.schritte.splice(nr - 1, 1);
  const ziehe = (liste) => liste.filter((x) => x !== nr).map((x) => (x > nr ? x - 1 : x));
  for (const s of p.leichtere_stufen || []) { s.schritte = ziehe(s.schritte); s.pflicht = ziehe(s.pflicht); }
}

async function bearbeiten(id, themaId) {
  let p, stand = null, alterName = "Neues Protokoll", neueId = null;
  if (id) {
    ({ protokoll: p, stand } = await api(`protokoll/${id}`));
    alterName = p.titel;
  } else {
    const t = S.themen.find((x) => x.id === themaId && x.offen);
    neueId = t?.id;
    p = { titel: t?.titel || "", area: t?.area || "RHYTHM", modul: t?.modul || null, schritte: ["", ""], dauer_min: 10, haeufigkeit: "", voraussetzung: null, gegenanzeige: null, hinweis: null, quelle: null, evidenz: { herkunft: "forschung", stufe_cebm: null, note: null }, quellen: [], aussagen: [], heilkunde_bezug: false };
  }
  p = structuredClone(p);
  const pflichtsatz = () => {
    const saetze = [p.area === "BODY" && S.saetze.body, (heikel(p.area, p.modul) || p.heilkunde_bezug) && S.saetze.beratung].filter(Boolean);
    return saetze.filter((s) => !(p.hinweis || "").includes(s.replace(/\.$/, "")));
  };
  const app = h("div"), hinweisHilfe = h("span", { class: "leise" }), fehler = h("div"), schritte = h("div", { class: "felder" }), quellen = h("div", { class: "felder" }), aussagen = h("div", { class: "felder" }), leichter = h("div", { class: "felder" }), mittel = h("div", { class: "felder" }), mehrAngaben = h("div", { class: "felder" }), stufen = h("div", { class: "zwei" });
  const zeige = () => {
    app.replaceChildren(vorschau(p));
    const fehlt = pflichtsatz();
    hinweisHilfe.replaceChildren(...(fehlt.length ? [`Pflicht in diesem Bereich: ${fehlt.join(" ")} `, knopf("Einsetzen", "plus", () => { hinweis.value = [hinweis.value.trim(), ...pflichtsatz()].filter(Boolean).join(" "); hinweis.dispatchEvent(new Event("input")); })] : []));
  };
  const an = (e, setze, ereignis = "input") => { e.addEventListener(ereignis, () => { setze(e.value); geaendert = true; zeige(); }); return e; };
  const text = (name, tag = "input", eig = {}) => an(h(tag, { value: p[name] || "", ...eig }), (w) => (p[name] = w.trim() || (["titel", "haeufigkeit"].includes(name) ? "" : null)));
  const hinweis = text("hinweis", "textarea");
  const ort = ortswahl(p.area, p.modul, () => { p.area = ort.a.value; p.modul = ort.m.value || null; geaendert = true; zeigeAngaben(); zeige(); });

  function zeigeSchritte() {
    schritte.replaceChildren(...p.schritte.map((s, i) => h("div", { class: "schritt" }, h("span", {}, `${i + 1}.`), an(h("input", { value: s, "aria-label": `Schritt ${i + 1}` }), (w) => { p.schritte[i] = w; zeigeLeichter(); }),
      p.schritte.length > 1 && h("button", { type: "button", class: "rund", "aria-label": `Schritt ${i + 1} entfernen`, onclick: () => { ohneSchritt(p, i + 1); geaendert = true; zeigeSchritte(); zeigeLeichter(); zeige(); } }, sym("trash-2")))),
    h("div", {}, knopf("Schritt", "plus", () => { p.schritte.push(""); zeigeSchritte(); zeigeLeichter(); schritte.querySelectorAll("input")[p.schritte.length - 1].focus(); })));
  }
  function zeigeStufen() {
    stufen.replaceChildren(feld("Herkunft", an(auswahl(HERKUNFT, p.evidenz.herkunft), (w) => { p.evidenz = { herkunft: w, stufe_cebm: null, note: null }; zeigeStufen(); }, "change")));
    if (p.evidenz.herkunft === "forschung") stufen.append(
      feld("Stufe (Oxford)", an(auswahl(STUFE, p.evidenz.stufe_cebm, "Noch offen"), (w) => (p.evidenz.stufe_cebm = w ? +w : null), "change")),
      feld("Note", an(auswahl(NOTE, p.evidenz.note, "Noch offen"), (w) => (p.evidenz.note = w || null), "change")));
  }
  function zeigeQuellen() {
    const frei = S.quellen.filter((q) => !p.quellen.some((x) => x.id === q.id));
    const wahl = auswahl(Object.fromEntries(frei.map((q) => [q.id, q.titel])), "", "Quelle aus der Sammlung wählen");
    wahl.setAttribute("aria-label", "Quelle übernehmen");
    wahl.addEventListener("change", () => { p.quellen.push(structuredClone(frei.find((q) => q.id === wahl.value))); geaendert = true; zeigeQuellen(); zeigeAussagen(); zeigeLeichter(); zeigeAngaben(); });
    quellen.replaceChildren(...p.quellen.map((q) => h("div", { class: "block" }, quellKopf(q), h("div", {}, knopf("Entfernen", "trash-2", () => { p.quellen = p.quellen.filter((x) => x !== q); if (!p.quellen.length) p.quelle = null; geaendert = true; zeigeQuellen(); zeigeAussagen(); zeigeLeichter(); zeigeAngaben(); })))),
      frei.length ? wahl : h("p", { class: "leise" }, "Keine weitere Quelle in der Sammlung."), h("p", { class: "leise" }, "Neue Quellen erfasst du im Menü unter Quellen. Speichere vorher diesen Entwurf."));
  }
  function zeigeAussagen() {
    const namen = Object.fromEntries(p.quellen.map((q) => [q.id, q.titel]));
    aussagen.replaceChildren(...p.aussagen.map((a, i) => {
      const claim = feld("Claim-Kennung im EU-Register", an(h("input", { value: a.claim_kennung || "", placeholder: "EFSA-Q-2008-323" }), (w) => { if (w.trim()) a.claim_kennung = w.trim(); else delete a.claim_kennung; }));
      const zeigeClaim = () => (claim.hidden = !(a.ernaehrung || domainVon(p.modul) === "NUTRITION_METABOLISM" || a.claim_kennung));
      const haken = h("input", { type: "checkbox", onchange: () => { a.ernaehrung = haken.checked; geaendert = true; zeigeClaim(); } });
      haken.checked = !!a.ernaehrung;
      const dagegen = h("input", { type: "checkbox", onchange: () => { if (dagegen.checked) a.gegenbeleg = true; else delete a.gegenbeleg; geaendert = true; } });
      dagegen.checked = !!a.gegenbeleg;
      ort.m.addEventListener("change", zeigeClaim);
      zeigeClaim();
      return h("div", { class: "block" }, feld(`Aussage ${i + 1}`, an(h("textarea", { value: a.text }), (w) => (a.text = w.trim()))),
        feld("Quelle", an(auswahl(namen, a.quelle_id in namen ? a.quelle_id : "", "Bitte wählen"), (w) => (a.quelle_id = w), "change")),
        feld("Fundstelle", an(h("textarea", { value: a.fundstelle }), (w) => (a.fundstelle = w.trim())), "Wörtliches Zitat oder Abschnitt, höchstens zwei Sätze."),
        h("label", { class: "haken" }, haken, "Aussage über Ernährung"), h("label", { class: "haken" }, dagegen, "Spricht gegen den Eintrag oder schränkt ihn ein"), claim,
        h("div", {}, knopf("Entfernen", "trash-2", () => { p.aussagen.splice(i, 1); geaendert = true; zeigeAussagen(); })));
    }), h("div", {}, knopf("Aussage", "plus", () => { p.aussagen.push({ text: "", quelle_id: p.quellen.length === 1 ? p.quellen[0].id : "", fundstelle: "" }); geaendert = true; zeigeAussagen(); })));
  }
  // Ein Pflichtschritt gilt für alle Stufen, deshalb wird er in jeder gesetzt.
  function zeigeLeichter() {
    const liste = p.leichtere_stufen || [], namen = Object.fromEntries(p.quellen.map((q) => [q.id, q.titel]));
    const setze = (s, feldname, nr, dabei) => (s[feldname] = [...s[feldname].filter((x) => x !== nr), ...(dabei ? [nr] : [])].sort((a, b) => a - b));
    const neu = () => { geaendert = true; zeigeLeichter(); zeige(); };
    leichter.replaceChildren(...liste.map((s) => h("fieldset", { class: "block" }, h("legend", {}, LEICHTER[s.stufe]),
      feld("Dauer dieser Stufe in Minuten", an(h("input", { type: "number", min: 1, inputmode: "numeric", value: s.dauer_min }), (w) => (s.dauer_min = Math.trunc(+w)))),
      p.schritte.map((text, i) => {
        const nr = i + 1, dabei = h("input", { type: "checkbox" }), pflicht = h("input", { type: "checkbox" });
        dabei.checked = s.schritte.includes(nr);
        pflicht.checked = s.pflicht.includes(nr);
        dabei.disabled = pflicht.checked;
        dabei.addEventListener("change", () => { setze(s, "schritte", nr, dabei.checked); neu(); });
        pflicht.addEventListener("change", () => { liste.forEach((x) => { setze(x, "pflicht", nr, pflicht.checked); if (pflicht.checked) setze(x, "schritte", nr, true); }); neu(); });
        return h("div", { class: "zwei" }, h("label", { class: "haken" }, dabei, `${nr}. ${text || "Noch leer"}`), h("label", { class: "haken" }, pflicht, `Schritt ${nr} ist Pflicht`));
      }),
      feld("Quelle der Stufe", an(auswahl(namen, s.quelle_id in namen ? s.quelle_id : "", "Noch offen"), (w) => (s.quelle_id = w || null), "change")),
      feld("Fundstelle der Stufe", an(h("textarea", { value: s.fundstelle || "" }), (w) => (s.fundstelle = w.trim() || null)), "Welche Stelle der Quelle trägt die kürzere Fassung? Ohne Quelle und Fundstelle bleibt die Stufe offen und geht nicht in den Export."),
      h("div", {}, knopf("Stufe entfernen", "trash-2", () => { p.leichtere_stufen = liste.filter((x) => x !== s); if (!p.leichtere_stufen.length) delete p.leichtere_stufen; neu(); })))),
    h("div", { class: "reihe" }, Object.entries(LEICHTER).filter(([key]) => !liste.some((s) => s.stufe === key)).map(([key, name]) => knopf(name, "plus", () => {
      const pflicht = [...(liste[0]?.pflicht || [])];
      p.leichtere_stufen = [...liste, { stufe: key, schritte: [...pflicht], pflicht, dauer_min: Math.max(1, Math.floor(p.dauer_min / (key === "leichter" ? 2 : 4))), quelle_id: null, fundstelle: null }].sort((a) => (a.stufe === "leichter" ? -1 : 1));
      neu();
    }))));
  }
  // Die Kennung folgt dem Namen, bis etwas Gespeichertes da ist. Gleicher Name heißt gleiche Kennung.
  function zeigeMittel() {
    const liste = p.mittel || [], neu = () => { if (!liste.length) delete p.mittel; geaendert = true; zeigeMittel(); zeige(); };
    const kennung = (t) => t.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    mittel.replaceChildren(...liste.map((m, i) => {
      const haken = (gesetzt, tu) => { const e = h("input", { type: "checkbox", onchange: () => tu(e.checked) }); e.checked = gesetzt; return e; };
      return h("fieldset", { class: "block" }, h("legend", {}, m.titel || `Nötig ${i + 1}`),
        h("div", { class: "zwei" }, feld("Name", an(h("input", { value: m.titel, placeholder: "Matte" }), (w) => { m.titel = w.trim(); m.id = kennung(w); })), feld("Art", an(auswahl(MITTEL, m.art), (w) => (m.art = w), "change"))),
        h("details", { open: !m.domains.length }, h("summary", {}, `Dient ${mehr(m.domains.length, "Domain", "Domains")}`), S.katalog.areas.map(({ key: a }) => h("div", {}, h("strong", {}, N.areas[a]), S.katalog.domains.filter((d) => d.area === a).map(({ key, name }) => h("label", { class: "haken" }, haken(m.domains.includes(key), (dabei) => { m.domains = dabei ? [...m.domains, key] : m.domains.filter((x) => x !== key); geaendert = true; }), name))))),
        h("label", { class: "haken" }, haken(m.pflicht, (w) => { m.pflicht = w; if (!w) m.ersatz = null; neu(); }), "Ohne das geht es nicht"),
        m.pflicht && feld("Ersatz", an(h("input", { value: m.ersatz || "", placeholder: "Ein Teppich" }), (w) => (m.ersatz = w.trim() || null)), "Was tut es auch? Leer heißt: nichts."),
        h("div", {}, knopf("Entfernen", "trash-2", () => { liste.splice(i, 1); neu(); })));
    }), h("div", {}, knopf("Etwas Nötiges", "plus", () => { p.mittel = [...liste, { id: "", titel: "", art: "geraet", domains: [domainVon(p.modul)].filter(Boolean), pflicht: true, ersatz: null }]; geaendert = true; zeigeMittel(); })));
  }
  // Aufgeklappte Gruppen bleiben beim Neuzeichnen offen.
  function zeigeAngaben() {
    const offen = [...mehrAngaben.children].map((d) => d.open);
    mehrAngaben.replaceChildren(...angabenFormular(p, an, (zeichnen) => { geaendert = true; if (zeichnen) zeigeAngaben(); zeige(); }));
    offen.forEach((o, i) => (mehrAngaben.children[i].open = o));
  }
  const heil = h("input", { type: "checkbox", onchange: () => { p.heilkunde_bezug = heil.checked; geaendert = true; zeigeAngaben(); zeige(); } });
  heil.checked = p.heilkunde_bezug;
  zeigeSchritte(); zeigeStufen(); zeigeQuellen(); zeigeAussagen(); zeigeLeichter(); zeigeMittel(); zeigeAngaben(); zeige();
  const form = h("form", { novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    const daten = structuredClone(p);
    for (let nr = daten.schritte.length; nr > 0; nr--) if (!daten.schritte[nr - 1].trim()) ohneSchritt(daten, nr);
    daten.schritte = daten.schritte.map((s) => s.trim());
    if (neueId) daten.id = neueId;
    const r = await versuche(fehler, "Der Entwurf wurde noch nicht gespeichert", () => api("speichern", { protokoll: daten, stand }));
    if (!r) return;
    geaendert = false;
    melde("Entwurf gespeichert");
    location.hash = `#/eintrag/${r.id}`;
  } },
  h("section", { class: "karte" }, h("h2", {}, "Grundlagen"), feld("Titel", text("titel")), h("div", { class: "zwei" }, ort.felder), h("div", { class: "zwei" }, feld("Dauer in Minuten", an(h("input", { type: "number", min: 1, inputmode: "numeric", value: p.dauer_min }), (w) => (p.dauer_min = Math.trunc(+w)))), feld("Häufigkeit", text("haeufigkeit", "input", { placeholder: "jeden Morgen" })))),
  h("section", { class: "karte" }, h("h2", {}, "Schritte"), schritte),
  h("section", { class: "karte", id: "leichter" }, h("h2", {}, "Leichter an schweren Tagen"), h("p", { class: "leise" }, "Für Tage mit wenig Kraft. Eine Stufe lässt Schritte weg, Pflichtschritte bleiben immer."), leichter),
  h("section", { class: "karte", id: "mittel" }, h("h2", {}, "Was man braucht"), h("p", { class: "leise" }, "Dinge, Orte, Menschen, Wissen oder Geld. Die Apps schlagen zuerst vor, wofür jemand alles hat. Hake an, wofür sie hier gebraucht wird, nicht alles, wozu sie sonst noch taugt."), mittel),
  h("section", { class: "karte" }, h("h2", {}, "Sicherheit"), feld("Voraussetzung", text("voraussetzung")), feld("Gegenanzeige", text("gegenanzeige"), "Für wen passt das nicht? Pflicht im Bereich Körper."), h("div", { class: "felder" }, feld("Hinweis", hinweis), hinweisHilfe), h("label", { class: "haken" }, heil, "Berührt Heilkunde: Krankheit, Medikamente, Schwangerschaft, Wirkdosis")),
  h("section", { class: "karte" }, h("h2", {}, "Evidenz"), stufen),
  h("section", { class: "karte" }, h("h2", {}, "Quellen"), quellen),
  h("section", { class: "karte" }, h("h2", {}, "Aussagen mit Fundstelle"), aussagen),
  h("section", { class: "karte", id: "angaben" }, h("h2", {}, "Weitere Angaben"), h("p", { class: "leise" }, "Alles hier ist freiwillig. Lass leer, was du nicht weißt."), mehrAngaben),
  fehler, h("div", { class: "reihe" }, h("button", { class: "haupt" }, sym("check"), "Entwurf speichern"), h("a", { class: "knopf", href: id ? `#/eintrag/${id}` : "#/" }, "Abbrechen")));
  return [kopf(id ? "Protokoll bearbeiten" : "Neues Protokoll", id && alterName), h("div", { class: "teilung" }, form, h("aside", { class: "felder" }, h("h2", {}, "Vorschau wie in der App"), app))];
}

function alsText(feldname, w) {
  if (w === null || w === undefined || w === "") return "leer";
  if (feldname === "area") return N.areas[w] || w;
  if (feldname === "modul") return N.module[w] || w;
  if (feldname === "status") return STATUS[w];
  if (feldname === "schritte") return w.map((s, i) => `${i + 1}. ${s}`).join("\n");
  if (feldname === "leichtere_stufen") return w.map((s) => `${LEICHTER[s.stufe]}, ${mehr(s.dauer_min, "Minute", "Minuten")}: Schritte ${s.schritte.join(", ")}, Pflicht ${s.pflicht.join(", ")}\n${stufeBelegt(s) ? `Fundstelle: ${s.fundstelle}\nQuelle: ${s.quelle_id}` : "Ohne Beleg"}`).join("\n\n");
  if (feldname === "mittel") return w.map((m) => `${mittelText(m)}: ${m.domains.map((d) => S.katalog.domains.find((x) => x.key === d).name).join(", ")}`).join("\n");
  if (feldname === "vorbereitung") return `${vorlaufText(w)}: ${w.schritte.join(" ")}`;
  if (feldname === "danach_schwer") return w.map((x) => SCHWER[x]).join(", ");
  if (feldname === "angaben") return angabenText(w).map(([name, wert]) => `${name}: ${wert}`).join("\n");
  if (feldname === "einsatz") return einsatzText(w).map(([name, wert]) => `${name}: ${wert}`).join("\n");
  if (feldname === "evidenz") return [HERKUNFT[w.herkunft], w.stufe_cebm && `Stufe ${w.stufe_cebm}`, w.note && `Note ${w.note}`].filter(Boolean).join(", ");
  if (feldname === "quellen") return w.map((q) => `${q.titel}\n${q.kennung.wert}, ${LIZENZ[q.lizenz]}, ${NUTZUNG[q.nutzung]}`).join("\n\n") || "leer";
  if (feldname === "aussagen") return w.map((a) => `${a.text}\nFundstelle: ${a.fundstelle}\nQuelle: ${a.quelle_id}${a.claim_kennung ? `\nClaim: ${a.claim_kennung}` : ""}${a.gegenbeleg ? "\nSpricht dagegen" : ""}`).join("\n\n") || "leer";
  return typeof w === "boolean" ? (w ? "Ja" : "Nein") : String(w);
}
function vergleich(verlauf) {
  const namen = Object.fromEntries(verlauf.map((r, i) => [i, `${i + 1}. ${r.nr === "offen" ? "Offener Entwurf" : `${STATUS[r.protokoll.status]} ${r.protokoll.version}`}`]));
  const links = auswahl(namen, verlauf.length - 2), rechts = auswahl(namen, verlauf.length - 1), tafel = h("div");
  const zeige = () => {
    const [a, b] = [verlauf[links.value].protokoll, verlauf[rechts.value].protokoll];
    const anders = Object.keys(FELD).filter((f) => alsText(f, a[f]) !== alsText(f, b[f]));
    tafel.replaceChildren(anders.length ? h("table", { class: "vergleich" }, h("thead", {}, h("tr", {}, h("th", {}, "Feld"), h("th", {}, namen[links.value]), h("th", {}, namen[rechts.value]))),
      h("tbody", {}, anders.map((f) => h("tr", {}, h("th", {}, FELD[f]), h("td", { class: "alt", "data-stand": namen[links.value] }, alsText(f, a[f])), h("td", { class: "neu", "data-stand": namen[rechts.value] }, alsText(f, b[f])))))) : h("p", { class: "leise" }, "Diese beiden Stände haben denselben Inhalt."));
  };
  links.addEventListener("change", zeige);
  rechts.addEventListener("change", zeige);
  zeige();
  return h("section", { class: "karte", id: "vergleich" }, h("h2", {}, sym("git-compare"), " Stände vergleichen"), h("div", { class: "zwei" }, feld("Vorher", links), feld("Nachher", rechts)), tafel);
}
function unterschrift() {
  const name = h("input", { required: true, autocomplete: "name" }), tag = h("input", { type: "date", required: true, value: heute(), max: heute() });
  return { felder: h("div", { class: "zwei" }, feld("Name", name), feld("Datum", tag)), werte: () => ({ name: name.value, datum: tag.value }) };
}

// Ein Wortmuster findet nicht jeden Satz. Deshalb antwortet bei jeder Freigabe ein Mensch.
function atemfrage(text) {
  const w = auswahl({ nein: "Nein", ja: "Ja" }, "", "Bitte wählen");
  return { felder: feld("Luft anhalten oder schnell atmen?", w, text), wert: () => ({ luftanhalten: { ja: true, nein: false }[w.value] ?? null }) };
}

const nachher = async (r, text) => { if (r) { await neuLaden(); melde(text); } };
function aktion(titel, erklaerung, felder, knopftext, symbol, fehlertitel, tue) {
  const fehler = h("div");
  return h("form", { class: "karte", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); versuche(fehler, fehlertitel, tue); } }, h("h2", {}, titel), erklaerung && h("p", { class: "leise" }, erklaerung), felder, fehler, h("div", {}, h("button", { class: "haupt" }, sym(symbol), knopftext)));
}

// Stufe je Eintrag, Grundpfeiler je Bereich. Eine Stufe empfiehlt nur, sie sperrt nichts.
const LERNSTUFE = { einstieg: "Grundlage", mittel: "Vertiefung", fortgeschritten: "Fortgeschritten" };
function stufenwahl(id, stufe) {
  const fehler = h("div"), wahl = auswahl(LERNSTUFE, stufe || "", "Bitte wählen");
  wahl.addEventListener("change", () => wahl.value && versuche(fehler, "Die Stufe wurde nicht gespeichert", async () => nachher(await api("stufe", { pid: id, stufe: wahl.value }), "Stufe gespeichert")));
  return h("section", { class: "karte", id: "stufe" }, feld("Stufe", wahl, "Was sollte man können, bevor das passt? Eine Empfehlung, nie eine Sperre."), fehler);
}
function stufen() {
  const { tabelle, bereiche, fehler } = S.stufen;
  return [
    kopf("Stufen", "Was es je Bereich und Stufe schon gibt und was fehlt. Die Apps schlagen davon höchstens einen nächsten Schritt vor."),
    fehler.length > 0 && fehlerbox(fehler, "Die Stufen sind nicht lesbar"),
    bereiche.map((b) => {
      const u = unterschrift(), zeilen = tabelle.filter((z) => z.area === b.area);
      return h("section", { class: "karte", id: `stufen-${b.area}` }, h("h2", {}, sym(AREA_SYMBOL[b.area]), " ", N.areas[b.area]),
        h("h3", {}, "Grundpfeiler"), h("ul", { class: "liste" }, b.grundpfeiler.map((g) => h("li", {}, h("div", { class: "weit" }, h("strong", {}, g.kurz), ": ", h("a", { href: `#/eintrag/${g.auf.split(":")[1]}` }, g.titel), h("p", { class: "leise" }, g.test)), marker(`trägt ab ${g.massstab.tage} von ${g.massstab.von}`)))),
        zeilen.map((z) => h("div", {}, h("h3", {}, LERNSTUFE[z.stufe]), z.wege.length ? h("ul", { class: "liste" }, z.wege.map((w) => h("li", {}, h("div", { class: "weit" }, w.titel), w.heilkunde_bezug ? marker("Heilkunde, gesperrt", "shield-alert", "warn") : marker(STATUS[w.status], w.status === "geprueft" ? "check" : "file-text", w.status === "geprueft" ? "gut" : "offen"))))
          : h("p", {}, marker("Hier fehlt noch ein Weg", "triangle-alert", "warn")))),
        b.status === "geprueft" ? h("p", {}, marker(`Grundpfeiler freigegeben von ${b.geprueft_von}, ${datum(b.geprueft_am)}`, "check", "gut"))
          : h("details", {}, h("summary", {}, "Grundpfeiler freigeben"), aktion("Grundpfeiler freigeben", "Gilt für genau diese Auswahl. Die Zahlen sind Startwerte zum Ausprobieren, keine belegten Grenzen.", u.felder, "Freigeben", "check", "Die Freigabe wurde abgelehnt", async () => nachher(await api("grundpfeiler_freigabe", { area: b.area, stand: b.stand, ...u.werte() }), "Grundpfeiler freigegeben"))));
    }),
  ];
}

// Gegenanzeigen als Sperren. Nichts ist vorausgewählt: Ungeprüft darf nie wie "keine Gegenanzeige" aussehen.
const EINHEIT = { belastung: "Belastung für den Körper", neutral: "Neutral", yin: "Ruhig, für den Abend", freude: "Freude" };
const FAMILIE = { atem: "Atem", bewegung: "Bewegung", erdung: "Erdung", kraft: "Kraft", mobilitaet: "Beweglichkeit", ordnung: "Ordnung", schlaf: "Schlaf", schreiben: "Schreiben", spiel: "Spiel", yoga: "Yoga" };
function sperren(d) {
  const p = d.protokoll, g = d.sperren, u = unterschrift();
  if (p.status === "zurueckgezogen") return null;
  const haken = Object.entries(S.sperren).map(([key, name]) => [key, name, h("input", { type: "checkbox" })]);
  const keine = h("input", { type: "checkbox" }), grund = h("textarea");
  const art = auswahl(EINHEIT, "", "Bitte wählen"), familie = auswahl(FAMILIE, "", "Bitte wählen"), indirekt = h("input", { type: "checkbox" });
  const alternative = auswahl(Object.fromEntries(S.eintraege.filter((e) => e.id !== p.id).map((e) => [e.id, e.titel])), "", "Keine");
  const sekunden = p.schritte.map((s, i) => h("input", { type: "number", min: 1, inputmode: "numeric", "aria-label": `Sekunden für Schritt ${i + 1}` }));
  // Je Teil des Textes die Schlüssel, nach denen SOV fragt. Der Wortabgleich schlägt nur vor und setzt nie ein Häkchen.
  const FELDNAME = { gegenanzeige: "Gegenanzeige", hinweis: "Hinweis", voraussetzung: "Voraussetzung" };
  const teile = d.gegenanzeigen.map((t) => {
    const wahl = new Map(), ort = h("div", { class: "felder" });
    const dazu = (key, an) => {
      if (wahl.has(key)) return;
      const x = h("input", { type: "checkbox" }), s = S.schluessel[key];
      x.checked = an;
      wahl.set(key, x);
      ort.append(h("label", { class: "haken" }, x, h("span", {}, s.name, h("span", { class: "leise" }, s.frage ? ` SOV fragt: ${s.frage}` : " Sperre beim Einrichten des Ziels"))));
    };
    t.vorschlag.forEach((key) => dazu(key, false));
    const mehrere = auswahl(Object.fromEntries(Object.entries(S.schluessel).map(([key, s]) => [key, s.name])), "", "Anderen Schlüssel wählen");
    mehrere.setAttribute("aria-label", `Schlüssel für ${t.text}`);
    mehrere.addEventListener("change", () => { if (mehrere.value) { dazu(mehrere.value, true); wahl.get(mehrere.value).checked = true; mehrere.value = ""; } });
    return { ansicht: h("div", { class: "block" }, h("h3", {}, t.text), h("p", { class: "leise" }, `Aus: ${FELDNAME[t.feld]}`),
      t.sov_sperrt && h("div", { class: "hinweis" }, sym("shield-alert"), ` Bleibt in SOV auch mit Häkchen gesperrt. ${t.sov_sperrt}.`), ort, mehrere), werte: () => ({ feld: t.feld, text: t.text, schluessel: [...wahl].filter(([, x]) => x.checked).map(([key]) => key) }) };
  });
  const wartet = d.fachpruefung && !p.fachfreigabe_von;
  const tue = async () => {
    const zuordnung = teile.map((t) => t.werte());
    const sperre = [...new Set([...haken.filter(([, , x]) => x.checked).map(([key]) => key), ...zuordnung.flatMap((t) => t.schluessel).filter((key) => key in S.sperren)])];
    if (keine.checked === sperre.length > 0) throw { fehler: ["Bitte entweder Sperren wählen oder „Keine davon“"] };
    if (!art.value || !familie.value) throw { fehler: ["Bitte Art und Familie wählen"] };
    if (sekunden.some((x) => x.value) && !sekunden.every((x) => x.value)) throw { fehler: ["Sekunden für jeden Schritt oder für keinen"] };
    await nachher(await api("sperren_pruefen", { pid: p.id, stand: d.stand, ...u.werte(), sperre, begruendung: grund.value, art: art.value, familie: familie.value, alternative: alternative.value || null, schritt_sekunden: sekunden.filter((x) => x.value).map((x) => +x.value), indirekt: indirekt.checked, zuordnung }), "Prüfung der Gegenanzeigen gespeichert");
  };
  return h("section", { class: "karte", id: "sperren" }, h("h2", {}, "Gegenanzeigen für die App"),
    g ? [h("p", {}, marker(g.sperre.length ? `Gesperrt bei: ${g.sperre.map((s) => S.sperren[s]).join(", ")}` : "Geprüft, keine Sperre nötig", g.sperre.length ? "shield-alert" : "check", g.sperre.length ? "warn" : "gut")),
      h("p", { class: "leise" }, `Geprüft von ${g.geprueft_von} am ${datum(g.geprueft_am)}.${g.begruendung ? ` ${g.begruendung}` : ""}`)]
      : [h("p", {}, marker("Nicht geprüft, in SOV gesperrt", "shield-alert", "warn")), h("p", { class: "leise" }, `Grund: ${d.sperren_grund}.`)],
    [...d.sperren_offen, ...d.sov_gruende].length > 0 && h("div", { class: "hinweis" }, h("strong", {}, sym("shield-alert"), " Bleibt in SOV gesperrt"), [...d.sperren_offen, ...d.sov_gruende].map((t) => h("p", {}, `${t}.`))),
    g && d.gegenanzeigen.some((t) => t.schluessel.length) && h("ul", {}, d.gegenanzeigen.filter((t) => t.schluessel.length).map((t) => h("li", {}, `${t.text}: ${t.schluessel.map((key) => S.schluessel[key].name).join(", ")}`))),
    p.gegenanzeige && h("p", {}, h("strong", {}, "Text im Protokoll: "), p.gegenanzeige),
    wartet ? h("p", { class: "leise" }, "Heikler Bereich: Erst die Fachfreigabe, danach prüft dieselbe Fachperson hier.")
      : h("details", {}, h("summary", {}, g ? "Neu prüfen" : "Gegenanzeigen prüfen"), aktion("Bei welchen Beschwerden soll die App sperren?", "Nach diesen sechs fragt SOV beim Einrichten eines Ziels.", [
        haken.map(([, name, x]) => h("label", { class: "haken" }, x, name)), h("label", { class: "haken" }, keine, "Keine davon"),
        teile.length > 0 && [h("h3", {}, "Welche Frage passt zu welchem Teil?"), h("p", { class: "leise" }, "Setz nur Häkchen, wenn ein Nein auf die Frage den Teil wirklich ausschließt. Ohne Häkchen bleibt der Eintrag in SOV gesperrt."), teile.map((t) => t.ansicht)],
        feld("Begründung", grund, "Pflicht, wenn keine Sperre nötig ist."),
        h("div", { class: "zwei" }, feld("Art", art), feld("Familie", familie), feld("Alternative bei Sperre", alternative)),
        h("details", {}, h("summary", {}, "Sekunden je Schritt"), h("div", { class: "felder" }, p.schritte.map((s, i) => feld(s, sekunden[i])))),
        p.evidenz.herkunft === "forschung" && h("label", { class: "haken" }, indirekt, "Die Studien haben etwas Ähnliches geprüft, nicht genau diese Übung"), u.felder],
      "Prüfung speichern", "shield-alert", "Die Prüfung wurde nicht gespeichert", tue)));
}

async function eintrag(id, stichprobe) {
  const d = await api(`protokoll/${id}`);
  const p = d.protokoll;
  const fach = unterschrift(), frei = unterschrift(), zurueck = unterschrift(), grund = h("textarea", { required: true }), atem = atemfrage("Kommt das in einem Schritt vor? Mit Ja geht die Freigabe nur, wenn der Eintrag nie von selbst vorgeschlagen wird.");
  const fachFehlt = d.fachpruefung && !p.fachfreigabe_von;
  const andere = d.freigabe_fehler.filter((f) => !(fachFehlt && /fachfreigabe_/.test(f)));
  const ohneQuelle = p.aussagen.filter((a) => !p.quellen.some((q) => q.id === a.quelle_id));
  const zitat = (a) => h("blockquote", {}, h("p", {}, h("strong", {}, `Aussage ${p.aussagen.indexOf(a) + 1}: `), a.fundstelle || "Fundstelle fehlt"), a.claim_kennung && h("p", { class: "leise" }, `EU-Register: ${a.claim_kennung}`));

  let handeln;
  if (stichprobe) {
    const fehler = h("div"), s = S.stichproben.find((x) => x.id === stichprobe), schon = s?.gelesen[id];
    handeln = h("section", { class: "karte" }, h("h2", {}, "Stichprobe"), h("p", {}, schon ? "Du hast diesen Eintrag schon gelesen." : "Schritte, Aussagen und Fundstellen gelesen? Dann bestätige das hier."), fehler,
      h("div", { class: "reihe" }, !schon && knopf("Vollständig gelesen", "check", () => versuche(fehler, "Das ging nicht", async () => { await api("stichprobe_gelesen", { sid: stichprobe, pid: id }); location.hash = "#/pruefen"; melde("Als gelesen gespeichert"); }), "haupt"), h("a", { class: "knopf", href: "#/pruefen" }, "Zurück zur Stichprobe")));
  } else {
    handeln = [
      d.entwurf && andere.length > 0 && h("div", { class: "hinweis" }, h("strong", {}, sym("list-checks"), " Vor der Freigabe noch offen"), h("ul", {}, andere.map((f) => h("li", {}, klartext(f))))),
      d.entwurf && fachFehlt && h("div", { class: "hinweis" }, h("strong", {}, sym("shield-alert"), " Heikler Bereich"), h("p", {}, "Bleibt Entwurf, bis eine Fachperson mit passender Ausbildung freigibt. Danach folgt die normale Freigabe durch eine zweite Person.")),
      d.entwurf && d.fachpruefung && p.fachfreigabe_von && h("p", {}, marker(`Fachfreigabe: ${p.fachfreigabe_von}, ${datum(p.fachfreigabe_am)}`, "check", "gut")),
      d.entwurf && fachFehlt && h("details", { class: "karte" }, h("summary", {}, "Ich bin die Fachperson"), aktion("Fachfreigabe", "Nur mit passender Ausbildung. Eine Änderung am Entwurf hebt sie wieder auf.", fach.felder, "Fachlich freigeben", "shield-alert", "Die Fachfreigabe wurde abgelehnt", async () => nachher(await api("fachfreigabe", { pid: id, stand: d.stand, ...fach.werte() }), "Fachfreigabe gespeichert"))),
      d.entwurf && aktion("Freigeben", "Danach erscheint der Eintrag im nächsten Export. Nur ein Mensch gibt frei.", [atem.felder, frei.felder], "Freigeben", "check", "Die Freigabe wurde abgelehnt", async () => { const r = await api("freigabe", { pid: id, stand: d.stand, ...atem.wert(), ...frei.werte() }); await nachher(r, `Freigegeben als Version ${r.version}`); }),
      d.gueltig?.status === "geprueft" && h("details", { class: "karte" }, h("summary", {}, `Version ${d.gueltig.version} zurückziehen`), aktion("Zurückziehen", "Der Eintrag bleibt mit diesem Status im Export, damit die Apps ihn ausblenden.", [zurueck.felder, feld("Grund", grund)], "Zurückziehen", "undo-2", "Der Rückzug wurde abgelehnt", async () => nachher(await api("rueckzug", { pid: id, grund: grund.value, ...zurueck.werte() }), "Zurückgezogen"))),
    ];
  }
  const g = d.gueltig;
  return [
    kopf(p.titel, ortsname(p), d.entwurf ? marker("Entwurf", "file-text", "offen") : marker(`${STATUS[p.status]}, Version ${p.version}`, p.status === "geprueft" ? "check" : "undo-2", p.status === "geprueft" ? "gut" : ""), !stichprobe && h("a", { class: "knopf", href: `#/bearbeiten/${id}` }, sym("pencil"), d.entwurf ? "Bearbeiten" : "Neuer Entwurf")),
    g && h("p", { class: "leise" }, g.status === "geprueft" ? `Version ${g.version} freigegeben von ${g.geprueft_von} am ${datum(g.geprueft_am)}${g.freigabe_art === "stichprobe" ? ", per Stichprobe" : ""}.` : `Zurückgezogen von ${g.zurueckgezogen_von} am ${datum(g.zurueckgezogen_am)}. Grund: ${g.rueckzug_grund || "nicht angegeben"}`),
    h("div", { class: "teilung" },
      h("section", { class: "karte" }, h("h2", {}, "Entwurf"), vorschau(p), h("h3", {}, "Aussagen"), p.aussagen.length ? h("ol", { class: "felder" }, p.aussagen.map((a, i) => h("li", { class: "schritt" }, h("strong", {}, `${i + 1}.`), h("div", {}, a.text, a.gegenbeleg && h("div", {}, marker("Spricht dagegen", "triangle-alert", "warn")))))) : h("p", { class: "leise" }, "Noch keine Aussage."), h("p", { class: "leise" }, `Evidenz: ${alsText("evidenz", p.evidenz)}`)),
      h("section", { class: "karte" }, h("h2", {}, "Quellen und Fundstellen"),
        p.quellen.length ? h("ul", { class: "liste" }, p.quellen.map((q) => h("li", {}, h("div", { class: "weit felder" }, quellKopf(q), p.aussagen.filter((a) => a.quelle_id === q.id).map(zitat))))) : h("p", { class: "leise" }, p.quelle ? `Nur als Text: ${p.quelle}` : "Noch keine Quelle."),
        ohneQuelle.length > 0 && h("div", { class: "felder" }, h("h3", {}, "Aussagen ohne Quelle"), ohneQuelle.map(zitat)))),
    !stichprobe && stufenwahl(id, d.stufe),
    handeln,
    !stichprobe && sperren(d),
    !stichprobe && d.verlauf.length > 1 && vergleich(d.verlauf),
  ];
}

function pruefen() {
  const offen = S.eintraege.filter((e) => e.entwurf), faellig = S.eintraege.filter((e) => e.pruefen_bis && e.pruefen_bis <= heute());
  const fachlich = offen.filter((e) => e.heikel), bereit = offen.filter((e) => !e.heikel && !e.freigabe_fehler.length), unfertig = offen.filter((e) => !e.heikel && e.freigabe_fehler.length);
  const haken = new Map(), fehler = h("div");
  const ziehen = knopf("Stichprobe ziehen", "clipboard-check", () => versuche(fehler, "Die Stichprobe wurde nicht gezogen", async () => { await api("stichprobe_ziehen", { ids: [...haken].filter(([, x]) => x.checked).map(([i]) => i) }); await neuLaden(); }), "haupt");
  const zaehlen = () => { const n = [...haken.values()].filter((x) => x.checked).length; ziehen.disabled = !n; ziehen.lastChild.textContent = n ? `Stichprobe ziehen (${Math.ceil(n / 5)} von ${n})` : "Stichprobe ziehen"; };
  bereit.forEach((e) => haken.set(e.id, h("input", { type: "checkbox", "aria-label": `${e.titel} auswählen`, onchange: zaehlen })));
  zaehlen();
  const titelVon = (id) => S.eintraege.find((e) => e.id === id)?.titel || id;
  return [
    kopf("Prüfen", "Entwurf öffnen, Fundstellen lesen, freigeben. Mehrere Entwürfe gehen zusammen mit einer Stichprobe."),
    S.stichproben.map((s) => {
      if (s.veraltet.length) {
        const ort = h("div");
        return h("section", { class: "karte" }, h("h2", {}, `Stichprobe vom ${datum(s.erstellt_am)} gilt nicht mehr`),
          h("p", {}, `Seit dem Ziehen geändert oder einzeln freigegeben: ${s.veraltet.map(titelVon).join(", ")}. Verwirf die Stichprobe und zieh neu.`), ort,
          h("div", {}, knopf("Stichprobe verwerfen", "x", () => versuche(ort, "Das ging nicht", async () => { await api("stichprobe_verwerfen", { sid: s.id }); await neuLaden(); melde("Stichprobe verworfen"); }))));
      }
      const u = unterschrift(), atem = atemfrage("Kommt das in einem der Einträge vor? Dann gib diesen Eintrag einzeln frei."), ort = h("div"), fertig = s.gezogen.every((i) => s.gelesen[i]);
      return h("form", { class: "karte", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); versuche(ort, "Die Sammelfreigabe wurde abgelehnt", async () => { const r = await api("sammelfreigabe", { sid: s.id, ...atem.wert(), ...u.werte() }); await neuLaden(); melde(`${mehr(r.anzahl, "Eintrag", "Einträge")} freigegeben`); }); } },
        h("h2", {}, `Stichprobe vom ${datum(s.erstellt_am)}: ${s.gezogen.length} von ${Object.keys(s.eintraege).length} lesen`),
        h("ul", { class: "liste" }, s.gezogen.map((i) => h("li", {}, h("span", { class: "weit" }, titelVon(i)), s.gelesen[i] ? marker("Gelesen", "check", "gut") : h("a", { class: "knopf", href: `#/eintrag/${i}/${s.id}` }, "Öffnen", sym("chevron-right"))))),
        h("details", {}, h("summary", {}, `Alle ${Object.keys(s.eintraege).length} Einträge dieser Freigabe`), h("ul", {}, Object.keys(s.eintraege).map((i) => h("li", {}, titelVon(i))))),
        atem.felder, u.felder, ort, h("div", {}, h("button", { class: fertig ? "haupt" : "" }, sym("check"), `Alle ${Object.keys(s.eintraege).length} freigeben`)));
    }),
    faellig.length > 0 && h("section", { class: "karte", id: "faellig" }, h("h2", {}, "Neu zu lesen"), h("p", { class: "leise" }, "Freigegeben, aber die selbst gesetzte Zeit ist um. Die Apps zeigen sie weiter."), h("ul", { class: "liste" }, faellig.map((e) => eintragZeile(e, marker(`seit ${datum(e.pruefen_bis)}`, "clock", "offen"))))),
    !offen.length && h("section", { class: "karte" }, h("p", {}, "Kein offener Entwurf."), h("div", {}, h("a", { class: "knopf", href: "#/themen" }, sym("lightbulb"), "Zu den Themen"))),
    bereit.length > 0 && h("section", { class: "karte" }, h("h2", {}, "Bereit zur Freigabe"), h("ul", { class: "liste" }, bereit.map((e) => { const z = eintragZeile(e); z.prepend(haken.get(e.id)); return z; })), fehler, h("div", {}, ziehen)),
    unfertig.length > 0 && h("section", { class: "karte" }, h("h2", {}, "Noch nicht vollständig"), h("ul", { class: "liste" }, unfertig.map((e) => eintragZeile(e, h("div", { class: "unter leise" }, e.freigabe_fehler.map((f) => h("p", {}, klartext(f)))))))),
    fachlich.length > 0 && h("section", { class: "karte" }, h("h2", {}, sym("shield-alert"), " Wartet auf Fachprüfer"), h("p", { class: "leise" }, "Heikle Bereiche bleiben Entwurf, bis eine Fachperson freigibt."), h("ul", { class: "liste" }, fachlich.map((e) => eintragZeile(e, e.fachfreigabe && marker("Fachlich freigegeben", "check", "gut"))))),
  ];
}

function exportieren() {
  const ergebnis = h("div"), z = zaehle(S.eintraege);
  const start = (mit) => versuche(ergebnis, "Der Export wurde nicht geschrieben. Die alte Ausgabe steht noch", async () => {
    const r = await api("exportiere", { mit_entwuerfen: mit });
    ergebnis.replaceChildren(h("section", { class: "karte", id: "ergebnis" }, h("h2", {}, sym("check"), ` ${mehr(r.anzahl, "Protokoll", "Protokolle")} geschrieben`), h("p", {}, mehr(r.baeume, "Fähigkeitsbaum", "Fähigkeitsbäume"), " dabei."), r.ruhend.length > 0 && h("p", { class: "hinweis" }, `Ruhen, weil ein Protokoll nicht freigegeben ist: ${r.ruhend.join(", ")}`), r.ungeprueft.length > 0 && h("p", { class: "hinweis" }, `Ohne geprüfte Gegenanzeigen, in SOV gesperrt: ${r.ungeprueft.join(", ")}`), mit && h("p", { class: "hinweis" }, "Enthält ungeprüfte Entwürfe. Nur für Tests mit Testpersonen."), h("p", { class: "leise" }, "Ordner: ", h("code", {}, r.ordner)),
      h("ul", { class: "liste" }, Object.entries(r.manifest.dateien).map(([name, d]) => h("li", {}, h("strong", {}, name), h("span", {}, `Version ${d.version}`), h("code", { class: "weit leise" }, d.sha256))))));
  });
  return [
    kopf("Export", "Schreibt den Katalog, die Protokolle und die Fähigkeitsbäume für SOV, Arcava und Kompass."),
    h("section", { class: "karte" }, h("h2", {}, "Für die Apps"), h("p", {}, `${z.geprueft} freigegeben, ${z.zurueckgezogen} zurückgezogen. ${mehr(z.entwurf, "Entwurf bleibt", "Entwürfe bleiben")} draußen.`), h("div", {}, knopf("Exportieren", "download", () => start(false), "haupt"))),
    h("section", { class: "karte" }, h("h2", {}, "Zum Testen"), h("p", { class: "leise" }, "Mit Entwürfen, in einen eigenen Ordner. Die Ausgabe für die Apps bleibt unverändert."), h("div", {}, knopf("Testexport mit Entwürfen", "download", () => start(true)))),
    ergebnis,
  ];
}
// Fähigkeitsbäume: vom Ziel rückwärts, mit Verbindungen in die anderen Bereiche.
const KLASSE = { FORSCHUNG: "Forschung", TRADITION: "Tradition", SELBSTBERICHT: "Selbstbericht", COACH: "Erfahrung von Coaches" };
const ART = { muss: ["Muss", "list-checks", "offen"], hilft: ["Hilft", "plus", "gut"], stoert: ["Stört", "triangle-alert", "warn"] };
function ziele() {
  return [
    kopf("Ziele", "Je Ziel ein Fähigkeitsbaum. Er sagt den Apps, was zuerst kommt und was in anderen Bereichen muss, hilft oder stört."),
    h("section", { class: "karte" }, S.baeume.length ? h("ul", { class: "liste" }, S.baeume.map((b) => h("li", {},
      h("div", { class: "weit" }, h("a", { class: "titel", href: `#/ziel/${b.id}` }, b.titel), b.area && h("div", { class: "leise" }, N.areas[b.area])),
      b.fehler.length > 0 && marker("Fehler", "triangle-alert", "warn"), b.entwurf && marker("Entwurf", "file-text", "offen"),
      b.gueltig === "geprueft" && marker(`Version ${b.version}`, "check", "gut"), b.gueltig === "zurueckgezogen" && marker("Zurückgezogen", "undo-2"),
      b.ruht && marker("Ruht, ein Protokoll fehlt", "clock", "warn")))) : h("p", { class: "leise" }, "Noch kein Fähigkeitsbaum. Entwürfe liegen als Datei in kdb/katalog/quelle/baeume/entwuerfe.")),
  ];
}
async function ziel(id) {
  const d = await api(`baum/${id}`), b = d.baum, g = d.gueltig;
  const name = Object.fromEntries(b.faehigkeiten.map((f) => [f.id, f.titel]));
  const protokoll = (pid) => (d.protokolle[pid] ? h("a", { href: `#/eintrag/${pid}` }, d.protokolle[pid].titel) : h("span", {}, `${pid} (fehlt)`));
  const protokolle = (ids) => ids.map((pid, i) => [i > 0 && ", ", protokoll(pid)]);
  const fach = unterschrift(), frei = unterschrift(), zurueck = unterschrift(), grund = h("textarea", { required: true });
  const fachFehlt = d.heikel && !b.fachfreigabe_von, offen = d.freigabe_fehler.filter((f) => !(fachFehlt && /fachfreigabe_/.test(f)));
  const beleg = (c) => {
    const q = b.quellen.find((x) => x.kennung.wert === c.quelle);
    return h("div", { class: "leise" }, KLASSE[c.klasse], c.herkunft && `, ${c.herkunft}`, c.quelle && [", ", q ? h("a", { href: /^https?:/.test(quellLink(q)) ? quellLink(q) : null, target: "_blank", rel: "noreferrer noopener" }, q.titel) : `Quelle ${c.quelle}, noch ohne Angaben`],
      c.klasse === "FORSCHUNG" && h("div", {}, `Fundstelle: ${c.fundstelle || "fehlt"}`), c.claim_kennung && h("div", {}, `EU-Register: ${c.claim_kennung}`));
  };
  return [
    kopf(b.titel, `${N.areas[b.area] || b.area}, ${mehr(b.dauer_monate, "Monat", "Monate")}`, d.entwurf ? marker("Entwurf", "file-text", "offen") : marker(`${STATUS[b.status]}, Version ${b.version}`, b.status === "geprueft" ? "check" : "undo-2", b.status === "geprueft" ? "gut" : ""), h("a", { class: "knopf", href: "#/ziele" }, sym("arrow-left"), "Alle Ziele")),
    g && h("p", { class: "leise" }, g.status === "geprueft" ? `Version ${g.version} freigegeben von ${g.geprueft_von} am ${datum(g.geprueft_am)}.` : `Zurückgezogen von ${g.zurueckgezogen_von} am ${datum(g.zurueckgezogen_am)}. Grund: ${g.rueckzug_grund || "nicht angegeben"}`),
    h("section", { class: "karte" }, h("h2", {}, "Ziel"), h("p", {}, b.endzustand), h("p", { class: "leise" }, `Zwischenziel: ${b.zwischenziel.titel}. ${b.zwischenziel.endzustand}`), b.hinweis && h("p", { class: "leise" }, b.hinweis),
      h("h3", {}, "Meilensteine"), h("ul", { class: "liste" }, b.meilensteine.map((m) => h("li", {}, marker(`Monat ${m.monat}`, "clock", m.haupt ? "gut" : ""), h("div", { class: "weit" }, h("strong", {}, m.titel), h("p", { class: "leise" }, m.text)))))),
    h("div", { class: "teilung" },
      h("section", { class: "karte", id: "faehigkeiten" }, h("h2", {}, "Fähigkeiten, die letzte ist das Ziel"), h("ul", { class: "liste" }, b.faehigkeiten.map((f) => h("li", {}, h("div", { class: "weit felder" }, h("h3", {}, f.titel),
        h("p", {}, f.test.frage), h("p", { class: "leise" }, `Test: ${f.test.richtung === "hoch" ? "mindestens" : "höchstens"} ${f.test.ziel} ${f.test.einheit}. Stufen: ${f.stufen.map((s) => `Monat ${s.monat}: ${s.ziel}`).join(", ")}`),
        f.braucht.length > 0 && h("p", { class: "leise" }, `Braucht zuerst: ${f.braucht.map((x) => name[x]).join(", ")}`), h("p", { class: "leise" }, "Protokolle: ", protokolle(f.protokolle)),
        f.sperre.length > 0 && h("div", {}, marker(`Gesperrt bei: ${f.sperre.join(", ")}`, "shield-alert", "warn"))))))),
      h("section", { class: "karte", id: "cross" }, h("h2", {}, "Verbindungen in andere Bereiche"), h("ul", { class: "liste" }, S.katalog.areas.map(({ key }) => [key, b.cross.filter((c) => c.area === key)]).filter(([, l]) => l.length).map(([key, l]) => h("li", {}, h("div", { class: "weit felder" }, h("h3", {}, N.areas[key]),
        l.map((c) => h("div", {}, marker(...ART[c.art]), " ", c.text, c.protokoll && h("div", { class: "leise" }, "Protokoll: ", protokoll(c.protokoll)), beleg(c))))))))),
    h("section", { class: "karte" }, h("h2", {}, "Bausteine der Woche"), h("ul", { class: "liste" }, b.bausteine.map((x) => h("li", {}, h("div", { class: "weit" }, protokoll(x.protokoll), h("div", { class: "leise" }, x.faehigkeit ? name[x.faehigkeit] : "Ohne eigene Fähigkeit")), marker(`${x.mal_pro_woche} mal pro Woche`), marker(x.ab_monat ? `ab Monat ${x.ab_monat}` : "von Anfang an", "clock"), x.dauerhaft && marker("dauerhaft")))),
      h("p", { class: "leise" }, "Ausgleich: ", protokoll(b.ausgleich), ". Kleinste Einheit: ", protokoll(b.kleinste), ". Freude: ", protokoll(b.freude), ".")),
    d.entwurf && offen.length > 0 && h("div", { class: "hinweis" }, h("strong", {}, sym("list-checks"), " Vor der Freigabe noch offen"), h("ul", {}, offen.map((f) => h("li", {}, klartext(f))))),
    d.entwurf && fachFehlt && h("div", { class: "hinweis" }, h("strong", {}, sym("shield-alert"), " Heikler Bereich"), h("p", {}, "Bleibt Entwurf, bis eine Fachperson mit passender Ausbildung freigibt. Danach folgt die normale Freigabe durch eine zweite Person.")),
    d.entwurf && b.fachfreigabe_von && h("p", {}, marker(`Fachfreigabe: ${b.fachfreigabe_von}, ${datum(b.fachfreigabe_am)}`, "check", "gut")),
    d.entwurf && fachFehlt && h("details", { class: "karte" }, h("summary", {}, "Ich bin die Fachperson"), aktion("Fachfreigabe", "Nur mit passender Ausbildung. Eine Änderung am Entwurf hebt sie wieder auf.", fach.felder, "Fachlich freigeben", "shield-alert", "Die Fachfreigabe wurde abgelehnt", async () => nachher(await api("baum_fachfreigabe", { bid: id, stand: d.stand, ...fach.werte() }), "Fachfreigabe gespeichert"))),
    d.entwurf && aktion("Freigeben", "Danach geht der Baum in den nächsten Export. Nur ein Mensch gibt frei.", frei.felder, "Freigeben", "check", "Die Freigabe wurde abgelehnt", async () => { const r = await api("baum_freigabe", { bid: id, stand: d.stand, ...frei.werte() }); await nachher(r, `Freigegeben als Version ${r.version}`); }),
    g?.status === "geprueft" && h("details", { class: "karte" }, h("summary", {}, `Version ${g.version} zurückziehen`), aktion("Zurückziehen", "Der Baum bleibt mit diesem Status im Export, damit die Apps ihn ausblenden.", [zurueck.felder, feld("Grund", grund)], "Zurückziehen", "undo-2", "Der Rückzug wurde abgelehnt", async () => nachher(await api("baum_rueckzug", { bid: id, grund: grund.value, ...zurueck.werte() }), "Zurückgezogen"))),
  ];
}
const NIVEAU = { einstieg: "Einstieg", mittel: "Mittel", fortgeschritten: "Fortgeschritten" };
const ART_RESSOURCE = { video: ["Video", "clock"], buch: ["Buch", "library"], kurs: ["Kurs", "list-checks"], seite: ["Seite", "file-text"] };
const uhr = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
async function videos() {
  const minuten = h("input", { type: "number", min: 1, max: 600, value: 15, inputmode: "numeric" });
  const area = auswahl(N.areas, "", "Alle Bereiche"), niveau = auswahl(NIVEAU, "", "Egal");
  const ohne = h("input", { type: "checkbox" }), ergebnis = h("div", { id: "treffer", class: "felder", "aria-live": "polite" });
  let nr = 0;
  const vertiefen = (r) => h("li", {}, h("div", { class: "weit" },
    h("a", { class: "titel", href: r.url, target: "_blank", rel: "noopener noreferrer" }, r.titel),
    h("div", { class: "leise" }, [r.urheber, r.anbieter, r.umfang, r.sprache === "en" && "auf Englisch"].filter(Boolean).join(", ")),
    r.worum && h("p", {}, r.worum), r.gelesen && h("p", { class: "leise" }, `Für den Entwurf geprüft: ${r.gelesen}.`), r.vorsicht && h("p", { class: "leise" }, r.vorsicht),
    (r.zu || []).length > 0 && h("div", { class: "leise" }, "Passt zu: ", r.zu.map((pid, i) => [i > 0 && ", ", h("a", { href: `#/eintrag/${pid}` }, S.eintraege.find((e) => e.id === pid)?.titel || pid)]))),
  marker(...ART_RESSOURCE[r.art]), marker(r.kosten === "kostenlos" ? "Kostenlos" : r.kosten ? "Kostet etwas" : "Kosten unbekannt"), r.status === "entwurf" && marker("Entwurf", "file-text", "offen"));
  const zeile = (r) => h("li", {}, h("div", { class: "weit" },
    h("a", { class: "titel", href: r.url, target: "_blank", rel: "noopener noreferrer" }, r.titel),
    h("div", { class: "leise" }, `${r.anbieter}, ${ortsname(r)}${r.start_sekunden ? `, beginnt bei ${uhr(r.start_sekunden)}` : ""}`),
    h("div", { class: "leise" }, r.ausruestung === null ? "Ausrüstung unbekannt" : r.ausruestung.length ? `Braucht: ${r.ausruestung.join(", ")}` : "Ohne Geräte"),
    r.vorsicht && h("p", { class: "leise" }, r.vorsicht)),
  marker(`${r.dauer_min} Min`, "clock", "gut"), marker(r.niveau ? NIVEAU[r.niveau] : "Niveau unbekannt"),
  r.privat && marker("Nur auf diesem Rechner"), r.status === "entwurf" && marker("Entwurf", "file-text", "offen"));
  async function suche() {
    const lauf = ++nr;
    const r = await versuche(ergebnis, "Die Suche ging nicht", () => api("videos", { minuten: Number(minuten.value), area: area.value || null, niveau: niveau.value || null, ohne_geraete: ohne.checked }));
    if (!r || lauf !== nr) return;
    ergebnis.replaceChildren(...[
      r.defekt.length > 0 && fehlerbox(r.defekt, "Diese Videoliste ist nicht lesbar"),
      h("section", { class: "karte" }, h("h2", {}, r.treffer.length ? mehr(r.treffer.length, "Video passt", "Videos passen") : "Nichts Passendes dabei"),
        r.treffer.length > 0 && h("ul", { class: "liste" }, r.treffer.map(zeile)),
        h("p", { class: "leise" }, r.gesamt ? `Durchsucht: ${mehr(r.gesamt, "Video", "Videos")}.${r.ohne_dauer ? ` Bei ${r.ohne_dauer} fehlt die Dauer, sie werden nicht vorgeschlagen.` : ""}` : "Die Liste ist noch leer. Wie Videos hineinkommen, steht in der Anleitung der Werkstatt.")),
      r.weitere.length > 0 && h("section", { class: "karte", id: "vertiefen" }, h("h2", {}, "Bücher, Kurse und Seiten"), h("ul", { class: "liste" }, r.weitere.map(vertiefen))),
    ].filter(Boolean));
  }
  for (const e of [minuten, area, niveau, ohne]) e.addEventListener("input", suche);
  await suche();
  return [
    kopf("Videos", "Wie viel Zeit hast du gerade?"),
    h("section", { class: "karte" }, h("div", { class: "zwei" }, feld("Minuten", minuten), feld("Bereich", area), feld("Höchstens Niveau", niveau)), h("label", { class: "haken" }, ohne, "Ohne Geräte")),
    ergebnis,
  ];
}
// Von der Anfrage zu Wegen: zeigt, was SOV und Arcava zeigen würden, samt Antwort für jeden der neun Bereiche.
const EINFLUSS = { muss: "Braucht es", hilft: "Hilft", stoert: "Stört" };
const TAGESZEIT = { morgens: "morgens", mittags: "mittags", abends: "abends", egal: "Uhrzeit egal" };
function wegKarte(d, w) {
  const a = d.eintrag, titel = (pid) => S.eintraege.find((e) => e.id === pid)?.titel || `${pid} (fehlt noch)`;
  const quelle = (id) => a.quellen.find((q) => q.id === id)?.titel;
  const zeile = (c) => h("li", {}, h("div", { class: "weit" }, h("strong", {}, c.titel), h("p", {}, c.text),
    h("p", { class: "leise" }, [c.was === "mahlzeit" && `${mehr(c.tage_pro_woche, "Tag", "Tage")} pro Woche, ${{ fruehstueck: "Frühstück", mittag: "Mittagessen", abend: "Abendessen", snack: "Snack" }[c.rezept.mahlzeit]}. Auf die Einkaufsliste: ${c.rezept.zutaten.join(", ")}.`, c.was === "aufgabe" && `Aufgabe, ${c.minuten} Minuten.`, c.was === "protokoll" && `${c.tage_pro_woche} mal pro Woche, ${TAGESZEIT[c.tageszeit]}.`, c.was === "pruefen" && "Nur ein Hinweis, es ändert sich nichts."].filter(Boolean)),
    h("p", { class: "leise" }, c.quelle ? `${KLASSE[c.klasse]}: ${quelle(c.quelle)}` : `Herkunft: ${c.herkunft || "fehlt"}`)), marker(EINFLUSS[c.art], c.art === "stoert" ? "triangle-alert" : "check", c.art === "stoert" ? "warn" : "gut"));
  return h("section", { class: "block" }, h("h3", {}, w.titel), h("p", {}, w.warum),
    h("p", { class: "leise" }, `${mehr(w.wochen, "Woche", "Wochen")}. ${w.protokolle.map((p) => `${titel(p.protokoll)}: ${p.tage_pro_woche} mal pro Woche, ${TAGESZEIT[p.tageszeit]}`).join(". ")}.`),
    d.mittel[w.id].length > 0 && h("p", {}, h("strong", {}, "Dafür nötig: "), d.mittel[w.id].map(mittelText).join(", ")),
    (w.sprache || []).map((k) => h("div", { class: "hinweis" }, h("strong", {}, `Sprachkarte: ${k.rolle}`), h("p", {}, `„${k.satz}“`), h("p", {}, `Benutzen: ${k.benutzen.join(", ")}. Weglassen: ${k.weglassen.join(", ")}.`),
      ["mantra", "klang"].filter((f) => k[f]).map((f) => h("p", { class: "leise" }, `${f === "mantra" ? "Mantra" : "Klang"}: ${k[f].titel}. Herkunft: ${k[f].herkunft}`)))),
    d.schonen[w.id].length > 0 && h("p", { class: "leise" }, `Soll in dieser Zeit ruhen: ${d.schonen[w.id].join(", ")}`),
    h("ul", { class: "liste" }, S.katalog.areas.map(({ key }) => {
      const hier = w.auswirkungen.filter((c) => c.area === key), betroffen = d.betroffen[w.id].includes(key);
      const folgen = [w.protokolle.some((p) => S.eintraege.find((e) => e.id === p.protokoll)?.area === key) && "Hierher gehört das Protokoll.", key === "RHYTHM" && "Der Weg braucht feste Zeiten im Kalender.", key === "HOME" && w.auswirkungen.some((c) => c.was === "mahlzeit") && "Die Einkaufsliste folgt dem Essensplan.", d.bedarf[w.id][key] && `Dafür nötig: ${d.bedarf[w.id][key].join(", ")}.`].filter(Boolean);
      return h("li", {}, h("div", { class: "weit" }, h("strong", {}, sym(AREA_SYMBOL[key]), " ", N.areas[key]), folgen.length > 0 && h("p", { class: "leise" }, folgen.join(" "))),
        marker(betroffen ? "Betroffen" : w.nicht_betroffen.includes(key) ? "Geprüft, nicht betroffen" : "Noch nicht geprüft", betroffen ? "check" : null, betroffen ? "gut" : w.nicht_betroffen.includes(key) ? "" : "warn"),
        hier.length > 0 && h("ul", { class: "liste unter" }, hier.map(zeile)));
    })));
}
function anliegenKarte(d, offen) {
  const a = d.eintrag, u = unterschrift(), fach = unterschrift();
  return h("details", { class: "karte", open: offen }, h("summary", {}, a.titel, " ", a.tradition && marker(a.tradition), " ", marker(STATUS[a.status], a.status === "geprueft" ? "check" : "file-text", a.status === "geprueft" ? "gut" : "offen")),
    h("p", {}, a.kurz), h("div", { class: "hinweis" }, h("strong", {}, "Wann ärztlich klären"), h("p", {}, a.abklaeren)), a.hinweis && h("p", { class: "leise" }, a.hinweis),
    h("details", {}, h("summary", {}, `${mehr(a.aussagen.length, "Aussage", "Aussagen")} mit Quelle`), h("ul", { class: "liste" }, a.aussagen.map((x) => h("li", {}, h("div", { class: "weit" }, h("p", {}, x.text), h("blockquote", { class: "leise" }, x.fundstelle), h("p", { class: "leise" }, a.quellen.find((q) => q.id === x.quelle_id).titel)))))),
    a.wege.map((w) => wegKarte(d, w)), !a.wege.length && h("p", { class: "leise" }, "Noch kein Weg ausgearbeitet. Die Apps zeigen nur die Erklärung."),
    d.wartet.length > 0 && h("p", {}, marker(`Wartet auf die Freigabe von: ${d.wartet.join(", ")}`, "clock", "warn lang")),
    a.status === "entwurf" && h("details", {}, h("summary", {}, "Freigeben"), aktion("Freigeben", d.heikel ? "Heikler Bereich: Die Fachperson liest zuerst und trägt sich ein, danach gibst du frei. Zwei verschiedene Menschen." : "Danach geht das Anliegen in den nächsten Export. Nur ein Mensch gibt frei.",
      [d.heikel && h("fieldset", { class: "felder" }, h("legend", {}, "Fachperson"), fach.felder), h("fieldset", { class: "felder" }, h("legend", {}, "Freigabe"), u.felder)], "Freigeben", "check", "Die Freigabe wurde abgelehnt",
      async () => { const f = fach.werte(), r = await api("anliegen_freigabe", { aid: a.id, stand: d.stand, ...u.werte(), ...(d.heikel ? { fach_name: f.name, fach_datum: f.datum } : {}) }); await nachher(r, `Freigegeben als Version ${r.version}`); })),
    a.status === "geprueft" && h("details", {}, h("summary", {}, "Zurückziehen"), aktion("Zurückziehen", "Die Apps zeigen das Anliegen danach nicht mehr. Laufende Pläne bleiben.", null, "Zurückziehen", "undo-2", "Der Rückzug wurde abgelehnt", async () => nachher(await api("anliegen_rueckzug", { aid: a.id, stand: d.stand }), "Zurückgezogen"))));
}
async function anfragen() {
  const text = h("input", { type: "search", maxlength: 500, placeholder: "zum Beispiel: Ich kann abends nicht abschalten" }), ergebnis = h("div", { id: "treffer", class: "felder", "aria-live": "polite" });
  let nr = 0;
  async function suche() {
    const lauf = ++nr, r = await versuche(ergebnis, "Die Suche ging nicht", () => api("anfrage", { text: text.value }));
    if (!r || lauf !== nr) return;
    const leer = !text.value.trim();
    ergebnis.replaceChildren(...[
      r.notfall.map((t) => h("div", { class: "fehler", role: "alert" }, h("strong", {}, "Die Apps zeigen nur Hilfe"), h("p", {}, t))),
      r.vorsicht && h("div", { class: "hinweis" }, r.vorsicht),
      leer ? h("h2", {}, `Alle Anliegen (${r.anliegen.length})`) : r.anliegen.length > 1 && h("h2", {}, "Was davon meinst du?"),
      r.anliegen.map((d) => anliegenKarte(d, !leer && r.anliegen.length === 1)),
      r.protokolle.length > 0 && h("section", { class: "karte" }, h("h2", {}, "Kein Anliegen, aber Protokolle mit passendem Titel"), h("ul", { class: "liste" }, r.protokolle.map((i) => eintragZeile(S.eintraege.find((e) => e.id === i))))),
      !leer && !r.notfall.length && !r.anliegen.length && !r.protokolle.length && h("section", { class: "karte" }, h("h2", {}, "Dazu gibt es noch nichts"), h("p", { class: "leise" }, "In den Apps landet so eine Anfrage auf der Liste „Fehlt in der KDB“, ohne Namen."))].flat().filter(Boolean));
  }
  text.addEventListener("input", suche);
  await suche();
  return [kopf("Anfragen", "So antworten SOV und Arcava auf eine Frage in eigenen Worten. Entwürfe siehst nur du."), h("section", { class: "karte" }, feld("Was ist los?", text)), ergebnis];
}
// Freigeben und Zurückziehen für Programme und Artikel. Heikles braucht zwei verschiedene Menschen.
function freigabeTeil(d, pfad, schluessel, danach, weg) {
  const e = d.eintrag, u = unterschrift(), fach = unterschrift();
  if (e.status === "entwurf") return h("details", {}, h("summary", {}, "Freigeben"), aktion("Freigeben", `${d.heikel ? "Heikler Bereich: Die Fachperson liest zuerst und trägt sich ein, danach gibst du frei. Zwei verschiedene Menschen. " : ""}${danach}`,
    [d.heikel && h("fieldset", { class: "felder" }, h("legend", {}, "Fachperson"), fach.felder), h("fieldset", { class: "felder" }, h("legend", {}, "Freigabe"), u.felder)], "Freigeben", "check", "Die Freigabe wurde abgelehnt",
    async () => { const f = fach.werte(), r = await api(`${pfad}_freigabe`, { [schluessel]: e.id, stand: d.stand, ...u.werte(), ...(d.heikel ? { fach_name: f.name, fach_datum: f.datum } : {}) }); await nachher(r, `Freigegeben als Version ${r.version}`); }));
  return e.status === "geprueft" && h("details", {}, h("summary", {}, "Zurückziehen"), aktion("Zurückziehen", weg, null, "Zurückziehen", "undo-2", "Der Rückzug wurde abgelehnt", async () => nachher(await api(`${pfad}_rueckzug`, { [schluessel]: e.id, stand: d.stand }), "Zurückgezogen")));
}
// Programme über Wochen (KDB-C05): lesen, freigeben, zurückziehen. Geschrieben werden sie in quelle/programme.json.
const PROGRAMM_TYP = { problem: "Löst ein Problem", wissen: "Vermittelt etwas Neues" };
function programmKarte(d) {
  const p = d.eintrag, titel = (id) => S.eintraege.find((e) => e.id === id);
  const warum = (e, id) => e.schritte.find((s) => s.auf === `protokoll:${id}`)?.warum;
  return h("details", { class: "karte" }, h("summary", {}, p.titel, " ", marker(STATUS[p.status], p.status === "geprueft" ? "check" : "file-text", p.status === "geprueft" ? "gut" : "offen")),
    h("p", {}, p.kurz), h("p", { class: "leise" }, [PROGRAMM_TYP[p.typ], `${p.wochen} Wochen`, S.katalog.phasen.find((x) => x.key === p.phase).name, N.areas[p.area], N.domains[p.kette.domain], N.module[p.modul], p.subdomain && subdomainName(p.subdomain)].filter(Boolean).join(" · ")),
    p.profil.length > 0 && h("section", {}, h("h3", {}, "Für wen es passt"), h("ul", {}, p.profil.map((x) => h("li", {}, x)))),
    h("p", {}, h("strong", {}, "Am Ende: "), p.endzustand),
    p.etappen.map((e, i) => h("section", {}, h("h3", {}, `${i + 1}. ${e.titel}`), h("p", { class: "leise" }, `${mehr(e.wochen, "Woche", "Wochen")}, etwa ${mehr(e.minuten_pro_woche, "Minute", "Minuten")} je Woche. ${e.ziel}`),
      h("ul", { class: "liste" }, e.protokolle.map((x) => {
        const wann = h("p", { class: "leise unter" }, [x.einmal ? "Einmal" : `${x.mal_pro_woche} mal je Woche`, x.tageszeit !== "egal" && x.tageszeit].filter(Boolean).join(", "), warum(e, x.protokoll) && `. ${warum(e, x.protokoll)}`);
        return titel(x.protokoll) ? eintragZeile(titel(x.protokoll), wann) : h("li", {}, h("div", { class: "weit" }, `${x.protokoll} gibt es noch nicht.`), wann);
      })),
      e.schritte.filter((s) => s.auf.startsWith("weg:")).map((s) => h("p", { class: "leise" }, s.warum)),
      h("p", {}, h("strong", {}, "Weiter, wenn: "), e.weiter_wenn), h("p", {}, h("strong", {}, "Sonst: "), e.sonst))),
    h("p", {}, h("strong", {}, "An schweren Tagen: "), p.an_schweren_tagen.text), h("p", {}, h("strong", {}, "Danach: "), p.danach),
    h("p", { class: "leise" }, `Reihenfolge aus Erfahrung, nicht geprüft: ${p.reihenfolge}`), p.hinweis && h("p", { class: "leise" }, p.hinweis),
    d.wartet.length > 0 && h("p", {}, marker(`Wartet auf die Freigabe von ${mehr(d.wartet.length, "Eintrag", "Einträgen")}`, "clock", "warn lang")),
    freigabeTeil(d, "programm", "pid", "Die Apps zeigen das Programm erst, wenn auch alle Protokolle darin freigegeben sind.", "Die Apps bieten das Programm danach nicht mehr an. Laufende Pläne bleiben."));
}
async function programme() {
  const { programme: alle } = await api("programme", {});
  return [kopf("Programme", "Mehrere Wochen aus vorhandenen Protokollen, als Vorlage für eine Journey in SOV und Arcava."),
    !alle.length && h("section", { class: "karte" }, h("p", {}, "Noch kein Programm.")),
    Object.keys(N.areas).filter((a) => alle.some((d) => d.eintrag.area === a)).map((a) => h("section", { class: "felder", id: `programme-${a}` }, h("h2", {}, N.areas[a]), alle.filter((d) => d.eintrag.area === a).map(programmKarte)))];
}
// Wissensartikel (KDB-C06): lesen, freigeben, zurückziehen. Geschrieben werden sie in quelle/artikel.json.
function artikelKarte(d) {
  const a = d.eintrag, quelle = (id) => a.quellen.find((q) => q.id === id);
  const ziel = (auf) => { const [art, id] = auf.split(":"), p = art === "protokoll" && S.eintraege.find((e) => e.id === id); return p ? h("a", { href: `#/eintrag/${id}` }, p.titel) : art === "programm" ? h("a", { href: "#/programme" }, `Programm ${id}`) : auf; };
  return h("details", { class: "karte" }, h("summary", {}, a.titel, " ", marker(STATUS[a.status], a.status === "geprueft" ? "check" : "file-text", a.status === "geprueft" ? "gut" : "offen")),
    h("p", {}, a.kurz), h("p", { class: "leise" }, [N.areas[a.area], N.module[a.modul], a.subdomain && subdomainName(a.subdomain), `etwa ${mehr(a.lesedauer_min, "Minute", "Minuten")} zu lesen`].filter(Boolean).join(" · ")),
    a.abschnitte.map((s) => h("section", {}, h("h3", {}, s.titel), h("ul", { class: "liste" }, s.aussagen.map((x) => h("li", {}, h("div", { class: "weit" }, x.gegenbeleg && h("strong", {}, "Dagegen: "), x.text),
      h("p", { class: "leise unter" }, `${HERKUNFT[x.herkunft]}: `, h("a", { href: quellLink(quelle(x.quelle_id)), target: "_blank", rel: "noreferrer noopener" }, quelle(x.quelle_id).titel), ` ${x.fundstelle}`)))))),
    h("p", {}, h("strong", {}, "Was offen ist: "), a.offen),
    a.ausprobieren.length > 0 && h("section", {}, h("h3", {}, "Ausprobieren"), h("ul", {}, a.ausprobieren.map((x) => h("li", {}, ziel(x.auf), `. ${x.warum}`)))),
    a.hinweis && h("p", { class: "leise" }, a.hinweis),
    freigabeTeil(d, "artikel", "aid", "Die Apps zeigen den Artikel danach zum Nachlesen.", "Die Apps zeigen den Artikel danach nicht mehr."));
}
async function artikel() {
  const { artikel: alle, ohne } = await api("artikel", {});
  return [kopf("Artikel", "Kurz erklärt, mit Quelle je Aussage. Was man tun kann, steht am Protokoll."),
    !alle.length && h("section", { class: "karte" }, h("p", {}, "Noch kein Artikel.")),
    Object.keys(N.areas).filter((x) => alle.some((d) => d.eintrag.area === x)).map((x) => h("section", { class: "felder", id: `artikel-${x}` }, h("h2", {}, N.areas[x]), alle.filter((d) => d.eintrag.area === x).map(artikelKarte))),
    ohne.length > 0 && h("details", { class: "karte" }, h("summary", {}, `${mehr(ohne.length, "Modul", "Module")} ohne Artikel`), h("ul", {}, ohne.map((m) => h("li", {}, N.module[m]))))];
}
// Pflanzen nach Saison und Region, dazu Lehren (KDB-C30): lesen, freigeben, zurückziehen. Geschrieben werden sie in quelle/pflanzen.json.
const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
function pflanzenKarte(d, lehren) {
  const e = d.eintrag, quelle = (id) => e.quellen.find((q) => q.id === id);
  const beleg = (x, ...text) => h("li", {}, h("div", { class: "weit" }, text), h("p", { class: "leise unter" }, `${HERKUNFT[x.herkunft]}: `, h("a", { href: quellLink(quelle(x.quelle_id)), target: "_blank", rel: "noreferrer noopener" }, quelle(x.quelle_id).titel), ` ${x.fundstelle}`));
  const teil = (titel, liste, zeile = (x) => [x.text]) => liste.length > 0 && h("section", {}, h("h3", {}, titel), h("ul", { class: "liste" }, liste.map((x) => beleg(x, ...zeile(x)))));
  const monate = (m) => m.length === 12 ? "das ganze Jahr" : m.map((n) => MONATE[n - 1]).join(", ");
  const inhalt = e.aussagen ? [h("p", {}, e.kurz), teil("Was die Lehre sagt", e.aussagen), teil("Wo sie endet", [e.grenze])] : [
    h("p", { class: "leise" }, `${e.botanisch}. Gegessen wird: ${e.teile.join(", ")}.`),
    teil("Nicht verwechseln", e.verwechslung, (v) => [h("strong", {}, `${v.mit}${v.giftig ? ", giftig" : ""}: `), v.unterschied]), teil("Vorsicht", e.vorsicht),
    teil("Saison", e.saison, (s) => [h("strong", {}, `${s.region}, ${s.art === "lager" ? "aus dem Lager" : "Saison"}${s.teil ? `, ${s.teil}` : ""}: `), monate(s.monate)]),
    teil("Fundort", e.fundort ? [e.fundort] : []), teil("Zubereitung", e.zubereitung),
    teil("Aus der Tradition, nicht belegt", e.tradition, (x) => [h("strong", {}, `${lehren[x.lehre]}: `), x.text]), h("p", {}, h("strong", {}, "Was offen ist: "), e.offen)];
  return h("details", { class: "karte" }, h("summary", {}, e.titel, " ", marker(STATUS[e.status], e.status === "geprueft" ? "check" : "file-text", e.status === "geprueft" ? "gut" : "offen")),
    inhalt, h("p", { class: "leise" }, e.hinweis), freigabeTeil(d, "pflanze", "eid", "Die Apps zeigen den Eintrag danach.", "Die Apps zeigen den Eintrag danach nicht mehr."));
}
async function pflanzen() {
  const monat = auswahl(Object.fromEntries(MONATE.map((m, i) => [i + 1, m])), String(new Date().getMonth() + 1)), erste = await api("pflanzen", { monat: Number(monat.value) });
  const region = auswahl(Object.fromEntries(erste.regionen.map((r) => [r, { DE: "Deutschland", AT: "Österreich" }[r] ?? r])), "DE"), jetzt = h("div", { id: "saison", class: "felder", "aria-live": "polite" });
  const titel = Object.fromEntries(erste.pflanzen.map((d) => [d.eintrag.id, d.eintrag.titel])), lehren = Object.fromEntries(erste.lehren.map((d) => [d.eintrag.id, d.eintrag.titel]));
  const zeile = (name, liste) => h("p", {}, h("strong", {}, `${name}: `), liste.map((x) => titel[x.id] + (x.teile.length ? ` (${x.teile.join(", ")})` : "")).join(", ") || "nichts eingetragen");
  const fuelle = (r) => jetzt.replaceChildren(zeile("Saison", r.jetzt.saison), zeile("Aus dem Lager", r.jetzt.lager), zeile("Wild, nur wer sie sicher erkennt", r.jetzt.sammeln));
  let nr = 0;
  const lade = async () => { const meine = ++nr, r = await api("pflanzen", { monat: Number(monat.value), region: region.value }); if (meine === nr) fuelle(r); };
  for (const x of [monat, region]) x.addEventListener("change", lade);
  fuelle(erste);
  const wild = (d) => d.eintrag.art === "wildpflanze", gruppe = (id, name, liste) => liste.length > 0 && h("section", { class: "felder", id }, h("h2", {}, name), liste.map((d) => pflanzenKarte(d, lehren)));
  return [kopf("Pflanzen", "Was wann wo Saison hat, mit Quelle je Angabe. Keine Wirkungen, keine Mengen, kein Rat für einen Menschen."),
    h("section", { class: "karte" }, h("div", { class: "zwei" }, feld("Monat", monat), feld("Region", region)), jetzt),
    gruppe("pflanzen-wild", "Wildpflanzen", erste.pflanzen.filter(wild)), gruppe("pflanzen-anbau", "Gemüse, Obst und Gewürze", erste.pflanzen.filter((d) => !wild(d))), gruppe("lehren", "Lehren aus der Tradition", erste.lehren)];
}
// Sucht in Protokollen, Entwürfen, Themen und Quellen. Jedes Wort muss vorkommen.
function suche() {
  const wort = h("input", { type: "search", placeholder: "zum Beispiel Kalender" }), area = auswahl(N.areas, "", "Alle Bereiche"), status = auswahl(STATUS, "", "Jeder Status");
  const treffer = h("div", { id: "treffer", class: "felder", "aria-live": "polite" }), glatt = (t) => t.normalize("NFKC").toLocaleLowerCase("de");
  const gruppe = (titel, zeilen) => zeilen.length > 0 && h("section", { class: "karte" }, h("h2", {}, titel), h("ul", { class: "liste" }, zeilen));
  const zeige = () => {
    const worte = glatt(wort.value).split(/\s+/).filter(Boolean), passt = (...texte) => worte.every((w) => glatt(texte.join(" ")).includes(w));
    if (!worte.length && !area.value && !status.value) return treffer.replaceChildren(h("p", { class: "leise" }, "Gib ein Wort ein oder wähle einen Bereich."));
    const eintraege = S.eintraege.filter((e) => (!area.value || e.area === area.value) && (!status.value || e.gueltig === status.value || (status.value === "entwurf" && e.entwurf)) && passt(e.titel, ortsname(e), e.suchtext));
    const themen = status.value ? [] : S.themen.filter((t) => t.offen && (!area.value || t.area === area.value) && passt(t.titel, t.frage, ortsname(t)));
    const quellen = status.value || area.value ? [] : S.quellen.filter((q) => passt(q.titel, q.kennung.wert));
    treffer.replaceChildren(...[
      gruppe("Protokolle", eintraege.map((e) => eintragZeile(e, !e.gegenanzeigen_geprueft && e.gueltig !== "zurueckgezogen" && marker("Gegenanzeigen nicht geprüft", "shield-alert", "warn")))),
      gruppe("Offene Themen", themen.map((t) => h("li", {}, h("div", { class: "weit" }, h("a", { class: "titel", href: "#/themen" }, t.titel), h("div", { class: "leise" }, t.frage))))),
      gruppe("Quellen", quellen.map((q) => h("li", {}, h("div", { class: "weit" }, quellKopf(q))))),
      !eintraege.length && !themen.length && !quellen.length && h("p", { class: "leise" }, "Nichts gefunden."),
    ].filter(Boolean));
  };
  for (const e of [wort, area, status]) e.addEventListener("input", zeige);
  zeige();
  return [kopf("Suche", "Durchsucht Protokolle, Entwürfe, Themen und Quellen."),
    h("section", { class: "karte" }, feld("Suchwort", wort), h("div", { class: "zwei" }, feld("Bereich", area), feld("Status", status)), h("p", { class: "leise" }, "Quellen haben keinen Bereich. Mit einem Filter erscheinen sie nicht, mit einem Status auch die Themen nicht.")), treffer];
}
const nichtGefunden = () => [kopf("Nicht gefunden", "Diese Seite gibt es nicht."), h("div", {}, h("a", { class: "knopf", href: "#/" }, "Zur Übersicht"))];

const SEITEN = { "": uebersicht, bereich, themen, quellen, pruefen, export: exportieren, eintrag, bearbeiten, ziele, ziel, programme, artikel, pflanzen, videos, anfragen, suche, stufen, neu: (thema) => bearbeiten(null, thema) };
const MENUE = [["", "Übersicht", "layout-grid"], ["themen", "Themen", "lightbulb"], ["quellen", "Quellen", "library"], ["pruefen", "Prüfen", "clipboard-check"], ["ziele", "Ziele", "git-compare"], ["programme", "Programme", "list-checks"], ["anfragen", "Fragen", "quote"], ["videos", "Videos", "clock"], ["suche", "Suche", "search"], ["export", "Export", "download"]];
const ELTERN = { bereich: "", stufen: "", ziel: "ziele", eintrag: "pruefen", bearbeiten: "pruefen", neu: "" };
let aktuell = location.hash, lauf = 0;

async function zeige() {
  const nr = ++lauf;
  const [name, ...rest] = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  let inhalt;
  try {
    S = await api("stand");
    inhalt = await (SEITEN[name] || nichtGefunden)(...rest);
  } catch (e) {
    if (!e.fehler) console.error(e);
    inhalt = [kopf("Das hat nicht geklappt"), fehlerbox(e.fehler || ["Unerwarteter Fehler in der Oberfläche"], "Meldung"), h("div", {}, h("a", { class: "knopf", href: "#/" }, "Zur Übersicht"))];
  }
  if (nr !== lauf) return;
  $("inhalt").replaceChildren(...inhalt.flat(9).filter(Boolean));
  const aktiv = ELTERN[name] ?? name;
  $("nav").replaceChildren(...MENUE.map(([ziel, text, symbol]) => h("a", { href: `#/${ziel}`, "aria-current": ziel === aktiv && "page" }, sym(symbol), text)));
  document.title = `${$("inhalt").querySelector("h1")?.textContent || ""} | KDB-Werkstatt`;
}
const neuLaden = zeige;
addEventListener("hashchange", async () => {
  if (location.hash === aktuell) return;
  if (geaendert && !confirm("Du hast ungespeicherte Änderungen. Trotzdem verlassen?")) { history.replaceState(null, "", aktuell || "#/"); return; }
  geaendert = false;
  aktuell = location.hash;
  await zeige();
  scrollTo(0, 0);
  $("inhalt").focus({ preventScroll: true });
});
addEventListener("beforeunload", (ev) => { if (geaendert) ev.preventDefault(); });

N = await (await fetch("/bezeichnungen.json")).json();
await zeige();
