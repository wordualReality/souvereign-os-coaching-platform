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
 * Same-QS D1/D2 correction only: lost-response retry identity, abandon then
 * fresh key, coherent list revision after copy edit, host deny, keyboard.
 * Does not rerun accepted P01-P10 or R01-R09 suites.
 */
const root = new URL("../../../", import.meta.url);
process.chdir(fileURLToPath(root));
const work = await mkdtemp(join(tmpdir(), "arcava-c19-reuse-corr-"));
const journal = join(work, "journal.ndjson");
const classes = join(work, "classes");
const coach = randomUUID();
const client = randomUUID();
const tenant = "11111111-1111-4111-8111-111111111111";
const CALM = "c19.synthetic.course.calm-foundation";
const FOCUS = "c19.synthetic.course.focus-reset";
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

async function service() {
  const child = launch("java", ["-cp", classes, "com.projectb.api.http.JourneyUiFixture", journal, "seed"]);
  let log = "";
  child.stdout.on("data", chunk => { log += chunk; });
  child.stderr.pipe(process.stderr);
  const port = await until(() => log.match(/^PORT (\d+)$/m)?.[1], "Java listener");
  return { child, port, version: log.match(/^VERSION (\S+)$/m)?.[1] };
}

const listener = createServer();
listener.listen(0, "127.0.0.1");
await once(listener, "listening");
const port = listener.address().port;
await new Promise(resolve => listener.close(resolve));
const origin = "http://127.0.0.1:" + port;
const endpoint = origin + "/api/arcava-c19";

async function web(servicePort, version) {
  const child = launch(process.execPath, ["node_modules/next/dist/bin/next", "start",
    "apps/web", "--hostname", "127.0.0.1", "--port", String(port)], {
    env: { ...env, ARCAVA_UI01_MODE: "TEST_LOOPBACK_ONLY", ARCAVA_UI01_SERVICE_PORT: servicePort,
      ARCAVA_UI01_VERSION: version },
  });
  child.stdout.pipe(process.stdout);
  child.stderr.pipe(process.stderr);
  await until(async () => fetch(origin).then(response => response.ok).catch(() => false), "Next listener");
  return child;
}

function reuseOps() {
  return readFile(journal, "utf8").then(text => (text.match(/"op":"reuse"/g) || []).length);
}

