import { NextRequest, NextResponse } from "next/server";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const draftCookie = "arcava_c19_draft";
const tenant = "11111111-1111-4111-8111-111111111111";
const CALM = "c19.synthetic.course.calm-foundation";
const FOCUS = "c19.synthetic.course.focus-reset";

function deny(status: number, code: string, retryable = false) {
  return NextResponse.json({ error: { code, retryable } }, { status, headers: { "Cache-Control": "no-store" } });
}

function config(request: NextRequest) {
  const { ARCAVA_UI01_MODE, ARCAVA_UI01_SERVICE_PORT, ARCAVA_UI01_VERSION,
    ARCAVA_UI01_COACH_BEARER, __NEXT_PRIVATE_ORIGIN } = process.env;
  const host = request.headers.get("host");
  if (process.env.NODE_ENV !== "production" || ARCAVA_UI01_MODE !== "TEST_LOOPBACK_ONLY"
      || !host || !/^127\.0\.0\.1:[1-9]\d{0,4}$/.test(host)
      || __NEXT_PRIVATE_ORIGIN !== "http://" + host
      || !ARCAVA_UI01_SERVICE_PORT || !/^[1-9]\d{0,4}$/.test(ARCAVA_UI01_SERVICE_PORT)
      || Number(ARCAVA_UI01_SERVICE_PORT) > 65535
      || !ARCAVA_UI01_VERSION || !uuid.test(ARCAVA_UI01_VERSION)
      || !ARCAVA_UI01_COACH_BEARER) return null;
  return {
    origin: "http://" + host,
    service: "http://127.0.0.1:" + ARCAVA_UI01_SERVICE_PORT + "/project-b/v1/tenants/" + tenant,
    coach: ARCAVA_UI01_COACH_BEARER,
  };
}

