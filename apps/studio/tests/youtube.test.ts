// Muster für Logiktests in apps/studio: ein Test je Datei in lib/, ohne Browser und ohne Server.
// Start: cd apps/studio && npm test (Node ab 22.6, keine weiteren Pakete).
// Geht nur für Dateien in lib/, die zur Laufzeit nichts ohne Endung importieren ("import type" stört nicht).
import { test } from "node:test";
import assert from "node:assert/strict";
import { youtubeId } from "../lib/youtube.ts";

test("youtubeId liest die Kennung aus den üblichen Linkformen", () => {
  assert.equal(youtubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(youtubeId("https://youtu.be/dQw4w9WgXcQ?t=42"), "dQw4w9WgXcQ");
  assert.equal(youtubeId("https://m.youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(youtubeId("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(youtubeId("  https://youtube.com/live/dQw4w9WgXcQ  "), "dQw4w9WgXcQ");
});

test("youtubeId gibt null bei leeren, fremden und kaputten Links", () => {
  assert.equal(youtubeId(null), null);
  assert.equal(youtubeId(""), null);
  assert.equal(youtubeId("kein link"), null);
  assert.equal(youtubeId("https://vimeo.com/123456789"), null);
  assert.equal(youtubeId("https://www.youtube.com/watch"), null);
  assert.equal(youtubeId("https://www.youtube.com/watch?v=abc"), null);
  assert.equal(youtubeId("https://www.youtube.com/channel/UCabcdefghijk"), null);
});
