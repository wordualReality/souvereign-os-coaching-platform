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
const work = await mkdtemp(join(tmpdir(), "arcava-feedback-"));
const journal = join(work, "journal.ndjson");
const classes = join(work, "classes");
const shots = process.env.ARCAVA_FEEDBACK_SHOTS || join(work, "shots");
const logPath = process.env.ARCAVA_FEEDBACK_LOG || join(work, "coach-client-feedback-cdp.log");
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
const ui01 = origin + "/api/arcava-ui01";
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

  const backend = await service();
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
    await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent?.startsWith('HTTP ')"), "c19 list");
    await evaluate(`document.querySelector('[data-workspace-nav="${pane}"]').click()`);
    if (pane === "client") {
      await evaluate(`document.querySelector('[data-workspace-dirty-confirm]')?.click()`);
    }
    await until(() => evaluate(`document.querySelector('[data-workspace-nav="${pane}"]')?.getAttribute('aria-current') === 'page'`), pane + " pane");
    if (pane === "client") {
      await until(() => evaluate("document.querySelector(" + JSON.stringify(ui01Root + " button") + ") !== null"), "assigned-step fixture");
    }
  }
  async function openClient() {
    await cdp("Page.navigate", { url: origin + "/client/member-home" });
    await until(() => evaluate("location.pathname === '/client/member-home' && document.querySelector(" + JSON.stringify(ui01Root + " button") + ") !== null"), "client home");
    await clickStatus(ui01Root, "Open assigned step", ui01, 200);
  }
  async function denyProgress(label, url) {
    await cdp("Fetch.enable", { patterns: [{ urlPattern: "*/api/arcava-ui01/*/progress", requestStage: "Request" }] });
    await clickLabel(ui01Root, label);
    await until(() => paused.length > 0, "paused " + label);
    const deniedBody = Buffer.from(JSON.stringify({ error: { code: "ORIGIN_DENIED" } })).toString("base64");
    for (const item of paused.splice(0)) {
      await cdp("Fetch.fulfillRequest", {
        requestId: item.requestId,
        responseCode: 403,
        responseHeaders: [{ name: "content-type", value: "application/json" }],
        body: deniedBody,
      });
    }
    await cdp("Fetch.disable");
    return url;
  }

  await cdp("Network.enable");
  await cdp("Page.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  await cdp("Page.navigate", { url: origin + "/coach/journeys" });
  await until(() => evaluate("location.pathname === '/coach/journeys' && document.querySelector('[data-workspace]') !== null"), "workspace");
  await until(() => evaluate("document.querySelector('[data-c19-status]')?.textContent?.startsWith('HTTP ') || document.querySelector(" + JSON.stringify(ui01Root + " button") + ") !== null"), "workspace hydrated");
  await activate("client");
  await clickStatus(ui01Root, "Assign published test Journey", ui01, 201);
  await fill(ui01Root + " input", "Synthetic coach message");
  await clickStatus(ui01Root, "Send step message", ui01 + "/coach", 201);
  note("coach sent step message");

  await openClient();
  await until(() => evaluate("document.querySelector('[data-step-title]')?.getAttribute('data-step-title') === 'Breathing'"), "opened step");
  await until(() => evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'unset'"), "own progress after open");
  await until(() => evaluate("document.querySelector('[data-step-thread] [data-sender-role=\"COACH\"] span')?.textContent === 'Synthetic coach message'"), "client sees coach message after resume");
  await fill(ui01Root + " input", "Synthetic client reply");
  await clickStatus(ui01Root, "Send step message", ui01 + "/client", 201);
  await until(() => evaluate("document.querySelectorAll('[data-step-thread] [data-sender-role]').length === 2"), "thread has reply");
  note("client read and replied");

  await cdp("Page.navigate", { url: origin + "/coach/journeys" });
  await until(() => evaluate("document.querySelector('[data-workspace-nav=\"client\"]') !== null"), "coach after reply");
  await activate("client");
  await clickStatus(ui01Root, "View step messages", ui01 + "/coach", 200);
  await until(() => evaluate("document.querySelector('[data-step-thread]')?.getAttribute('data-step-thread') === 'ready'"), "coach thread ready");
  assert.equal(await evaluate("document.querySelector('[data-step-thread] [data-sender-role=\"CLIENT\"] span')?.textContent"), "Synthetic client reply");
  note("coach read thread");

  await openClient();
  await clickStatus(ui01Root, "Complete step", ui01 + "/client/progress", 201);
  await until(() => evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'private'"), "private complete");
  await clickStatus(ui01Root, "Share completed status with assigned coach", ui01 + "/client/progress", 201);
  await until(() => evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'released'"), "shared");
  await shot("desktop-shared.png");
  note("client completed and shared");

  await cdp("Page.reload");
  await until(() => evaluate("document.querySelector(" + JSON.stringify(ui01Root + " button") + ") !== null"), "client after reload");
  assert.equal(await evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress')"), "unknown");
  await clickStatus(ui01Root, "Open assigned step", ui01, 200);
  await until(() => evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'released'"), "released restored from current own");
  await until(() => evaluate("document.querySelector('[data-step-thread] [data-sender-role=\"CLIENT\"] span')?.textContent === 'Synthetic client reply'"), "thread restored from current list");
  note("reload restored current own progress and thread");

  await cdp("Page.navigate", { url: origin + "/coach/journeys" });
  await until(() => evaluate("document.querySelector('[data-workspace-nav=\"client\"]') !== null"), "coach after share");
  await activate("client");
  assert.equal(await evaluate("document.querySelector('[data-coach-progress]')?.getAttribute('data-coach-progress')"), "idle");
  await clickStatus(ui01Root, "View released step progress", ui01 + "/coach/progress", 200);
  await until(() => evaluate("document.querySelector('[data-coach-progress]')?.getAttribute('data-coach-progress') === 'released'"), "coach readable released");
  assert.equal(await evaluate("document.querySelector('[data-coach-progress] p')?.textContent"),
    "The assigned client completed this step and shared that completion.");
  assert.ok(await evaluate("document.querySelector(" + JSON.stringify(ui01Root + " pre") + ")?.textContent?.includes('step_completed')"));
  await shot("desktop-coach-released.png");
  note("coach read released completion");

  await denyProgress("View released step progress", ui01 + "/coach/progress");
  await until(() => evaluate("document.querySelector('[data-coach-progress]')?.getAttribute('data-coach-progress') === 'denied'"), "denied clears released copy");
  assert.equal(await evaluate("document.querySelector(" + JSON.stringify(ui01Root + " pre") + ")"), null);
  note("denied coach progress cleared stale release");
  await clickStatus(ui01Root, "View released step progress", ui01 + "/coach/progress", 200);
  await until(() => evaluate("document.querySelector('[data-coach-progress]')?.getAttribute('data-coach-progress') === 'released'"), "coach recovered");

  await openClient();
  await until(() => evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'released'"), "silent own finished before deny");
  await denyProgress("View my step progress", ui01 + "/client/progress");
  await until(() => evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'denied'"), "denied own clears released");
  assert.notEqual(await evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress')"), "released");
  await clickStatus(ui01Root, "View my step progress", ui01 + "/client/progress", 200);
  await until(() => evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'released'"), "own recovered");
  note("denied own progress did not keep released copy");

  await clickStatus(ui01Root, "Withdraw progress sharing", ui01 + "/client/progress", 201);
  await until(() => evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'withdrawn'"), "withdrawn");
  await shot("desktop-withdrawn.png");

  await cdp("Page.navigate", { url: origin + "/coach/journeys" });
  await until(() => evaluate("document.querySelector('[data-workspace-nav=\"client\"]') !== null"), "coach after revoke");
  await activate("client");
  await clickStatus(ui01Root, "View released step progress", ui01 + "/coach/progress", 404);
  assert.equal(await evaluate("document.querySelector(" + JSON.stringify(ui01Root + " pre") + ")"), null);
  assert.equal(await evaluate("document.querySelector('[data-coach-progress]')?.getAttribute('data-coach-progress')"), "unavailable");
  await clickStatus(ui01Root, "View released step progress", ui01 + "/coach/progress", 404);
  assert.equal(await evaluate("document.querySelector(" + JSON.stringify(ui01Root + " pre") + ")"), null);
  note("same-page coach reread after revoke has no payload");

  await openClient();
  await until(() => evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'private'"), "open after revoke is private");
  await cdp("Page.reload");
  await until(() => evaluate("location.pathname === '/client/member-home' && document.querySelector(" + JSON.stringify(ui01Root + " button") + ") !== null"), "client reload after revoke");
  assert.equal(await evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress')"), "unknown");
  await clickStatus(ui01Root, "Open assigned step", ui01, 200);
  await until(() => evaluate("document.querySelector('[data-member-progress]')?.getAttribute('data-member-progress') === 'private'"), "reload after revoke restores private not unset");
  note("client reload after revoke restores private completion");

  await evaluate("document.querySelector('#member-step')?.focus()");
  const headingColor = await evaluate("getComputedStyle(document.querySelector('.member-home h1')).color");
  const headingBg = await evaluate("getComputedStyle(document.documentElement).backgroundColor");
  const ratio = contrastRatio(headingColor, headingBg);
  assert.ok(ratio >= 4.5, "contrast " + ratio);

  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await shot("mobile-thread.png");
  const threadTop = await evaluate("document.querySelector('[data-step-thread]').getBoundingClientRect().top");
  assert.ok(threadTop < 700, "mobile thread in view " + threadTop);
  note("mobile member thread");

  const summary = {
    result: "PASS",
    f_d1_surfaces: ["/client/member-home", "/coach/journeys assigned step"],
    f_d2_thread: true,
    f_d3_progress_resume: true,
    f_d3_denied_clears: true,
    f_d3_revoke_reread: true,
    f_d4_desktop_mobile: true,
    contrast: ratio,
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
