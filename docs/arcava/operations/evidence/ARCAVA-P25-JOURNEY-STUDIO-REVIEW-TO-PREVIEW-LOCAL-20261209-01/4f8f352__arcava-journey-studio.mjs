import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";

const root = new URL("../../../", import.meta.url);
process.chdir(fileURLToPath(root));
const work = await mkdtemp(join(tmpdir(), "arcava-journey-studio-"));
const journal = join(work, "journal.ndjson");
const classes = join(work, "classes");
const shots = process.env.ARCAVA_JOURNEY_STUDIO_SHOTS || join(work, "shots");
const logPath = process.env.ARCAVA_JOURNEY_STUDIO_LOG || join(work, "journey-studio-cdp.log");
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
  for (let i = 0; i < 150; i++) {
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
const c19 = origin + "/api/arcava-c19";
const ui01 = origin + "/api/arcava-ui01";
const c19Root = "[aria-label='C19 local goal draft fixture']";
const ui01Root = "[aria-label='Synthetic local journey fixture']";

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

function luminance(rgb) {
  const match = String(rgb).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  assert.ok(match, "rgb " + rgb);
  const channels = match.slice(1, 4).map(value => {
    const channel = Number(value) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}
function contrastRatio(foreground, background) {
  const a = luminance(foreground);
  const b = luminance(background);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

function attach(wsUrl) {
  const socket = new WebSocket(wsUrl);
  const commands = new Map();
  const events = [];
  const paused = [];
  let sequence = 0;
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (message.method === "Fetch.requestPaused") {
      paused.push(message.params);
      return;
    }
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
  async function evaluate(expression) {
    const reply = await cdp("Runtime.evaluate", { expression, returnByValue: true });
    assert.equal(reply.exceptionDetails, undefined);
    return reply.result.value;
  }
  async function continueOrIgnore(item) {
    try {
      await cdp("Fetch.continueRequest", { requestId: item.requestId });
    } catch (error) {
      if (!String(error.message).includes("Invalid InterceptionId")) throw error;
    }
  }
  return { socket, cdp, evaluate, events, paused, continueOrIgnore };
}

const transcript = [];
function note(line) {
  transcript.push(line);
  console.log(line);
}

let coachSession;
let clientSession;
try {
  await mkdir(classes);
  await mkdir(shots, { recursive: true });
  const src = "services/api/src/";
  const pkg = "/java/com/projectb/api/";
  execFileSync("javac", ["-Xlint:all", "-Werror", "-d", classes,
    ...["domain/JourneyKernel", "domain/JourneyJournal", "domain/C19LocalReview", "domain/C19TimePlan", "domain/C19MaterialRefs", "domain/C19GoalContext", "domain/GoalProposalAdapter", "json/JsonMini",
      "http/JourneyHttpServer", "http/JourneyProducer", "http/TrustedKdbVerifier", "http/TrustedPiacVerifier"]
      .map(name => src + "main" + pkg + name + ".java"),
    ...["JourneyPathTest", "JourneyUiFixture"].map(name => src + "test" + pkg + "http/" + name + ".java"),
  ], { stdio: "inherit" });

  const backend = await service();
  await web(backend.port, backend.version);
  const profile = join(work, "browser");
  const chrome = launch(process.env.ARCAVA_UI01_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ["--headless", "--disable-background-networking", "--disable-sync", "--no-first-run", "--remote-debugging-port=0",
      "--user-data-dir=" + profile, "about:blank"]);
  chrome.stderr.resume();
  const activePort = await until(async () => {
    try { return (await readFile(join(profile, "DevToolsActivePort"), "utf8")).trim(); }
    catch { return null; }
  }, "Chrome debugging port");
  const [debugPort, browserPath] = activePort.split("\n");
  const pages = await (await fetch("http://127.0.0.1:" + debugPort + "/json/list")).json();
  coachSession = attach(pages.find(target => target.type === "page").webSocketDebuggerUrl);
  await once(coachSession.socket, "open");
  const browser = attach("ws://127.0.0.1:" + debugPort + browserPath);
  await once(browser.socket, "open");

  const { cdp, evaluate, events, paused, continueOrIgnore } = coachSession;
  async function shot(name) {
    const image = await cdp("Page.captureScreenshot", { format: "png" });
    await writeFile(join(shots, name), Buffer.from(image.data, "base64"));
  }
  async function fill(selector, value) {
    const ok = await evaluate(`(() => {
      const input = document.querySelector(${JSON.stringify(selector)});
      if (!input) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, ${JSON.stringify(value)});
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    })()`);
    assert.equal(ok, true, "fill " + selector);
  }
  async function clickLabel(root, label) {
    const done = await evaluate(`(() => {
      const button = Array.from(document.querySelectorAll(${JSON.stringify(root + " button")}))
        .find(candidate => candidate.textContent.trim() === ${JSON.stringify(label)} && !candidate.disabled);
      if (!button) return false;
      button.scrollIntoView({ block: "center" });
      button.click();
      return true;
    })()`);
    assert.equal(done, true, "enabled control: " + label);
  }
  async function clickStatus(root, label, url, status) {
    const start = events.length;
    await clickLabel(root, label);
    const wire = await until(() => events.slice(start).find(event => event.response.url === url), label + " response");
    assert.equal(wire.response.status, status, label + " HTTP");
    return wire;
  }
  async function continuePaused() {
    for (const item of paused.splice(0)) await continueOrIgnore(item);
  }
  function postData(item) {
    return item.request.postData || "";
  }
  async function activate(pane) {
    await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent?.startsWith('HTTP ')"), "c19 list");
    await evaluate(`document.querySelector('[data-workspace-nav="${pane}"]').click()`);
    if (pane === "client") {
      await evaluate(`document.querySelector('[data-workspace-dirty-confirm]')?.click()`);
    }
    await until(() => evaluate(`document.querySelector('[data-workspace-nav="${pane}"]')?.getAttribute('aria-current') === 'page'`), pane + " pane");
  }

  await cdp("Network.enable");
  await cdp("Page.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await cdp("Page.navigate", { url: origin + "/coach/journeys" });
  await until(() => evaluate("location.pathname === '/coach/journeys' && document.querySelector('[data-workspace]') !== null"), "workspace");
  await until(() => evaluate("document.querySelector('[data-c19-goal]') !== null"), "c19 goal present");
  assert.equal(await evaluate("document.querySelector('[data-journey-studio]') !== null"), true);
  assert.equal(await evaluate("document.querySelector('h3')?.textContent"), "Meine Kursentwürfe");
  assert.equal(await evaluate("document.querySelector('h1')?.textContent"), "Journey Builder");
  assert.equal(await evaluate("document.querySelector('[data-c19-review-label]')?.textContent"),
    "LOCAL TEST REVIEW, NOT PUBLISHING");
  note("studio chrome ready");

  await clickStatus(c19Root, "Propose sourced outline", c19, 200);
  await fill("[data-c19-title]", "Studio review draft");
  await clickStatus(c19Root, "Save draft", c19, 201);
  await until(() => evaluate("document.querySelector('[data-workspace-attention]')?.getAttribute('data-workspace-attention') === 'review'"), "review attention");
  assert.equal(await evaluate("document.querySelector('[data-journey-studio-open-review]') !== null"), true);
  assert.equal(await evaluate("document.querySelector('[data-c19-review-state]')?.textContent"), "Review NONE");
  const savedRevision = await evaluate("document.querySelector('[data-c19-revision]')?.getAttribute('data-c19-revision')");
  note("owned draft saved needs review " + savedRevision);

  await fill("[data-c19-title]", "Unsaved studio title");
  assert.equal(await evaluate("document.querySelector('[data-c19-dirty]')?.getAttribute('data-c19-dirty')"), "true");
  await evaluate("document.querySelector('[data-journey-studio-open-review]').click()");
  await until(() => evaluate("document.querySelector('[data-c19-switch]') !== null"), "dirty switch");
  await evaluate(`(() => {
    const dialog = document.querySelector("[data-c19-switch]");
    dialog.focus();
    dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    return true;
  })()`);
  await until(() => evaluate("document.querySelector('[data-c19-switch]') === null"), "escape stay");
  assert.equal(await evaluate("document.querySelector('[data-c19-title]').value"), "Unsaved studio title");
  await evaluate("document.querySelector('[data-journey-studio-open-review]').click()");
  await until(() => evaluate("document.querySelector('[data-c19-switch]') !== null"), "dirty switch again");
  await evaluate(`Array.from(document.querySelectorAll("[data-c19-switch] button"))
    .find(button => button.textContent.trim() === "Stay on this draft").click()`);
  await until(() => evaluate("document.querySelector('[data-c19-switch]') === null"), "stay");
  await fill("[data-c19-title]", "Studio review draft v2");
  note("dirty Escape and stay preserved editor");

  await clickStatus(c19Root, "Save draft", c19, 201);
  const afterSave = await evaluate("document.querySelector('[data-c19-revision]')?.getAttribute('data-c19-revision')");
  await evaluate("document.querySelector('[data-c19-preview-editor]').click()");
  await until(() => evaluate("document.querySelector('[data-c19-preview]') !== null"), "preview");
  assert.equal(await evaluate("document.querySelector('[data-c19-preview-revision]')?.getAttribute('data-c19-preview-revision')"), afterSave);
  assert.match(await evaluate("document.querySelector('[data-c19-preview-banner]')?.textContent || ''"), /TEST_ONLY/);
  await evaluate(`(() => {
    const section = document.querySelector("[data-c19-preview]");
    section.focus();
    section.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    return true;
  })()`);
  await until(() => evaluate("document.querySelector('[data-c19-preview]') === null"), "preview escape");
  note("exact preview then Escape");

  await clickStatus(c19Root, "Confirm local review", c19, 201);
  await until(() => evaluate("document.querySelector('[data-c19-review-state]')?.textContent === 'Review ACCEPTED'"), "reviewed");
  assert.equal(await evaluate("document.querySelector('[data-c19-review-label]')?.textContent"),
    "LOCAL TEST REVIEW, NOT PUBLISHING");
  const reuseOpen = await evaluate(`(() => {
    const button = document.querySelector("[data-c19-reuse-open]");
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`);
  assert.equal(reuseOpen, true);
  await until(() => evaluate("document.querySelector('[data-c19-reuse]') !== null"), "reuse dialog");
  const sourceId = await evaluate("document.querySelector('[data-c19-reuse-source]')?.getAttribute('data-c19-reuse-source')");
  await clickStatus(c19Root, "Confirm reuse", c19, 201);
  await until(() => evaluate("document.querySelector('[data-c19-reuse]') === null"), "reuse closed");
  const copyId = await evaluate("document.querySelector('[data-c19-review-id]')?.getAttribute('data-c19-review-id')");
  assert.notEqual(copyId, sourceId);
  assert.equal(await evaluate("document.querySelector('[data-c19-review-state]')?.textContent"), "Review NONE");
  note("idempotent reuse opened new draft");

  const deniedPreview = await fetch(c19, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://127.0.0.1:9" },
    body: JSON.stringify({ action: "preview", draft_id: copyId, expected_revision: 1 }),
  });
  assert.equal(deniedPreview.status, 403);
  const conflict = await fetch(c19, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ action: "preview", draft_id: copyId, expected_revision: 999 }),
  });
  assert.ok([409, 422, 404].includes(conflict.status), "conflict status " + conflict.status);
  note("deny and revision conflict");

  await evaluate("document.querySelector('[data-journey-studio-editor]')?.scrollIntoView({ block: 'nearest' })");
  await shot("desktop-editor.png");
  const headingColor = await evaluate("getComputedStyle(document.querySelector('.coach-workspace h1')).color");
  const headingBg = await evaluate("getComputedStyle(document.documentElement).backgroundColor");
  const ratio = contrastRatio(headingColor, headingBg);
  assert.ok(ratio >= 4.5, "coach contrast " + ratio);
  const primaryVisible = await evaluate("document.querySelector('.primary-action')?.getBoundingClientRect().height > 0");
  assert.equal(primaryVisible, true);

  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await shot("mobile-390-editor.png");
  assert.equal(await evaluate("document.querySelector('[data-workspace-pane=\"idle\"]') === null || getComputedStyle(document.querySelector('[data-workspace-pane=\"idle\"]')).display === 'none'"), true);
  const editorTop = await evaluate("document.querySelector('[data-journey-studio-card=\"goal\"]')?.getBoundingClientRect().top");
  assert.ok(editorTop < 700, "390 goal card in view " + editorTop);

  await cdp("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 2, mobile: true });
  await shot("mobile-360-editor.png");
  const openTop = await evaluate("document.querySelector('.primary-action')?.getBoundingClientRect().top");
  assert.ok(openTop < 720, "360 primary in view " + openTop);
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  note("studio visual 360/390/desktop");

  await activate("client");
  await clickStatus(ui01Root, "Assign published test Journey", ui01, 201);
  await fill(ui01Root + " input", "Synthetic coach message");
  await clickStatus(ui01Root, "Send step message", ui01 + "/coach", 201);
  note("coach assigned and sent; creating second page");

  const created = await browser.cdp("Target.createTarget", { url: origin + "/client/member-home" });
  const listed = await (await fetch("http://127.0.0.1:" + debugPort + "/json/list")).json();
  const clientPage = listed.find(target => target.id === created.targetId)
    || listed.find(target => String(target.url).includes("/client/member-home"));
  assert.ok(clientPage?.webSocketDebuggerUrl, "client target");
  clientSession = attach(clientPage.webSocketDebuggerUrl);
  await once(clientSession.socket, "open");
  await clientSession.cdp("Network.enable");
  await clientSession.cdp("Page.enable");
  await until(() => clientSession.evaluate("location.pathname === '/client/member-home' && document.querySelector(" + JSON.stringify(ui01Root + " button") + ") !== null"), "client home");
  async function clientClickStatus(label, url, status) {
    const start = clientSession.events.length;
    const done = await clientSession.evaluate(`(() => {
      const button = Array.from(document.querySelectorAll(${JSON.stringify(ui01Root + " button")}))
        .find(candidate => candidate.textContent.trim() === ${JSON.stringify(label)} && !candidate.disabled);
      if (!button) return false;
      button.click();
      return true;
    })()`);
    assert.equal(done, true, "client control: " + label);
    const wire = await until(() => clientSession.events.slice(start).find(event => event.response.url === url), label + " client response");
    assert.equal(wire.response.status, status, label + " client HTTP");
    return wire;
  }
  await clientClickStatus("Open assigned step", ui01, 200);
  await until(() => clientSession.evaluate("document.querySelector('[data-step-title]')?.getAttribute('data-step-title') === 'Breathing'"), "client opened");
  await clientClickStatus("Complete step", ui01 + "/client/progress", 201);
  await clientClickStatus("Share completed status with assigned coach", ui01 + "/client/progress", 201);
  await until(() => clientSession.evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'released'"), "client released");

  await clickStatus(ui01Root, "View released step progress", ui01 + "/coach/progress", 200);
  await until(() => evaluate("document.querySelector('[data-coach-progress]')?.getAttribute('data-coach-progress') === 'released'"), "coach mounted released");
  note("coach remains mounted with released view");

  await clientClickStatus("Withdraw progress sharing", ui01 + "/client/progress", 201);
  await until(() => clientSession.evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'withdrawn'"), "client withdrawn");
  await clickStatus(ui01Root, "View released step progress", ui01 + "/coach/progress", 404);
  assert.equal(await evaluate("document.querySelector(" + JSON.stringify(ui01Root + " pre") + ")"), null);
  assert.equal(await evaluate("document.querySelector('[data-coach-progress]')?.getAttribute('data-coach-progress')"), "unavailable");
  note("mounted coach reread after revoke is 404 without payload");

  await clientClickStatus("Share completed status with assigned coach", ui01 + "/client/progress", 201);
  await until(() => clientSession.evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'released'"), "client reshared");

  await clientSession.cdp("Fetch.enable", { patterns: [{ urlPattern: "*/api/arcava-ui01/client/progress", requestStage: "Response" }] });
  const opened = await clientSession.evaluate(`(() => {
    const button = Array.from(document.querySelectorAll(${JSON.stringify(ui01Root + " button")}))
      .find(candidate => candidate.textContent.trim() === "Open assigned step" && !candidate.disabled);
    if (!button) return false;
    button.click();
    return true;
  })()`);
  assert.equal(opened, true);
  await until(() => clientSession.paused.some(item => postData(item) === "own" && Number(item.responseStatusCode || 0) >= 200), "paused own at response");
  const heldOwn = clientSession.paused.filter(item => postData(item) === "own");
  assert.ok(heldOwn.every(item => Number(item.responseStatusCode) === 200), "own response already generated");
  const staleDuring = await clientSession.evaluate("document.querySelector('[data-progress-stale]')?.getAttribute('data-progress-stale') === 'true' || document.querySelector('[data-thread-stale]')?.getAttribute('data-thread-stale') === 'true'");
  note("stale during pending own " + staleDuring);
  const withdrawClick = await clientSession.evaluate(`(() => {
    const button = Array.from(document.querySelectorAll(${JSON.stringify(ui01Root + " button")}))
      .find(candidate => candidate.textContent.trim() === "Withdraw progress sharing" && !candidate.disabled);
    if (!button) return false;
    button.click();
    return true;
  })()`);
  assert.equal(withdrawClick, true);
  await until(() => clientSession.paused.some(item => postData(item).includes('"operation":"revoke"')), "paused revoke at response");
  const revoke = clientSession.paused.filter(item => postData(item).includes('"operation":"revoke"'));
  const lateOwn = clientSession.paused.filter(item => postData(item) === "own");
  clientSession.paused.length = 0;
  for (const item of revoke) await clientSession.continueOrIgnore(item);
  await until(() => clientSession.evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'withdrawn'"), "withdrawn before late own");
  for (const item of lateOwn) await clientSession.continueOrIgnore(item);
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.equal(await clientSession.evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress')"), "withdrawn");
  assert.notEqual(await clientSession.evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress')"), "released");
  await clientSession.cdp("Fetch.disable");
  for (const item of clientSession.paused.splice(0)) await clientSession.continueOrIgnore(item);
  note("late generated own response did not restore released");

  const summary = {
    result: "PASS",
    studio: true,
    dirty_escape: true,
    exact_preview: true,
    reuse_new_draft: true,
    deny_conflict: true,
    late_own_response: true,
    mounted_coach_revoke: true,
    contrast_coach: ratio,
    shots,
    transcript,
    test_only: true,
  };
  note(JSON.stringify(summary));
  await writeFile(logPath, transcript.join("\n") + "\n" + JSON.stringify(summary, null, 2) + "\n");
} finally {
  coachSession?.socket?.close();
  clientSession?.socket?.close();
  await Promise.all([...children].map(child => stop(child)));
}
