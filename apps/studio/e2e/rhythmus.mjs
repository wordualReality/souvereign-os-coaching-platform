// Prüfung der Rhythmusregeln ohne Server und Browser, mit festen Tagen.
// Aufruf: node --experimental-strip-types e2e/rhythmus.mjs   (Node 22 oder neuer)
import assert from "node:assert/strict";
import { gueltigeZone, imZeitraum, rhythmusFuer, tagVon, wocheVon } from "../lib/rhythmus.ts";

let n = 0;
const ok = (name, ist, soll) => { assert.deepEqual(ist, soll, name); n++; console.log("OK: " + name); };
const B = "Europe/Berlin";
const am = (iso, zone = B) => ({ jetzt: new Date(iso), zone });
const mal = (...zeiten) => zeiten.map(completed_at => ({ client_id: "k", program_id: "p", step_id: "s", completed_at, note: "" }));
const kurz = (k, c, z) => { const r = rhythmusFuer(k, c, z); return [r.erledigt, r.faellig]; };

ok("Der Tag wechselt um Mitternacht in Berlin, Winter", [tagVon("2026-12-22T22:59:00Z", B), tagVon("2026-12-22T23:00:00Z", B)], ["2026-12-22", "2026-12-23"]);
ok("Der Tag wechselt um Mitternacht in Berlin, Sommer", [tagVon("2026-07-01T21:59:00Z", B), tagVon("2026-07-01T22:00:00Z", B)], ["2026-07-01", "2026-07-02"]);
ok("Zeitumstellung im Herbst: 24:30 Uhr alter Zeit ist noch derselbe Tag", tagVon("2026-10-25T22:30:00Z", B), "2026-10-25");
ok("Andere Zeitzone, anderer Tag", tagVon("2026-12-22T23:30:00Z", "America/New_York"), "2026-12-22");
ok("Unbekannte Zeitzone gilt als Berlin", [gueltigeZone("Mond/Krater"), gueltigeZone(""), gueltigeZone(undefined), gueltigeZone("Asia/Tokyo")], [B, B, B, "Asia/Tokyo"]);
ok("Woche läuft Montag bis Sonntag, auch über den Jahreswechsel", [wocheVon("2027-01-01")[0], wocheVon("2027-01-01")[6], wocheVon("2026-12-27")[0]], ["2026-12-28", "2027-01-03", "2026-12-21"]);

const heute = am("2026-12-22T10:00:00Z"); // Dienstag
ok("Täglich: nie gemacht", kurz("taeglich", [], heute), [false, true]);
ok("Täglich: heute gemacht", kurz("taeglich", mal("2026-12-22T05:00:00Z"), heute), [true, false]);
ok("Täglich: gestern gemacht, heute wieder offen", kurz("taeglich", mal("2026-12-21T20:00:00Z"), heute), [false, true]);
ok("Täglich: kurz vor und kurz nach Mitternacht sind zwei Tage", rhythmusFuer("taeglich", mal("2026-12-21T22:59:00Z", "2026-12-21T23:01:00Z"), heute).tage, 2);
ok("Wöchentlich: Montag gemacht, Sonntag noch erledigt", kurz("woechentlich", mal("2026-12-21T08:00:00Z"), am("2026-12-27T20:00:00Z")), [true, false]);
ok("Wöchentlich: neue Woche, wieder offen", kurz("woechentlich", mal("2026-12-27T20:00:00Z"), am("2026-12-28T08:00:00Z")), [false, true]);
ok("Mehrmals: gestern gemacht, heute dran", kurz("mehrmals_woche", mal("2026-12-21T08:00:00Z"), heute), [false, true]);
ok("Mehrmals: zwei Tage geschafft, keine Erinnerung, aber abhaken geht", kurz("mehrmals_woche", mal("2026-12-21T08:00:00Z", "2026-12-22T08:00:00Z"), am("2026-12-23T08:00:00Z")), [false, false]);
ok("Mehrmals: zweimal am selben Tag zählt als ein Tag", kurz("mehrmals_woche", mal("2026-12-21T08:00:00Z", "2026-12-21T18:00:00Z"), heute), [false, true]);
ok("Einmalig: bleibt erledigt", kurz("einmalig", mal("2026-01-01T08:00:00Z"), heute), [true, false]);
ok("Zeitraum einmalig gilt immer", imZeitraum("einmalig", "2020-01-01T00:00:00Z", heute), true);
ok("Zurücknehmen: genau ein Abschluss im Zeitraum geht", rhythmusFuer("taeglich", mal("2026-12-21T05:00:00Z", "2026-12-22T05:00:00Z"), heute).ruecknehmbar?.completed_at, "2026-12-22T05:00:00Z");
ok("Zurücknehmen: gestern geht nicht mehr", rhythmusFuer("taeglich", mal("2026-12-21T05:00:00Z"), heute).ruecknehmbar, null);
ok("Kadenz gewechselt: mehrere frühere Tage im selben Zeitraum sind geschützt", ["einmalig", "woechentlich"].map(k => rhythmusFuer(k, mal("2026-12-21T05:00:00Z", "2026-12-22T05:00:00Z"), heute).ruecknehmbar), [null, null]);
ok("Letzter Abschluss ist der jüngste, egal in welcher Reihenfolge", rhythmusFuer("taeglich", mal("2026-12-22T05:00:00Z", "2026-12-20T05:00:00Z"), heute).letzter.completed_at, "2026-12-22T05:00:00Z");
console.log("ALLE " + n + " PRÜFUNGEN GRÜN");
