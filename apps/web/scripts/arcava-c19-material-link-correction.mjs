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
 * Targeted M-D1 incomplete material field correction.
 * Does not rerun accepted M01-M06, T01-T06, D1-D3, C4 or S01-S07.
 */
const root = new URL("../../../", import.meta.url);
process.chdir(fileURLToPath(root));
const work = await mkdtemp(join(tmpdir(), "arcava-c19-material-d1-"));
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
const BAD = "https://vimeo.com/arcavaLocal";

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
  async function clickBlockedSave() {
    const start = events.length;
    const done = await evaluate(`(() => {
      const button = Array.from(document.querySelectorAll("[aria-label='C19 local goal draft fixture'] button"))
        .find(candidate => candidate.textContent.trim() === "Save draft" && !candidate.disabled);
      if (!button) return false;
      button.click();
      return true;
    })()`);
    assert.equal(done, true, "click blocked save");
    await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent === 'HTTP 422 INCOMPLETE_MATERIAL'"),
      "incomplete status");
    await new Promise(resolve => setTimeout(resolve, 250));
    const extra = events.slice(start).filter(event => event.response.url === endpoint);
    assert.equal(extra.length, 0, "no save request " + extra.map(event => event.response.status).join(","));
  }
  async function state() {
    return evaluate(`(() => ({
      dirty: document.querySelector("[data-c19-dirty]")?.getAttribute("data-c19-dirty"),
      review: document.querySelector("[data-c19-review-state]")?.getAttribute("data-c19-review-state"),
      revision: document.querySelector("[data-c19-revision]")?.getAttribute("data-c19-revision"),
      digest: document.querySelector("[data-c19-digest]")?.getAttribute("data-c19-digest"),
      status: document.querySelector("[data-c19-status]")?.textContent ?? "",
      notice: document.querySelector("[data-c19-notice]")?.textContent ?? "",
      titles: Array.from(document.querySelectorAll("[data-c19-material-title]")).map(node => node.value),
      urls: Array.from(document.querySelectorAll("[data-c19-material-url]")).map(node => node.value),
      present: Array.from(document.querySelectorAll("[data-c19-material]"))
        .map(node => node.getAttribute("data-c19-material-present")),
      errors: Array.from(document.querySelectorAll("[data-c19-material-error]"))
        .map(node => node.getAttribute("data-c19-material-error")),
      stepIds: Array.from(document.querySelectorAll("[data-c19-step]")).map(node => node.getAttribute("data-c19-step")),
      stepTitles: Array.from(document.querySelectorAll("[aria-label^='Step title ']")).map(node => node.value),
    }))()`);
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
  const firstId = baseline.data.steps[0].step_id;
  const secondId = baseline.data.steps[1].step_id;

  assert.equal(await evaluate(`document.querySelector('[data-c19-material-add="${firstId}"]').click() || true`), true);
  await until(async () => (await state()).dirty === "true", "opened empty form is dirty");
  await clickBlockedSave();
  assert.match((await state()).notice, /persisted draft was not changed/);
  await fill(`[data-c19-material-title="${firstId}"]`, "Synthetic calm clip");
  await clickBlockedSave();
  await fill(`[data-c19-material-url="${firstId}"]`, YT);
  assert.equal(await evaluate(`document.querySelector('[data-c19-material-add="${secondId}"]').click() || true`), true);
  await fill(`[data-c19-material-title="${secondId}"]`, "Synthetic classroom");
  await fill(`[data-c19-material-url="${secondId}"]`, SKOOL);
  const saved = await click("Save draft", 201);
  assert.equal(saved.data.material_refs.steps.length, 2);
  const reviewed = await click("Confirm local review", 201);
  assert.equal(reviewed.data.review_state, "ACCEPTED");
  const keptRevision = String(reviewed.data.revision);
  const keptDigest = reviewed.data.digest;

  await fill(`[aria-label="Step title 1"]`, "Reordered settle");
  await fill(`[data-c19-material-title="${firstId}"]`, "");
  await clickBlockedSave();
  assert.equal((await state()).revision, keptRevision);
  assert.equal((await state()).digest, keptDigest);
  assert.equal((await state()).present[0], "incomplete");
  assert.ok((await state()).errors.includes(firstId));

  await fill(`[data-c19-material-title="${firstId}"]`, "Synthetic calm clip");
  await fill(`[data-c19-material-url="${firstId}"]`, "");
  await clickBlockedSave();

  await fill(`[data-c19-material-title="${firstId}"]`, "");
  await fill(`[data-c19-material-url="${firstId}"]`, "");
  await clickBlockedSave();
  assert.equal(await evaluate(`document.querySelector('[data-c19-material-cancel="${firstId}"]').click() || true`), true);
  await until(async () => {
    const now = await state();
    return now.titles[0] === "Synthetic calm clip" && now.urls[0] === YT
      && now.stepTitles[0] === "Reordered settle";
  }, "cancel restores material and keeps other edits");

  await fill(`[data-c19-minutes="${firstId}"]`, "8");
  assert.equal(await evaluate(`(() => {
    const buttons = Array.from(document.querySelectorAll("[data-c19-step] button"))
      .filter(candidate => candidate.textContent.trim() === "Move down" && !candidate.disabled);
    buttons[0]?.click();
    return true;
  })()`), true);
  await until(async () => (await state()).stepIds[0] === secondId && (await state()).stepIds[1] === firstId,
    "stable ids after reorder");
  const corrected = await click("Save draft", 201);
  assert.equal(corrected.data.steps[0].step_id, secondId);
  assert.equal(corrected.data.steps[1].step_id, firstId);
  assert.equal(corrected.data.steps[1].material_url, YT);
  assert.equal(corrected.data.steps[0].material_url, SKOOL);
  assert.equal(corrected.data.steps[1].title, "Reordered settle");
  assert.equal(corrected.data.review_state, "INEFFECTIVE");
  assert.notEqual(String(corrected.data.revision), keptRevision);

  await fill(`[data-c19-material-url="${firstId}"]`, BAD);
  const deniedStart = events.length;
  const denied = await click("Save draft", 422);
  assert.equal(denied.error?.code !== undefined || denied.data === undefined, true);
  await until(() => events.slice(deniedStart).some(event => event.response.url === endpoint
    && event.response.status === 422), "malformed url 422");
  const afterDeny = await state();
  assert.equal(afterDeny.urls[afterDeny.stepIds.indexOf(firstId)], BAD);
  assert.equal(afterDeny.revision, String(corrected.data.revision));
  assert.match(afterDeny.notice, /persisted draft was not changed/);

  await fill(`[data-c19-material-url="${firstId}"]`, YT);
  const retried = await click("Save draft", 201);
  assert.equal(retried.data.steps.find(step => step.step_id === firstId).material_url, YT);

  assert.equal(await evaluate(`document.querySelector('[data-c19-material-remove="${secondId}"]').click() || true`), true);
  const removed = await click("Save draft", 201);
  assert.equal(removed.data.steps.find(step => step.step_id === secondId).material_url, undefined);
  assert.equal(removed.data.steps.find(step => step.step_id === firstId).material_url, YT);

  const leaked = requests.filter(url => /youtube\.com|skool\.com|youtu\.be|vimeo\.com/i.test(url));
  assert.deepEqual(leaked, [], "no external material fetch " + leaked.join(","));

  await stop(chrome);
  await stop(next);
  await stop(java);
  console.log(JSON.stringify({
    result: "PASS",
    md1_incomplete_no_write: true,
    md1_cancel_keeps_other_edits: true,
    md1_stable_id_reorder: true,
    md1_malformed_retry: true,
    md1_explicit_remove: true,
    no_external_fetch: true,
    test_only: true,
  }));
} finally {
  socket?.close();
  await Promise.all([...children].map(child => stop(child)));
  await rm(work, { recursive: true, force: true });
}
