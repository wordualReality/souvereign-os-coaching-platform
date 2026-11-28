import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import http from "node:http";

/**
 * Targeted T01-T06 draft time-plan smoke. Does not rerun S01-S07, C4, P01-P10, or R01-R09.
 */
const root = new URL("../../../", import.meta.url);
process.chdir(fileURLToPath(root));
const work = await mkdtemp(join(tmpdir(), "arcava-c19-time-"));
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

function rawPost(hostHeader, body) {
  return new Promise((resolve, reject) => {
    const payload = Buffer.from(body);
    const request = http.request({
      hostname: "127.0.0.1", port, path: "/api/arcava-c19", method: "POST",
      headers: {
        host: hostHeader, origin, "content-type": "application/json",
        "content-length": payload.length,
      },
    }, response => {
      let data = "";
      response.setEncoding("utf8");
      response.on("data", chunk => { data += chunk; });
      response.on("end", () => resolve({ status: response.statusCode, body: data }));
    });
    request.on("error", reject);
    request.write(payload);
    request.end();
  });
}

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
  const next = launch(process.execPath, ["node_modules/next/dist/bin/next", "start",
    "apps/web", "--hostname", "127.0.0.1", "--port", String(port)], {
    env: { ...env, ARCAVA_UI01_MODE: "TEST_LOOPBACK_ONLY", ARCAVA_UI01_SERVICE_PORT: servicePort,
      ARCAVA_UI01_VERSION: version },
  });
  next.stdout.pipe(process.stdout);
  next.stderr.pipe(process.stderr);
  await until(async () => fetch(origin).then(response => response.ok).catch(() => false), "Next listener");

  const hostDenied = await rawPost("example.com", JSON.stringify({ action: "save", key: randomUUID() }));
  assert.equal(hostDenied.status, 404);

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
        const reuse = params.request?.method === "POST"
          && String(params.request.postData || "").includes('"action":"reuse"');
        if (failNextReuseResponse && reuse) {
          failNextReuseResponse = false;
          await cdp("Fetch.failRequest", { requestId: params.requestId, errorReason: "Failed" });
          return;
        }
        try {
          if (params.responseStatusCode != null) await cdp("Fetch.continueResponse", { requestId: params.requestId });
          else await cdp("Fetch.continueRequest", { requestId: params.requestId });
        } catch {
          await cdp("Fetch.continueRequest", { requestId: params.requestId });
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
    return evaluate(`({
      known: document.querySelector("[data-c19-time]")?.getAttribute("data-c19-time-known"),
      unknown: document.querySelector("[data-c19-time]")?.getAttribute("data-c19-time-unknown"),
      status: document.querySelector("[data-c19-time]")?.getAttribute("data-c19-time-status"),
      exceeds: document.querySelector("[data-c19-time]")?.getAttribute("data-c19-time-exceeds"),
      complete: document.querySelector("[data-c19-time]")?.getAttribute("data-c19-time-complete"),
      dirty: document.querySelector("[data-c19-dirty]")?.getAttribute("data-c19-dirty"),
      review: document.querySelector("[data-c19-review-state]")?.getAttribute("data-c19-review-state"),
      revision: document.querySelector("[data-c19-revision]")?.getAttribute("data-c19-revision"),
      budget: document.querySelector("[data-c19-budget]")?.value,
      minutes: Array.from(document.querySelectorAll("[data-c19-minutes]")).map(input => input.value),
      provenance: Array.from(document.querySelectorAll("[data-c19-provenance]")).map(node => node.getAttribute("data-c19-provenance")),
    })`);
  }

  const proposed = await click("Propose sourced outline", 200);
  assert.equal(proposed.data.steps.length, 3);
  assert.equal(proposed.data.time_plan.summary.known_minutes, 20);
  assert.equal(proposed.data.time_plan.summary.status, "UNSET");
  await until(async () => (await timeState()).known === "20" && (await timeState()).status === "UNSET", "propose totals");
  assert.deepEqual((await timeState()).provenance, ["FIXTURE_ESTIMATE", "FIXTURE_ESTIMATE", "FIXTURE_ESTIMATE"]);

  await evaluate(`(() => {
    const buttons = Array.from(document.querySelectorAll("button"))
      .filter(candidate => candidate.textContent.trim() === "Remove step" && !candidate.disabled);
    buttons[buttons.length - 1]?.click();
  })()`);
  await until(async () => (await timeState()).known === "15"
    && (await evaluate("document.querySelector('[data-c19-steps]').getAttribute('data-c19-steps')")) === "2",
    "removed last step");

  await fill("[data-c19-budget]", "15");
  await until(async () => (await timeState()).status === "EXACT", "exact budget");
  await fill("[data-c19-budget]", "10");
  await until(async () => (await timeState()).status === "EXCEEDS" && (await timeState()).exceeds === "true",
    "exceeds still editable");
  await fill("[data-c19-budget]", "4");
  assert.equal(await evaluate(`(() => {
    const button = document.querySelectorAll("[data-c19-clear-minutes]")[1];
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`), true);
  await until(async () => (await timeState()).unknown === "1" && (await timeState()).status === "EXCEEDS"
    && (await timeState()).known === "5", "unknown plus overrun");
  await fill("[data-c19-budget]", "15");
  assert.equal(await evaluate(`(() => {
    const input = document.querySelectorAll("[data-c19-minutes]")[1];
    if (!input) return false;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(input, "10");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  })()`), true);
  await until(async () => (await timeState()).unknown === "0" && (await timeState()).status === "EXACT",
    "restored exact");

  const firstSave = await click("Save draft", 201);
  assert.equal(firstSave.data.time_plan.summary.status, "EXACT");
  assert.equal(firstSave.data.time_plan.budget_minutes, 15);
  const draftId = firstSave.data.draft_id;
  const firstRevision = String(firstSave.data.revision);

  await fill("[data-c19-budget]", "0");
  const invalidStart = events.length;
  assert.equal(await evaluate(`(() => {
    const button = Array.from(document.querySelectorAll("[aria-label='C19 local goal draft fixture'] button"))
      .find(candidate => candidate.textContent.trim() === "Save draft" && !candidate.disabled);
    if (!button) return false;
    button.click();
    return true;
  })()`), true);
  await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent === 'HTTP 422 INVALID'"),
    "invalid budget denied");
  await until(() => events.slice(invalidStart).find(event => event.response.url === endpoint
    && event.response.status === 422), "invalid wire");
  assert.equal((await timeState()).revision, firstRevision);

  await fill("[data-c19-budget]", "15");
  await until(async () => (await timeState()).dirty === "false", "restored persisted budget");
  const reviewed = await click("Confirm local review", 201);
  assert.equal(reviewed.data.review_state, "ACCEPTED");
  const acceptedDigest = reviewed.data.digest;

  await fill("[data-c19-budget]", "40");
  await until(async () => (await timeState()).dirty === "true" && (await timeState()).status === "REMAINING",
    "time-only dirty");
  await evaluate(`Array.from(document.querySelectorAll("button")).find(button => button.textContent.trim() === "Confirm local review")?.click()`);
  await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent === 'HTTP 422 UNSAVED_CHANGES'"),
    "dirty review denied");
  const timeOnly = await click("Save draft", 201);
  assert.equal(timeOnly.data.review_state, "INEFFECTIVE");
  assert.notEqual(timeOnly.data.digest, acceptedDigest);
  assert.ok(timeOnly.data.revision > firstSave.data.revision);
  const reviewedAgain = await click("Confirm local review", 201);
  assert.equal(reviewedAgain.data.review_state, "ACCEPTED");

  const previewStart = events.length;
  assert.equal(await evaluate(`document.querySelector("[data-c19-preview-editor]").click() || true`), true);
  await until(() => events.slice(previewStart).find(event => event.response.url === endpoint), "preview");
  await until(() => evaluate("document.querySelector('[data-c19-preview]') !== null"), "preview open");
  assert.equal(await evaluate("document.querySelector('[data-c19-preview-time]')?.getAttribute('data-c19-preview-time')"),
    "REMAINING");
  assert.equal(await evaluate("document.querySelector('[data-c19-preview-known]')?.getAttribute('data-c19-preview-known')"),
    "15");
  const previewMinutes = await evaluate(`Array.from(document.querySelectorAll("[data-c19-preview-minutes]"))
    .map(node => node.getAttribute("data-c19-preview-minutes"))`);
  assert.deepEqual(previewMinutes, ["5", "10"]);
  await evaluate(`document.querySelector('[data-c19-preview]').dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
  await until(() => evaluate("document.querySelector('[data-c19-preview]') === null"), "close preview");

  await click("Reload saved draft", 200);
  const reloaded = await timeState();
  assert.equal(reloaded.budget, "40");
  assert.equal(reloaded.known, "15");
  assert.equal(reloaded.status, "REMAINING");
  assert.equal(reloaded.review, "ACCEPTED");

  const list = await click("Apply filters", 200);
  const row = list.data.items.find(item => item.draft_id === draftId) ?? list.data.items[0];
  assert.equal(await evaluate(`(() => {
    const button = document.querySelector('[data-c19-reuse-open="' + ${JSON.stringify(row.draft_id)} + '"]');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`), true);
  await until(() => evaluate("document.querySelector('[data-c19-reuse-confirm]') !== null"), "reuse dialog");
  await fill("[data-c19-reuse-title]", "Timed copy");
  const reused = await (async () => {
    const start = events.length;
    assert.equal(await evaluate(`document.querySelector('[data-c19-reuse-confirm]').click() || true`), true);
    const wire = await until(() => events.slice(start).find(event => event.response.url === endpoint
      && event.response.status === 201), "reuse");
    const raw = await cdp("Network.getResponseBody", { requestId: wire.requestId });
    return JSON.parse(raw.body);
  })();
  await until(() => evaluate("document.querySelector('[data-c19-reuse]') === null"), "reuse closed");
  assert.notEqual(reused.data.draft_id, draftId);
  assert.equal(reused.data.time_plan.budget_minutes, 40);
  assert.equal(reused.data.steps[0].minutes, 5);
  assert.equal(reused.data.review_state, "NONE");
  const copyState = await timeState();
  assert.equal(copyState.budget, "40");
  assert.equal(copyState.review, "NONE");

  await cdp("Fetch.enable", { patterns: [{ urlPattern: "*arcava-c19*", requestStage: "Response" }] });
  failNextReuseResponse = true;
  assert.equal(await evaluate(`(() => {
    const button = document.querySelector('[data-c19-reuse-open="' + ${JSON.stringify(draftId)} + '"]');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`), true);
  await until(() => evaluate("document.querySelector('[data-c19-reuse-confirm]') !== null"), "reuse lock dialog");
  await evaluate(`document.querySelector('[data-c19-reuse-confirm]').click()`);
  await until(() => evaluate("document.querySelector('[data-c19-reuse]')?.getAttribute('data-c19-reuse-submitted') === 'true'"),
    "reuse submitted");
  assert.equal(await evaluate("document.querySelector('[data-c19-budget]').disabled"), true);
  assert.equal(await evaluate("document.querySelector('[data-c19-minutes]').disabled"), true);
  await cdp("Fetch.disable");
  await evaluate(`document.querySelector('[data-c19-reuse-cancel]').click()`);
  await until(() => evaluate("document.querySelector('[data-c19-reuse]') === null"), "abandon reuse");
  assert.equal(await evaluate("document.querySelector('[data-c19-budget]').disabled"), false);

  await stop(chrome);
  await stop(next);
  await stop(java);
  console.log(JSON.stringify({
    result: "PASS",
    t01_propose_budget: true,
    t02_edit_totals: true,
    t03_persist_review_preview: true,
    t04_reuse_timing: true,
    t05_invalid_no_write: true,
    t06_locked_dirty: true,
    test_only: true,
  }));
} finally {
  socket?.close();
  await Promise.all([...children].map(child => stop(child)));
  await rm(work, { recursive: true, force: true });
}
