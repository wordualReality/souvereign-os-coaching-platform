import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";

/**
 * Same-QS D1/D2/S02/S07 sourced-step correction. Does not rerun accepted S01-S07.
 */
const root = new URL("../../../", import.meta.url);
process.chdir(fileURLToPath(root));
const work = await mkdtemp(join(tmpdir(), "arcava-c19-insert-fix-"));
const journal = join(work, "journal.ndjson");
const classes = join(work, "classes");
const coach = randomUUID();
const client = randomUUID();
const env = {
  ...process.env, NEXT_TELEMETRY_DISABLED: "1",
  ARCAVA_UI01_COACH_BEARER: coach, ARCAVA_UI01_CLIENT_BEARER: client,
};
for (const key of ["DATABASE_URL", "SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"]) delete env[key];

const children = new Set();
function launch(file, args, options = {}) {
  const child = spawn(file, args, { env, ...options });
  children.add(child);
  child.once("exit", () => children.delete(child));
  child.on("error", error => console.error(error.message));
  return child;
}
async function stop(child, signal = "SIGTERM") {
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    const exited = once(child, "exit");
    child.kill(signal);
    await exited;
  }
}
async function until(check, label) {
  for (let i = 0; i < 120; i++) {
    const value = await check();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error("Timed out: " + label);
}

const listener = createServer();
listener.listen(0, "127.0.0.1");
await once(listener, "listening");
const port = listener.address().port;
await new Promise(resolve => listener.close(resolve));
const origin = "http://127.0.0.1:" + port;
const endpoint = origin + "/api/arcava-c19";

let socket;
try {
  await mkdir(classes);
  const src = "services/api/src/";
  const pkg = "/java/com/projectb/api/";
  execFileSync("javac", ["-Xlint:all", "-Werror", "-d", classes,
    ...["domain/JourneyKernel", "domain/JourneyJournal", "domain/C19LocalReview", "domain/C19TimePlan", "domain/C19MaterialRefs", "domain/C19GoalContext", "domain/GoalProposalAdapter", "json/JsonMini",
      "http/JourneyHttpServer", "http/JourneyProducer", "http/TrustedKdbVerifier", "http/TrustedPiacVerifier"]
      .map(name => src + "main" + pkg + name + ".java"),
    ...["JourneyPathTest", "JourneyUiFixture"].map(name => src + "test" + pkg + "http/" + name + ".java"),
  ], { stdio: "inherit" });

  const java = launch("java", ["-cp", classes, "com.projectb.api.http.JourneyUiFixture", journal, "seed"]);
  let log = "";
  java.stdout.on("data", chunk => { log += chunk; });
  java.stderr.pipe(process.stderr);
  const servicePort = await until(() => log.match(/^PORT (\d+)$/m)?.[1], "Java listener");
  const version = log.match(/^VERSION (\S+)$/m)?.[1];
  const next = launch(process.execPath, ["node_modules/next/dist/bin/next", "start",
    "apps/web", "--hostname", "127.0.0.1", "--port", String(port)], {
    env: { ...env, ARCAVA_UI01_MODE: "TEST_LOOPBACK_ONLY", ARCAVA_UI01_SERVICE_PORT: servicePort,
      ARCAVA_UI01_VERSION: version },
  });
  next.stdout.pipe(process.stdout);
  next.stderr.pipe(process.stderr);
  await until(async () => fetch(origin).then(response => response.ok).catch(() => false), "Next listener");

  const profile = join(work, "browser");
  const chrome = launch(process.env.ARCAVA_UI01_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ["--headless", "--disable-background-networking", "--disable-sync", "--no-first-run", "--remote-debugging-port=0",
      "--user-data-dir=" + profile, "about:blank"]);
  chrome.stderr.resume();
  const debugPort = await until(async () => {
    try { return (await readFile(join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]; }
    catch { return null; }
  }, "Chrome debugging port");
  const pages = await (await fetch("http://127.0.0.1:" + debugPort + "/json/list")).json();
  socket = new WebSocket(pages.find(target => target.type === "page").webSocketDebuggerUrl);
  await once(socket, "open");
  const commands = new Map();
  const events = [];
  let sequence = 0;
  let failNextReuseResponse = false;
  let holdNextSources = false;
  const heldSources = [];
  let fetchGate = Promise.resolve();
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    const command = commands.get(message.id);
    if (command) {
      commands.delete(message.id);
      if (message.error) command.reject(new Error(message.error.message));
      else command.resolve(message.result);
    } else if (message.method === "Network.responseReceived") events.push(message.params);
    else if (message.method === "Fetch.requestPaused") {
      const params = message.params;
      fetchGate = fetchGate.catch(() => {}).then(async () => {
        const post = String(params.request?.postData || "");
        const sources = params.request?.method === "POST" && post.includes('"action":"sources"');
        const reuse = params.request?.method === "POST" && post.includes('"action":"reuse"');
        if (holdNextSources && sources && params.responseStatusCode == null) {
          holdNextSources = false;
          heldSources.push(params.requestId);
          return;
        }
        if (failNextReuseResponse && reuse) {
          failNextReuseResponse = false;
          await cdp("Fetch.failRequest", { requestId: params.requestId, errorReason: "Failed" });
          return;
        }
        try {
          if (params.responseStatusCode != null) await cdp("Fetch.continueResponse", { requestId: params.requestId });
          else await cdp("Fetch.continueRequest", { requestId: params.requestId });
        } catch {
          await cdp("Fetch.continueRequest", { requestId: params.requestId }).catch(() => {});
        }
      });
    }
  });
  function cdp(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      commands.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const reply = await cdp("Runtime.evaluate", { expression, returnByValue: true });
    assert.equal(reply.exceptionDetails, undefined, expression);
    return reply.result.value;
  }
  await cdp("Network.enable");
  await cdp("Page.enable");
  await cdp("Page.navigate", { url: origin + "/coach/journeys" });
  await until(() => evaluate("location.pathname === '/coach/journeys' && document.querySelector('[data-c19-add-step]') !== null"),
    "/coach/journeys");
  await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent?.startsWith('HTTP ')"),
    "initial workspace list");

  async function click(label, status) {
    const start = events.length;
    const done = await evaluate(`(() => {
      const button = Array.from(document.querySelectorAll("[aria-label='C19 local goal draft fixture'] button"))
        .find(candidate => candidate.textContent.trim() === ${JSON.stringify(label)} && !candidate.disabled);
      if (!button) return false;
      button.click();
      return true;
    })()`);
    assert.equal(done, true, "click " + label);
    const wire = await until(() => events.slice(start).find(event => event.response.url === endpoint
      && event.response.status === status), label);
    const raw = await cdp("Network.getResponseBody", { requestId: wire.requestId });
    return JSON.parse(raw.body);
  }

  const proposed = await click("Propose sourced outline", 200);
  assert.equal(proposed.data.steps.length, 3);
  await evaluate(`(() => {
    const button = Array.from(document.querySelectorAll("button"))
      .find(candidate => candidate.textContent.trim() === "Remove step" && !candidate.disabled);
    button?.click();
  })()`);
  await until(() => evaluate("document.querySelector('[data-c19-steps]').getAttribute('data-c19-steps') === '2'"), "removed");
  const saved = await click("Save draft", 201);

  await cdp("Fetch.enable", { patterns: [
    { urlPattern: "*arcava-c19*", requestStage: "Request" },
    { urlPattern: "*arcava-c19*", requestStage: "Response" },
  ] });
  holdNextSources = true;
  assert.equal(await evaluate(`document.querySelector('[data-c19-add-step]').click() || true`), true);
  await until(() => evaluate("document.querySelector('[data-c19-add]')?.getAttribute('data-c19-add-loading') === 'true'"),
    "chooser loading");
  assert.equal(await evaluate("document.querySelector('[data-c19-add-sources]').getAttribute('data-c19-add-sources')"), "0");
  assert.equal(await evaluate("document.querySelector('[data-c19-add-confirm]')?.disabled"), true);
  await evaluate(`document.querySelector('[data-c19-add]').dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
  await until(() => evaluate("document.querySelector('[data-c19-add]') === null"), "cancel during fetch");
  assert.equal(await evaluate("document.querySelector('[data-c19-steps]').getAttribute('data-c19-steps')"), "2");
  const staleId = heldSources.shift();
  if (staleId) await cdp("Fetch.failRequest", { requestId: staleId, errorReason: "Aborted" }).catch(() => {});
  await until(() => evaluate("document.querySelector('[data-c19-add]') === null && document.querySelector('[data-c19-steps]').getAttribute('data-c19-steps') === '2'"),
    "stale fail ignored");

  holdNextSources = true;
  assert.equal(await evaluate(`document.querySelector('[data-c19-add-step]').click() || true`), true);
  await until(() => heldSources.length > 0, "second sources held");
  await evaluate(`document.querySelector('[data-c19-add-cancel]').click()`);
  await until(() => evaluate("document.querySelector('[data-c19-add]') === null"), "cancel held");
  const cancelledId = heldSources.shift();
  if (cancelledId) await cdp("Fetch.failRequest", { requestId: cancelledId, errorReason: "Aborted" }).catch(() => {});
  holdNextSources = false;
  assert.equal(await evaluate(`document.querySelector('[data-c19-add-step]').click() || true`), true);
  await until(() => evaluate("document.querySelector('[data-c19-add-source=\"c19.synthetic.course.calm-foundation\"]') !== null"),
    "fresh cards");
  assert.equal(await evaluate("document.querySelectorAll('[data-c19-add-source]').length"), 2);

  await evaluate(`document.querySelector('[data-c19-add-source="c19.synthetic.course.calm-foundation"]').click()`);
  await evaluate(`document.querySelector('[data-c19-add-confirm]').click()`);
  await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent === 'HTTP 422 INVALID'"),
    "blank title");
  assert.equal(await evaluate("document.querySelector('[data-c19-steps]').getAttribute('data-c19-steps')"), "2");
  assert.equal(await evaluate("document.querySelector('[data-c19-add]') !== null"), true);

  await evaluate(`(() => {
    const input = document.querySelector("[data-c19-add-title]");
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(input, ${JSON.stringify("x".repeat(201))});
    input.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  await evaluate(`document.querySelector('[data-c19-add-confirm]').click()`);
  await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent === 'HTTP 422 INVALID'"),
    "overlong title");
  assert.equal(await evaluate("document.querySelector('[data-c19-steps]').getAttribute('data-c19-steps')"), "2");

  await evaluate(`(() => {
    const input = document.querySelector("[data-c19-add-title]");
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(input, "Keyboard calm step");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  await evaluate(`document.querySelector('[data-c19-add]').requestSubmit()`);
  await until(() => evaluate("document.querySelector('[data-c19-add]') === null"), "keyboard confirm");
  assert.equal(await evaluate("document.querySelector('[data-c19-steps]').getAttribute('data-c19-steps')"), "3");
  assert.equal(await evaluate("document.querySelector('[data-c19-dirty]').getAttribute('data-c19-dirty')"), "true");
  await evaluate(`document.querySelector('[data-c19-preview-editor]').click()`);
  await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent === 'HTTP 422 UNSAVED_CHANGES'"),
    "dirty preview denied");
  await evaluate(`Array.from(document.querySelectorAll("button")).find(button => button.textContent.includes("Als neuen Entwurf verwenden"))?.click()`);
  await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent === 'HTTP 422 UNSAVED_CHANGES'"),
    "dirty reuse denied");
  const savedInsert = await click("Save draft", 201);
  assert.equal(savedInsert.data.steps.length, 3);

  const list = await click("Apply filters", 200);
  const row = list.data.items.find(item => item.draft_id === savedInsert.data.draft_id) ?? list.data.items[0];
  failNextReuseResponse = true;
  assert.equal(await evaluate(`(() => {
    const button = document.querySelector('[data-c19-reuse-open="' + ${JSON.stringify(row.draft_id)} + '"]');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`), true);
  await until(() => evaluate("document.querySelector('[data-c19-reuse-confirm]') !== null"), "reuse dialog");
  await evaluate(`document.querySelector('[data-c19-preview-open="${row.draft_id}"]').click()`);
  await until(() => evaluate("document.querySelector('[data-c19-preview]') !== null"), "preview before reuse submit");
  await evaluate(`document.querySelector('[data-c19-reuse-confirm]').click()`);
  await until(() => evaluate("document.querySelector('[data-c19-reuse]')?.getAttribute('data-c19-reuse-submitted') === 'true'"),
    "reuse submitted");
  assert.equal(await evaluate("document.querySelector('[data-c19-title]').disabled"), true);
  await evaluate(`document.querySelector('[data-c19-preview]').dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
  await until(() => evaluate("document.querySelector('[data-c19-preview]') === null"), "locked escape clears preview");
  assert.equal(await evaluate("document.querySelector('[data-c19-reuse]')?.getAttribute('data-c19-reuse-submitted')"), "true");
  assert.equal(await evaluate("document.querySelector('[data-c19-title]').disabled"), true);
  await until(() => evaluate("document.querySelector('[data-c19-reuse-cancel]') && !document.querySelector('[data-c19-reuse-cancel]').disabled"),
    "reuse cancel enabled");
  await evaluate(`document.querySelector('[data-c19-reuse-cancel]').click()`);
  await until(() => evaluate("document.querySelector('[data-c19-reuse]') === null"), "abandon reuse");

  await stop(chrome);
  await stop(next);
  await stop(java);
  console.log(JSON.stringify({
    result: "PASS",
    d1_stale_chooser: true,
    s02_blank_overlong: true,
    s07_keyboard_confirm: true,
    s03_dirty_preview_reuse: true,
    d2_locked_preview_escape: true,
    test_only: true,
  }));
} finally {
  socket?.close();
  await Promise.all([...children].map(child => stop(child)));
  await rm(work, { recursive: true, force: true });
}
