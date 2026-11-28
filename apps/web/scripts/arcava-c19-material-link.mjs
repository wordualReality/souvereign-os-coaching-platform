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
 * Targeted M01-M03 private material reference smoke.
 * Does not rerun T01-T06, D1-D3, C4 or S01-S07.
 */
const root = new URL("../../../", import.meta.url);
process.chdir(fileURLToPath(root));
const work = await mkdtemp(join(tmpdir(), "arcava-c19-material-"));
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

const YT = "https://www.youtube.com/watch?v=arcavaLocal";
const SKOOL = "https://www.skool.com/arcava-synthetic-classroom";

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
    ...["domain/JourneyKernel", "domain/JourneyJournal", "domain/C19LocalReview", "domain/C19TimePlan",
      "domain/C19MaterialRefs", "domain/C19GoalContext", "domain/GoalProposalAdapter", "json/JsonMini",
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
  const requests = [];
  let sequence = 0;
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    const command = commands.get(message.id);
    if (command) {
      commands.delete(message.id);
      if (message.error) command.reject(new Error(message.error.message));
      else command.resolve(message.result);
    } else if (message.method === "Network.responseReceived") events.push(message.params);
    else if (message.method === "Network.requestWillBeSent") requests.push(message.params.request?.url ?? "");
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
  async function materialState() {
    return evaluate(`(() => {
      const titles = Array.from(document.querySelectorAll("[data-c19-material-title]")).map(node => node.value);
      const urls = Array.from(document.querySelectorAll("[data-c19-material-url]")).map(node => node.value);
      const present = Array.from(document.querySelectorAll("[data-c19-material]"))
        .map(node => node.getAttribute("data-c19-material-present"));
      return {
        titles, urls, present,
        dirty: document.querySelector("[data-c19-dirty]")?.getAttribute("data-c19-dirty"),
        review: document.querySelector("[data-c19-review-state]")?.getAttribute("data-c19-review-state"),
        revision: document.querySelector("[data-c19-revision]")?.getAttribute("data-c19-revision"),
        hrefs: Array.from(document.querySelectorAll("a[href]")).map(node => node.getAttribute("href")),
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
  await until(() => evaluate("document.querySelector('[data-c19-steps]')?.getAttribute('data-c19-steps') === '2'"),
    "two steps");
  const baseline = await click("Save draft", 201);
  assert.equal(baseline.data.material_refs, undefined);
  const firstId = baseline.data.steps[0].step_id;
  const secondId = baseline.data.steps[1].step_id;
  const baselineRevision = String(baseline.data.revision);

  assert.equal(await evaluate(`document.querySelector('[data-c19-material-add="${firstId}"]').click() || true`), true);
  await fill(`[data-c19-material-title="${firstId}"]`, "Synthetic calm clip");
  await fill(`[data-c19-material-url="${firstId}"]`, YT);
  await until(async () => (await materialState()).dirty === "true", "dirty after add");
  assert.equal(await evaluate(`document.querySelector('[data-c19-material-cancel="${firstId}"]').click() || true`), true);
  await until(async () => {
    const state = await materialState();
    return state.dirty === "false" && state.urls.length === 0;
  }, "cancel restores no write");
  assert.equal(await evaluate("document.querySelector('[data-c19-revision]')?.getAttribute('data-c19-revision')"),
    baselineRevision);

  assert.equal(await evaluate(`document.querySelector('[data-c19-material-add="${firstId}"]').click() || true`), true);
  await fill(`[data-c19-material-title="${firstId}"]`, "Synthetic calm clip");
  await fill(`[data-c19-material-url="${firstId}"]`, YT);
  assert.equal(await evaluate(`document.querySelector('[data-c19-material-add="${secondId}"]').click() || true`), true);
  await fill(`[data-c19-material-title="${secondId}"]`, "Synthetic classroom");
  await fill(`[data-c19-material-url="${secondId}"]`, SKOOL);
  await until(async () => {
    const state = await materialState();
    return state.urls[0] === YT && state.urls[1] === SKOOL && state.dirty === "true";
  }, "two hosts pending");

  const saved = await click("Save draft", 201);
  assert.equal(saved.data.material_refs.steps.length, 2);
  assert.equal(saved.data.steps[0].material_url, YT);
  assert.equal(saved.data.steps[1].material_url, SKOOL);
  assert.equal(saved.data.steps[0].material_title, "Synthetic calm clip");
  assert.equal(saved.data.time_plan.budget_minutes, undefined);
  const draftId = saved.data.draft_id;
  const firstDigest = saved.data.digest;
  await until(async () => (await materialState()).dirty === "false", "saved clean");

  const reviewed = await click("Confirm local review", 201);
  assert.equal(reviewed.data.review_state, "ACCEPTED");
  assert.equal(reviewed.data.digest, firstDigest);

  await fill(`[data-c19-material-title="${firstId}"]`, "Edited calm clip");
  await until(async () => (await materialState()).dirty === "true", "material-only dirty");
  const edited = await click("Save draft", 201);
  assert.equal(edited.data.review_state, "INEFFECTIVE");
  assert.notEqual(edited.data.digest, firstDigest);
  assert.equal(edited.data.steps[0].material_title, "Edited calm clip");
  assert.equal(edited.data.steps[0].material_url, YT);
  const reReviewed = await click("Confirm local review", 201);
  assert.equal(reReviewed.data.review_state, "ACCEPTED");

  const previewStart = events.length;
  assert.equal(await evaluate(`document.querySelector("[data-c19-preview-editor]").click() || true`), true);
  await until(() => events.slice(previewStart).find(event => event.response.url === endpoint), "preview");
  await until(() => evaluate("document.querySelector('[data-c19-preview]') !== null"), "preview open");
  const preview = await evaluate(`(() => {
    const step = document.querySelector("[data-c19-preview-step]");
    return {
      title: step?.getAttribute("data-c19-preview-material-title"),
      host: step?.getAttribute("data-c19-preview-material-host"),
      label: step?.getAttribute("data-c19-preview-material-label"),
      hrefs: Array.from(document.querySelectorAll("[data-c19-preview] a[href]")).map(node => node.getAttribute("href")),
      text: document.querySelector("[data-c19-preview]")?.textContent ?? "",
    };
  })()`);
  assert.equal(preview.title, "Edited calm clip");
  assert.equal(preview.host, "www.youtube.com");
  assert.equal(preview.label, "PRIVATE COACH MATERIAL");
  assert.deepEqual(preview.hrefs, []);
  assert.equal(preview.text.includes(YT), false);
  await evaluate(`document.querySelector('[data-c19-preview]').dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
  await until(() => evaluate("document.querySelector('[data-c19-preview]') === null"), "close preview");

  await click("Reload saved draft", 200);
  await until(async () => (await materialState()).urls[0] === YT, "reload urls");

  await click("Apply filters", 200);
  assert.equal(await evaluate(`(() => {
    const row = document.querySelector('[data-c19-row="' + ${JSON.stringify(draftId)} + '"]');
    const button = row && Array.from(row.querySelectorAll("button"))
      .find(candidate => candidate.textContent.includes("Als neuen Entwurf verwenden"));
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`), true);
  await fill("[data-c19-reuse-title]", "Material copy");
  const reused = await click("Confirm reuse", 201);
  assert.notEqual(reused.data.draft_id, draftId);
  assert.equal(reused.data.review_state, "NONE");
  assert.equal(reused.data.review_receipt, undefined);
  assert.equal(reused.data.steps[0].material_title, "Edited calm clip");
  assert.equal(reused.data.steps[1].material_url, SKOOL);

  assert.equal(await evaluate(`document.querySelector('[data-c19-material-remove="${firstId}"]').click() || true`), true);
  const cleared = await click("Save draft", 201);
  assert.equal(cleared.data.steps[0].material_url, undefined);
  assert.equal(cleared.data.steps[1].material_url, SKOOL);

  const leaked = requests.filter(url => /youtube\.com|skool\.com|youtu\.be/i.test(url));
  assert.deepEqual(leaked, [], "no external material fetch " + leaked.join(","));

  await stop(chrome);
  await stop(next);
  await stop(java);
  console.log(JSON.stringify({
    result: "PASS",
    m01_add_cancel_two_hosts: true,
    m02_review_preview: true,
    m03_reuse_remove: true,
    no_external_fetch: true,
    test_only: true,
  }));
} finally {
  socket?.close();
  await Promise.all([...children].map(child => stop(child)));
  await rm(work, { recursive: true, force: true });
}
