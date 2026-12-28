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
const work = await mkdtemp(join(tmpdir(), "arcava-contextual-communication-"));
const journal = join(work, "journal.ndjson");
const classes = join(work, "classes");
const shots = process.env.ARCAVA_CONTEXTUAL_SHOTS || join(work, "shots");
const logPath = process.env.ARCAVA_CONTEXTUAL_LOG || join(work, "contextual-communication-cdp.log");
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

function requestBody(item) {
  if (item.request.postData) return item.request.postData;
  const bytes = item.request.postDataEntries?.[0]?.bytes;
  return bytes ? Buffer.from(bytes, "base64").toString() : "";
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
  async function evaluate(expression, awaitPromise = false) {
    const reply = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise });
    assert.equal(reply.exceptionDetails, undefined, expression);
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

  const { cdp, evaluate, events } = coachSession;
  async function shot(name, session = coachSession) {
    await session.evaluate("window.scrollTo(0, 0)");
    const image = await session.cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    await writeFile(join(shots, name), Buffer.from(image.data, "base64"));
  }
  async function fill(selector, value, session = coachSession) {
    const ok = await session.evaluate(`(() => {
      const input = document.querySelector(${JSON.stringify(selector)});
      if (!input) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, ${JSON.stringify(value)});
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    })()`);
    assert.equal(ok, true, "fill " + selector);
  }
  async function clickLabel(root, label, session = coachSession) {
    await until(() => session.evaluate(`(() => {
      const button = Array.from(document.querySelectorAll(${JSON.stringify(root + " button")}))
        .find(candidate => {
          if (candidate.textContent.trim() !== ${JSON.stringify(label)} || candidate.disabled) return false;
          const box = candidate.getBoundingClientRect();
          return box.height > 0 && box.width > 0;
        });
      if (!button) return false;
      button.scrollIntoView({ block: "center" });
      button.click();
      return true;
    })()`), "visible control: " + label);
  }
  async function memberPane(name) {
    if (name === "conversation") {
      await until(() => clientSession.evaluate("document.querySelector('[data-member-nav=\"conversation\"]') && !document.querySelector('[data-member-nav=\"conversation\"]').disabled"), "conversation enabled");
    }
    await clientSession.evaluate(`document.querySelector('[data-member-nav="${name}"]').click()`);
    await until(() => clientSession.evaluate(`document.querySelector('[data-member-nav="${name}"]')?.getAttribute('aria-current') === 'page'`), name + " pane");
  }
  async function clickStatus(root, label, url, status, session = coachSession) {
    const start = session.events.length;
    await clickLabel(root, label, session);
    const wire = await until(() => session.events.slice(start).find(event =>
      event.response.url === url && event.response.status === status), label + " HTTP " + status);
    return wire;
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
  assert.equal(await evaluate("document.querySelector('[data-c19-review-label]')?.textContent"),
    "LOCAL TEST REVIEW, NOT PUBLISHING");
  assert.equal(await evaluate("document.querySelector('[data-c19-assignable]')?.getAttribute('data-c19-assignable')"), "false");
  note("workspace ready; reviewed draft not assignable");

  await clickStatus(c19Root, "Propose sourced outline", c19, 200);
  await fill("[data-c19-title]", "Delivery review draft");
  await clickStatus(c19Root, "Save draft", c19, 201);
  const firstId = await evaluate("document.querySelector('[data-c19-review-id]')?.getAttribute('data-c19-review-id')");
  await clickStatus(c19Root, "Confirm local review", c19, 201);
  await until(() => evaluate("document.querySelector('[data-c19-review-state]')?.textContent === 'Review ACCEPTED'"), "reviewed");
  assert.equal(await evaluate("document.querySelector('[data-c19-review-label]')?.textContent"),
    "LOCAL TEST REVIEW, NOT PUBLISHING");
  assert.equal(await evaluate("document.querySelector('[data-c19-assignable]')?.getAttribute('data-c19-assignable')"), "false");
  const reviewedRevision = await evaluate("document.querySelector('[data-c19-revision]')?.getAttribute('data-c19-revision')");
  note("reviewed draft unpublished revision " + reviewedRevision);

  await evaluate(`document.querySelector('[data-c19-new]')?.click()`);
  const newSwitch = await evaluate("document.querySelector('[data-c19-switch]') !== null");
  if (newSwitch) {
    await evaluate(`Array.from(document.querySelectorAll("[data-c19-switch] button"))
      .find(button => button.textContent.trim() === "Discard and switch").click()`);
  }
  await until(() => evaluate("document.querySelector('[data-c19-review-state]')?.textContent === 'Review NONE'"), "new draft editor");
  await fill("[data-c19-title]", "Second delivery draft");
  await clickStatus(c19Root, "Propose sourced outline", c19, 200);
  await clickStatus(c19Root, "Save draft", c19, 201);
  await fill("[data-c19-title]", "Unsaved second title");
  assert.equal(await evaluate("document.querySelector('[data-c19-dirty]')?.getAttribute('data-c19-dirty')"), "true");
  const openedOther = await evaluate(`(() => {
    const button = Array.from(document.querySelectorAll("[data-c19-row] button"))
      .find(candidate => candidate.textContent.trim() === "Open Delivery review draft" && !candidate.disabled);
    if (!button) return false;
    button.click();
    return true;
  })()`);
  assert.equal(openedOther, true, "open other listed draft");
  await until(() => evaluate("document.querySelector('[data-c19-switch]') !== null"), "dirty switch");
  await evaluate(`Array.from(document.querySelectorAll("[data-c19-switch] button"))
    .find(button => button.textContent.trim() === "Discard and switch").click()`);
  await until(() => evaluate("document.querySelector('[data-c19-title]')?.value === 'Delivery review draft'"), "switched to first draft");
  const openedSecond = await evaluate(`(() => {
    const button = Array.from(document.querySelectorAll("[data-c19-row] button"))
      .find(candidate => candidate.textContent.trim() === "Open Second delivery draft" && !candidate.disabled);
    if (!button) return false;
    button.click();
    return true;
  })()`);
  assert.equal(openedSecond, true, "open second listed draft");
  await until(() => evaluate("document.querySelector('[data-c19-title]')?.value === 'Second delivery draft'"), "second draft loaded");
  await fill("[data-c19-goal]", "Edited calm goal for delivery");
  await fill("[data-c19-budget]", "45");
  const stepTitleOk = await evaluate(`(() => {
    const input = document.querySelector("[data-c19-steps] input[aria-label='Step title 1']");
    if (!input) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(input, "Edited breathing step");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  })()`);
  assert.equal(stepTitleOk, true, "edit step title");
  const minutesSelector = await evaluate("document.querySelector('[data-c19-minutes]') ? '[data-c19-minutes]' : null");
  assert.ok(minutesSelector, "step minutes field");
  await fill(minutesSelector, "12");
  await clickStatus(c19Root, "Save draft", c19, 201);
  assert.equal(await evaluate("document.querySelector('[data-c19-goal]').value"), "Edited calm goal for delivery");
  assert.equal(await evaluate("document.querySelector('[data-c19-budget]').value"), "45");
  note("different-draft discard then goal/time/step edit");

  await fill("[data-c19-title]", "Unsaved escape title");
  assert.equal(await evaluate("document.querySelector('[data-c19-dirty]')?.getAttribute('data-c19-dirty')"), "true");
  await evaluate(`document.querySelector('[data-workspace-nav="client"]').click()`);
  await until(() => evaluate("document.querySelector('[data-workspace-dirty]') !== null"), "dirty dialog");
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await until(() => evaluate("document.querySelector('[data-workspace-dirty]') === null"), "escape cancelled dirty");
  assert.equal(await evaluate("document.querySelector('[data-workspace-nav=\"drafts\"]')?.getAttribute('aria-current')"), "page");
  await fill("[data-c19-title]", "Second delivery draft");
  await clickStatus(c19Root, "Save draft", c19, 201);
  note("dirty Escape stays on drafts");

  await activate("client");
  await until(() => evaluate("document.querySelector('[data-delivery=\"published-version\"]') !== null"), "delivery cards");
  assert.equal(await evaluate("document.querySelector('[data-client360-booking]')?.getAttribute('data-client360-booking')"), "unavailable");
  assert.equal(await evaluate("document.querySelector('[data-client360-calendar]')?.getAttribute('data-client360-calendar')"), "unavailable");
  const configVersion = await evaluate("document.querySelector('[data-delivery-config-version]')?.getAttribute('data-delivery-config-version')");
  assert.equal(configVersion, backend.version);
  assert.equal(await evaluate("document.querySelector('[data-delivery=\"assignment\"]')?.getAttribute('data-assignment-status')"), "unknown");
  assert.equal(await evaluate("document.querySelector('[data-delivery=\"assignment\"]')?.getAttribute('data-assignment-id')"), "");
  assert.equal(await evaluate("document.querySelector('[data-delivery=\"reviewed-draft\"]')?.getAttribute('data-delivery-assignable')"), "false");
  assert.equal(await evaluate("document.querySelector('[data-delivery-revision]')?.getAttribute('data-delivery-revision')"), reviewedRevision);
  const getBody = await (await fetch(ui01, { headers: { origin } })).json();
  assert.equal(getBody.journey_version_id, backend.version);
  assert.equal(getBody.client_id, "33333333-3333-4333-8333-333333333333");
  assert.equal(Object.prototype.hasOwnProperty.call(getBody, "assignment_id"), false);
  note("GET config is version/client not assignment");

  const deniedAssign = await fetch(ui01, {
    method: "POST",
    headers: { origin: "http://127.0.0.1:9" },
    body: "assign",
  });
  assert.equal(deniedAssign.status, 403);
  note("origin-denied assign 403");

  await clickStatus(ui01Root, "Assign published test Journey", ui01, 201);
  const receipt = await evaluate("document.querySelector('[data-delivery=\"assignment\"]')?.getAttribute('data-assignment-id')");
  assert.match(receipt, /^[0-9a-f-]{36}$/i);
  assert.equal(await evaluate("document.querySelector('[data-delivery=\"assignment\"]')?.getAttribute('data-assignment-status')"), "assigned");
  await clickStatus(ui01Root, "Assign published test Journey", ui01, 201);
  assert.equal(await evaluate("document.querySelector('[data-delivery=\"assignment\"]')?.getAttribute('data-assignment-id')"), receipt);
  note("assign receipt then duplicate assign same id");

  await cdp("Page.navigate", { url: origin + "/coach/journeys" });
  await until(() => evaluate("document.querySelector('[data-workspace]') !== null"), "workspace reload");
  await activate("client");
  await until(() => evaluate("document.querySelector('[data-delivery-config-version]')?.getAttribute('data-delivery-config-version') === " + JSON.stringify(configVersion)), "config after reload");
  assert.equal(await evaluate("document.querySelector('[data-delivery=\"assignment\"]')?.getAttribute('data-assignment-status')"), "unknown");
  assert.equal(await evaluate("document.querySelector('[data-delivery=\"assignment\"]')?.getAttribute('data-assignment-id')"), "");
  note("reload assignment unknown; config version unchanged");

  await clickStatus(ui01Root, "Assign published test Journey", ui01, 201);
  assert.equal(await evaluate("document.querySelector('[data-delivery=\"assignment\"]')?.getAttribute('data-assignment-id')"), receipt);
  await activate("client");
  await fill("[data-media-url]", "https://www.youtube.com/watch?v=arcavaLocal");
  await clickStatus(ui01Root, "Attach step media link", ui01 + "/coach/media", 201);
  await fill(ui01Root + " input:not([data-media-url])", "Synthetic coach message");
  await clickStatus(ui01Root, "Send step message", ui01 + "/coach", 201);
  await clickStatus(ui01Root, "View step media link", ui01 + "/coach/media", 200);
  await shot("desktop-coach.png");
  note("coach assigned, attached media, sent message");

  const created = await browser.cdp("Target.createTarget", { url: origin + "/client/member-home" });
  const listed = await (await fetch("http://127.0.0.1:" + debugPort + "/json/list")).json();
  const clientPage = listed.find(target => target.id === created.targetId)
    || listed.find(target => String(target.url).includes("/client/member-home"));
  assert.ok(clientPage?.webSocketDebuggerUrl, "client target");
  clientSession = attach(clientPage.webSocketDebuggerUrl);
  await once(clientSession.socket, "open");
  await clientSession.cdp("Network.enable");
  await clientSession.cdp("Page.enable");
  await clientSession.cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await until(() => clientSession.evaluate("location.pathname === '/client/member-home' && document.querySelector('[data-member-home]') !== null"), "client home");
  await until(() => clientSession.evaluate("document.querySelector(" + JSON.stringify(ui01Root + " button") + ") !== null"), "client fixture");
  assert.equal(await clientSession.evaluate("document.querySelector('[data-member-nav=\"plan\"]')?.getAttribute('aria-current')"), "page");
  assert.notEqual(await clientSession.evaluate("document.querySelector('[data-activity-status]')?.getAttribute('data-activity-status')"), "ready");
  assert.equal(await clientSession.evaluate("document.querySelectorAll('[data-test-only]').length"), 1);
  assert.equal(await clientSession.evaluate("getComputedStyle(document.querySelector('[data-member-pane=\"idle\"]')).display"), "none");
  assert.equal(await clientSession.evaluate("document.querySelectorAll('[data-activity-card]').length >= 3"), true);
  assert.equal(await clientSession.evaluate("document.querySelector('[data-member-nav=\"conversation\"]')?.disabled === true"), true);
  await shot("desktop-plan.png", clientSession);

  await clientSession.evaluate("document.querySelector('[data-member-nav=\"plan\"]').click()");
  await until(() => clientSession.evaluate("document.querySelector('[data-member-nav=\"plan\"]')?.getAttribute('aria-current') === 'page'"), "plan pane");
  assert.equal(await clientSession.evaluate("document.querySelector('[data-member-plan-status]') !== null"), true);
  await clientSession.evaluate("document.querySelector('[data-member-open-activity]').click()");
  await until(() => clientSession.evaluate("document.querySelector('[data-member-nav=\"activity\"]')?.getAttribute('aria-current') === 'page'"), "activity after continue");
  note("member plan/activity navigation");

  await clickStatus(ui01Root, "Open assigned step", ui01, 200, clientSession);
  await until(() => clientSession.evaluate("document.querySelector('[data-step-title]')?.getAttribute('data-step-title') === 'Breathing'"), "client opened");
  assert.equal(await clientSession.evaluate("document.querySelector('[data-activity-status]')?.getAttribute('data-activity-status')"), "ready");
  assert.equal(await clientSession.evaluate("document.querySelector('[data-conversation]') !== null"), true);

  await clientSession.cdp("Fetch.enable", { patterns: [{ urlPattern: "*/api/arcava-ui01", requestStage: "Response" }] });
  await clickLabel(ui01Root, "Open assigned step", clientSession);
  await until(() => clientSession.paused.some(item => item.request.url === ui01 && item.request.method === "POST"), "pending open paused");
  const pendingOpen = clientSession.paused.filter(item => item.request.url === ui01 && item.request.method === "POST");
  clientSession.paused.length = 0;
  await until(() => clientSession.evaluate("document.querySelector('[data-pending-open]')?.getAttribute('data-pending-open') === 'true'"), "pending open flag");
  assert.equal(await clientSession.evaluate("document.querySelector('[data-step-title]')"), null);
  assert.equal(await clientSession.evaluate("document.querySelector('[data-controls-locked]')?.getAttribute('data-controls-locked')"), "true");
  assert.equal(await clientSession.evaluate("document.querySelector('[data-open-outcome]')?.getAttribute('data-open-outcome')"), "idle");
  for (const item of pendingOpen) await clientSession.cdp("Fetch.continueRequest", { requestId: item.requestId });
  await until(() => clientSession.evaluate("document.querySelector('[data-step-title]')?.getAttribute('data-step-title') === 'Breathing'"), "open after pending");
  await clientSession.cdp("Fetch.disable");
  for (const item of clientSession.paused.splice(0)) await clientSession.continueOrIgnore(item);
  note("pending re-open hides protected state until validated");

  await memberPane("conversation");
  assert.equal(await clientSession.evaluate("document.querySelector('[data-conversation]') !== null"), true);
  await clickStatus(ui01Root, "View step messages", ui01 + "/client", 200, clientSession);
  await until(() => clientSession.evaluate("document.querySelector('[data-thread-count]') !== null"), "client thread");
  await clientSession.cdp("Fetch.enable", { patterns: [{ urlPattern: ui01 + "/client", requestStage: "Response" }] });
  await clickLabel(ui01Root, "View step messages", clientSession);
  await until(() => clientSession.paused.some(item => item.request.url === ui01 + "/client" && item.request.method === "POST"), "paused list");
  const pausedList = clientSession.paused.filter(item => item.request.url === ui01 + "/client" && item.request.method === "POST");
  clientSession.paused.length = 0;
  await new Promise(resolve => setTimeout(resolve, 800));
  for (const item of pausedList) await clientSession.continueOrIgnore(item);
  await clientSession.cdp("Fetch.disable");
  for (const item of clientSession.paused.splice(0)) await clientSession.continueOrIgnore(item);
  await until(() => clientSession.evaluate("document.querySelector('[data-thread-count]') !== null"), "delayed list complete");
  note("delayed list response kept ordered messages; paused=" + clientSession.paused.length);

  await clientSession.cdp("Fetch.enable", { patterns: [{ urlPattern: ui01 + "/client", requestStage: "Response" }] });
  await clickLabel(ui01Root, "View step messages", clientSession);
  await until(() => clientSession.paused.some(item => item.request.url === ui01 + "/client" && item.request.method === "POST"), "held list paused");
  const heldList = clientSession.paused.filter(item => item.request.url === ui01 + "/client" && item.request.method === "POST");
  clientSession.paused.length = 0;
  await memberPane("activity");
  await clickLabel(ui01Root, "Open assigned step", clientSession);
  const poison = Buffer.from(JSON.stringify({
    data: {
      messages: [{ message_id: "poison-stale", sender_role: "COACH", sender_id: "x", body: "POISON_STALE_LIST" }],
    },
  })).toString("base64");
  for (const item of heldList) {
    await clientSession.cdp("Fetch.fulfillRequest", {
      requestId: item.requestId,
      responseCode: 200,
      responseHeaders: [{ name: "content-type", value: "application/json" }],
      body: poison,
    });
  }
  await until(() => clientSession.evaluate("document.querySelector('[data-activity-status]')?.getAttribute('data-activity-status') === 'ready'"), "open after held list");
  await new Promise(resolve => setTimeout(resolve, 500));
  for (const item of clientSession.paused.splice(0)) await clientSession.continueOrIgnore(item);
  await clientSession.cdp("Fetch.disable");
  for (const item of clientSession.paused.splice(0)) await clientSession.continueOrIgnore(item);
  assert.equal(await clientSession.evaluate("document.body.textContent.includes('POISON_STALE_LIST')"), false);
  assert.notEqual(await clientSession.evaluate("document.querySelector('[data-activity-status]')?.getAttribute('data-activity-status')"), "denied");
  note("held list late body ignored by seq; poison not painted");

  await memberPane("conversation");
  await shot("desktop-conversation.png", clientSession);
  const replyOk = await clientSession.evaluate(`(() => {
    const input = Array.from(document.querySelectorAll(${JSON.stringify(ui01Root + " input")}))
      .find(candidate => {
        if (!candidate.closest("label")?.textContent?.includes("Step message")) return false;
        const box = candidate.getBoundingClientRect();
        return box.height > 0 && box.width > 0;
      });
    if (!input) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(input, "Synthetic client reply");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  })()`);
  assert.equal(replyOk, true, "client reply fill");
  await clickStatus(ui01Root, "Send step message", ui01 + "/client", 201, clientSession);
  await memberPane("activity");
  await clickLabel(ui01Root, "View step media link", clientSession);
  await until(() => clientSession.evaluate("document.querySelector('[data-external-media]') !== null"), "client media link");
  await clickStatus(ui01Root, "View step messages", ui01 + "/coach", 200);
  await clickStatus(ui01Root, "Withdraw step media link", ui01 + "/coach/media", 201);
  await clickLabel(ui01Root, "View step media link", clientSession);
  await until(() => clientSession.evaluate("document.querySelector('[data-external-media]') === null"), "withdrawn media hidden");
  await clientSession.cdp("Fetch.enable", { patterns: [{ urlPattern: "*/api/arcava-ui01/client/media", requestStage: "Response" }] });
  await clickLabel(ui01Root, "View step media link", clientSession);
  await until(() => clientSession.paused.some(item => item.request.url === ui01 + "/client/media" && item.request.method === "POST"), "paused media");
  const pausedMedia = clientSession.paused.filter(item => item.request.url === ui01 + "/client/media" && item.request.method === "POST");
  clientSession.paused.length = 0;
  const deniedMediaBody = Buffer.from(JSON.stringify({ error: { code: "ORIGIN_DENIED" } })).toString("base64");
  for (const item of pausedMedia) {
    await clientSession.cdp("Fetch.fulfillRequest", {
      requestId: item.requestId,
      responseCode: 403,
      responseHeaders: [{ name: "content-type", value: "application/json" }],
      body: deniedMediaBody,
    });
  }
  await until(() => clientSession.evaluate("document.querySelector('[data-external-media]') === null"), "denied media cleared");
  assert.equal(await clientSession.evaluate("document.querySelector('[data-debug-json]')"), null);
  await clientSession.cdp("Fetch.disable");
  for (const item of clientSession.paused.splice(0)) await clientSession.continueOrIgnore(item);
  note("conversation send/reply and media attach/open/withdraw; denied reread has no payload");
  await memberPane("activity");
  await clickStatus(ui01Root, "Open assigned step", ui01, 200, clientSession);
  await until(() => clientSession.evaluate("document.querySelector('[data-step-title]')?.getAttribute('data-step-title') === 'Breathing'"), "reopen after denied media");
  await clickStatus(ui01Root, "Complete step", ui01 + "/client/progress", 201, clientSession);
  await until(() => clientSession.evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'private'"), "private");
  await clickStatus(ui01Root, "Share completed status with assigned coach", ui01 + "/client/progress", 201, clientSession);
  await until(() => clientSession.evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'released'"), "released");
  assert.notEqual(await clientSession.evaluate("document.querySelector('[data-activity-status]')?.getAttribute('data-activity-status')"), "error");
  await shot("desktop-activity.png", clientSession);
  note("member activity complete then share");

  await clientSession.evaluate("document.querySelector('[data-member-nav=\"plan\"]').focus()");
  await clientSession.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  await clientSession.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  await until(() => clientSession.evaluate("document.querySelector('[data-member-nav=\"activity\"]')?.getAttribute('aria-current') === 'page' || document.querySelector('[data-member-nav=\"conversation\"]')?.getAttribute('aria-current') === 'page'"), "keyboard moved pane");
  const focusedPane = await clientSession.evaluate("document.activeElement && document.activeElement.id");
  assert.ok(["member-step", "member-conversation"].includes(focusedPane), "keyboard pane " + focusedPane);
  note("keyboard focus moved member pane " + focusedPane);

  await clientSession.evaluate("document.querySelector('[data-member-nav=\"activity\"]').click()");
  await until(() => clientSession.evaluate("document.querySelector('[data-member-nav=\"activity\"]')?.getAttribute('aria-current') === 'page'"), "activity for ready mobile");
  await clientSession.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await clientSession.evaluate("document.querySelector('#member-step')?.scrollIntoView({ block: 'nearest' })");
  await shot("mobile-390-activity.png", clientSession);
  const activityTop = await clientSession.evaluate("document.querySelector('#member-step')?.getBoundingClientRect().top");
  assert.ok(activityTop < 640, "390 activity in view " + activityTop);
  await clientSession.evaluate("document.querySelector('[data-member-open-conversation]')?.click()");
  await until(() => clientSession.evaluate("document.querySelector('[data-member-nav=\"conversation\"]')?.getAttribute('aria-current') === 'page'"), "390 conversation");
  await shot("mobile-390-conversation.png", clientSession);
  await clientSession.cdp("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 2, mobile: true });
  await clientSession.evaluate("document.querySelector('[data-member-return=\"activity\"]').click()");
  await until(() => clientSession.evaluate("document.querySelector('[data-member-nav=\"activity\"]')?.getAttribute('aria-current') === 'page'"), "360 activity");
  await shot("mobile-360-activity.png", clientSession);
  const openTop = await clientSession.evaluate("document.querySelector('#member-step .primary-action')?.getBoundingClientRect().top");
  assert.ok(openTop < 720, "360 primary in view " + openTop);
  await clientSession.evaluate("document.querySelector('[data-member-open-conversation]')?.click()");
  await until(() => clientSession.evaluate("document.querySelector('[data-member-nav=\"conversation\"]')?.getAttribute('aria-current') === 'page'"), "360 conversation");
  await shot("mobile-360-conversation.png", clientSession);
  await clientSession.cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await clientSession.evaluate("document.querySelector('[data-member-return=\"activity\"]').click()");
  await until(() => clientSession.evaluate("document.querySelector('[data-member-nav=\"activity\"]')?.getAttribute('aria-current') === 'page'"), "desktop activity after mobile");
  note("member visual 360/390/desktop ready");

  await activate("client");
  await clickStatus(ui01Root, "View released step progress", ui01 + "/coach/progress", 200);
  await until(() => evaluate("document.querySelector('[data-coach-progress]')?.getAttribute('data-coach-progress') === 'released'"), "coach released");
  assert.equal(await evaluate("document.querySelector('[data-delivery=\"assignment\"]')?.getAttribute('data-assignment-status')"), "assigned");

  await clientSession.cdp("Fetch.enable", { patterns: [{ urlPattern: ui01 + "/client/progress", requestStage: "Response" }] });
  await clickLabel(ui01Root, "View my step progress", clientSession);
  await until(() => clientSession.paused.some(item => item.request.url === ui01 + "/client/progress" && item.request.method === "POST"), "held own paused");
  const heldOwn = clientSession.paused.filter(item => item.request.url === ui01 + "/client/progress" && item.request.method === "POST");
  clientSession.paused.length = 0;
  await clickLabel(ui01Root, "Withdraw progress sharing", clientSession);
  await until(() => clientSession.paused.some(item => requestBody(item).includes('"operation":"revoke"')), "paused revoke");
  for (const item of clientSession.paused.splice(0)) await clientSession.continueOrIgnore(item);
  await until(() => clientSession.evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'withdrawn'"), "withdrawn");
  await clickStatus(ui01Root, "Open assigned step", ui01, 200, clientSession);
  for (const item of clientSession.paused.splice(0)) await clientSession.continueOrIgnore(item);
  await until(() => clientSession.evaluate("document.querySelector('[data-step-title]')?.getAttribute('data-step-title') === 'Breathing'"), "reopen after withdraw");
  const poisonReleased = Buffer.from(JSON.stringify({
    data: { visibility: "RELEASED", step_completed: true, completion_id: "poison-released" },
  })).toString("base64");
  for (const item of heldOwn) {
    await clientSession.cdp("Fetch.fulfillRequest", {
      requestId: item.requestId,
      responseCode: 200,
      responseHeaders: [{ name: "content-type", value: "application/json" }],
      body: poisonReleased,
    });
  }
  await new Promise(resolve => setTimeout(resolve, 500));
  for (const item of clientSession.paused.splice(0)) await clientSession.continueOrIgnore(item);
  await clientSession.cdp("Fetch.disable");
  for (const item of clientSession.paused.splice(0)) await clientSession.continueOrIgnore(item);
  assert.notEqual(await clientSession.evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress')"), "released");
  assert.equal(await clientSession.evaluate("document.body.textContent.includes('poison-released')"), false);
  note("held own RELEASED after withdraw and reopen does not restore sharing");
  const shareReady = await clientSession.evaluate(`(() => {
    return Array.from(document.querySelectorAll(${JSON.stringify(ui01Root + " button")}))
      .some(candidate => candidate.textContent.trim() === "Share completed status with assigned coach"
        && !candidate.disabled && candidate.getBoundingClientRect().height > 0);
  })()`);
  if (!shareReady) {
    await clickStatus(ui01Root, "View my step progress", ui01 + "/client/progress", 200, clientSession);
    await until(() => clientSession.evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'private'"), "private after current own");
  }

  await clickStatus(ui01Root, "View released step progress", ui01 + "/coach/progress", 404);
  assert.equal(await evaluate("document.querySelector(" + JSON.stringify(ui01Root + " pre") + ")"), null);
  assert.equal(await evaluate("document.querySelector('[data-delivery=\"assignment\"]')?.getAttribute('data-assignment-status')"), "assigned");
  note("coach reread after withdraw is 404; binding not cleared by progress 404");

  await clickStatus(ui01Root, "Share completed status with assigned coach", ui01 + "/client/progress", 201, clientSession);
  await until(() => clientSession.evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'released'"), "shared again");
  await clickStatus(ui01Root, "View released step progress", ui01 + "/coach/progress", 200);
  await until(() => evaluate("document.querySelector('[data-coach-progress]')?.getAttribute('data-coach-progress') === 'released'"), "coach released again");
  await cdp("Fetch.enable", { patterns: [{ urlPattern: ui01 + "/coach/progress", requestStage: "Response" }] });
  await clickLabel(ui01Root, "View released step progress");
  await until(() => coachSession.paused.some(item => item.request.url === ui01 + "/coach/progress" && item.request.method === "POST"), "held coach released paused");
  const heldReleased = coachSession.paused.filter(item => item.request.url === ui01 + "/coach/progress" && item.request.method === "POST");
  coachSession.paused.length = 0;
  await clickStatus(ui01Root, "Withdraw progress sharing", ui01 + "/client/progress", 201, clientSession);
  await until(() => clientSession.evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'withdrawn'"), "withdrawn again");
  await clickLabel(ui01Root, "View released step progress");
  await until(() => coachSession.paused.some(item => item.request.url === ui01 + "/coach/progress" && item.request.method === "POST"), "paused coach 404");
  for (const item of coachSession.paused.splice(0)) await coachSession.continueOrIgnore(item);
  await until(() => evaluate("document.querySelector('[data-coach-progress]')?.getAttribute('data-coach-progress') === 'unavailable'"), "coach unavailable after withdraw");
  for (const item of heldReleased) {
    await cdp("Fetch.fulfillRequest", {
      requestId: item.requestId,
      responseCode: 200,
      responseHeaders: [{ name: "content-type", value: "application/json" }],
      body: poisonReleased,
    });
  }
  await new Promise(resolve => setTimeout(resolve, 500));
  for (const item of coachSession.paused.splice(0)) await coachSession.continueOrIgnore(item);
  await cdp("Fetch.disable");
  for (const item of coachSession.paused.splice(0)) await coachSession.continueOrIgnore(item);
  assert.notEqual(await evaluate("document.querySelector('[data-coach-progress]')?.getAttribute('data-coach-progress')"), "released");
  assert.equal(await evaluate("document.body.textContent.includes('poison-released')"), false);
  note("held coach released late body after withdraw does not restore shared completion");

  await clientSession.cdp("Page.navigate", { url: origin + "/client/member-home" });
  await until(() => clientSession.evaluate("location.pathname === '/client/member-home' && document.querySelector('[data-member-home]') !== null"), "member reload");
  await until(() => clientSession.evaluate("document.querySelector('[data-member-nav=\"plan\"]')?.getAttribute('aria-current') === 'page'"), "plan after reload");
  assert.notEqual(await clientSession.evaluate("document.querySelector('[data-activity-status]')?.getAttribute('data-activity-status')"), "ready");
  const hint = await clientSession.evaluate("document.querySelector('[data-step-hint]')?.getAttribute('data-step-hint')");
  assert.equal(hint, "Breathing");
  await clientSession.evaluate("document.querySelector('[data-member-open-activity]').click()");
  await until(() => clientSession.evaluate("document.querySelector('[data-member-nav=\"activity\"]')?.getAttribute('aria-current') === 'page'"), "activity for denied open");
  await clientSession.cdp("Fetch.enable", { patterns: [{ urlPattern: "*/api/arcava-ui01", requestStage: "Response" }] });
  const openClick = await clientSession.evaluate(`(() => {
    const button = Array.from(document.querySelectorAll(${JSON.stringify(ui01Root + " button")}))
      .find(candidate => candidate.textContent.trim() === "Open assigned step" && !candidate.disabled);
    if (!button) return false;
    button.click();
    return true;
  })()`);
  assert.equal(openClick, true);
  await until(() => clientSession.paused.some(item => item.request.url === ui01 && item.request.method === "POST"), "paused open");
  const pausedOpen = clientSession.paused.filter(item => item.request.url === ui01 && item.request.method === "POST");
  clientSession.paused.length = 0;
  const deniedBody = Buffer.from(JSON.stringify({ error: { code: "ORIGIN_DENIED" } })).toString("base64");
  for (const item of pausedOpen) {
    await clientSession.cdp("Fetch.fulfillRequest", {
      requestId: item.requestId,
      responseCode: 403,
      responseHeaders: [{ name: "content-type", value: "application/json" }],
      body: deniedBody,
    });
  }
  await until(() => clientSession.evaluate("document.querySelector('[data-activity-status]')?.getAttribute('data-activity-status') === 'denied'"), "denied open");
  assert.notEqual(await clientSession.evaluate("document.querySelector('[data-activity-status]')?.getAttribute('data-activity-status')"), "ready");
  assert.equal(await clientSession.evaluate("document.querySelector('[data-step-hint]')?.getAttribute('data-step-hint')"), "");
  assert.equal(await clientSession.evaluate("sessionStorage.getItem('arcava-ui01-assigned-step')"), null);
  assert.equal(await clientSession.evaluate("document.querySelector('[data-controls-locked]')?.getAttribute('data-controls-locked')"), "true");
  assert.equal(await clientSession.evaluate("Array.from(document.querySelectorAll(" + JSON.stringify(ui01Root + " button") + ")).find(button => button.textContent.trim() === 'View step messages')?.disabled === true"), true);
  assert.equal(await clientSession.evaluate("document.querySelector('[data-member-nav=\"conversation\"]')?.disabled === true"), true);
  assert.equal(await clientSession.evaluate("document.querySelector('[data-debug-json]')"), null);
  await clientSession.cdp("Fetch.disable");
  for (const item of clientSession.paused.splice(0)) await clientSession.continueOrIgnore(item);
  note("reload hint is not ready; denied open purges cache and locks controls");

  await clientSession.cdp("Fetch.enable", { patterns: [{ urlPattern: "*/api/arcava-ui01", requestStage: "Response" }] });
  await clickLabel(ui01Root, "Open assigned step", clientSession);
  await until(() => clientSession.paused.some(item => item.request.url === ui01 && item.request.method === "POST"), "paused malformed open");
  const malformedOpen = clientSession.paused.filter(item => item.request.url === ui01 && item.request.method === "POST");
  clientSession.paused.length = 0;
  const forgedBody = Buffer.from(JSON.stringify({
    data: {
      title: "Forged",
      journey_version_id: backend.version,
      step_id: "00000000-0000-4000-8000-000000000000",
      profile: "TEST_LOOPBACK_ONLY",
      source_ref: { schema_version: 1, variant: "KDB_PROTOCOL_VERSION" },
    },
  })).toString("base64");
  for (const item of malformedOpen) {
    await clientSession.cdp("Fetch.fulfillRequest", {
      requestId: item.requestId,
      responseCode: 200,
      responseHeaders: [{ name: "content-type", value: "application/json" }],
      body: forgedBody,
    });
  }
  await until(() => clientSession.evaluate("document.querySelector('[data-open-outcome]')?.getAttribute('data-open-outcome') === 'unavailable'"), "malformed open");
  assert.equal(await clientSession.evaluate("document.body.textContent.includes('Forged')"), false);
  assert.equal(await clientSession.evaluate("document.querySelector('[data-debug-json]')"), null);
  assert.equal(await clientSession.evaluate("document.querySelector('[data-controls-locked]')?.getAttribute('data-controls-locked')"), "true");
  await clientSession.cdp("Fetch.disable");
  for (const item of clientSession.paused.splice(0)) await clientSession.continueOrIgnore(item);
  note("malformed 200 open does not expose payload");

  await clientSession.cdp("Fetch.enable", { patterns: [{ urlPattern: "*/api/arcava-ui01", requestStage: "Response" }] });
  await clickLabel(ui01Root, "Open assigned step", clientSession);
  await until(() => clientSession.paused.some(item => item.request.url === ui01 && item.request.method === "POST"), "paused timeout open");
  clientSession.paused.splice(0);
  await new Promise(resolve => setTimeout(resolve, 3500));
  await until(() => clientSession.evaluate("document.querySelector('[data-open-outcome]')?.getAttribute('data-open-outcome') === 'timeout'"), "timeout open");
  await clientSession.cdp("Fetch.disable");
  for (const item of clientSession.paused.splice(0)) await clientSession.continueOrIgnore(item);
  note("open timeout distinct from network");

  await clientSession.cdp("Fetch.enable", { patterns: [{ urlPattern: "*/api/arcava-ui01", requestStage: "Response" }] });
  await clickLabel(ui01Root, "Open assigned step", clientSession);
  await until(() => clientSession.paused.some(item => item.request.url === ui01 && item.request.method === "POST"), "paused network open");
  const networkOpen = clientSession.paused.filter(item => item.request.url === ui01 && item.request.method === "POST");
  clientSession.paused.length = 0;
  for (const item of networkOpen) {
    await clientSession.cdp("Fetch.failRequest", { requestId: item.requestId, errorReason: "ConnectionFailed" });
  }
  await until(() => clientSession.evaluate("document.querySelector('[data-open-outcome]')?.getAttribute('data-open-outcome') === 'unavailable'"), "network open");
  await clientSession.cdp("Fetch.disable");
  for (const item of clientSession.paused.splice(0)) await clientSession.continueOrIgnore(item);
  note("network fail is unavailable not timeout");

  await clientSession.evaluate("document.querySelector('[data-member-return=\"plan\"]').click()");
  await until(() => clientSession.evaluate("document.querySelector('[data-member-nav=\"plan\"]')?.getAttribute('aria-current') === 'page'"), "return to plan");
  await clientSession.evaluate("document.querySelector('[data-member-nav=\"activity\"]').click()");
  await until(() => clientSession.evaluate("document.querySelector('[data-member-nav=\"activity\"]')?.getAttribute('aria-current') === 'page'"), "back to activity");

  const headingColor = await clientSession.evaluate("getComputedStyle(document.querySelector('.member-home h1')).color");
  const headingBg = await clientSession.evaluate("getComputedStyle(document.documentElement).backgroundColor");
  const ratio = contrastRatio(headingColor, headingBg);
  assert.ok(ratio >= 4.5, "member contrast " + ratio);
  const primaryVisible = await clientSession.evaluate("document.querySelector('#member-step .primary-action')?.getBoundingClientRect().height > 0");
  assert.equal(primaryVisible, true);
  const idleHidden = await clientSession.evaluate("getComputedStyle(document.querySelector('[data-member-pane=\"idle\"]')).display === 'none'");
  assert.equal(idleHidden, true);

  const mismatch = await fetch(c19, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ action: "preview", draft_id: firstId, expected_revision: 999 }),
  });
  assert.ok([409, 422, 404].includes(mismatch.status), "mismatch status " + mismatch.status);
  note("reviewed draft mismatch is not publishable");

  await clientSession.evaluate("document.querySelector('#member-step')?.focus()");
  assert.equal(await clientSession.evaluate("document.activeElement === document.querySelector('#member-step') || document.querySelector('[data-member-nav=\"activity\"]')?.getAttribute('aria-current') === 'page'"), true);

  const summary = {
    result: "PASS",
    plan_first: true,
    hint_not_ready: true,
    conversation: true,
    media_withdraw: true,
    complete_share_withdraw: true,
    progress_404_keeps_binding: true,
    denied_open: true,
    denied_purges_cache: true,
    pending_reopen_hides: true,
    malformed_open_no_payload: true,
    timeout_vs_network: true,
    held_list_invalidation: true,
    held_progress_withdraw_currentness: true,
    focused_conversation: true,
    booking_unavailable: true,
    contrast_member: ratio,
    shots,
    first_draft: firstId,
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
