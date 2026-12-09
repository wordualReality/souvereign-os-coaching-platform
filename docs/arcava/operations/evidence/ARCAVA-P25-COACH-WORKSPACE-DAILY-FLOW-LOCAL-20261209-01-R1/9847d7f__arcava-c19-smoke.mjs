import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";

const root = new URL("../../../", import.meta.url);
process.chdir(fileURLToPath(root));
const work = await mkdtemp(join(tmpdir(), "arcava-c19-smoke-"));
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

async function service(mode) {
  const child = launch("java", ["-cp", classes, "com.projectb.api.http.JourneyUiFixture", journal, mode]);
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

  let backend = await service("seed");
  const version = backend.version;
  let next = await web(backend.port, version);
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
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    const command = commands.get(message.id);
    if (command) {
      commands.delete(message.id);
      if (message.error) command.reject(new Error(message.error.message));
      else command.resolve(message.result);
    } else if (message.method === "Network.responseReceived") events.push(message.params);
    else if (message.method === "Network.loadingFailed") failures.push(message.params);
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
    assert.equal(reply.exceptionDetails, undefined);
    return reply.result.value;
  }
  await cdp("Network.enable");
  await cdp("Page.enable");
  async function navigate() {
    await cdp("Page.navigate", { url: origin + "/coach/journeys" });
    await until(() => evaluate("location.pathname === '/coach/journeys' && document.querySelector('[data-c19-goal]') !== null"),
      "/coach/journeys");
    await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent?.startsWith('HTTP ')"),
      "initial workspace list");
  }
  const c19 = "[aria-label='C19 local goal draft fixture']";
  async function click(label, status) {
    const start = events.length;
    const done = await evaluate(`(() => {
      const button = Array.from(document.querySelectorAll(${JSON.stringify(c19 + " button")}))
        .find(candidate => candidate.textContent.trim() === ${JSON.stringify(label)} && !candidate.disabled);
      if (!button) return false;
      button.scrollIntoView({block:"center"});
      button.click();
      return true;
    })()`);
    assert.equal(done, true, "enabled control: " + label);
    const wire = await until(() => events.slice(start).find(event => event.response.url === endpoint), "C19 response");
    assert.equal(wire.response.status, status);
    await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent?.startsWith('HTTP " + status + "')"),
      "visible C19 status");
    const raw = await cdp("Network.getResponseBody", { requestId: wire.requestId });
    return JSON.parse(raw.body);
  }

  async function press(label) {
    const done = await evaluate(`(() => {
      const button = Array.from(document.querySelectorAll(${JSON.stringify(c19 + " button")}))
        .find(candidate => candidate.textContent.trim() === ${JSON.stringify(label)} && !candidate.disabled);
      if (!button) return false;
      button.click();
      return true;
    })()`);
    assert.equal(done, true, "local control: " + label);
  }

  await navigate();
  const proposed = await click("Propose sourced outline", 200);
  assert.equal(proposed.data.steps.length, 3);
  assert.equal(proposed.data.publication_state, "UNSAVED_PREVIEW");
  assert.equal(await evaluate("document.querySelector('[data-c19-steps]').getAttribute('data-c19-steps')"), "3");
  await evaluate(`(() => {
    const input = document.querySelector(${JSON.stringify(c19 + " li input")});
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(input, "Settle slowly");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  assert.equal(await evaluate("document.querySelector('[data-c19-step] input').value"), "Settle slowly");
  await evaluate(`(() => {
    const input = document.querySelector("[data-c19-title]");
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(input, "Edited calm draft");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  assert.equal(await evaluate("document.querySelector('[data-c19-title]').value"), "Edited calm draft");
  await press("Move down");
  await press("Remove step");
  await until(() => evaluate("document.querySelector('[data-c19-steps]').getAttribute('data-c19-steps') === '2'"), "removed step");
  const saved = await click("Save draft", 201);
  assert.equal(saved.data.status, "draft");
  assert.equal(saved.data.title, "Edited calm draft");
  assert.equal(saved.data.steps.length, 2);
  assert.equal(saved.data.publication_state, "DRAFT");
  const draftId = saved.data.draft_id;
  const revision = saved.data.revision;
  const bytes = await readFile(journal);
  assert.equal(bytes.toString().includes('"op":"publish"') && bytes.toString().split('"op":"publish"').length === 2, true);

  await stop(next);
  await stop(backend.child);
  backend = await service("replay");
  next = await web(backend.port, version);
  await navigate();
  const restored = await click("Reload saved draft", 200);
  assert.equal(restored.data.draft_id, draftId);
  assert.equal(restored.data.revision, revision);
  assert.equal(restored.data.steps.length, 2);
  assert.equal(restored.data.publication_state, "DRAFT");
  assert.equal(await evaluate("document.querySelector('[data-c19-steps]').getAttribute('data-c19-steps')"), "2");
  assert.equal(await evaluate("document.querySelectorAll('[data-c19-hash]').length"), 2);
  assert.equal(await evaluate("document.querySelector('[data-c19-title]').value"), "Edited calm draft");
  assert.equal(restored.data.title, "Edited calm draft");
  assert.equal(restored.data.origin, "C19_GOAL_DRAFT");
  assert.match(String(restored.data.digest ?? ""), /^[0-9a-f]{64}$/);
  assert.equal(restored.data.review_state, "NONE");
  assert.equal(await evaluate("document.querySelector('[data-c19-review-label]')?.textContent"),
    "LOCAL TEST REVIEW, NOT PUBLISHING");
  assert.equal(await evaluate("document.querySelector('[data-c19-dirty]').getAttribute('data-c19-dirty')"), "false");
  const reviewed = await click("Confirm local review", 201);
  assert.equal(reviewed.data.review_state, "ACCEPTED");
  assert.equal(reviewed.data.digest, restored.data.digest);
  assert.equal(reviewed.data.publication_state, "DRAFT");
  assert.ok(reviewed.data.review_receipt?.reviewer_id);
  assert.equal(await evaluate("document.querySelector('[data-c19-review-state]').getAttribute('data-c19-review-state')"),
    "ACCEPTED");
  const journalAfterReview = await readFile(journal);
  assert.equal(journalAfterReview.toString().includes('"op":"c19_local_review"'), true);
  assert.equal(journalAfterReview.toString().includes('"op":"publish"')
    && journalAfterReview.toString().split('"op":"publish"').length === 2, true);

  await stop(next);
  await stop(backend.child);
  backend = await service("replay");
  next = await web(backend.port, version);
  await navigate();
  const reviewRestored = await click("Reload saved draft", 200);
  assert.equal(reviewRestored.data.draft_id, draftId);
  assert.equal(reviewRestored.data.revision, revision);
  assert.equal(reviewRestored.data.review_state, "ACCEPTED");
  assert.equal(reviewRestored.data.digest, restored.data.digest);
  assert.equal(reviewRestored.data.title, "Edited calm draft");
  assert.equal(await evaluate("document.querySelector('[data-c19-title]').value"), "Edited calm draft");

  await evaluate(`(() => {
    const input = document.querySelector("[data-c19-title]");
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(input, "Unsaved review edit");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  assert.equal(await evaluate("document.querySelector('[data-c19-dirty]').getAttribute('data-c19-dirty')"), "true");
  await press("Confirm local review");
  await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent === 'HTTP 422 UNSAVED_CHANGES'"),
    "unsaved review refused");
  assert.equal(await evaluate("document.querySelector('[data-c19-review-state]').getAttribute('data-c19-review-state')"),
    "ACCEPTED");
  const reloadedClean = await click("Reload saved draft", 200);
  assert.equal(reloadedClean.data.review_state, "ACCEPTED");
  assert.equal(reloadedClean.data.title, "Edited calm draft");

  const resaved = await click("Save draft", 201);
  assert.equal(resaved.data.draft_id, draftId);
  assert.equal(resaved.data.title, "Edited calm draft");
  assert.ok(resaved.data.revision >= revision);
  assert.equal(resaved.data.review_state, "INEFFECTIVE");
  const liveRevision = resaved.data.revision;
  const acceptedAgain = await click("Confirm local review", 201);
  assert.equal(acceptedAgain.data.review_state, "ACCEPTED");
  assert.equal(acceptedAgain.data.revision, liveRevision);
  assert.notEqual(acceptedAgain.data.digest, restored.data.digest);
  const journalAfterSave = await readFile(journal);
  const failed = await click("Simulate adapter failure", 503);
  assert.equal(failed.error.code, "ADAPTER_UNAVAILABLE");
  assert.equal(failed.error.retryable, true);
  assert.equal(await evaluate("document.querySelector('[data-c19-notice]')?.textContent?.includes('temporarily unavailable')"), true);
  const timedOut = await click("Simulate fetch timeout", 503);
  assert.equal(timedOut.error.code, "FIXTURE_UNAVAILABLE");
  assert.equal(timedOut.error.retryable, true);
  assert.equal(await evaluate("document.querySelector('[data-c19-notice]')?.textContent?.includes('temporarily unavailable')"), true);
  assert.equal(await evaluate("document.querySelector('[data-c19-title]').value"), "Edited calm draft");
  const still = await click("Reload saved draft", 200);
  assert.equal(still.data.draft_id, draftId);
  assert.equal(still.data.revision, liveRevision);
  assert.equal(still.data.steps.length, 2);
  assert.equal(still.data.title, "Edited calm draft");
  assert.equal(still.data.review_state, "ACCEPTED");
  assert.equal(await evaluate("document.querySelector('[data-c19-title]').value"), "Edited calm draft");
  const reviewFailStart = failures.length;
  await cdp("Network.setBlockedURLs", { urls: [endpoint, "*/api/arcava-c19*"] });
  await press("Confirm local review");
  await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent === 'HTTP 0 FETCH_REJECTED'"),
    "rejected review fetch");
  assert.equal(await evaluate("document.querySelector('[data-c19-notice]')?.textContent?.includes('temporarily unavailable')"), true);
  assert.equal(await evaluate("document.querySelector('[data-c19-review-state]').getAttribute('data-c19-review-state')"),
    "ACCEPTED");
  assert.equal(await evaluate("document.querySelector('[data-c19-title]').value"), "Edited calm draft");
  assert.ok(failures.slice(reviewFailStart).find(event => (event.errorText || event.blockedReason || "").length > 0));
  await cdp("Network.setBlockedURLs", { urls: [] });
  const failStart = failures.length;
  const responseStart = events.length;
  await cdp("Network.setBlockedURLs", { urls: [endpoint, "*/api/arcava-c19*"] });
  await press("Propose sourced outline");
  if (await evaluate("document.querySelector('[data-c19-replace]') !== null")) {
    await press("Replace outline");
  }
  await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent === 'HTTP 0 FETCH_REJECTED'"),
    "rejected fetch status");
  assert.equal(await evaluate("document.querySelector('[data-c19-notice]')?.textContent?.includes('temporarily unavailable')"), true);
  assert.equal(await evaluate("document.querySelector('[data-c19-title]').value"), "Edited calm draft");
  assert.equal(await evaluate("document.querySelector('[data-c19-steps]').getAttribute('data-c19-steps')"), "2");
  assert.equal(await evaluate("document.querySelectorAll('[data-c19-hash]').length"), 2);
  assert.equal(await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(c19 + " button")}))
    .some(button => button.textContent.trim() === "Reload saved draft" && !button.disabled)`), true);
  assert.equal(events.slice(responseStart).some(event => event.response.url === endpoint && event.response.status === 503), false);
  const rejected = failures.slice(failStart).find(event =>
    (event.errorText || event.blockedReason || "").length > 0);
  assert.ok(rejected, "CDP Network.loadingFailed for blocked C19 fetch");
  assert.deepEqual(await readFile(journal), journalAfterSave);
  await cdp("Network.setBlockedURLs", { urls: [] });
  const recovered = await click("Reload saved draft", 200);
  assert.equal(recovered.data.draft_id, draftId);
  assert.equal(recovered.data.revision, liveRevision);
  assert.equal(recovered.data.title, "Edited calm draft");
  assert.equal(await evaluate("document.querySelector('[data-c19-title]').value"), "Edited calm draft");

  async function idle(label) {
    await until(() => evaluate(`!!Array.from(document.querySelectorAll(${JSON.stringify(c19 + " button")}))
      .find(button => button.textContent.trim() === "New draft" && !button.disabled)`), label);
  }
  async function title(value) {
    await evaluate(`(() => {
      const input = document.querySelector("[data-c19-title]");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(input, ${JSON.stringify(value)});
      input.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
  }
  await idle("after recovered");
  await press("New draft");
  await click("Propose sourced outline", 200);
  await title("Workspace two");
  const secondSaved = await click("Save draft", 201);
  assert.equal(secondSaved.data.title, "Workspace two");
  assert.notEqual(secondSaved.data.draft_id, draftId);
  await idle("after second save");
  await press("New draft");
  await click("Propose sourced outline", 200);
  await title("Workspace three");
  const thirdSaved = await click("Save draft", 201);
  assert.equal(thirdSaved.data.title, "Workspace three");
  assert.notEqual(thirdSaved.data.draft_id, secondSaved.data.draft_id);
  await idle("after third save");
  const listed = await click("Apply filters", 200);
  assert.ok(listed.data.items.length >= 3, "workspace list has three drafts");
  assert.equal(await evaluate("document.querySelector('[data-c19-drafts]').getAttribute('data-c19-drafts')"),
    String(listed.data.items.length));
  await evaluate(`(() => {
    const input = document.querySelector("[data-c19-search]");
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(input, "calm");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  const searched = await click("Apply filters", 200);
  assert.ok(searched.data.items.length >= 1
    && searched.data.items.every(item => String(item.title).toLowerCase().includes("calm")),
    "W02 search titles");
  await evaluate(`(() => {
    const input = document.querySelector("[data-c19-search]");
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(input, "");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  const visible = await click("Apply filters", 200);
  assert.ok(visible.data.items.length >= 3, "workspace list restored after search");

  await title("Dirty workspace title");
  assert.equal(await evaluate("document.querySelector('[data-c19-dirty]').getAttribute('data-c19-dirty')"), "true");
  const otherOpen = visible.data.items.find(item => item.draft_id !== thirdSaved.data.draft_id);
  const openedDirty = await evaluate(`(() => {
    const button = document.querySelector('[data-c19-row="' + ${JSON.stringify(otherOpen.draft_id)} + '"] button');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`);
  assert.equal(openedDirty, true);
  await until(() => evaluate("document.querySelector('[data-c19-switch]') !== null"), "dirty switch");
  await evaluate(`Array.from(document.querySelectorAll("[data-c19-switch] button"))
    .find(button => button.textContent.trim() === "Stay on this draft").click()`);
  await until(() => evaluate("document.querySelector('[data-c19-switch]') === null"), "stay on draft");
  assert.equal(await evaluate("document.querySelector('[data-c19-title]').value"), "Dirty workspace title");
  const openedAgain = await evaluate(`(() => {
    const button = document.querySelector('[data-c19-row="' + ${JSON.stringify(otherOpen.draft_id)} + '"] button');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`);
  assert.equal(openedAgain, true);
  await until(() => evaluate("document.querySelector('[data-c19-switch]') !== null"), "dirty switch again");
  const switchStart = events.length;
  await evaluate(`Array.from(document.querySelectorAll("[data-c19-switch] button"))
    .find(button => button.textContent.trim() === "Discard and switch").click()`);
  const switched = await until(() => events.slice(switchStart).find(event => event.response.url === endpoint),
    "discard load");
  assert.equal(switched.response.status, 200);
  await until(() => evaluate("document.querySelector('[data-c19-title]').value === "
    + JSON.stringify(otherOpen.title)), "discarded to selected draft");
  assert.equal(await evaluate("document.querySelector('[data-c19-dirty]').getAttribute('data-c19-dirty')"), "false");

  await stop(next);
  await stop(backend.child);
  backend = await service("replay");
  next = await web(backend.port, version);
  await navigate();
  await cdp("Network.deleteCookies", { name: "arcava_c19_draft", url: origin + "/" });
  const resumed = await click("Apply filters", 200);
  assert.ok(resumed.data.items.length >= 3, "W01 list without cookie");
  assert.equal(await evaluate("document.querySelector('[data-c19-workspace]') !== null"), true);
  assert.equal(await evaluate("document.querySelector('h3')?.textContent"), "Meine Kursentwürfe");

  const previewItems = resumed.data.items.slice(0, 3);
  assert.equal(previewItems.length >= 3, true, "P01 three owned drafts");
  const previewed = [];
  for (const item of previewItems) {
    const start = events.length;
    const opened = await evaluate(`(() => {
      const button = document.querySelector('[data-c19-preview-open="' + ${JSON.stringify(item.draft_id)} + '"]');
      if (!button || button.disabled) return false;
      button.click();
      return true;
    })()`);
    assert.equal(opened, true, "P01 preview control " + item.draft_id);
    const wire = await until(() => events.slice(start).find(event => event.response.url === endpoint),
      "P01 preview response");
    assert.equal(wire.response.status, 200);
    const raw = await cdp("Network.getResponseBody", { requestId: wire.requestId });
    const body = JSON.parse(raw.body);
    assert.equal(body.data.draft_id, item.draft_id);
    assert.equal(body.data.revision, item.revision);
    assert.equal(body.data.preview_only, true);
    assert.equal(body.data.assignable, false);
    assert.equal(body.data.published, false);
    assert.equal(body.data.test_only, true);
    assert.equal(body.data.publication_state, "NOT_PUBLISHED");
    assert.ok(Array.isArray(body.data.steps) && body.data.steps.length >= 1);
    previewed.push(body.data);
  }
  assert.equal(await evaluate("document.querySelector('[data-c19-preview-banner]')?.textContent"),
    "TEST_ONLY · NOT_ASSIGNED · NOT_PUBLISHED");
  assert.equal(await evaluate("document.querySelector('[data-c19-preview-title]')?.textContent"),
    previewed[previewed.length - 1].title);
  assert.equal(await evaluate("document.querySelector('[data-c19-preview] [data-c19-hash]')"), null);
  assert.equal(await evaluate("document.querySelector('[data-c19-preview]')?.textContent?.includes('reviewer')"),
    false);
  const beforeStep = await evaluate("document.querySelector('[data-c19-preview-current=\"true\"]')?.getAttribute('data-c19-preview-step')");
  await evaluate(`(() => {
    const section = document.querySelector("[data-c19-preview]");
    section.focus();
    section.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
  })()`);
  if ((previewed[previewed.length - 1].steps?.length ?? 0) > 1) {
    await until(() => evaluate("document.querySelector('[data-c19-preview-current=\"true\"]')?.getAttribute('data-c19-preview-step') !== "
      + JSON.stringify(beforeStep)), "P03 keyboard next step");
    await press("Previous step");
  }
  await press("Next step");
  const originDenied = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://127.0.0.1:9" },
    body: JSON.stringify({
      action: "preview",
      draft_id: previewItems[0].draft_id,
      expected_revision: previewItems[0].revision,
    }),
  });
  assert.equal(originDenied.status, 403);
  const invalidPreview = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({
      action: "preview",
      draft_id: previewItems[0].draft_id,
      expected_revision: previewItems[0].revision,
      digest: "nope",
    }),
  });
  assert.equal(invalidPreview.status, 422);
  await title("Dirty client preview title");
  assert.equal(await evaluate("document.querySelector('[data-c19-dirty]').getAttribute('data-c19-dirty')"), "true");
  await until(() => evaluate("document.querySelector('[data-c19-preview]') === null"), "P04 dirty clears preview");
  await press("Klientensicht prüfen");
  await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent === 'HTTP 422 UNSAVED_CHANGES'"),
    "P04 dirty preview denied");
  assert.equal(await evaluate("document.querySelector('[data-c19-preview]')"), null);
  const previewSwitchStart = events.length;
  const openedForEditor = await evaluate(`(() => {
    const button = document.querySelector('[data-c19-row="' + ${JSON.stringify(previewItems[0].draft_id)} + '"] button');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`);
  assert.equal(openedForEditor, true);
  await until(() => evaluate("document.querySelector('[data-c19-switch]') !== null"), "P04 discard to open");
  await evaluate(`Array.from(document.querySelectorAll("[data-c19-switch] button"))
    .find(button => button.textContent.trim() === "Discard and switch").click()`);
  const discarded = await until(() => events.slice(previewSwitchStart).find(event => event.response.url === endpoint),
    "P04 discard load");
  assert.equal(discarded.response.status, 200);
  await until(() => evaluate("document.querySelector('[data-c19-dirty]').getAttribute('data-c19-dirty') === 'false'"),
    "P04 editor clean");
  const reloadedPreviewDraft = { data: previewItems[0] };
  const editorPreviewStart = events.length;
  const editorPreviewed = await evaluate(`(() => {
    const button = document.querySelector('[data-c19-preview-editor]');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`);
  assert.equal(editorPreviewed, true);
  const editorWire = await until(() => events.slice(editorPreviewStart).find(event => event.response.url === endpoint),
    "P07 editor preview");
  assert.equal(editorWire.response.status, 200);
  const journalBeforeLoss = await readFile(journal);
  await cdp("Network.setBlockedURLs", { urls: [endpoint, "*/api/arcava-c19*"] });
  const editorPreviewButton = await evaluate(`(() => {
    const button = document.querySelector('[data-c19-preview-editor]');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`);
  assert.equal(editorPreviewButton, true);
  await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent === 'HTTP 0 FETCH_REJECTED'"),
    "P07 preview fetch rejected");
  await until(() => evaluate("document.querySelector('[data-c19-preview]') === null"), "P07 preview cleared");
  await cdp("Network.setBlockedURLs", { urls: [] });
  assert.deepEqual(await readFile(journal), journalBeforeLoss);

  await stop(next);
  await stop(backend.child);
  backend = await service("replay");
  next = await web(backend.port, version);
  await navigate();
  await idle("after preview restart");
  const restartedList = await click("Apply filters", 200);
  const restartedItem = restartedList.data.items.find(item => item.draft_id === reloadedPreviewDraft.data.draft_id)
    ?? restartedList.data.items[0];
  const restartStart = events.length;
  const restartOpened = await evaluate(`(() => {
    const button = document.querySelector('[data-c19-preview-open="' + ${JSON.stringify(restartedItem.draft_id)} + '"]');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`);
  assert.equal(restartOpened, true, "P09 restart preview");
  const restartWire = await until(() => events.slice(restartStart).find(event => event.response.url === endpoint),
    "P09 restart preview response");
  assert.equal(restartWire.response.status, 200);
  const restartRaw = await cdp("Network.getResponseBody", { requestId: restartWire.requestId });
  const restartBody = JSON.parse(restartRaw.body);
  assert.equal(restartBody.data.draft_id, restartedItem.draft_id);
  assert.equal(restartBody.data.preview_only, true);
  assert.equal(await evaluate("document.querySelector('[data-c19-preview-banner]')?.textContent"),
    "TEST_ONLY · NOT_ASSIGNED · NOT_PUBLISHED");

  const reuseSource = restartedList.data.items.find(item => item.draft_id === restartedItem.draft_id)
    ?? restartedList.data.items[0];
  const listBeforeReuse = restartedList.data.items.length;
  const reuseOpen = await evaluate(`(() => {
    const button = document.querySelector('[data-c19-reuse-open="' + ${JSON.stringify(reuseSource.draft_id)} + '"]');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`);
  assert.equal(reuseOpen, true, "R01 reuse control");
  await until(() => evaluate("document.querySelector('[data-c19-reuse]') !== null"), "R01 reuse dialog");
  assert.equal(await evaluate("document.querySelector('[data-c19-reuse-banner]')?.textContent"),
    "TEST_ONLY · NOT_ASSIGNED · NOT_PUBLISHED");
  assert.equal(await evaluate("document.querySelector('[data-c19-reuse-source]')?.textContent?.includes("
    + JSON.stringify(reuseSource.title) + ")"), true);
  await evaluate(`document.querySelector('[data-c19-reuse-cancel]').click()`);
  await until(() => evaluate("document.querySelector('[data-c19-reuse]') === null"), "R03 cancel reuse");
  const afterCancel = await click("Apply filters", 200);
  assert.equal(afterCancel.data.items.length, listBeforeReuse, "R03 cancel is not a write");

  const reuseOpen2 = await evaluate(`(() => {
    const button = document.querySelector('[data-c19-reuse-open="' + ${JSON.stringify(reuseSource.draft_id)} + '"]');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`);
  assert.equal(reuseOpen2, true);
  await until(() => evaluate("document.querySelector('[data-c19-reuse-confirm]') !== null"), "R01 confirm ready");
  const reuseStart = events.length;
  await evaluate(`document.querySelector('[data-c19-reuse-confirm]').click()`);
  const reuseWire = await until(() => events.slice(reuseStart).find(event => event.response.url === endpoint),
    "R01 reuse response");
  assert.equal(reuseWire.response.status, 201);
  const reuseRaw = await cdp("Network.getResponseBody", { requestId: reuseWire.requestId });
  const reuseBody = JSON.parse(reuseRaw.body);
  assert.notEqual(reuseBody.data.draft_id, reuseSource.draft_id);
  assert.equal(reuseBody.data.review_state, "NONE");
  assert.equal(reuseBody.data.review_receipt, undefined);
  assert.ok(Array.isArray(reuseBody.data.steps) && reuseBody.data.steps.length >= 1);
  await until(() => evaluate("document.querySelector('[data-c19-review-id]')?.textContent?.includes("
    + JSON.stringify(reuseBody.data.draft_id) + ")"), "R02 editor opens copy");
  assert.equal(await evaluate("document.querySelector('[data-c19-review-state]')?.textContent"), "Review NONE");
  const afterReuseList = await click("Apply filters", 200);
  assert.ok(afterReuseList.data.items.some(item => item.draft_id === reuseSource.draft_id
    && item.revision === reuseSource.revision), "R01 original still listed");
  assert.ok(afterReuseList.data.items.some(item => item.draft_id === reuseBody.data.draft_id),
    "R02 copy listed");

  await title("Dirty reuse title");
  assert.equal(await evaluate("document.querySelector('[data-c19-dirty]').getAttribute('data-c19-dirty')"), "true");
  const dirtyReuse = await evaluate(`(() => {
    const button = document.querySelector('[data-c19-reuse-open="' + ${JSON.stringify(reuseSource.draft_id)} + '"]');
    if (!button) return false;
    button.click();
    return true;
  })()`);
  assert.equal(dirtyReuse, true);
  await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent === 'HTTP 422 UNSAVED_CHANGES'"),
    "R03 dirty reuse denied");
  assert.equal(await evaluate("document.querySelector('[data-c19-reuse]')"), null);

  const reuseOriginDenied = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://127.0.0.1:9" },
    body: JSON.stringify({
      action: "reuse",
      draft_id: reuseSource.draft_id,
      expected_revision: reuseSource.revision,
      title: "Origin copy",
      key: crypto.randomUUID(),
    }),
  });
  assert.equal(reuseOriginDenied.status, 403);
  const reuseExtra = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({
      action: "reuse",
      draft_id: reuseSource.draft_id,
      expected_revision: reuseSource.revision,
      title: "Extra copy",
      key: crypto.randomUUID(),
      steps: [{ step_id: "tamper" }],
    }),
  });
  assert.equal(reuseExtra.status, 422);
  const reuseTimeout = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({
      action: "reuse",
      draft_id: reuseSource.draft_id,
      expected_revision: reuseSource.revision,
      title: "Timeout copy",
      key: crypto.randomUUID(),
      force_fetch_timeout: true,
    }),
  });
  assert.equal(reuseTimeout.status, 503);

  console.log(JSON.stringify({
    result: "PASS",
    draft_id: draftId,
    revision: liveRevision,
    title: recovered.data.title,
    steps: recovered.data.steps.length,
    a1_preview: true, a2_edit_save: true, a3_restart: true, a3_title_restored: true,
    a3_save_after_restart: true,
    a7_adapter_error: true, a7_fetch_timeout: true,
    a7_browser_fetch_rejected: true,
    r01_review: true, r02_restart: true, r03_unsaved_and_invalidate: true, r07_review_fetch_rejected: true,
    w01_list: true, w02_search: true, w08_dirty_switch: true, w09_restart: true, w10_workspace_ui: true,
    p01_three_owned: true, p03_nav_banner: true, p04_dirty_deny: true, p07_error_clears: true,
    p09_restart_preview: true, p10_workspace_regressed: true,
    ru01_copy: true, ru03_cancel_dirty: true, ru06_origin_extra: true, ru07_timeout: true,
    loading_failed: rejected.errorText || rejected.blockedReason,
    test_only: true, no_live_kdb: true,
  }));
} finally {
  socket?.close();
  await Promise.all([...children].map(child => stop(child)));
  await rm(work, { recursive: true, force: true });
}
