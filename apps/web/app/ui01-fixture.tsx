"use client";

import { useEffect, useRef, useState } from "react";
import { ActivityCard } from "./activity-card";
import type { AssignmentNotice, LoadState, OpenOutcome } from "./activity-status";

const endpoint = "/api/arcava-ui01";
const LOOPBACK_PROFILE = "TEST_LOOPBACK_ONLY";
const MEDIA_RIGHTS = "SYNTHETIC_TEST_ONLY";
const MEDIA_USE = "EXTERNAL_NAVIGATION_ONLY";
const PA05_STEP_ID = "66666666-6666-4666-8666-666666666666";
const STEP_STORAGE_KEY = "arcava-ui01-assigned-step";
const EXPECTED_SOURCE = {
  schema_version: 1,
  variant: "KDB_PROTOCOL_VERSION",
  protocol_id: "05000000-0000-4000-8000-000000000009",
  protocol_version_id: "05000000-0000-4000-8000-000000000010",
  owning_module_id: "05000000-0000-4000-8000-000000000013",
  taxonomy_version_id: "05000000-0000-4000-8000-000000000014",
} as const;
const MEDIA_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "youtu.be",
  "skool.com",
  "www.skool.com",
]);

type Fixture = { journey_version_id: string; client_id: string };
type SourceRef = {
  schema_version: number;
  variant: string;
  protocol_id: string;
  protocol_version_id: string;
  owning_module_id: string;
  taxonomy_version_id: string;
  relation_ids: unknown[];
};
type AssignedStep = {
  journey_version_id: string;
  step_id: string;
  title: string;
  source_ref: SourceRef;
  profile: string;
};
type StepMessage = {
  message_id: string;
  sender_role: string;
  sender_id: string;
  body: string;
};
type Result = {
  status: number;
  error?: { code: string };
  data?: {
    assignment_id?: string;
    journey_version_id: string;
    status?: string;
    title?: string;
    step_id?: string;
    source_ref?: Record<string, unknown>;
    profile?: string;
    visibility?: string;
    step_completed?: boolean;
    messages?: StepMessage[];
    message?: StepMessage;
    media_link?: {
      url?: string;
      title?: string;
      rights_state?: string;
      use?: string;
      visibility?: string;
    };
  };
};
type ProgressKind = "unknown" | "unset" | "private" | "released" | "withdrawn" | "denied" | "unavailable";
type ThreadKind = "idle" | "empty" | "ready" | "denied" | "unavailable";
type CoachProgress = "idle" | "released" | "denied" | "unavailable";
type FixtureOp = "assign" | "open" | "send" | "list" | "complete" | "share" | "revoke" | "own"
  | "released" | "attach-media" | "view-media" | "withdraw-media";

function sameSource(value: unknown): value is SourceRef {
  if (!value || typeof value !== "object") return false;
  const source = value as SourceRef;
  return source.schema_version === EXPECTED_SOURCE.schema_version
    && source.variant === EXPECTED_SOURCE.variant
    && source.protocol_id === EXPECTED_SOURCE.protocol_id
    && source.protocol_version_id === EXPECTED_SOURCE.protocol_version_id
    && source.owning_module_id === EXPECTED_SOURCE.owning_module_id
    && source.taxonomy_version_id === EXPECTED_SOURCE.taxonomy_version_id
    && Array.isArray(source.relation_ids)
    && source.relation_ids.length === 0;
}

function allowlistedMediaUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length < 12 || raw.length > 2048) return null;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    if (c <= 0x20 || raw[i] === "\\" || raw[i] === "<" || raw[i] === ">" || raw[i] === '"' || raw[i] === "'") {
      return null;
    }
  }
  if (raw.includes("@")) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.port) return null;
  const host = parsed.hostname;
  if (host !== host.toLowerCase() || !MEDIA_HOSTS.has(host)) return null;
  if ([...host].every(ch => ch === "." || (ch >= "0" && ch <= "9"))) return null;
  const prefix = "https://" + host;
  if (!raw.startsWith(prefix)) return null;
  if (raw.length > prefix.length) {
    const next = raw.charAt(prefix.length);
    if (next !== "/" && next !== "?" && next !== "#") return null;
  }
  return raw;
}

