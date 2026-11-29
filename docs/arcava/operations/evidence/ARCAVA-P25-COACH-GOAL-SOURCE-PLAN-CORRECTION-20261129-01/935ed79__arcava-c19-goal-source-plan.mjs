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
 * Targeted G01-G03 goal/source plan browser path.
 * Does not rerun accepted M01-M06, M-D1, T01-T06, D1-D3, C4 or S01-S07.
 */
const root = new URL("../../../", import.meta.url);
process.chdir(fileURLToPath(root));
const work = await mkdtemp(join(tmpdir(), "arcava-c19-goal-g01-"));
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

const CALM = "c19.synthetic.course.calm-foundation";
const FOCUS = "c19.synthetic.course.focus-reset";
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
  async function setChecked(id, checked) {
    const done = await evaluate(`(() => {
      const input = document.querySelector('[data-c19-source-select="${id}"]');
      if (!input) return false;
      if (input.checked === ${checked}) return true;
      input.click();
      return input.checked === ${checked};
    })()`);
    assert.equal(done, true, "check " + id + " " + checked);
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
  async function clickBlocked(label, statusText) {
    const start = events.length;
    const done = await evaluate(`(() => {
      const button = Array.from(document.querySelectorAll("[aria-label='C19 local goal draft fixture'] button"))
        .find(candidate => candidate.textContent.trim() === ${JSON.stringify(label)} && !candidate.disabled);
      if (!button) return false;
      button.click();
      return true;
    })()`);
    assert.equal(done, true, "blocked " + label);
    await until(() => evaluate(`document.querySelector('[data-c19-status]')?.textContent === ${JSON.stringify(statusText)}`),
      statusText);
    await new Promise(resolve => setTimeout(resolve, 250));
    const extra = events.slice(start).filter(event => event.response.url === endpoint);
    assert.equal(extra.length, 0, "no request " + extra.map(event => event.response.status).join(","));
  }
  async function clickNamed(selector) {
    const done = await evaluate(`(() => {
      const node = document.querySelector(${JSON.stringify(selector)});
      if (!node) return false;
      node.click();
      return true;
    })()`);
    assert.equal(done, true, "click " + selector);
  }
  async function state() {
    return evaluate(`(() => ({
      dirty: document.querySelector("[data-c19-dirty]")?.getAttribute("data-c19-dirty"),
      review: document.querySelector("[data-c19-review-state]")?.getAttribute("data-c19-review-state"),
      revision: document.querySelector("[data-c19-revision]")?.getAttribute("data-c19-revision"),
      digest: document.querySelector("[data-c19-digest]")?.getAttribute("data-c19-digest"),
      status: document.querySelector("[data-c19-status]")?.textContent ?? "",
      notice: document.querySelector("[data-c19-notice]")?.textContent ?? "",
      coverage: document.querySelector("[data-c19-coverage]")?.getAttribute("data-c19-coverage"),
      steps: document.querySelector("[data-c19-steps]")?.getAttribute("data-c19-steps"),
      sources: Array.from(document.querySelectorAll("[data-c19-source]")).map(node => node.getAttribute("data-c19-source")),
      goal: document.querySelector("[data-c19-goal]")?.value ?? "",
      replace: document.querySelector("[data-c19-replace]") !== null,
    }))()`);
  }

  async function proposalSelection(selection, omitted = false) {
    const before = await readFile(journal);
    const reply = await evaluate(`fetch(${JSON.stringify(endpoint)}, { method: "POST",
      headers: {"Content-Type":"application/json"}, body: JSON.stringify({
        action:"propose", learning_goal:"Correction selection fixture",
        ...${omitted ? "{}" : JSON.stringify({candidate_ids:selection})}
      }) }).then(async r => ({status:r.status, body:await r.json()}))`, true);
    assert.deepEqual(await readFile(journal), before, "selection proposal has no journal append");
    return reply;
  }
  for (const selection of [null, "CALM", 1, {}, [CALM, 1], [], [CALM, CALM], ["foreign"], [FOCUS, CALM]]) {
    const reply = await proposalSelection(selection);
    assert.equal(reply.status, 422, "explicit selection " + JSON.stringify(selection));
    assert.equal(reply.body.data, undefined);
  }
  assert.equal((await proposalSelection(undefined, true)).body.data.steps.length, 3);
  const selected = await proposalSelection([CALM]);
  assert.equal(selected.status, 200);
  assert.ok(selected.body.data.steps.every(step => step.source.candidate_id === CALM));
  console.log("PASS G-D1 proxy malformed/omitted/valid selection and no journal append");

  assert.equal((await state()).coverage, "UNASSESSED_SYNTHETIC_FIXTURE");
  await setChecked(CALM, false);
  await setChecked(FOCUS, false);
  assert.equal((await state()).coverage, "UNSET");
  await clickBlocked("Propose sourced outline", "HTTP 422 NO_SELECTED_SOURCE");

  await setChecked(CALM, true);
  await fill("[data-c19-goal]", "");
  await clickBlocked("Propose sourced outline", "HTTP 422 INVALID_GOAL");
  await fill("[data-c19-goal]", "Build a calm two-source practice");

  await fill("[data-c19-budget]", "30");
  const calm = await click("Propose sourced outline", 200);
  assert.equal(await evaluate("document.querySelector('[data-c19-budget]').value"), "30");
  assert.equal(await evaluate("document.querySelector('[data-c19-time]').dataset.c19TimeRemaining"), "20");
  assert.equal(calm.data.steps.length, 2);
  assert.equal(calm.data.steps.every(step => step.source.candidate_id === CALM), true);
  assert.equal(calm.data.goal_context.fixture_template, "CALM_ONLY");
  assert.match(calm.data.gap, /UNASSESSED SEMANTIC COVERAGE/);
  assert.equal(calm.data.steps[0].minutes, 5);

  const saved = await click("Save draft", 201);
  assert.equal(saved.data.time_plan.budget_minutes, 30);
  assert.equal(saved.data.learning_goal, "Build a calm two-source practice");
  assert.equal(saved.data.goal_context.fixture_template, "CALM_ONLY");
  const reviewed = await click("Confirm local review", 201);
  assert.equal(reviewed.data.review_state, "ACCEPTED");
  const keptDigest = reviewed.data.digest;

  await setChecked(FOCUS, true);
  await setChecked(CALM, false);
  await evaluate(`Array.from(document.querySelectorAll("[aria-label='C19 local goal draft fixture'] button"))
    .find(candidate => candidate.textContent.trim() === "Propose sourced outline").click()`);
  await until(async () => (await state()).replace === true, "replace dialog");
  const beforeCancel = await state();
  await clickNamed("[data-c19-replace-cancel]");
  await until(async () => (await state()).replace === false, "replace cancelled");
  assert.equal((await state()).steps, beforeCancel.steps);

  await evaluate(`Array.from(document.querySelectorAll("[aria-label='C19 local goal draft fixture'] button"))
    .find(candidate => candidate.textContent.trim() === "Propose sourced outline").click()`);
  await until(async () => (await state()).replace === true, "replace again");
  const start = events.length;
  await clickNamed("[data-c19-replace-confirm]");
  const focus = await until(() => events.slice(start).find(event => event.response.url === endpoint
    && event.response.status === 200), "focus propose");
  const focusBody = JSON.parse((await cdp("Network.getResponseBody", { requestId: focus.requestId })).body);
  assert.equal(focusBody.data.steps.length, 2);
  assert.equal(focusBody.data.steps.every(step => step.source.candidate_id === FOCUS), true);
  assert.equal(focusBody.data.goal_context.fixture_template, "FOCUS_ONLY");
  assert.equal(focusBody.data.steps[0].minutes, 10);

  await setChecked(CALM, true);
  await evaluate(`Array.from(document.querySelectorAll("[aria-label='C19 local goal draft fixture'] button"))
    .find(candidate => candidate.textContent.trim() === "Propose sourced outline").click()`);
  await until(async () => (await state()).replace === true, "replace both");
  const bothStart = events.length;
  await clickNamed("[data-c19-replace-confirm]");
  const both = await until(() => events.slice(bothStart).find(event => event.response.url === endpoint
    && event.response.status === 200), "both propose");
  const bothBody = JSON.parse((await cdp("Network.getResponseBody", { requestId: both.requestId })).body);
  assert.equal(bothBody.data.steps.length, 3);
  assert.equal(bothBody.data.goal_context.fixture_template, "CALM_THEN_FOCUS");

  const retained = bothBody.data.steps[0].step_id;
  await fill("[data-c19-minutes='" + retained + "']", "");
  await clickNamed("[data-c19-material-add='" + retained + "']");
  await fill("[data-c19-material-title='" + retained + "']", "Private correction reference");
  await fill("[data-c19-material-url='" + retained + "']", "https://www.youtube.com/watch?v=correctionLocal");
  await evaluate(`Array.from(document.querySelectorAll("[aria-label='C19 local goal draft fixture'] button"))
    .find(button => button.textContent.trim() === "Propose sourced outline").click()`);
  await until(async () => (await state()).replace, "correction replace dialog");
  const correctionStart = events.length;
  await clickNamed("[data-c19-replace-confirm]");
  await until(() => events.slice(correctionStart).find(event => event.response.url === endpoint && event.response.status === 200), "correction proposal");
  await until(() => evaluate("document.querySelector('[data-c19-minutes=" + JSON.stringify(retained) + "]').value === ''"), "unknown duration retained");
  assert.equal(await evaluate("document.querySelector('[data-c19-budget]').value"), "30");
  assert.equal(await evaluate("document.querySelector('[data-c19-minutes=" + JSON.stringify(retained) + "]').closest('li').querySelector('[data-c19-provenance]').dataset.c19Provenance"), "UNKNOWN");
  assert.equal(await evaluate("document.querySelector('[data-c19-material-title=" + JSON.stringify(retained) + "]').value"), "Private correction reference");
  const preservedEditor = await evaluate(`({
    budget:document.querySelector("[data-c19-budget]").value,
    minutes:document.querySelector("[data-c19-minutes='${retained}']").value,
    material:document.querySelector("[data-c19-material-title='${retained}']").value,
    revision:document.querySelector("[data-c19-revision]").dataset.c19Revision,
    digest:document.querySelector("[data-c19-digest]").dataset.c19Digest,
    summary:{...document.querySelector("[data-c19-time]").dataset}
  })`);
  assert.equal(preservedEditor.summary.c19TimeStatus, "INCOMPLETE");
  assert.equal(preservedEditor.summary.c19TimeUnknown, "1");
  assert.equal(preservedEditor.summary.c19TimeKnown, "15");
  assert.equal(preservedEditor.summary.c19TimeRemaining, "");
  assert.equal(preservedEditor.summary.c19TimeOverrun, "");
  await evaluate(`Array.from(document.querySelectorAll("[aria-label='C19 local goal draft fixture'] button"))
    .find(button => button.textContent.trim() === "Propose sourced outline").click()`);
  await until(async () => (await state()).replace, "edited cancellation");
  await clickNamed("[data-c19-replace-cancel]");
  await until(async () => !(await state()).replace, "edited cancellation finished");
  const afterCancel = await evaluate(`({
    budget:document.querySelector("[data-c19-budget]").value,
    minutes:document.querySelector("[data-c19-minutes='${retained}']").value,
    material:document.querySelector("[data-c19-material-title='${retained}']").value,
    revision:document.querySelector("[data-c19-revision]").dataset.c19Revision,
    digest:document.querySelector("[data-c19-digest]").dataset.c19Digest,
    summary:{...document.querySelector("[data-c19-time]").dataset}
  })`);
  assert.deepEqual(afterCancel, preservedEditor);
  const bothSaved = await click("Save draft", 201);
  const unknownStep = bothSaved.data.steps.find(step => step.step_id === retained);
  assert.equal(unknownStep.provenance, "UNKNOWN");
  assert.equal(unknownStep.minutes, undefined);
  assert.equal(unknownStep.material_title, "Private correction reference");
  assert.equal(bothSaved.data.time_plan.budget_minutes, 30);
  const loaded = await evaluate(`fetch(${JSON.stringify(endpoint)}, {method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action:"load",draft_id:${JSON.stringify(bothSaved.data.draft_id)}})})
    .then(async r=>({status:r.status,body:await r.json()}))`, true);
  assert.equal(loaded.status, 200);
  assert.deepEqual(loaded.body.data.steps, bothSaved.data.steps);
  assert.deepEqual(loaded.body.data.time_plan, bothSaved.data.time_plan);
  const currentReview = await click("Confirm local review", 201);
  assert.equal(currentReview.data.review_state, "ACCEPTED");
  const currentDigest = currentReview.data.digest;
  await fill("[data-c19-goal]", "Keep an unassessed coach intent");
  const goalEdited = await click("Save draft", 201);
  assert.equal(goalEdited.data.learning_goal, "Keep an unassessed coach intent");
  assert.equal(goalEdited.data.review_state, "INEFFECTIVE");
  assert.notEqual(goalEdited.data.digest, currentDigest);
  assert.equal(goalEdited.data.revision, currentReview.data.revision + 1);

  const previewStart = events.length;
  await clickNamed("[data-c19-preview-editor]");
  const previewWire = await until(() => events.slice(previewStart).find(event => event.response.url === endpoint
    && event.response.status === 200), "preview");
  const preview = JSON.parse((await cdp("Network.getResponseBody", { requestId: previewWire.requestId })).body);
  assert.equal(preview.data.learning_goal, "Keep an unassessed coach intent");
  assert.match(preview.data.coverage_label, /SYNTHETIC FIXTURE ONLY/);
  assert.equal(preview.data.preview_only, true);
  assert.deepEqual(preview.data.time_plan, goalEdited.data.time_plan);
  const previewRetained = preview.data.steps.find(step => step.step_id === retained);
  assert.equal(previewRetained.provenance, "UNKNOWN");
  assert.equal(previewRetained.minutes, undefined);
  assert.equal(previewRetained.step_id, unknownStep.step_id);
  await clickNamed("[data-c19-preview-back]");

  await until(() => evaluate(`document.querySelector("[data-c19-reuse-open='${bothSaved.data.draft_id}']") !== null`),
    "reuse control");
  await evaluate(`document.querySelector("[data-c19-reuse-open='${bothSaved.data.draft_id}']").click()`);
  await fill("[data-c19-reuse-title]", "Independent goal copy");
  const reused = await click("Confirm reuse", 201);
  assert.notEqual(reused.data.draft_id, bothSaved.data.draft_id);
  assert.equal(reused.data.learning_goal, "Keep an unassessed coach intent");
  assert.equal(reused.data.review_receipt, undefined);

  const leaked = requests.filter(url => /youtube\.com|skool\.com|youtu\.be|vimeo\.com/i.test(url));
  assert.deepEqual(leaked, [], "no external fetch " + leaked.join(","));

  await stop(chrome);
  await stop(next);
  await stop(java);
  console.log(JSON.stringify({
    result: "PASS",
    g_d1_proxy_selection: true, g_d2_budget_unknown_material: true, goal_only_current_review_invalidated: true,
    g01_templates: true,
    g01_no_source_no_write: true,
    g02_goal_edit_invalidates: true,
    g03_preview_reuse: true,
    no_external_fetch: true,
    test_only: true,
  }));
} finally {
  socket?.close();
  await Promise.all([...children].map(child => stop(child)));
  await rm(work, { recursive: true, force: true });
}
