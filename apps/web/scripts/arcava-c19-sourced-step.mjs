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
 * Targeted S01–S07 insert-sourced-step smoke. Does not rerun P01-P10 or R01-R09.
 */
const root = new URL("../../../", import.meta.url);
process.chdir(fileURLToPath(root));
const work = await mkdtemp(join(tmpdir(), "arcava-c19-insert-"));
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

  const hostDenied = await rawPost("example.com", JSON.stringify({ action: "sources" }));
  assert.equal(hostDenied.status, 404);
  assert.match(hostDenied.body, /FIXTURE_DISABLED/);
  const originDenied = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://127.0.0.1:9" },
    body: JSON.stringify({ action: "sources" }),
  });
  assert.equal(originDenied.status, 403);
  const authDenied = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin, authorization: "Bearer " + randomUUID() },
    body: JSON.stringify({ action: "sources" }),
  });
  assert.equal(authDenied.status, 422);
  const extra = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ action: "sources", q: "tamper" }),
  });
  assert.equal(extra.status, 422);
  const timedOut = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ action: "sources", force_fetch_timeout: true }),
  });
  assert.equal(timedOut.status, 503);
  const listed = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ action: "sources" }),
  });
  assert.equal(listed.status, 200);
  const listedBody = await listed.json();
  assert.equal(listedBody.data.items.length, 2);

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
  await click("Save draft", 201);

  const addStart = events.length;
  assert.equal(await evaluate(`document.querySelector('[data-c19-add-step]').click() || true`), true);
  await until(() => events.slice(addStart).find(event => event.response.url === endpoint), "sources");
  await until(() => evaluate("document.querySelector('[data-c19-add]') !== null"), "add dialog");
  assert.match(await evaluate("document.querySelector('[data-c19-add-banner]')?.textContent ?? ''"), /SYNTHETIC/);
  await evaluate(`document.querySelector('[data-c19-add]').dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
  await until(() => evaluate("document.querySelector('[data-c19-add]') === null"), "Escape cancel");
  assert.equal(await evaluate("document.querySelector('[data-c19-steps]').getAttribute('data-c19-steps')"), "2");

  async function addFrom(candidate, title) {
    const start = events.length;
    assert.equal(await evaluate(`document.querySelector('[data-c19-add-step]').click() || true`), true);
    await until(() => events.slice(start).find(event => event.response.url === endpoint), "sources " + candidate);
    await until(() => evaluate("document.querySelector('[data-c19-add-source=\"" + candidate + "\"]') !== null"),
      "card " + candidate);
    await evaluate(`document.querySelector('[data-c19-add-source="${candidate}"]').click()`);
    await evaluate(`(() => {
      const input = document.querySelector("[data-c19-add-title]");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(input, ${JSON.stringify(title)});
      input.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    await evaluate(`document.querySelector('[data-c19-add-confirm]').click()`);
    await until(() => evaluate("document.querySelector('[data-c19-add]') === null"), "closed after " + title);
  }
  const beforeCalm = await evaluate("document.querySelector('[data-c19-steps]').getAttribute('data-c19-steps')");
  await addFrom("c19.synthetic.course.calm-foundation", "Added calm settle");
  await addFrom("c19.synthetic.course.focus-reset", "Added focus reset");
  assert.equal(await evaluate("document.querySelector('[data-c19-steps]').getAttribute('data-c19-steps')"),
    String(Number(beforeCalm) + 2));
  assert.equal(await evaluate("document.querySelector('[data-c19-dirty]').getAttribute('data-c19-dirty')"), "true");
  await evaluate(`Array.from(document.querySelectorAll("button")).find(button => button.textContent.trim() === "Confirm local review")?.click()`);
  await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent === 'HTTP 422 UNSAVED_CHANGES'"),
    "dirty review denied");
  const savedInsert = await click("Save draft", 201);
  assert.ok(savedInsert.data.revision >= 2);
  assert.equal(savedInsert.data.steps.length, Number(beforeCalm) + 2);

  const list = await click("Apply filters", 200);
  const row = list.data.items.find(item => item.draft_id === savedInsert.data.draft_id) ?? list.data.items[0];
  await cdp("Fetch.enable", { patterns: [{ urlPattern: "*arcava-c19*", requestStage: "Response" }] });
  failNextReuseResponse = true;
  assert.equal(await evaluate(`(() => {
    const button = document.querySelector('[data-c19-reuse-open="' + ${JSON.stringify(row.draft_id)} + '"]');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`), true);
  await until(() => evaluate("document.querySelector('[data-c19-reuse-confirm]') !== null"), "reuse dialog");
  await evaluate(`document.querySelector('[data-c19-reuse-confirm]').click()`);
  await until(() => evaluate("document.querySelector('[data-c19-reuse]')?.getAttribute('data-c19-reuse-submitted') === 'true'"),
    "reuse submitted");
  assert.equal(await evaluate("document.querySelector('[data-c19-add-step]').disabled"), true);
  assert.equal(await evaluate("document.querySelector('[data-c19-title]').disabled"), true);
  await cdp("Fetch.disable");
  await evaluate(`document.querySelector('[data-c19-reuse-cancel]').click()`);
  await until(() => evaluate("document.querySelector('[data-c19-reuse]') === null"), "abandon reuse");
  assert.equal(await evaluate("document.querySelector('[data-c19-add-step]').disabled"), false);

  await stop(chrome);
  await stop(next);
  await stop(java);
  console.log(JSON.stringify({
    result: "PASS",
    s01_two_sources: true,
    s03_insert_both: true,
    s03_cancel_no_write: true,
    s03_dirty_review_denied: true,
    s04_host_origin_auth_extra_timeout: true,
    s06_reuse_editor_frozen: true,
    s07_keyboard_escape: true,
    test_only: true,
  }));
} finally {
  socket?.close();
  await Promise.all([...children].map(child => stop(child)));
  await rm(work, { recursive: true, force: true });
}
