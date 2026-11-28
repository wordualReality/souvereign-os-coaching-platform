import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";

/**
 * Narrow R04–R06 Next action=reuse credential boundary.
 * Does not rerun accepted C19/UI01/renderer/Java suites.
 */
const root = new URL("../../../", import.meta.url);
process.chdir(fileURLToPath(root));
const work = await mkdtemp(join(tmpdir(), "arcava-c19-reuse-gap-"));
const journal = join(work, "journal.ndjson");
const classes = join(work, "classes");
const coach = randomUUID();
const client = randomUUID();
const peer = randomUUID();
const foreign = randomUUID();
const tenant = "11111111-1111-4111-8111-111111111111";
const CALM = "c19.synthetic.course.calm-foundation";
const FOCUS = "c19.synthetic.course.focus-reset";
const baseEnv = {
  ...process.env, NEXT_TELEMETRY_DISABLED: "1",
  ARCAVA_UI01_COACH_BEARER: coach, ARCAVA_UI01_CLIENT_BEARER: client,
  ARCAVA_UI02_OTHER_COACH: peer, ARCAVA_C19_FOREIGN_COACH: foreign,
};
for (const key of ["DATABASE_URL", "SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"]) delete baseEnv[key];

const children = new Set();
function launch(file, args, options = {}) {
  const child = spawn(file, args, { env: baseEnv, ...options });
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

async function web(servicePort, version, coachBearer) {
  const child = launch(process.execPath, ["node_modules/next/dist/bin/next", "start",
    "apps/web", "--hostname", "127.0.0.1", "--port", String(port)], {
    env: { ...baseEnv, ARCAVA_UI01_COACH_BEARER: coachBearer, ARCAVA_UI01_CLIENT_BEARER: client,
      ARCAVA_UI01_MODE: "TEST_LOOPBACK_ONLY", ARCAVA_UI01_SERVICE_PORT: servicePort,
      ARCAVA_UI01_VERSION: version },
  });
  child.stdout.pipe(process.stdout);
  child.stderr.pipe(process.stderr);
  await until(async () => fetch(origin).then(response => response.ok).catch(() => false), "Next listener");
  return child;
}

function reuseBody(draftId, revision, extra = {}) {
  return JSON.stringify({
    action: "reuse",
    draft_id: draftId,
    expected_revision: revision,
    title: "Proxy reuse copy",
    key: randomUUID(),
    ...extra,
  });
}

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
  const javaBase = "http://127.0.0.1:" + servicePort + "/project-b/v1/tenants/" + tenant;
  const proposed = await fetch(javaBase + "/journeys/draft-proposals", {
    method: "POST",
    headers: { Authorization: "Bearer " + coach, "Content-Type": "application/json" },
    body: JSON.stringify({ learning_goal: "Build a calm two-source practice", candidate_ids: [CALM, FOCUS] }),
  });
  assert.equal(proposed.status, 200, "gap setup propose");
  const outline = await proposed.json();
  const steps = outline.data.steps.slice(0, 2);
  const saved = await fetch(javaBase + "/journeys/draft-proposals/commit", {
    method: "POST",
    headers: { Authorization: "Bearer " + coach, "Content-Type": "application/json",
      "Idempotency-Key": randomUUID() },
    body: JSON.stringify({ learning_goal: "Build a calm two-source practice", title: "Gap reuse draft", steps }),
  });
  assert.equal(saved.status, 201, "gap setup save " + saved.status);
  const draft = (await saved.json()).data;
  const draftId = draft.draft_id;
  const revision = draft.revision;
  const key = randomUUID();

  let next = await web(servicePort, version, coach);
  const authDenied = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin, authorization: "Bearer " + peer },
    body: reuseBody(draftId, revision),
  });
  assert.equal(authDenied.status, 422, "no browser bearer override");
  const stale = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({
      action: "reuse", draft_id: draftId, expected_revision: revision - 1,
      title: "Stale copy", key,
    }),
  });
  assert.equal(stale.status, 409, "stale reuse via Next");
  const staleJson = await stale.json();
  assert.equal(staleJson.error?.code, "STALE_REVISION");
  assert.equal(staleJson.data, undefined);
  const first = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({
      action: "reuse", draft_id: draftId, expected_revision: revision,
      title: "Idempotent copy", key,
    }),
  });
  assert.equal(first.status, 201, "owned reuse via Next");
  const firstJson = await first.json();
  const copyId = firstJson.data.draft_id;
  const retry = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({
      action: "reuse", draft_id: draftId, expected_revision: revision,
      title: "Idempotent copy", key,
    }),
  });
  assert.equal(retry.status, 201);
  assert.equal((await retry.json()).data.draft_id, copyId);
  const conflict = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({
      action: "reuse", draft_id: draftId, expected_revision: revision,
      title: "Different title", key,
    }),
  });
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).error?.code, "IDEMPOTENCY_CONFLICT");
  await stop(next);

  next = await web(servicePort, version, peer);
  const peerDenied = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: reuseBody(draftId, revision),
  });
  assert.equal(peerDenied.status, 403, "Next peer deny " + peerDenied.status);
  assert.equal((await peerDenied.json()).data, undefined);
  await stop(next);

  next = await web(servicePort, version, client);
  const clientDenied = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: reuseBody(draftId, revision),
  });
  assert.equal(clientDenied.status, 403, "Next client deny");
  assert.equal((await clientDenied.json()).data, undefined);
  await stop(next);

  next = await web(servicePort, version, foreign);
  const foreignDenied = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: reuseBody(draftId, revision),
  });
  assert.equal(foreignDenied.status, 403, "Next foreign tenant deny");
  assert.equal((await foreignDenied.json()).data, undefined);
  await stop(next);
  await stop(java);

  console.log(JSON.stringify({
    result: "PASS",
    draft_id: draftId,
    copy_id: copyId,
    revision,
    next_auth_header_denied: true,
    next_stale_409: true,
    next_idempotent: true,
    next_peer_403: true,
    next_client_403: true,
    next_foreign_403: true,
    no_browser_bearer_override: true,
    test_only: true,
  }));
} finally {
  await Promise.all([...children].map(child => stop(child)));
  await rm(work, { recursive: true, force: true });
}