function sourcedDraft(data: {
  steps?: Array<{
    step_id?: string;
    title?: string;
    source?: { candidate_id?: string; version?: string; content_hash?: string };
    published_version_ref?: string;
    receipt_sha256?: string;
  }>;
  publication_state?: string;
} | undefined) {
  if (!data) return data;
  const mapped = {
    ...data,
    publication_state: data.publication_state ?? "DRAFT",
  };
  if (!Array.isArray(data.steps)) return mapped;
  return {
    ...mapped,
    steps: data.steps.map(step => {
      if (step.source?.candidate_id) return step;
      const ref = step.published_version_ref ?? "";
      const at = ref.lastIndexOf("@");
      return {
        ...step,
        source: {
          candidate_id: at > 0 ? ref.slice(0, at) : ref,
          version: at > 0 ? ref.slice(at + 1) : "",
          content_hash: step.receipt_sha256 ?? "",
        },
      };
    }),
  };
}

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const context = config(request);
  if (!context) return deny(404, "FIXTURE_DISABLED");
  const draftId = request.cookies.get(draftCookie)?.value;
  return NextResponse.json({
    profile: "TEST_LOOPBACK_ONLY",
    test_only: true,
    no_live_kdb: true,
    candidate_ids: [CALM, FOCUS],
    draft_id: draftId && uuid.test(draftId) ? draftId : null,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const context = config(request);
  if (!context) return deny(404, "FIXTURE_DISABLED");
  if (request.headers.get("origin") !== context.origin) return deny(403, "ORIGIN_DENIED");
  if (request.nextUrl.search || request.headers.has("authorization")) return deny(422, "INVALID");
  const raw = await request.text();
  if (raw.length > 16_384) return deny(422, "INVALID");
  let input: {
    action?: string;
    learning_goal?: string;
    title?: string;
    steps?: unknown;
    time_plan?: unknown;
    material_refs?: unknown;
    goal_context?: unknown;
    candidate_ids?: unknown;
    draft_id?: string;
    expected_revision?: number;
    force_adapter_error?: boolean;
    force_fetch_timeout?: boolean;
    key?: string;
    digest?: unknown;
    q?: string;
    review_state?: string;
    cursor?: string;
    limit?: number;
  };
  try { input = JSON.parse(raw); }
  catch { return deny(422, "INVALID"); }
  const action = input.action;
  const options = { cache: "no-store" as const, redirect: "error" as const, signal: AbortSignal.timeout(3000) };
  const headers = { Authorization: "Bearer " + context.coach, "Content-Type": "application/json",
    ...(input.key && uuid.test(input.key) ? { "Idempotency-Key": input.key } : {}) };
  try {
    if (input.force_fetch_timeout === true) {
      const error = new Error("timeout");
      error.name = "TimeoutError";
      throw error;
    }
    if (action === "list") {
      const allowed = new Set(["action", "q", "review_state", "cursor", "limit", "force_fetch_timeout"]);
      if (Object.keys(input).some(field => !allowed.has(field))) return deny(422, "INVALID");
      if (input.q !== undefined && (typeof input.q !== "string" || input.q.length > 80)) return deny(422, "INVALID");
      if (input.review_state !== undefined && !["NONE", "ACCEPTED", "INEFFECTIVE"].includes(input.review_state))
        return deny(422, "INVALID");
      if (input.cursor !== undefined && (typeof input.cursor !== "string" || input.cursor.length > 4096))
        return deny(422, "INVALID");
      if (input.limit !== undefined && (typeof input.limit !== "number" || input.limit < 1 || input.limit > 25
          || !Number.isInteger(input.limit)))
        return deny(422, "INVALID");
      const params = new URLSearchParams();
      if (input.q) params.set("q", input.q);
      if (input.review_state) params.set("review_state", input.review_state);
      if (input.cursor) params.set("cursor", input.cursor);
      if (input.limit) params.set("limit", String(input.limit));
      const upstream = await fetch(context.service + "/journeys/drafts"
          + (params.toString() ? "?" + params.toString() : ""), {
        ...options, headers: { Authorization: "Bearer " + context.coach },
      });
      const body = await upstream.json();
      if (!upstream.ok) return NextResponse.json({ error: body.error }, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
      if (!Array.isArray(body.data?.items)) return deny(503, "FIXTURE_UNAVAILABLE", true);
      return NextResponse.json({ data: body.data }, { headers: { "Cache-Control": "no-store" } });
    }
    if (action === "review") {
      const allowed = new Set(["action", "draft_id", "expected_revision", "key", "force_fetch_timeout"]);
      if (Object.keys(input).some(field => !allowed.has(field)) || input.digest !== undefined)
        return deny(422, "INVALID");
      if (!input.draft_id || !uuid.test(input.draft_id) || !input.key || !uuid.test(input.key)
          || typeof input.expected_revision !== "number")
        return deny(422, "INVALID");
      const upstream = await fetch(context.service + "/journeys/drafts/" + input.draft_id + "/local-review", {
        ...options, method: "POST", headers,
        body: JSON.stringify({
          draft_id: input.draft_id,
          expected_revision: input.expected_revision,
        }),
      });
      const body = await upstream.json();
      if (!upstream.ok) return NextResponse.json({ error: body.error }, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
      return NextResponse.json({ data: sourcedDraft(body.data) }, { status: 201, headers: { "Cache-Control": "no-store" } });
    }
    if (action === "propose") {
      if (input.candidate_ids !== undefined && !Array.isArray(input.candidate_ids))
        return deny(422, "INVALID");
      const candidateIds = input.candidate_ids === undefined ? [CALM, FOCUS] : input.candidate_ids;
      const upstream = await fetch(context.service + "/journeys/draft-proposals", {
        ...options, method: "POST", headers,
        body: JSON.stringify({
          learning_goal: input.learning_goal,
          candidate_ids: candidateIds,
          force_adapter_error: input.force_adapter_error === true,
        }),
      });
      const body = await upstream.json();
      if (!upstream.ok) return NextResponse.json({ error: body.error }, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
      return NextResponse.json({ data: body.data }, { headers: { "Cache-Control": "no-store" } });
    }
    if (action === "save") {
      if (!input.key || !uuid.test(input.key)) return deny(422, "INVALID");
      const upstream = await fetch(context.service + "/journeys/draft-proposals/commit", {
        ...options, method: "POST", headers,
        body: JSON.stringify({
          learning_goal: input.learning_goal,
          title: input.title,
          steps: input.steps,
          ...(input.time_plan ? { time_plan: input.time_plan } : {}),
          ...(input.material_refs !== undefined ? { material_refs: input.material_refs } : {}),
          ...(input.goal_context !== undefined ? { goal_context: input.goal_context } : {}),
          ...(input.draft_id ? { draft_id: input.draft_id, expected_revision: input.expected_revision } : {}),
        }),
      });
      const body = await upstream.json();
      if (!upstream.ok) return NextResponse.json({ error: body.error }, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
      const response = NextResponse.json({ data: body.data }, { status: 201, headers: { "Cache-Control": "no-store" } });
      response.cookies.set(draftCookie, body.data.draft_id, { httpOnly: true, sameSite: "strict", path: "/" });
      return response;
    }
    if (action === "load") {
      const draftId = input.draft_id || request.cookies.get(draftCookie)?.value;
      if (!draftId || !uuid.test(draftId)) return deny(404, "NOT_FOUND");
      const upstream = await fetch(context.service + "/journeys/drafts/" + draftId, {
        ...options, headers: { Authorization: "Bearer " + context.coach },
      });
      const body = await upstream.json();
      if (!upstream.ok) return NextResponse.json({ error: body.error }, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
      return NextResponse.json({ data: sourcedDraft(body.data) }, { headers: { "Cache-Control": "no-store" } });
    }
    if (action === "reuse") {
      const allowed = new Set(["action", "draft_id", "expected_revision", "title", "key", "force_fetch_timeout"]);
      if (Object.keys(input).some(field => !allowed.has(field))) return deny(422, "INVALID");
      if (!input.draft_id || !uuid.test(input.draft_id)
          || typeof input.expected_revision !== "number" || !Number.isInteger(input.expected_revision)
          || input.expected_revision < 1
          || typeof input.title !== "string" || !input.title.trim() || input.title.trim().length > 200
          || !input.key || !uuid.test(input.key))
        return deny(422, "INVALID");
      const upstream = await fetch(context.service + "/journeys/drafts/" + input.draft_id + "/reuse", {
        ...options, method: "POST", headers,
        body: JSON.stringify({
          expected_revision: input.expected_revision,
          title: input.title.trim(),
        }),
      });
      const body = await upstream.json();
      if (!upstream.ok) return NextResponse.json({ error: body.error }, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
      return NextResponse.json({ data: sourcedDraft(body.data) }, { status: 201, headers: { "Cache-Control": "no-store" } });
    }
    if (action === "sources") {
      const allowed = new Set(["action", "force_fetch_timeout"]);
      if (Object.keys(input).some(field => !allowed.has(field))) return deny(422, "INVALID");
      const upstream = await fetch(context.service + "/journeys/draft-sources", {
        ...options, headers: { Authorization: "Bearer " + context.coach },
      });
      const body = await upstream.json();
      if (!upstream.ok) return NextResponse.json({ error: body.error }, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
      if (!Array.isArray(body.data?.items) || body.data.items.length !== 2)
        return deny(503, "FIXTURE_UNAVAILABLE", true);
      return NextResponse.json({ data: body.data }, { headers: { "Cache-Control": "no-store" } });
    }
    if (action === "preview") {
      const allowed = new Set(["action", "draft_id", "expected_revision", "force_fetch_timeout"]);
      if (Object.keys(input).some(field => !allowed.has(field))) return deny(422, "INVALID");
      if (!input.draft_id || !uuid.test(input.draft_id)
          || typeof input.expected_revision !== "number" || !Number.isInteger(input.expected_revision)
          || input.expected_revision < 1)
        return deny(422, "INVALID");
      const upstream = await fetch(
        context.service + "/journeys/drafts/" + input.draft_id
          + "/client-preview?expected_revision=" + input.expected_revision,
        { ...options, headers: { Authorization: "Bearer " + context.coach } },
      );
      const body = await upstream.json();
      if (!upstream.ok) return NextResponse.json({ error: body.error }, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
      const data = body.data;
      if (!data || data.preview_only !== true || data.assignable !== false || data.published !== false
          || !Array.isArray(data.steps))
        return deny(503, "FIXTURE_UNAVAILABLE", true);
      return NextResponse.json({
        data: {
          draft_id: data.draft_id,
          title: data.title,
          revision: data.revision,
          steps: data.steps.map((step: {
            step_id?: string; title?: string; ordinal?: number; minutes?: number; provenance?: string;
            material_title?: string; material_host?: string; material_label?: string;
            material_rights?: string; material_kdb?: string;
          }) => ({
            step_id: step.step_id,
            title: step.title,
            ordinal: step.ordinal,
            ...(step.minutes != null ? { minutes: step.minutes } : {}),
            ...(step.provenance ? { provenance: step.provenance } : {}),
            ...(step.material_title ? { material_title: step.material_title } : {}),
            ...(step.material_host ? { material_host: step.material_host } : {}),
            ...(step.material_label ? { material_label: step.material_label } : {}),
            ...(step.material_rights ? { material_rights: step.material_rights } : {}),
            ...(step.material_kdb ? { material_kdb: step.material_kdb } : {}),
          })),
          ...(data.time_plan ? { time_plan: data.time_plan } : {}),
          ...(data.material_refs ? { material_refs: data.material_refs } : {}),
          ...(data.learning_goal ? { learning_goal: data.learning_goal } : {}),
          ...(data.goal_context ? { goal_context: data.goal_context } : {}),
          ...(data.coverage_label ? { coverage_label: data.coverage_label } : {}),
          ...(data.coverage_state ? { coverage_state: data.coverage_state } : {}),
          test_only: true,
          preview_only: true,
          assignable: false,
          published: false,
          publication_state: "NOT_PUBLISHED",
          assignment_state: "NOT_ASSIGNED",
        },
      }, { headers: { "Cache-Control": "no-store" } });
    }
    return deny(422, "INVALID");
  } catch {
    return deny(503, "FIXTURE_UNAVAILABLE", true);
  }
}
