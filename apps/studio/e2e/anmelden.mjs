// Gemeinsame Anmeldung für die Browserprüfungen. Legt Testkonto und Anmeldungen in die Zugangsdatei neben der Testablage.
// Die Anmeldung selbst prüft e2e/zugang.mjs über die Oberfläche. Im Studio gibt es keinen Schalter, der sie umgeht.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const COACH = "testkonto", ablauf = new Date(Date.now() + 864e5).toISOString(), jetzt = new Date().toISOString();
const hash = g => createHash("sha256").update(g).digest("hex");
const zugangsdatei = ablage => ablage.replace(/\.json$/, "") + ".zugang.json";
const sitzung = (geheim, art, id) => ({ hash: hash(geheim), art, id, geraet: "Test", created_at: jetzt, ablauf });

/** Meldet einen Browserkontext als Testcoach und für jede aufgerufene Klientenadresse als diesen Klienten an. */
function kontext(ctx, ablage) {
  const datei = zugangsdatei(ablage), cookie = (name, value, url) => ({ name, value, domain: new URL(url).hostname, path: "/" });
  const vorbereiten = async url => {
    if (!/^https?:/.test(url)) return;
    const z = existsSync(datei) ? JSON.parse(readFileSync(datei, "utf8")) : { konten: [], sitzungen: [], links: [], versuche: {} }, vorher = JSON.stringify(z);
    if (!z.konten.length) z.konten.push({ id: COACH, name: "Test Coach", email: "coach@example.com", rollen: ["admin", "coach"], kennwort: null, aktiv: true, created_at: jetzt });
    const dazu = s => { if (!z.sitzungen.some(x => x.hash === s.hash)) z.sitzungen.push(s); };
    dazu(sitzung("geheim-coach", "konto", COACH));
    const cookies = [cookie("arcava_coach", "geheim-coach", url)], token = new URL(url).pathname.match(/^\/k\/([^/]+)/)?.[1];
    const c = token && existsSync(ablage) && JSON.parse(readFileSync(ablage, "utf8")).clients?.find(x => x.access_token === token);
    if (c) { dazu(sitzung("geheim-" + token, "klient", c.id)); cookies.push(cookie("arcava_k_" + token, "geheim-" + token, url)); }
    if (JSON.stringify(z) !== vorher) writeFileSync(datei, JSON.stringify(z));
    await ctx.addCookies(cookies);
  };
  const seite = p => { const gehe = p.goto.bind(p); p.goto = async (url, o) => { await vorbereiten(url); return gehe(url, o); }; return p; };
  const neu = ctx.newPage.bind(ctx);
  ctx.newPage = async () => seite(await neu());
  ctx.vorbereiten = vorbereiten;
  return ctx;
}

export function angemeldet(browser, ablage) {
  if (!ablage) { console.error("FAIL: ARCAVA_STUDIO_DATA fehlt"); process.exit(1); }
  const neu = browser.newContext.bind(browser);
  browser.newContext = async o => kontext(await neu(o), ablage);
  browser.newPage = async o => (await browser.newContext(o)).newPage();
  return browser;
}

/** Adresse des Klientenbereichs zur gerade offenen Klientenseite des Coaches. */
export function klientAdresse(coachUrl, ablage) {
  const u = new URL(coachUrl), id = u.pathname.split("/").at(-1);
  return u.origin + "/k/" + JSON.parse(readFileSync(ablage, "utf8")).clients.find(c => c.id === id).access_token;
}