function clickableMediaHref(data: Result["data"], versionId: string | undefined): string | null {
  if (!data || !versionId) return null;
  const media = data.media_link;
  if (!media) return null;
  if (data.journey_version_id !== versionId) return null;
  if (data.step_id !== PA05_STEP_ID) return null;
  if (data.profile !== LOOPBACK_PROFILE || !sameSource(data.source_ref)) return null;
  if (media.rights_state !== MEDIA_RIGHTS) return null;
  if (media.use !== MEDIA_USE) return null;
  if (media.visibility !== "ACTIVE") return null;
  return allowlistedMediaUrl(media.url);
}

function readStoredStep(versionId: string | undefined): AssignedStep | null {
  if (!versionId || typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(STEP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AssignedStep;
    if (parsed.journey_version_id !== versionId) return null;
    if (parsed.step_id !== PA05_STEP_ID || parsed.profile !== LOOPBACK_PROFILE) return null;
    if (!parsed.title || !sameSource(parsed.source_ref)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function storeStep(step: AssignedStep | null) {
  if (typeof sessionStorage === "undefined") return;
  if (!step) sessionStorage.removeItem(STEP_STORAGE_KEY);
  else sessionStorage.setItem(STEP_STORAGE_KEY, JSON.stringify(step));
}

function progressKind(
  visibility: string | null,
  completed: boolean | null,
  last: string | null,
): ProgressKind {
  if (last === "denied") return "denied";
  if (last === "unavailable") return "unavailable";
  if (last === "revoke") return "withdrawn";
  if (last === "unknown" || last === null) return "unknown";
  if (completed === false) return "unset";
  if (completed === true && visibility === "RELEASED") return "released";
  if (completed === true && visibility === "PRIVATE") return "private";
  return "unknown";
}

function progressCopy(kind: ProgressKind) {
  switch (kind) {
    case "released":
      return "Completed and shared with your assigned coach. You can withdraw this.";
    case "private":
      return "Completed. This stays private until you share it.";
    case "withdrawn":
      return "Progress is private again. Your coach cannot see it.";
    case "denied":
      return "That progress action is not available.";
    case "unavailable":
      return "Current progress could not be loaded.";
    case "unset":
      return "Not completed yet.";
    default:
      return "Checking whether this step is already completed.";
  }
}

function coachProgressCopy(kind: CoachProgress) {
  switch (kind) {
    case "released":
      return "The assigned client completed this step and shared that completion.";
    case "denied":
      return "Released completion is not available for this session.";
    case "unavailable":
      return "No shared completion is available.";
    default:
      return "Shared completion appears only after the client explicitly shares it.";
  }
}

function readMessages(data: Result["data"] | undefined): StepMessage[] | null {
  if (!data) return null;
  if (Array.isArray(data.messages)) {
    return data.messages.filter(item => item && typeof item.body === "string" && typeof item.sender_role === "string");
  }
  if (data.message && typeof data.message.body === "string") return [data.message];
  return null;
}

function senderLabel(role: string, clientView: boolean) {
  if (role === "COACH") return clientView ? "Your coach" : "You (coach)";
  if (role === "CLIENT") return clientView ? "You" : "Assigned client";
  return role;
}

export type MemberHandle = { openAssigned: () => void };

export function Ui01Fixture({
  action,
  onHandle,
  onConfig,
  onAssignment,
  onStepChange,
  onLoadState,
  onOpenOutcome,
  onHint,
}: {
  action: "assign" | "open";
  onHandle?: (handle: MemberHandle) => void;
  onConfig?: (fixture: Fixture) => void;
  onAssignment?: (notice: AssignmentNotice) => void;
  onStepChange?: (step: AssignedStep | null) => void;
  onLoadState?: (state: LoadState) => void;
  onOpenOutcome?: (outcome: OpenOutcome) => void;
  onHint?: (title: string | null) => void;
}) {
  const [fixture, setFixture] = useState<Fixture | null>(null);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [assignmentNotice, setAssignmentNotice] = useState<AssignmentNotice>({ binding: "unknown" });
  const [titleHint, setTitleHint] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, setPending] = useState(false);
  const [activeOp, setActiveOp] = useState<FixtureOp | null>(null);
  const [message, setMessage] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [step, setStep] = useState<AssignedStep | null>(null);
  const [mediaHref, setMediaHref] = useState<string | null>(null);
  const [mediaTitle, setMediaTitle] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<string | null>(null);
  const [completed, setCompleted] = useState<boolean | null>(null);
  const [lastProgress, setLastProgress] = useState<string | null>(null);
  const [thread, setThread] = useState<{ kind: ThreadKind; messages: StepMessage[] }>({
    kind: "idle",
    messages: [],
  });
  const [coachProgress, setCoachProgress] = useState<CoachProgress>("idle");
  const [progressStale, setProgressStale] = useState(false);
  const [threadStale, setThreadStale] = useState(false);
  const stepRef = useRef<AssignedStep | null>(null);
  const retry = useRef<{ body: string; key: string } | null>(null);
  const mediaRetry = useRef<{ url: string; title: string; key: string } | null>(null);
  const mediaWithdrawKey = useRef<string | null>(null);
  const generation = useRef(0);
  const progressEpoch = useRef(0);
  const inFlight = useRef<AbortController | null>(null);
  const client = action === "open";
  const sharing = progressKind(visibility, completed, lastProgress);
  const onHandleRef = useRef(onHandle);
  const onConfigRef = useRef(onConfig);
  const onAssignmentRef = useRef(onAssignment);
  const onStepChangeRef = useRef(onStepChange);
  const onLoadStateRef = useRef(onLoadState);
  const onOpenOutcomeRef = useRef(onOpenOutcome);
  const onHintRef = useRef(onHint);
  const runRef = useRef<(operation: FixtureOp) => Promise<void>>(async () => {});
  onHandleRef.current = onHandle;
  onConfigRef.current = onConfig;
  onAssignmentRef.current = onAssignment;
  onStepChangeRef.current = onStepChange;
  onLoadStateRef.current = onLoadState;
  onOpenOutcomeRef.current = onOpenOutcome;
  onHintRef.current = onHint;

  function beginGeneration() {
    generation.current += 1;
    const controller = new AbortController();
    inFlight.current = controller;
    return { seq: generation.current, epoch: progressEpoch.current, signal: controller.signal };
  }

  function isReleasedPayload(data: Result["data"] | undefined) {
    return data?.visibility === "RELEASED";
  }

  function exposeDiagnostic(status: number, payload: { error?: { code: string }; data?: Result["data"] }, allowData: boolean) {
    if (allowData && payload.data) setResult({ status, error: payload.error, data: payload.data });
    else setResult({ status, error: payload.error });
  }

  function isContextDenied(status: number) {
    return status === 401 || status === 403;
  }

  const progressKeys = useRef<Partial<Record<"complete" | "share" | "revoke", string>>>({});

  useEffect(() => {
    const controller = new AbortController();
    setLoadState("loading");
    fetch(endpoint, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) {
          setLoadState("error");
          return;
        }
        const body = await response.json() as Fixture;
        setFixture(body);
        setAssignmentNotice({ binding: "unknown" });
        stepRef.current = null;
        setStep(null);
        const stored = action === "open" ? readStoredStep(body.journey_version_id) : null;
        setTitleHint(stored?.title ?? null);
        setVisibility(null);
        setCompleted(null);
        setLastProgress(null);
        setThread({ kind: "idle", messages: [] });
        setCoachProgress("idle");
        setProgressStale(false);
        setThreadStale(false);
        setLoadState("ready");
        onOpenOutcomeRef.current?.(stored ? "idle" : "empty");
        onHintRef.current?.(stored?.title ?? null);
      })
      .catch(() => { setLoadState("error"); });
    return () => {
      controller.abort();
      generation.current += 1;
      inFlight.current?.abort();
    };
  }, [action]);

  useEffect(() => { onLoadStateRef.current?.(loadState); }, [loadState]);
  useEffect(() => { if (fixture) onConfigRef.current?.(fixture); }, [fixture]);
  useEffect(() => { onAssignmentRef.current?.(assignmentNotice); }, [assignmentNotice]);
  useEffect(() => { onStepChangeRef.current?.(step); }, [step]);
  useEffect(() => { onHintRef.current?.(titleHint); }, [titleHint]);
  useEffect(() => {
    onHandleRef.current?.({ openAssigned: () => { void runRef.current("open"); } });
  }, []);

  function applyStep(next: AssignedStep | null) {
    stepRef.current = next;
    setStep(next);
    if (next) storeStep(next);
  }

  function purgeCurrent(progressLast = "unavailable") {
    stepRef.current = null;
    setStep(null);
    storeStep(null);
    setTitleHint(null);
    onHintRef.current?.(null);
    clearProtectedProjection(progressLast);
  }

  function timedFetchSignal(userSignal: AbortSignal, ms = 3000) {
    const timeout = AbortSignal.timeout(ms);
    const combined = typeof AbortSignal.any === "function"
      ? AbortSignal.any([userSignal, timeout])
      : userSignal;
    return { combined, timeout };
  }

  function classifyFetchFailure(error: unknown, userSignal: AbortSignal, timeout: AbortSignal): "abort" | "timeout" | "unavailable" {
    if (userSignal.aborted && !timeout.aborted) return "abort";
    const named = typeof error === "object" && error !== null && "name" in error
      ? String((error as { name: unknown }).name)
      : "";
    if (timeout.aborted || named === "TimeoutError") return "timeout";
    return "unavailable";
  }

  function clientUnlocked() {
    return !client || stepRef.current !== null;
  }

  function clearMedia() {
    setMediaHref(null);
    setMediaTitle(null);
  }

  function clearProtectedProjection(last = "unavailable") {
    setVisibility(null);
    setCompleted(null);
    setLastProgress(last);
    setThread({ kind: "unavailable", messages: [] });
    setCoachProgress("unavailable");
    clearMedia();
  }

  function applyClientProgress(
    data: Result["data"] | undefined,
    operation: string,
    ok: boolean,
    status: number,
    requestEpoch = progressEpoch.current,
  ) {
    if (requestEpoch < progressEpoch.current) {
      if (!ok && (status === 401 || status === 403)) {
        setLastProgress("denied");
        setVisibility(null);
        setCompleted(null);
      }
      return;
    }
    if (!ok) {
      setLastProgress(status === 401 || status === 403 ? "denied" : "unavailable");
      setVisibility(null);
      setCompleted(null);
      return;
    }
    const nextVisibility = typeof data?.visibility === "string" ? data.visibility : null;
    const nextCompleted = data?.step_completed === true ? true
      : data?.step_completed === false ? false : null;
    setVisibility(nextVisibility);
    setCompleted(nextCompleted);
    setLastProgress(operation === "revoke" ? "revoke" : operation);
    if (operation === "revoke") progressEpoch.current += 1;
  }

  function applyCoachProgress(
    ok: boolean,
    status: number,
    data: Result["data"] | undefined,
    requestEpoch = progressEpoch.current,
  ) {
    if (requestEpoch < progressEpoch.current) return;
    if (!ok) {
      setCoachProgress(status === 401 || status === 403 ? "denied" : "unavailable");
      if (status === 404 || status === 401 || status === 403) progressEpoch.current += 1;
      return;
    }
    setCoachProgress(data?.step_completed === true ? "released" : "unavailable");
  }

  function applyThread(data: Result["data"] | undefined, ok: boolean, status: number, operation: "send" | "list") {
    if (!ok) {
      setThread({
        kind: status === 401 || status === 403 ? "denied" : "unavailable",
        messages: [],
      });
      return;
    }
    const incoming = readMessages(data);
    if (operation === "list") {
      const messages = incoming ?? [];
      setThread({ kind: messages.length ? "ready" : "empty", messages });
      return;
    }
    if (incoming?.[0]) {
      setThread(current => {
        const exists = current.messages.some(item => item.message_id === incoming[0].message_id);
        const messages = exists ? current.messages : [...current.messages, incoming[0]];
        return { kind: messages.length ? "ready" : "empty", messages };
      });
    }
  }

  async function silentClientResume(seq: number, epoch: number, signal: AbortSignal) {
    if (!clientUnlocked()) return;
    setProgressStale(true);
    setThreadStale(true);
    const ownTimed = timedFetchSignal(signal);
    const listTimed = timedFetchSignal(signal);
    try {
      const [ownResponse, listResponse] = await Promise.all([
        fetch(endpoint + "/client/progress", { method: "POST", body: "own", signal: ownTimed.combined }),
        fetch(endpoint + "/client", { method: "POST", body: "list", signal: listTimed.combined }),
      ]);
      if (seq !== generation.current || !clientUnlocked()) return;
      const ownPayload = await ownResponse.json();
      const listPayload = await listResponse.json();
      if (seq !== generation.current || !clientUnlocked()) return;
      applyClientProgress(ownPayload.data, "own", ownResponse.ok, ownResponse.status, epoch);
      applyThread(listPayload.data, listResponse.ok, listResponse.status, "list");
      setProgressStale(false);
      setThreadStale(false);
    } catch (error) {
      if (seq !== generation.current) return;
      if (signal.aborted) return;
      if (!clientUnlocked()) return;
      const timedOut = classifyFetchFailure(error, signal, ownTimed.timeout) === "timeout"
        || classifyFetchFailure(error, signal, listTimed.timeout) === "timeout";
      setLastProgress(timedOut ? "unavailable" : "unavailable");
      setVisibility(null);
      setCompleted(null);
      setThread({ kind: "unavailable", messages: [] });
      setProgressStale(false);
      setThreadStale(false);
    }
  }

  async function run(operation: "assign" | "open" | "send" | "list" | "complete" | "share" | "revoke" | "own" | "released"
    | "attach-media" | "view-media" | "withdraw-media") {
    const { seq, epoch, signal } = beginGeneration();
    const timed = timedFetchSignal(signal);
    setPending(true);
    setActiveOp(operation);
    setResult(null);
    setNotice(null);
    setProgressStale(false);
    setThreadStale(false);
    if (operation === "own" || operation === "released" || operation === "open") setProgressStale(true);
    if (operation === "list" || operation === "open" || operation === "send") setThreadStale(true);
    if (operation === "open") {
      stepRef.current = null;
      setStep(null);
      setThread({ kind: "idle", messages: [] });
      setVisibility(null);
      setCompleted(null);
      setLastProgress("unknown");
      setCoachProgress("idle");
      clearMedia();
      onOpenOutcomeRef.current?.("idle");
    }
    try {
      const messaging = operation === "send" || operation === "list";
      if (operation === "send" && retry.current?.body !== message) {
        retry.current = { body: message, key: crypto.randomUUID() };
      }
      const progress = ["complete", "share", "revoke", "own", "released"].includes(operation);
      const media = operation === "attach-media" || operation === "view-media" || operation === "withdraw-media";
      if (operation === "attach-media" && mediaRetry.current?.url !== mediaUrl) {
        mediaRetry.current = { url: mediaUrl, title: "Synthetic test media", key: crypto.randomUUID() };
      }
      if (operation === "withdraw-media") mediaWithdrawKey.current ??= crypto.randomUUID();
      const roleRoute = endpoint + (action === "assign" ? "/coach" : "/client");
      const route = media ? roleRoute + "/media" : progress ? roleRoute + "/progress" : messaging ? roleRoute : endpoint;
      let body: string = operation;
      if (operation === "send") body = JSON.stringify(retry.current);
      if (operation === "view-media") body = "list";
      if (operation === "attach-media") body = JSON.stringify(mediaRetry.current);
      if (operation === "withdraw-media") body = JSON.stringify({ operation: "withdraw", key: mediaWithdrawKey.current });
      if (operation === "complete" || operation === "share" || operation === "revoke") {
        const key = progressKeys.current[operation] ??= crypto.randomUUID();
        body = JSON.stringify({ operation, key });
      }
      const response = await fetch(route, { method: "POST", body, signal: timed.combined });
      if (seq !== generation.current) return;
      const payload = await response.json();
      if (seq !== generation.current) return;
      if (client && operation !== "open" && operation !== "assign" && isContextDenied(response.status)) {
        purgeCurrent("denied");
        setNotice("This step is not available.");
        setProgressStale(false);
        setThreadStale(false);
        setAssignmentNotice(current => ({ binding: "unknown", receiptId: current.receiptId }));
        onOpenOutcomeRef.current?.("denied");
        exposeDiagnostic(response.status, payload, false);
        return;
      }
      if (operation !== "open") exposeDiagnostic(response.status, payload, response.ok);
      if (operation === "assign") {
        if (response.ok && typeof payload.data?.assignment_id === "string") {
          setAssignmentNotice({ binding: "assigned", receiptId: payload.data.assignment_id });
        } else {
          setAssignmentNotice(current => ({ binding: "unknown", receiptId: current.receiptId }));
        }
      }
      if (progress && client && clientUnlocked()) {
        const staleRelease = epoch < progressEpoch.current && response.ok && isReleasedPayload(payload.data)
          && operation !== "revoke";
        if (staleRelease) exposeDiagnostic(response.status, payload, false);
        else applyClientProgress(payload.data, operation, response.ok, response.status, epoch);
      }
      if (operation === "released") {
        applyCoachProgress(response.ok, response.status, payload.data, epoch);
        if (response.ok && payload.data?.step_completed === true && epoch >= progressEpoch.current) {
          setAssignmentNotice(current => current.binding === "assigned" ? current : { ...current, binding: "bound" });
        }
      }
      if (messaging && clientUnlocked()) applyThread(payload.data, response.ok, response.status, operation);
      if (operation === "own" || operation === "released") setProgressStale(false);
      if (operation === "list" || operation === "send") setThreadStale(false);
      if (operation === "open" && !(client && response.ok)) {
        setProgressStale(false);
        setThreadStale(false);
      }
      if (response.ok && operation === "revoke") delete progressKeys.current.share;
      if (response.ok && operation === "share") delete progressKeys.current.revoke;
      if (operation === "open") {
        if (response.ok && payload.data?.title && payload.data.journey_version_id === fixture?.journey_version_id
          && payload.data.step_id === PA05_STEP_ID && payload.data.profile === LOOPBACK_PROFILE
          && sameSource(payload.data.source_ref)) {
          applyStep({
            journey_version_id: payload.data.journey_version_id,
            step_id: payload.data.step_id,
            title: payload.data.title,
            source_ref: payload.data.source_ref,
            profile: payload.data.profile,
          });
          setTitleHint(payload.data.title);
          setAssignmentNotice(current => current.binding === "assigned" ? current : { ...current, binding: "bound" });
          setVisibility(null);
          setCompleted(null);
          setLastProgress("unknown");
          setThread({ kind: "idle", messages: [] });
          setCoachProgress("idle");
          clearMedia();
          onOpenOutcomeRef.current?.("validated");
          exposeDiagnostic(response.status, payload, true);
          void silentClientResume(seq, epoch, signal);
        } else {
          const denied = isContextDenied(response.status);
          purgeCurrent(denied ? "denied" : "unavailable");
          setNotice("This step is not available.");
          setProgressStale(false);
          setThreadStale(false);
          setAssignmentNotice(current => ({ binding: "unknown", receiptId: current.receiptId }));
          onOpenOutcomeRef.current?.(denied ? "denied" : "unavailable");
          exposeDiagnostic(response.status, payload, false);
        }
      }
      if ((operation === "view-media" || operation === "withdraw-media") && clientUnlocked()) {
        if (client && operation === "view-media" && response.ok) {
          const href = clickableMediaHref(payload.data, fixture?.journey_version_id);
          if (href) {
            setMediaHref(href);
            setMediaTitle(typeof payload.data?.media_link?.title === "string"
              ? payload.data.media_link.title : "External test media");
          } else {
            clearMedia();
            setNotice("Step media is not available.");
          }
        } else {
          clearMedia();
          if (client && (operation === "withdraw-media" || !response.ok)) {
            setNotice("Step media is not available.");
          }
        }
      }
    } catch (error) {
      if (seq !== generation.current) return;
      const failure = classifyFetchFailure(error, signal, timed.timeout);
      if (failure === "abort") return;
      setResult({ status: 503, error: { code: failure === "timeout" ? "FIXTURE_TIMEOUT" : "FIXTURE_UNAVAILABLE" } });
      if (operation === "assign") {
        setAssignmentNotice(current => ({ binding: "unknown", receiptId: current.receiptId }));
      }
      if (operation === "open" || operation === "view-media") {
        if (operation === "open") {
          purgeCurrent("unavailable");
          setProgressStale(false);
          setThreadStale(false);
          setAssignmentNotice(current => ({ binding: "unknown", receiptId: current.receiptId }));
          onOpenOutcomeRef.current?.(failure === "timeout" ? "timeout" : "unavailable");
        } else if (clientUnlocked()) {
          clearMedia();
        }
        setNotice("This step is not available.");
      }
      if (["complete", "share", "revoke", "own"].includes(operation) && client && clientUnlocked()) {
        applyClientProgress(undefined, operation, false, 503, epoch);
        setProgressStale(false);
      }
      if (operation === "released") {
        applyCoachProgress(false, 503, undefined, epoch);
        setProgressStale(false);
      }
      if ((operation === "send" || operation === "list") && clientUnlocked()) {
        applyThread(undefined, false, 503, operation);
        setThreadStale(false);
      }
    } finally {
      if (seq === generation.current) {
        setPending(false);
        setActiveOp(null);
      }
    }
  }
  runRef.current = run;

  if (loadState !== "ready" || !fixture) {
    return (
      <section aria-label="Synthetic local journey fixture"
        data-assignment-status={assignmentNotice.binding}
        data-assignment-receipt={assignmentNotice.receiptId ?? ""}
        data-ui01-loading={loadState === "loading" ? "true" : undefined}
        data-ui01-error={loadState === "error" ? "true" : undefined}>
        <p data-step-notice={loadState === "error" ? "true" : undefined}>
          {loadState === "error" ? "This step is not available." : "The assigned step is still loading."}
        </p>
      </section>
    );
  }
  const locked = client && !step;
  const pendingOpen = activeOp === "open";
  const progressReadPending = activeOp === "own" || activeOp === "released";
  const blockProgressMutations = Boolean(pending && !progressReadPending);
  const canComplete = !!step && sharing !== "released";
  const canShare = !!step && sharing === "private";
  const canWithdrawProgress = !!step && sharing === "released";
  const progressPrimary = canWithdrawProgress ? "revoke" : canShare ? "share" : "complete";
  return (
    <section aria-label="Synthetic local journey fixture" data-assignment-status={assignmentNotice.binding}
      data-assignment-receipt={assignmentNotice.receiptId ?? ""} data-step-hint={titleHint ?? ""}
      data-open-eligible={client ? (step ? "true" : "false") : "n/a"}
      data-controls-locked={locked ? "true" : undefined}
      data-pending-open={pendingOpen ? "true" : undefined}
      data-current-open={step ? "validated" : "none"}>
      <p data-test-only="true">TEST_ONLY. Local fixture only.</p>
      <ActivityCard kind="context" data-client360-card="context">
        {client && step ? (
          <article data-assigned-step="active" aria-label="Assigned client step"
            data-step-id={step.step_id} data-step-version={step.journey_version_id}>
            <h3 data-step-title={step.title}>{step.title}</h3>
          </article>
        ) : client ? (
          <p data-assigned-step="empty">
            {titleHint
              ? "Local hint only. Open the assigned step to read the current activity."
              : "No assigned step is open. Open the step your coach assigned in this local fixture."}
          </p>
        ) : (
          <p data-client360-version={fixture.journey_version_id}>Published journey version is loaded.</p>
        )}
        {client && step && mediaHref ? (
          <p>
            <a
              data-external-media="true"
              href={mediaHref}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open coach media{mediaTitle ? `: ${mediaTitle}` : ""}
            </a>
          </p>
        ) : null}
        {notice ? <p data-step-notice="true">{notice}</p> : null}
        <button type="button"
          className={action === "assign"
            ? (assignmentNotice.binding === "assigned" ? undefined : "primary-action")
            : (step ? undefined : "primary-action")}
          onClick={() => run(action)} disabled={activeOp === action}>
          {action === "assign" ? "Assign published test Journey" : "Open assigned step"}
        </button>
      </ActivityCard>
      <ActivityCard kind="messages" title="Conversation" data-client360-card="messages" data-conversation="true">
        <section data-step-thread={thread.kind} data-thread-stale={threadStale ? "true" : undefined} aria-label="Assigned-step messages">
          {locked ? (
            <p data-thread-locked="true">Open the assigned step to read this conversation.</p>
          ) : thread.kind === "idle" ? (
            <p data-thread-empty="pending">Open the current thread to see messages for this assigned step.</p>
          ) : thread.kind === "empty" ? (
            <p data-thread-empty="true">No step messages yet.</p>
          ) : thread.kind === "denied" ? (
            <p data-thread-denied="true">Step messages are not available for this session.</p>
          ) : thread.kind === "unavailable" ? (
            <p data-thread-unavailable="true">Step messages could not be loaded.</p>
          ) : (
            <ol data-thread-count={String(thread.messages.length)}>
              {thread.messages.map(item => (
                <li key={item.message_id} data-sender-role={item.sender_role}>
                  <strong>{senderLabel(item.sender_role, client)}</strong>
                  <span>{item.body}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <p><label>Step message <input value={message} maxLength={500} disabled={pending || locked} onChange={event => {
          retry.current = null;
          setMessage(event.target.value);
        }} /></label></p>
        <button type="button" onClick={() => run("send")} disabled={pending || locked || !message.trim()}>
          Send step message
        </button>
        <button type="button" className="primary-action" onClick={() => run("list")} disabled={pending || locked}>View step messages</button>
      </ActivityCard>
      <ActivityCard kind="material" data-client360-card="material">
        {action === "assign" ? (
          <p><label>Step media URL <input data-media-url value={mediaUrl} maxLength={2048} onChange={event => {
            mediaRetry.current = null;
            setMediaUrl(event.target.value);
          }} /></label></p>
        ) : null}
        {action === "assign" ? (
          <button type="button" onClick={() => run("attach-media")} disabled={pending || !mediaUrl.trim()}>
            Attach step media link
          </button>
        ) : null}
        <button type="button" onClick={() => run("view-media")} disabled={pending || locked}>View step media link</button>
        {action === "assign" ? (
          <button type="button" onClick={() => run("withdraw-media")} disabled={pending}>Withdraw step media link</button>
        ) : null}
      </ActivityCard>
      {action === "open" ? (
        <ActivityCard as="fieldset" kind="progress" title="Step completion and sharing"
          data-client360-card="progress" data-progress-visibility={visibility ?? "UNSET"}
          data-progress-kind={sharing} data-progress-stale={progressStale ? "true" : undefined}>
          <p data-member-progress={sharing}>{locked ? "Open the assigned step to update progress." : progressCopy(sharing)}</p>
          {canComplete ? (
            <button type="button" className={progressPrimary === "complete" ? "primary-action" : undefined}
              onClick={() => run("complete")} disabled={locked || blockProgressMutations}>Complete step</button>
          ) : null}
          <button type="button" onClick={() => run("own")} disabled={locked || activeOp === "own"}>View my step progress</button>
          {canShare ? (
            <button type="button" className={progressPrimary === "share" ? "primary-action" : undefined}
              onClick={() => run("share")} disabled={locked || blockProgressMutations}>Share completed status with assigned coach</button>
          ) : null}
          {canWithdrawProgress ? (
            <button type="button" className={progressPrimary === "revoke" ? "primary-action" : undefined}
              onClick={() => run("revoke")} disabled={locked || blockProgressMutations}>Withdraw progress sharing</button>
          ) : null}
        </ActivityCard>
      ) : (
        <ActivityCard kind="progress" data-client360-card="progress"
          data-coach-progress={coachProgress} data-progress-stale={progressStale ? "true" : undefined}>
          <p>{coachProgressCopy(coachProgress)}</p>
          <button type="button" onClick={() => run("released")}>View released step progress</button>
        </ActivityCard>
      )}
      <details className="fixture-diagnostics">
        <summary>Test diagnostics</summary>
        <p>TEST_ONLY. NO_LIVE_KDB. TrustedKdbVerifier=NONE. {LOOPBACK_PROFILE}.</p>
        <p><a href={action === "assign" ? "/client/member-home" : "/coach/journeys"}>
          {action === "assign" ? "Go to test client" : "Test coach workspace"}
        </a></p>
        <p data-source-pin="PA-05">Source PA-05</p>
        <p data-step-id={step?.step_id ?? ""}>Step {step?.step_id ?? "none"}</p>
        <p data-step-version={fixture.journey_version_id}>Journey version {fixture.journey_version_id}</p>
        <p data-source-protocol={step?.source_ref.protocol_version_id ?? ""}>
          Protocol {step?.source_ref.protocol_version_id ?? "none"}
        </p>
        <p>Test client: {fixture.client_id}</p>
        <p data-assignment-id={assignmentNotice.binding === "assigned" ? (assignmentNotice.receiptId ?? "") : ""}>
          Current binding {assignmentNotice.binding}
        </p>
        <p data-assignment-receipt={assignmentNotice.receiptId ?? ""}>
          Historical receipt {assignmentNotice.receiptId ?? "none"}
        </p>
        <div aria-live="polite">
          {result && <p role="status">HTTP {result.status}{result.error && " " + result.error.code}</p>}
          {result?.data ? <pre data-debug-json="true">{JSON.stringify(result.data, null, 2)}</pre> : null}
        </div>
      </details>
    </section>
  );
}
