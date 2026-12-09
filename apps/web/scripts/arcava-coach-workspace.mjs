import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readFile, writeFile, appendFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";

const root = new URL("../../../", import.meta.url);
process.chdir(fileURLToPath(root));
const work = await mkdtemp(join(tmpdir(), "arcava-workspace-"));
const journal = join(work, "journal.ndjson");
const classes = join(work, "classes");
const shots = process.env.ARCAVA_WORKSPACE_SHOTS || join(work, "shots");
const logPath = process.env.ARCAVA_WORKSPACE_LOG || join(work, "workspace-cdp.log");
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

let socket;
const transcript = [];
function note(line) {
  transcript.push(line);
  console.log(line);
}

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

  const backend = await service("seed");
  await web(backend.port, backend.version);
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
  async function activate(pane) {
    await evaluate(`document.querySelector('[data-workspace-nav="${pane}"]').click()`);
    if (pane === "client") {
      await evaluate(`document.querySelector('[data-workspace-dirty-confirm]')?.click()`);
    }
    await until(() => evaluate(`document.querySelector('[data-workspace-nav="${pane}"]')?.getAttribute('aria-current') === 'page'`), pane + " pane");
  }

  await cdp("Network.enable");
  await cdp("Page.enable");
  await cdp("Fetch.enable", { patterns: [{ urlPattern: "*/api/arcava-c19*", requestStage: "Request" }] });
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await cdp("Page.navigate", { url: origin + "/coach/journeys" });
  await until(() => evaluate("location.pathname === '/coach/journeys' && document.querySelector('[data-workspace]') !== null"), "/coach/journeys");
  await until(() => paused.length > 0, "paused C19 list");
  const loading = await evaluate("document.querySelector('[data-workspace-attention]')?.getAttribute('data-workspace-attention')");
  assert.equal(loading, "loading");
  assert.equal(await evaluate("document.activeElement !== document.querySelector('[data-workspace-pane=\"idle\"]')"), true);
  assert.equal(await evaluate("document.querySelector('[data-workspace-pane=\"idle\"]')?.hasAttribute('inert')"), true);
  note("loading attention while C19 list held");

  for (const item of paused.splice(0)) await cdp("Fetch.continueRequest", { requestId: item.requestId });
  await cdp("Fetch.disable");
  await until(() => evaluate("document.querySelector('[data-workspace-attention]')?.getAttribute('data-workspace-attention') === 'empty'"), "empty list");
  assert.equal(await evaluate("document.querySelector('h1').textContent"), "Journey Builder");
  await shot("desktop-empty.png");

  await clickStatus(c19Root, "Propose sourced outline", c19, 200);
  await fill("[data-c19-title]", "Workspace daily draft");
  await clickStatus(c19Root, "Save draft", c19, 201);
  await until(() => evaluate("document.querySelector('[data-workspace-attention]')?.getAttribute('data-workspace-attention') === 'review'"), "review attention");
  note("create/save produced review attention");

  await clickStatus(c19Root, "Confirm local review", c19, 201);
  await until(() => evaluate("document.querySelector('[data-c19-review-state]')?.getAttribute('data-c19-review-state') === 'ACCEPTED'"), "reviewed");
  await clickLabel(c19Root, "Klientensicht prüfen");
  await until(() => evaluate("document.querySelector('[data-c19-preview]') !== null"), "preview");
  await clickLabel(c19Root, "Back to editor");
  await until(() => evaluate("document.querySelector('[data-c19-preview]') === null"), "preview closed");
  const reuseOpen = await evaluate(`(() => {
    const button = document.querySelector("[data-c19-reuse-open]");
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`);
  assert.equal(reuseOpen, true);
  await until(() => evaluate("document.querySelector('[data-c19-reuse]') !== null"), "reuse dialog");
  await clickStatus(c19Root, "Confirm reuse", c19, 201);
  await until(() => evaluate("document.querySelector('[data-c19-reuse]') === null"), "reuse closed");
  note("review/preview/reuse completed");
  await shot("desktop-drafts.png");

  await fill("[data-c19-search]", "zzz-no-workspace-match");
  await clickLabel(c19Root, "Apply filters");
  await until(() => evaluate("document.querySelector('[data-workspace-attention]')?.getAttribute('data-workspace-attention') === 'empty'"), "filtered empty");
  await fill("[data-c19-search]", "");
  await clickLabel(c19Root, "Apply filters");
  await until(() => evaluate("['review','accepted'].includes(document.querySelector('[data-workspace-attention]')?.getAttribute('data-workspace-attention'))"), "filter restored");

  await cdp("Fetch.enable", { patterns: [{ urlPattern: "*/api/arcava-c19*", requestStage: "Request" }] });
  await clickLabel(c19Root, "Apply filters");
  await until(() => paused.length > 0, "paused filter");
  for (const item of paused.splice(0)) {
    await cdp("Fetch.failRequest", { requestId: item.requestId, errorReason: "Failed" });
  }
  await cdp("Fetch.disable");
  await until(() => evaluate("document.querySelector('[data-workspace-attention]')?.getAttribute('data-workspace-attention') === 'error'"), "list error");
  note("error attention after failed list");
  await clickLabel(c19Root, "Apply filters");
  await until(() => evaluate("['review','accepted'].includes(document.querySelector('[data-workspace-attention]')?.getAttribute('data-workspace-attention'))"), "list recovered");

  await fill("[data-c19-title]", "Unsaved workspace title");
  await evaluate("document.querySelector('[data-workspace-nav=\"client\"]').click()");
  await until(() => evaluate("document.querySelector('[data-workspace-dirty]') !== null"), "dirty switch");
  await evaluate(`(() => {
    const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true });
    document.querySelector("[data-workspace-dirty]").dispatchEvent(event);
    return true;
  })()`);
  await until(() => evaluate("document.querySelector('[data-workspace-dirty]') === null"), "escape stay");
  assert.equal(await evaluate("document.querySelector('[data-workspace-nav=\"drafts\"]').getAttribute('aria-current')"), "page");
  assert.equal(await evaluate("document.activeElement === document.querySelector('[data-workspace-nav=\"drafts\"]')"), true);

  await evaluate("document.querySelector('[data-workspace-nav=\"client\"]').click()");
  await until(() => evaluate("document.querySelector('[data-workspace-dirty]') !== null"), "dirty again");
  await evaluate("document.querySelector('[data-workspace-dirty-confirm]').click()");
  await until(() => evaluate("document.querySelector('[data-workspace-nav=\"client\"]').getAttribute('aria-current') === 'page'"), "client pane");
  assert.equal(await evaluate("document.activeElement === document.querySelector('#workspace-client')"), true);
  assert.equal(await evaluate("document.querySelector('#workspace-drafts').hasAttribute('inert')"), true);
  assert.equal(await evaluate("document.querySelector('#workspace-client').hasAttribute('inert')"), false);
  await shot("desktop-client.png");
  note("focus moved to assigned-step pane");

  await clickStatus(ui01Root, "Assign published test Journey", ui01, 201);
  await fill(ui01Root + " input", "Workspace coach message");
  await clickStatus(ui01Root, "Send step message", ui01 + "/coach", 201);
  await clickStatus(ui01Root, "View step messages", ui01 + "/coach", 200);
  const messages = await evaluate("document.querySelector('[data-debug-json]')?.textContent ?? ''");
  assert.ok(messages.includes("Workspace coach message"));
  await clickStatus(ui01Root, "View released step progress", ui01 + "/coach/progress", 404);
  assert.equal(await evaluate("document.querySelector('[data-debug-json]')"), null);
  note("PA05 assign/message/unreleased");

  await cdp("Page.navigate", { url: origin + "/client/member-home" });
  await until(() => evaluate("location.pathname === '/client/member-home' && document.querySelector(" + JSON.stringify(ui01Root + " button") + ") !== null"), "client home");
  await clickStatus(ui01Root, "Open assigned step", ui01, 200);
  await clickStatus(ui01Root, "Complete step", ui01 + "/client/progress", 201);
  await clickStatus(ui01Root, "Share completed status with assigned coach", ui01 + "/client/progress", 201);
  await cdp("Page.navigate", { url: origin + "/coach/journeys" });
  await until(() => evaluate("location.pathname === '/coach/journeys' && document.querySelector('[data-workspace]') !== null"), "back to workspace");
  await activate("client");
  await clickStatus(ui01Root, "View released step progress", ui01 + "/coach/progress", 200);
  const released = await evaluate("document.querySelector('[data-debug-json]')?.textContent ?? ''");
  assert.ok(released.includes("step_completed"));
  await cdp("Page.navigate", { url: origin + "/client/member-home" });
  await until(() => evaluate("location.pathname === '/client/member-home' && document.querySelector(" + JSON.stringify(ui01Root + " button") + ") !== null"), "client revoke");
  await clickStatus(ui01Root, "Open assigned step", ui01, 200);
  await clickStatus(ui01Root, "Withdraw progress sharing", ui01 + "/client/progress", 201);
  await cdp("Page.navigate", { url: origin + "/coach/journeys" });
  await until(() => evaluate("location.pathname === '/coach/journeys' && document.querySelector('[data-workspace]') !== null"), "workspace after revoke");
  await activate("client");
  await clickStatus(ui01Root, "View released step progress", ui01 + "/coach/progress", 404);
  assert.equal(await evaluate("document.querySelector('[data-debug-json]')"), null);
  note("released then revoked without stale payload");

  await activate("drafts");
  const navColor = await evaluate("getComputedStyle(document.querySelector('[data-workspace-nav=\"drafts\"]')).color");
  const navBg = await evaluate("getComputedStyle(document.querySelector('[data-workspace-nav=\"drafts\"]')).backgroundColor");
  const ratio = contrastRatio(navColor, navBg);
  assert.ok(ratio >= 4.5, "contrast " + ratio);
  await evaluate("document.querySelector('[data-workspace-nav=\"drafts\"]').focus()");
  await evaluate(`document.querySelector('[role="tablist"]').dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }))`);
  await until(() => evaluate("document.querySelector('[data-workspace-nav=\"client\"]').getAttribute('aria-current') === 'page'"), "arrow to client");
  assert.equal(await evaluate("document.activeElement === document.querySelector('#workspace-client')"), true);

  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await activate("drafts");
  const draftsDisplay = await evaluate("getComputedStyle(document.querySelector('#workspace-drafts')).display");
  const clientDisplay = await evaluate("getComputedStyle(document.querySelector('#workspace-client')).display");
  assert.notEqual(draftsDisplay, "none");
  assert.equal(clientDisplay, "none");
  await shot("mobile-drafts.png");
  await activate("client");
  const draftsHidden = await evaluate("getComputedStyle(document.querySelector('#workspace-drafts')).display");
  const clientShown = await evaluate("getComputedStyle(document.querySelector('#workspace-client')).display");
  assert.equal(draftsHidden, "none");
  assert.notEqual(clientShown, "none");
  const clientTop = await evaluate("document.querySelector('#workspace-client').getBoundingClientRect().top");
  assert.ok(clientTop < 400, "mobile assigned step in view " + clientTop);
  await shot("mobile-client.png");
  note("mobile pane isolation");

  const summary = {
    result: "PASS",
    w_d1_route: "/coach/journeys",
    w_d2_draft_to_client: true,
    w_d3_loading_empty_error_review: true,
    w_d3_dirty_escape_focus: true,
    w_d4_desktop_mobile: true,
    contrast: ratio,
    attention: await evaluate("document.querySelector('[data-workspace-attention]')?.getAttribute('data-workspace-attention')"),
    shots,
    transcript,
    test_only: true,
  };
  note(JSON.stringify(summary));
  await writeFile(logPath, transcript.join("\n") + "\n" + JSON.stringify(summary, null, 2) + "\n");
} finally {
  socket?.close();
  await Promise.all([...children].map(child => stop(child)));
}