function rawReuse(hostHeader, body) {
  return new Promise((resolve, reject) => {
    const payload = Buffer.from(body);
    const request = http.request({
      hostname: "127.0.0.1",
      port,
      path: "/api/arcava-c19",
      method: "POST",
      headers: {
        host: hostHeader,
        origin,
        "content-type": "application/json",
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

  const backend = await service();
  const javaBase = "http://127.0.0.1:" + backend.port + "/project-b/v1/tenants/" + tenant;
  async function saveDraft(title, key) {
    const proposed = await fetch(javaBase + "/journeys/draft-proposals", {
      method: "POST",
      headers: { Authorization: "Bearer " + coach, "Content-Type": "application/json" },
      body: JSON.stringify({ learning_goal: "Build a calm two-source practice", candidate_ids: [CALM, FOCUS] }),
    });
    assert.equal(proposed.status, 200, "propose " + title);
    const steps = (await proposed.json()).data.steps.slice(0, 2);
    const saved = await fetch(javaBase + "/journeys/draft-proposals/commit", {
      method: "POST",
      headers: { Authorization: "Bearer " + coach, "Content-Type": "application/json",
        "Idempotency-Key": key },
      body: JSON.stringify({ learning_goal: "Build a calm two-source practice", title, steps }),
    });
    assert.equal(saved.status, 201, "save " + title);
    return (await saved.json()).data;
  }
  const sourceA = await saveDraft("Correction source A", randomUUID());
  const sourceB = await saveDraft("Correction source B", randomUUID());
  const next = await web(backend.port, backend.version);

  const hostDenied = await rawReuse("example.com", JSON.stringify({
    action: "reuse",
    draft_id: sourceA.draft_id,
    expected_revision: sourceA.revision,
    title: "Host copy",
    key: randomUUID(),
  }));
  assert.equal(hostDenied.status, 404, "wrong Host is fixture-disabled");
  assert.match(hostDenied.body, /FIXTURE_DISABLED/);
  assert.equal(hostDenied.body.includes("\"data\""), false);
  assert.equal(await reuseOps(), 0, "host deny is not a write");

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
  const failures = [];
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
    else if (message.method === "Network.loadingFailed") failures.push(message.params);
    else if (message.method === "Fetch.requestPaused") {
      const params = message.params;
      fetchGate = fetchChain(params);
    }
  });
  function cdp(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      commands.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  function fetchChain(params) {
    return fetchGate.catch(() => {}).then(async () => {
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
  async function evaluate(expression) {
    const reply = await cdp("Runtime.evaluate", { expression, returnByValue: true });
    assert.equal(reply.exceptionDetails, undefined, expression);
    return reply.result.value;
  }
  await cdp("Network.enable");
  await cdp("Page.enable");
  await cdp("Page.navigate", { url: origin + "/coach/journeys" });
  await until(() => evaluate("location.pathname === '/coach/journeys' && document.querySelector('[data-c19-reuse-open]') !== null"),
    "/coach/journeys with drafts");

  async function openReuse(draftId) {
    const opened = await evaluate(`(() => {
      const button = document.querySelector('[data-c19-reuse-open="' + ${JSON.stringify(draftId)} + '"]');
      if (!button || button.disabled) return false;
      button.click();
      return true;
    })()`);
    assert.equal(opened, true, "open reuse " + draftId);
    await until(() => evaluate("document.querySelector('[data-c19-reuse]') !== null"), "reuse dialog");
  }

  await openReuse(sourceA.draft_id);
  const escapeClosed = await evaluate(`(() => {
    const dialog = document.querySelector('[data-c19-reuse]');
    dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return true;
  })()`);
  assert.equal(escapeClosed, true);
  await until(() => evaluate("document.querySelector('[data-c19-reuse]') === null"), "Escape cancels unsubmitted reuse");
  assert.equal(await reuseOps(), 0, "Escape before submit is not a write");

  await openReuse(sourceA.draft_id);
  await cdp("Fetch.enable", { patterns: [{ urlPattern: "*arcava-c19*", requestStage: "Response" }] });
  failNextReuseResponse = true;
  const confirmClicked = await evaluate(`(() => {
    const button = document.querySelector('[data-c19-reuse-confirm]');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`);
  assert.equal(confirmClicked, true, "first confirm");
  await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent === 'HTTP 0 FETCH_REJECTED'"),
    "C1 lost response after commit");
  await until(() => evaluate("document.querySelector('[data-c19-reuse]') !== null"), "C1 dialog stays open");
  assert.equal(await evaluate("document.querySelector('[data-c19-reuse]').getAttribute('data-c19-reuse-submitted')"), "true");
  const pendingKey = await evaluate("document.querySelector('[data-c19-reuse]').getAttribute('data-c19-reuse-key')");
  assert.match(pendingKey, /^[0-9a-f-]{36}$/i, "C1 frozen key");
  assert.equal(await evaluate("document.querySelector('[data-c19-reuse-title]').disabled"), true);
  assert.equal(await reuseOps(), 1, "C1 committed once despite lost response");
  const switchBlocked = await evaluate(`(() => {
    const button = document.querySelector('[data-c19-reuse-open="' + ${JSON.stringify(sourceB.draft_id)} + '"]');
    return !button || button.disabled;
  })()`);
  assert.equal(switchBlocked, true, "C1 cannot switch source while submitted");

  const retryStart = events.length;
  const retryClicked = await evaluate(`(() => {
    const button = document.querySelector('[data-c19-reuse-confirm]');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`);
  assert.equal(retryClicked, true, "C1 exact retry");
  const retryWire = await until(() => events.slice(retryStart).find(event => event.response.url === endpoint
    && event.response.status === 201), "C1 retry 201");
  const retryRaw = await cdp("Network.getResponseBody", { requestId: retryWire.requestId });
  const retryBody = JSON.parse(retryRaw.body);
  const copyA = retryBody.data.draft_id;
  assert.notEqual(copyA, sourceA.draft_id);
  assert.equal(retryBody.data.revision, 1);
  assert.equal(await reuseOps(), 1, "C1 retry does not append");
  await until(() => evaluate("document.querySelector('[data-c19-reuse]') === null"), "C1 dialog closes after retry");
  await cdp("Fetch.disable");

  await evaluate(`(() => {
    const input = document.querySelector("[data-c19-title]");
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(input, "Correction edited copy");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  const saveStart = events.length;
  const saved = await evaluate(`(() => {
    const button = Array.from(document.querySelectorAll("button"))
      .find(candidate => candidate.textContent.trim() === "Save draft" && !candidate.disabled);
    if (!button) return false;
    button.click();
    return true;
  })()`);
  assert.equal(saved, true, "save edited copy");
  const saveWire = await until(() => events.slice(saveStart).find(event => event.response.url === endpoint
    && event.response.status === 201), "copy save 201");
  const saveRaw = await cdp("Network.getResponseBody", { requestId: saveWire.requestId });
  const savedCopy = JSON.parse(saveRaw.body).data;
  assert.ok(savedCopy.revision > 1, "copy revision advanced");
  await until(() => evaluate("document.querySelector('[data-c19-revision]')?.getAttribute('data-c19-revision') === "
    + JSON.stringify(String(savedCopy.revision))), "editor shows saved revision");
  await until(() => evaluate(`(() => {
    const row = document.querySelector('[data-c19-row="' + ${JSON.stringify(copyA)} + '"]');
    return row?.textContent?.includes("revision " + ${JSON.stringify(String(savedCopy.revision))}) === true;
  })()`), "list row revision matches edited copy");

  const retryAfterEdit = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({
      action: "reuse",
      draft_id: sourceA.draft_id,
      expected_revision: sourceA.revision,
      title: sourceA.title + " Kopie",
      key: pendingKey,
    }),
  });
  assert.equal(retryAfterEdit.status, 201, "C2 exact retry after copy edit");
  const replay = await retryAfterEdit.json();
  assert.equal(replay.data.draft_id, copyA);
  assert.equal(replay.data.revision, savedCopy.revision);
  assert.equal(replay.data.title, "Correction edited copy");
  assert.equal(replay.data.digest, savedCopy.digest);
  assert.equal(await reuseOps(), 1, "C2 retry is not an append");
  const editorTitle = await evaluate("document.querySelector('[data-c19-title]').value");
  assert.equal(editorTitle, "Correction edited copy", "C2 does not overwrite editor with stale copy");

  await cdp("Fetch.enable", { patterns: [{ urlPattern: "*arcava-c19*", requestStage: "Response" }] });
  failNextReuseResponse = true;
  await openReuse(sourceB.draft_id);
  const abandonClicked = await evaluate(`(() => {
    const button = document.querySelector('[data-c19-reuse-confirm]');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`);
  assert.equal(abandonClicked, true);
  await until(() => evaluate("document.querySelector('[data-c19-reuse-uncertain]')?.getAttribute('data-c19-reuse-uncertain') === 'true'"
    + " || document.querySelector('[data-c19-reuse]')?.getAttribute('data-c19-reuse-uncertain') === 'true'"),
    "B uncertain");
  const abandonedKey = await evaluate("document.querySelector('[data-c19-reuse]').getAttribute('data-c19-reuse-key')");
  assert.notEqual(abandonedKey, pendingKey);
  await evaluate(`document.querySelector('[data-c19-reuse-cancel]').click()`);
  await until(() => evaluate("document.querySelector('[data-c19-reuse]') === null"), "abandon closes dialog");
  await cdp("Fetch.disable");
  const afterAbandon = await reuseOps();
  await openReuse(sourceB.draft_id);
  const freshKeyBefore = await evaluate("document.querySelector('[data-c19-reuse]').getAttribute('data-c19-reuse-key')");
  assert.equal(freshKeyBefore, "", "abandoned intent does not keep key");
  const freshStart = events.length;
  const enterSubmit = await evaluate(`(() => {
    const form = document.querySelector('[data-c19-reuse]');
    if (!form) return false;
    form.requestSubmit();
    return true;
  })()`);
  assert.equal(enterSubmit, true, "keyboard submit");
  const freshWire = await until(() => events.slice(freshStart).find(event => event.response.url === endpoint
    && event.response.status === 201), "fresh intent 201");
  const freshRaw = await cdp("Network.getResponseBody", { requestId: freshWire.requestId });
  const freshBody = JSON.parse(freshRaw.body);
  assert.notEqual(freshBody.data.draft_id, copyA);
  assert.notEqual(freshBody.data.draft_id, sourceB.draft_id);
  assert.ok(await reuseOps() > afterAbandon, "fresh intent after abandon is a new copy");
  const original = await fetch(javaBase + "/journeys/drafts/" + sourceA.draft_id, {
    headers: { Authorization: "Bearer " + coach },
  });
  assert.equal(original.status, 200);
  const originalBody = await original.json();
  assert.equal(originalBody.data.revision, sourceA.revision);
  assert.equal(originalBody.data.title, "Correction source A");

  await stop(chrome);
  await stop(next);
  await stop(backend.child);
  console.log(JSON.stringify({
    result: "PASS",
    c1_lost_response_retry_same_id: true,
    c1_one_append: true,
    c1_abandon_fresh_key: true,
    c2_retry_current_revision: true,
    host_denied_404: true,
    keyboard_escape_cancel: true,
    keyboard_submit: true,
    in_flight_switch_blocked: true,
    original_unchanged: true,
    test_only: true,
  }));
} finally {
  socket?.close();
  await Promise.all([...children].map(child => stop(child)));
  await rm(work, { recursive: true, force: true });
}
