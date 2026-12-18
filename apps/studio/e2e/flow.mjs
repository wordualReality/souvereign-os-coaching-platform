import { chromium } from "playwright-core";
const out = process.argv[2], base = "http://localhost:3100";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const coach = await b.newPage({ viewport: { width: 1280, height: 900 } });
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png`, fullPage: true });
const ok = (c, m) => { if (!c) { console.error("FAIL: " + m); process.exit(1); } console.log("OK: " + m); };

await coach.goto(base + "/coach"); await shot(coach, "01-coach-leer");
await coach.fill("input[name=name]", "Lena Hoffmann");
await coach.fill("input[name=email]", "lena@example.com");
await coach.fill("textarea[name=goal]", "Wieder einen festen Tagesrhythmus finden und abends abschalten können.");
await coach.click("text=Klient anlegen >> nth=-1"); await coach.waitForURL(/\/coach\/clients\//);
ok(await coach.isVisible("h1:has-text('Lena Hoffmann')"), "Klient angelegt");
await shot(coach, "02-klient-angelegt");

await coach.goto(base + "/coach/programs");
await coach.fill("input[name=title]", "8 Wochen Klarheit");
await coach.fill("textarea[name=description]", "Jede Woche ein kleiner Schritt zu mehr Ruhe und Struktur.");
await coach.click("button:has-text('Programm anlegen')"); await coach.waitForURL(/\/coach\/programs\/.+/);
const steps = [
  ["Woche 1: Ankommen", "Schau das Video und notiere drei Momente, in denen du heute ruhig warst.", "https://www.youtube.com/watch?v=inpok4MKVLM", "10"],
  ["Woche 2: Abendroutine", "Lege eine feste Uhrzeit fest, ab der der Bildschirm aus bleibt.", "", "15"],
];
for (const [t, body, v, m] of steps) {
  await coach.fill("input[name=title]", t); await coach.fill("textarea[name=body]", body);
  await coach.fill("input[name=video_url]", v); await coach.fill("input[name=minutes]", m);
  await coach.click("button:has-text('Schritt hinzufügen')");
  await coach.waitForSelector(`h3:has-text("${t}")`);
}
ok(await coach.locator("iframe[src*='youtube-nocookie.com/embed/inpok4MKVLM']").count() === 1, "Video eingebettet (Coach)");
await shot(coach, "03-programm-mit-video");

await coach.goto(base + "/coach"); await coach.click("text=Lena Hoffmann");
await coach.selectOption("select[name=program_id]", { label: "8 Wochen Klarheit" });
await coach.click("button:has-text('Zuweisen')");
await coach.waitForSelector("h3:has-text('8 Wochen Klarheit')");
await coach.fill("textarea[name=body]", "Hallo Lena, dein Programm ist freigeschaltet. Fang ganz entspannt mit Woche 1 an.");
await coach.click("button:has-text('Senden')"); await coach.waitForSelector(".bubble.me");
const link = (await coach.textContent("[data-testid=client-link]")).trim();
ok(link.includes("/k/"), "Klientenlink: " + link);
await shot(coach, "04-programm-zugewiesen");

const client = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
await client.goto(link);
ok(await client.isVisible("text=Willkommen, Lena"), "Onboarding startet beim ersten Öffnen");
await shot(client, "05a-onboarding-start");
await client.click("button:has-text('Weiter')");
const setRange = (n, v) => client.locator(`input[name=${n}]`).evaluate((el, v) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  set.call(el, String(v)); el.dispatchEvent(new Event("input", { bubbles: true }));
}, v);
await setRange("sat_finance", 2); await setRange("load_finance", 5);
await client.fill("input[name=note_finance]", "Rechnungen stapeln sich.");
await setRange("sat_body", 7);
await shot(client, "05b-onboarding-bereiche");
await client.click("button:has-text('Weiter')");
await setRange("sat_rhythm", 3); await setRange("load_rhythm", 4);
await client.click("button:has-text('Weiter')"); await client.click("button:has-text('Weiter')");
await client.click("label.chip:has-text('Tagesrhythmus')"); await client.click("label.chip:has-text('Finanzen')");
await shot(client, "05c-onboarding-fokus");
await client.click("button:has-text('Weiter')");
await client.fill("input[name=daily_minutes]", "20");
await client.click("button:has-text('Abschließen')");
await client.waitForSelector("h1:has-text('8 Wochen Klarheit')");
ok(await client.isVisible("h1:has-text('8 Wochen Klarheit')"), "Klient sieht Programm");
ok(await client.locator("iframe[src*='embed/inpok4MKVLM']").count() === 1, "Klient sieht Video");
ok(await client.isVisible("text=dein Programm ist freigeschaltet"), "Klient sieht Coach-Nachricht");
await shot(client, "05-klient-sieht-programm");
await client.click("button:has-text('Als erledigt markieren') >> nth=0");
await client.waitForSelector("text=Erledigt ✓");
await client.click(".ratings button:has-text('Passend')");
await client.waitForSelector(".ratings button:not(.ghost):has-text('Passend')");
await client.fill("textarea[name=body]", "Video geschaut, hat gutgetan. Drei Momente notiert.");
await client.click("button:has-text('Senden')"); await client.waitForSelector(".bubble.me");
ok(await client.isVisible("text=1 von 2 Schritten erledigt"), "Fortschritt beim Klienten");
await shot(client, "06-klient-schritt-erledigt");

await client.click("nav >> text=Akut");
await client.waitForSelector("h1:has-text('Was ist gerade los?')");
ok(await client.isVisible("text=0800 111 0 111"), "Krisennummer sichtbar");
await client.click(".scale-row label:has-text('8')");
await shot(client, "09-akut-auswahl");
await client.click("button:has-text('Los geht')");
await client.waitForSelector("ol.acute-steps");
await client.click(".scale-row label:has-text('4')");
await client.fill("textarea[name=note]", "Hat geholfen, Kopf ist ruhiger.");
await shot(client, "10-akut-protokoll");
await client.click("button:has-text('Fertig')");
await client.waitForSelector("text=Vorher 8, jetzt 4");
ok(true, "Akut-Protokoll durchlaufen, 8 nach 4");

await coach.goto(base + "/coach");
ok(await coach.isVisible("text=Akut genutzt"), "Coach sieht Akut-Hinweis");
ok(await coach.isVisible("text=1/2 erledigt"), "Coach sieht Fortschritt");
ok(await coach.isVisible("text=Neue Nachricht"), "Coach sieht neue Nachricht");
await shot(coach, "07-coach-sieht-fortschritt");
await coach.click("text=Lena Hoffmann"); await coach.waitForSelector("h2:has-text('Assessment')");
ok(await coach.isVisible("text=Rechnungen stapeln sich."), "Coach sieht Assessment-Notiz");
ok(await coach.locator(".arearow .pill.S").count() === 2, "Coach sieht 2 Bereiche in Phase S");
ok(await coach.isVisible("text=Tagesrhythmus und Schlaf, Finanzen") || await coach.isVisible("text=Finanzen, Tagesrhythmus und Schlaf"), "Coach sieht Fokus");
ok(await coach.isVisible("text=· passend"), "Coach sieht Bewertung");
ok(await coach.isVisible("text=Hat geholfen, Kopf ist ruhiger."), "Coach sieht Akut-Notiz");
await shot(coach, "08-coach-sieht-assessment");
await b.close();
