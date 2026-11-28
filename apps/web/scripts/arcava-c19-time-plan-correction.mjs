import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";

/**
 * Targeted D3 remaining/overrun/legacy-unknown smoke. Does not rerun T01-T06 or C4.
 */
const root = new URL("../../../", import.meta.url);
process.chdir(fileURLToPath(root));
const work = await mkdtemp(join(tmpdir(), "arcava-c19-time-d3-"));
const journal = join(work, "journal.ndjson");
const classes = join(work, "classes");
const coach = randomUUID();
const client = randomUUID();
const env = {
  ...process.env, NEXT_TELEMETRY_DISABLED: "1",
  ARCAVA_UI01_COACH_BEARER: coach, ARCAVA_UI01_CLIENT_BEARER: client,
  NODE_COMPILE_CACHE: "/tmp/arcava-node-compile-cache",
};
delete env.NODE_DISABLE_COMPILE_CACHE;
delete env.NODE_OPTIONS;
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
  for (let i = 0; i < 300; i++) {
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
    ...["domain/JourneyKernel", "domain/JourneyJournal", "domain/C19LocalReview", "domain/C19TimePlan", "domain/C19MaterialRefs", "domain/C19GoalContext",
      "domain/GoalProposalAdapter", "json/JsonMini",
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
  const startJs = join(work, "next-start.js");
  await writeFile(startJs, [
    "const { nextStart } = require(" + JSON.stringify(fileURLToPath(new URL("node_modules/next/dist/cli/next-start.js", root))) + ");",
    "nextStart({ hostname: '127.0.0.1', port: " + port + " }, " + JSON.stringify(fileURLToPath(new URL("apps/web", root))) + ");",
    "",
  ].join("\n"));
  const next = launch(process.execPath, [startJs], {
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
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    const command = commands.get(message.id);
    if (command) {
      commands.delete(message.id);
      if (message.error) command.reject(new Error(message.error.message));
      else command.resolve(message.result);
    } else if (message.method === "Network.responseReceived") events.push(message.params);
  });
  function cdp(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      commands.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression, awaitPromise = false) {
    const reply = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise });
    assert.equal(reply.exceptionDetails, undefined, expression);
    return reply.result.value;
  }
  async function fill(selector, value) {
    const done = await evaluate(`(() => {
      const input = document.querySelector(${JSON.stringify(selector)});
      if (!input) return false;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(input, ${JSON.stringify(String(value))});
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    })()`);
    assert.equal(done, true, "fill " + selector);
  }
  await cdp("Network.enable");
  await cdp("Page.enable");
  await cdp("Page.navigate", { url: origin + "/coach/journeys" });
  await until(() => evaluate("location.pathname === '/coach/journeys' && document.querySelector('[data-c19-budget]') !== null"),
    "/coach/journeys");
  await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent?.startsWith('HTTP ')"),
    "initial workspace list");

  async function click(label, status) {
    await until(() => evaluate(`Array.from(document.querySelectorAll("[aria-label='C19 local goal draft fixture'] button"))
      .some(candidate => candidate.textContent.trim() === ${JSON.stringify(label)} && !candidate.disabled)`),
      "enabled " + label);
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
  async function timeState() {
    return evaluate(`(() => {
      const node = document.querySelector("[data-c19-time]");
      return {
        known: node?.getAttribute("data-c19-time-known"),
        unknown: node?.getAttribute("data-c19-time-unknown"),
        status: node?.getAttribute("data-c19-time-status"),
        remaining: node?.getAttribute("data-c19-time-remaining"),
        overrun: node?.getAttribute("data-c19-time-overrun"),
        atLeast: node?.getAttribute("data-c19-time-overrun-at-least"),
        text: node?.textContent ?? "",
      };
    })()`);
  }
  async function previewState() {
    return evaluate(`(() => {
      const node = document.querySelector("[data-c19-preview-time]");
      return {
        status: node?.getAttribute("data-c19-preview-time"),
        known: node?.getAttribute("data-c19-preview-known"),
        unknown: node?.getAttribute("data-c19-preview-unknown"),
        remaining: node?.getAttribute("data-c19-preview-remaining"),
        overrun: node?.getAttribute("data-c19-preview-overrun"),
        atLeast: node?.getAttribute("data-c19-preview-overrun-at-least"),
        text: node?.textContent ?? "",
        steps: document.querySelector("[data-c19-preview-steps]")?.getAttribute("data-c19-preview-steps"),
      };
    })()`);
  }

  const proposed = await click("Propose sourced outline", 200);
  assert.equal(proposed.data.steps.length, 3);
  await evaluate(`(() => {
    const buttons = Array.from(document.querySelectorAll("button"))
      .filter(candidate => candidate.textContent.trim() === "Remove step" && !candidate.disabled);
    buttons[buttons.length - 1]?.click();
  })()`);
  await until(async () => (await timeState()).known === "15", "removed last step");

  await fill("[data-c19-budget]", "30");
  await until(async () => {
    const state = await timeState();
    return state.status === "REMAINING" && state.remaining === "15" && state.overrun === ""
      && state.text.includes("remaining 15 min");
  }, "exact remaining");

  await fill("[data-c19-budget]", "10");
  await until(async () => {
    const state = await timeState();
    return state.status === "EXCEEDS" && state.overrun === "5" && state.remaining === ""
      && state.text.includes("overrun 5 min") && !state.text.includes("remaining");
  }, "exact overrun");

  await fill("[data-c19-budget]", "4");
  assert.equal(await evaluate(`(() => {
    const button = document.querySelectorAll("[data-c19-clear-minutes]")[1];
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`), true);
  await until(async () => {
    const state = await timeState();
    return state.status === "EXCEEDS" && state.unknown === "1" && state.known === "5"
      && state.remaining === "" && state.overrun === "" && state.atLeast === "1"
      && state.text.includes("at least overrun 1 min") && !state.text.includes("remaining");
  }, "incomplete at-least overrun");

  await fill("[data-c19-budget]", "15");
  assert.equal(await evaluate(`(() => {
    const input = document.querySelectorAll("[data-c19-minutes]")[1];
    if (!input) return false;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(input, "10");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  })()`), true);
  await until(async () => {
    const state = await timeState();
    return state.status === "EXACT" && state.remaining === "" && state.overrun === "";
  }, "exact has no remaining");

  await fill("[data-c19-budget]", "30");
  await until(async () => (await timeState()).remaining === "15", "restore remaining before save");
  const saved = await click("Save draft", 201);
  assert.equal(saved.data.time_plan.summary.status, "REMAINING");
  assert.equal(saved.data.time_plan.summary.remaining_minutes, 15);
  const previewStart = events.length;
  assert.equal(await evaluate(`document.querySelector("[data-c19-preview-editor]").click() || true`), true);
  await until(() => events.slice(previewStart).find(event => event.response.url === endpoint), "preview");
  await until(() => evaluate("document.querySelector('[data-c19-preview]') !== null"), "preview open");
  const previewRemaining = await previewState();
  assert.equal(previewRemaining.status, "REMAINING");
  assert.equal(previewRemaining.remaining, "15");
  assert.equal(previewRemaining.overrun, "");
  assert.ok(previewRemaining.text.includes("remaining 15 min"));
  await evaluate(`document.querySelector('[data-c19-preview]').dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
  await until(() => evaluate("document.querySelector('[data-c19-preview]') === null"), "close preview");

  assert.equal(await evaluate(`document.querySelector("[data-c19-new]").click() || true`), true);
  await until(() => evaluate("document.querySelector('[data-c19-steps]')?.getAttribute('data-c19-steps') === '0'"),
    "new draft");
  const untimedPropose = await click("Propose sourced outline", 200);
  await evaluate(`(() => {
    const buttons = Array.from(document.querySelectorAll("button"))
      .filter(candidate => candidate.textContent.trim() === "Remove step" && !candidate.disabled);
    buttons[buttons.length - 1]?.click();
  })()`);
  await until(async () => (await timeState()).known === "15", "untimed two steps");
  const untimed = await evaluate(`(async () => {
    const steps = ${JSON.stringify(untimedPropose.data.steps.slice(0, 2))};
    const response = await fetch(${JSON.stringify(endpoint)}, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "save",
        learning_goal: "Build a calm two-source practice",
        title: "Legacy untimed preview",
        steps,
        key: crypto.randomUUID(),
      }),
    });
    return { status: response.status, body: await response.json() };
  })()`, true);
  assert.equal(untimed.status, 201, JSON.stringify(untimed.body));
  assert.equal(untimed.body.data.time_plan, undefined);
  const untimedId = untimed.body.data.draft_id;
  await click("Apply filters", 200);
  assert.equal(await evaluate(`(() => {
    const row = document.querySelector('[data-c19-row="' + ${JSON.stringify(untimedId)} + '"]');
    const button = row && Array.from(row.querySelectorAll("button"))
      .find(candidate => candidate.textContent.trim().startsWith("Open "));
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`), true);
  await evaluate(`(() => {
    const button = document.querySelector("[data-c19-switch-discard]");
    if (!button) return false;
    button.click();
    return true;
  })()`);
  await until(() => evaluate("document.querySelector('[data-c19-review-id]')?.getAttribute('data-c19-review-id') === "
    + JSON.stringify(untimedId)), "loaded untimed");
  const legacyPreviewStart = events.length;
  assert.equal(await evaluate(`document.querySelector("[data-c19-preview-editor]").click() || true`), true);
  await until(() => events.slice(legacyPreviewStart).find(event => event.response.url === endpoint),
    "legacy preview");
  await until(() => evaluate("document.querySelector('[data-c19-preview]') !== null"), "legacy preview open");
  const legacy = await previewState();
  assert.equal(legacy.steps, "2");
  assert.equal(legacy.unknown, "2");
  assert.equal(legacy.known, "0");
  assert.equal(legacy.status, "UNSET");
  assert.equal(legacy.remaining, "");
  assert.ok(!legacy.text.includes("remaining"));

  await stop(chrome);
  await stop(next);
  await stop(java);
  console.log(JSON.stringify({
    result: "PASS",
    d3_remaining: true,
    d3_overrun: true,
    d3_incomplete_no_remaining: true,
    d3_legacy_unknown: true,
    test_only: true,
  }));
} finally {
  socket?.close();
  await Promise.all([...children].map(child => stop(child)));
  await rm(work, { recursive: true, force: true });
}
