"use client";

import { useEffect, useRef, useState } from "react";

const endpoint = "/api/arcava-c19";

type Source = {
  candidate_id: string;
  version: string;
  content_hash: string;
  purpose?: string;
  rights_state?: string;
  lifecycle?: string;
};
type Provenance = "FIXTURE_ESTIMATE" | "COACH_ESTIMATE" | "UNKNOWN";
type Step = {
  step_id: string;
  title: string;
  ordinal?: number;
  source: Source;
  minutes?: number;
  provenance?: Provenance;
  material_title?: string;
  material_url?: string;
  material_host?: string;
  material_label?: string;
};
type TimeSummary = {
  known_minutes?: number;
  unknown_count?: number;
  complete?: boolean;
  exceeds?: boolean;
  status?: string;
  budget_minutes?: number;
  remaining_minutes?: number;
  overrun_minutes?: number;
};
type Draft = {
  draft_id?: string;
  title?: string;
  revision?: number;
  status?: string;
  publication_state?: string;
  origin?: string;
  digest?: string;
  review_state?: string;
  review_label?: string;
  review_receipt?: { reviewer_id?: string; digest?: string; revision?: number; test_only?: boolean };
  steps?: Step[];
  learning_goal?: string;
  time_plan?: { budget_minutes?: number; summary?: TimeSummary };
  material_refs?: { steps?: Array<{ step_id?: string; title?: string; url?: string }> };
  goal_context?: {
    learning_goal?: string;
    selected_candidate_ids?: string[];
    fixture_template?: string;
    classification?: string;
    coverage_label?: string;
  };
  coverage_label?: string;
  coverage_state?: string;
};
export type DraftRow = {
  draft_id: string;
  title: string;
  revision: number;
  step_count: number;
  review_state: string;
};

const KNOWN_REVIEW = new Set(["NONE", "ACCEPTED", "INEFFECTIVE"]);

export type DraftListKind = "loading" | "empty" | "review" | "accepted" | "error" | "denied" | "unknown";
export type DraftListState = {
  kind: DraftListKind;
  rows: DraftRow[];
  status: string | null;
};

function kindFromRows(rows: DraftRow[]): DraftListKind {
  if (rows.length === 0) return "empty";
  if (rows.some(row => !row.review_state || !KNOWN_REVIEW.has(row.review_state))) return "unknown";
  if (rows.some(row => row.review_state !== "ACCEPTED")) return "review";
  return "accepted";
}

function listDenied(status: number, code?: string) {
  return status === 401 || status === 403 || code === "ORIGIN_DENIED";
}
type SourceCard = {
  title: string;
  candidate_id: string;
  version: string;
  content_hash: string;
  purpose?: string;
  rights_state?: string;
  lifecycle?: string;
  test_only?: boolean;
};
type PreviewStep = {
  step_id: string;
  title: string;
  ordinal: number;
  minutes?: number;
  provenance?: Provenance;
  material_title?: string;
  material_host?: string;
  material_label?: string;
  material_rights?: string;
  material_kdb?: string;
};
type Preview = {
  draft_id: string;
  title: string;
  revision: number;
  steps: PreviewStep[];
  time_plan?: { summary?: TimeSummary; budget_minutes?: number };
  material_refs?: unknown;
  learning_goal?: string;
  coverage_label?: string;
  coverage_state?: string;
  test_only: boolean;
  preview_only: boolean;
  assignable: boolean;
  published: boolean;
};

const CALM_ID = "c19.synthetic.course.calm-foundation";
const FOCUS_ID = "c19.synthetic.course.focus-reset";
const GOAL_GAP = "COACH INTENT / UNASSESSED SEMANTIC COVERAGE / SYNTHETIC FIXTURE ONLY / GOAL COVERAGE NOT ESTABLISHED";

function fixtureMinutes(candidateId: string) {
  return candidateId === FOCUS_ID ? 10 : 5;
}

function selectedIds(calm: boolean, focus: boolean) {
  const ids: string[] = [];
  if (calm) ids.push(CALM_ID);
  if (focus) ids.push(FOCUS_ID);
  return ids;
}

function goalContextPayload(goal: string, calm: boolean, focus: boolean) {
  const text = goal.trim();
  const ids = selectedIds(calm, focus);
  if (!text || ids.length === 0) return null;
  return {
    schema: "c19-goal-context-v1",
    learning_goal: text,
    selected_candidate_ids: ids,
  };
}

function snapshot(title: string, steps: Step[], budget: string, goal = "", selected: string[] = []) {
  return JSON.stringify({
    title,
    budget,
    goal,
    selected,
    steps: steps.map(step => ({
      id: step.step_id,
      title: step.title,
      candidate: step.source.candidate_id,
      version: step.source.version,
      hash: step.source.content_hash,
      minutes: step.minutes ?? null,
      provenance: step.provenance ?? "UNKNOWN",
      material_title: step.material_title === undefined ? null : step.material_title,
      material_url: step.material_url === undefined ? null : step.material_url,
    })),
  });
}

function materialEditorOpen(step: Step) {
  return step.material_title !== undefined || step.material_url !== undefined;
}

function materialComplete(step: Step) {
  return Boolean((step.material_title ?? "").trim() && (step.material_url ?? "").trim());
}

function materialIncomplete(steps: Step[]) {
  return steps.filter(step => materialEditorOpen(step) && !materialComplete(step));
}

function materialRefsPayload(steps: Step[]) {
  return {
    schema: "c19-material-refs-v1",
    steps: steps.filter(materialComplete).map(step => ({
      step_id: step.step_id,
      title: (step.material_title ?? "").trim(),
      url: (step.material_url ?? "").trim(),
    })),
  };
}

function hasMaterial(steps: Step[]) {
  return steps.some(materialComplete);
}

function timePlanPayload(steps: Step[], budget: string) {
  const payload: {
    schema: string;
    budget_minutes?: number | string;
    steps: Array<{ step_id: string; provenance: string; minutes?: number }>;
  } = {
    schema: "c19-time-plan-v1",
    steps: steps.map(step => {
      const provenance = step.provenance ?? "UNKNOWN";
      return provenance === "UNKNOWN"
        ? { step_id: step.step_id, provenance }
        : { step_id: step.step_id, provenance, minutes: step.minutes };
    }),
  };
  if (budget !== "") {
    const n = Number(budget);
    payload.budget_minutes = Number.isInteger(n) ? n : budget;
  }
  return payload;
}

function liveSummary(steps: Step[], budget: string) {
  let known = 0;
  let unknown = 0;
  for (const step of steps) {
    if (!step.provenance || step.provenance === "UNKNOWN" || step.minutes == null) unknown += 1;
    else known += step.minutes;
  }
  const complete = unknown === 0;
  const budgetMinutes = budget === "" ? null : Number(budget);
  const exceeds = budgetMinutes != null && Number.isInteger(budgetMinutes) && known > budgetMinutes;
  let status = "UNSET";
  if (budgetMinutes != null && Number.isInteger(budgetMinutes)) {
    if (exceeds) status = "EXCEEDS";
    else if (!complete) status = "INCOMPLETE";
    else if (known === budgetMinutes) status = "EXACT";
    else status = "REMAINING";
  }
  const remaining = complete && status === "REMAINING" && budgetMinutes != null
    ? budgetMinutes - known : null;
  const overrun = complete && status === "EXCEEDS" && budgetMinutes != null
    ? known - budgetMinutes : null;
  const atLeastOverrun = !complete && status === "EXCEEDS" && budgetMinutes != null
    ? known - budgetMinutes : null;
  return { known, unknown, complete, exceeds, status, budgetMinutes, remaining, overrun, atLeastOverrun };
}

function previewTiming(preview: Preview) {
  const summary = preview.time_plan?.summary;
  if (!preview.time_plan) {
    return {
      known: 0,
      unknown: preview.steps.length,
      status: "UNSET",
      remaining: null as number | null,
      overrun: null as number | null,
      atLeastOverrun: null as number | null,
    };
  }
  const known = summary?.known_minutes ?? 0;
  const unknown = summary?.unknown_count ?? 0;
  const status = summary?.status ?? "UNSET";
  const complete = summary?.complete === true;
  return {
    known,
    unknown,
    status,
    remaining: complete && status === "REMAINING" ? (summary?.remaining_minutes ?? null) : null,
    overrun: complete && status === "EXCEEDS" ? (summary?.overrun_minutes ?? null) : null,
    atLeastOverrun: !complete && status === "EXCEEDS" ? (summary?.overrun_minutes ?? null) : null,
  };
}

function timeOutcomeText(timing: {
  remaining: number | null;
  overrun: number | null;
  atLeastOverrun: number | null;
}) {
  const parts: string[] = [];
  if (timing.remaining != null) parts.push("remaining " + timing.remaining + " min");
  if (timing.overrun != null) parts.push("overrun " + timing.overrun + " min");
  if (timing.atLeastOverrun != null) parts.push("at least overrun " + timing.atLeastOverrun + " min");
  return parts.length ? " · " + parts.join(" · ") : "";
}

export type StudioHandle = {
  openFirstReview: () => void;
};

export function C19GoalDraftFixture({
  onListedDrafts,
  onListState,
  onDirtyChange,
  onStudioHandle,
}: {
  onListedDrafts?: (rows: DraftRow[]) => void;
  onListState?: (state: DraftListState) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onStudioHandle?: (handle: StudioHandle) => void;
} = {}) {
  const [goal, setGoal] = useState("Build a calm two-source practice");
  const [title, setTitle] = useState("Calm practice draft");
  const [steps, setSteps] = useState<Step[]>([]);
  const [budget, setBudget] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);
  const [listing, setListing] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saveKey, setSaveKey] = useState<string | null>(null);
  const [reviewKey, setReviewKey] = useState<string | null>(null);
  const [selectedCalm, setSelectedCalm] = useState(true);
  const [selectedFocus, setSelectedFocus] = useState(true);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [pendingAddSource, setPendingAddSource] = useState<string | null>(null);
  const [persisted, setPersisted] = useState<string>(
    snapshot("Calm practice draft", [], "", "Build a calm two-source practice", [CALM_ID, FOCUS_ID]));
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [pendingSwitch, setPendingSwitch] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [reuseTarget, setReuseTarget] = useState<DraftRow | null>(null);
  const [reuseTitle, setReuseTitle] = useState("");
  const [reuseKey, setReuseKey] = useState<string | null>(null);
  const [reuseSubmitted, setReuseSubmitted] = useState(false);
  const [reuseUncertain, setReuseUncertain] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addSources, setAddSources] = useState<SourceCard[]>([]);
  const [addCandidate, setAddCandidate] = useState<string | null>(null);
  const [addTitle, setAddTitle] = useState("");
  const [addLoading, setAddLoading] = useState(false);
  const addGeneration = useRef(0);
  const addAbort = useRef<AbortController | null>(null);
  const addContext = useRef<{ draftId?: string; revision?: number } | null>(null);
  const listSeq = useRef(0);
  const switchRef = useRef<HTMLDivElement>(null);
  const [listState, setListState] = useState<DraftListState>({ kind: "loading", rows: [], status: null });
  const availableIds = selectedIds(selectedCalm, selectedFocus);
  const dirty = snapshot(title, steps, budget, goal, availableIds) !== persisted;
  const coverageState = draft?.goal_context
    ? (draft.coverage_state ?? "UNASSESSED_SYNTHETIC_FIXTURE")
    : (goal.trim() && availableIds.length ? "UNASSESSED_SYNTHETIC_FIXTURE" : "UNSET");
  const incompleteMaterial = materialIncomplete(steps);
  const summary = liveSummary(steps, budget);
  const previewSummary = preview ? previewTiming(preview) : null;
  const reuseInFlight = reuseSubmitted;
  const editorLocked = pending || reuseSubmitted;

  function clearPreview() {
    setPreview(null);
    setPreviewIndex(0);
  }

  async function listDrafts(cursor?: string | null, silent = false) {
    const seq = ++listSeq.current;
    setListing(true);
    if (!silent) {
      setStatus(null);
      setNotice(null);
      if (!cursor) {
        setListState(current => current.rows.length === 0
          ? { kind: "loading", rows: [], status: null }
          : current);
      }
    }
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(4000),
        body: JSON.stringify({
          action: "list",
          q: search || undefined,
          review_state: filter || undefined,
          cursor: cursor || undefined,
          limit: 25,
        }),
      });
      const payload = await response.json();
      if (seq !== listSeq.current) return;
      const code = typeof payload.error?.code === "string" ? payload.error.code : undefined;
      const statusText = `HTTP ${response.status}${code ? " " + code : ""}`;
      if (listDenied(response.status, code)) {
        setRows([]);
        setNextCursor(null);
        setListState({ kind: "denied", rows: [], status: statusText });
        setStatus(statusText);
        setNotice("Draft list is not authorized for this session.");
        return;
      }
      if (response.ok && Array.isArray(payload.data?.items)) {
        const incoming = payload.data.items as DraftRow[];
        const nextRows = cursor ? rows.concat(incoming) : incoming;
        setRows(nextRows);
        setNextCursor(payload.data.next_cursor ?? null);
        setListState({ kind: kindFromRows(nextRows), rows: nextRows, status: statusText });
        if (!silent) {
          setStatus(statusText);
          setNotice(null);
        }
      } else {
        if (!cursor) {
          setRows([]);
          setNextCursor(null);
        }
        setStatus(statusText);
        setListState(current => ({
          kind: "error",
          rows: cursor ? current.rows : [],
          status: statusText,
        }));
        setNotice(payload.error?.retryable
          ? "Proposal adapter is temporarily unavailable. The saved draft was not changed."
          : "Draft list is not available.");
      }
    } catch {
      if (seq !== listSeq.current) return;
      setStatus("HTTP 0 FETCH_REJECTED");
      if (!cursor) {
        setRows([]);
        setNextCursor(null);
        setListState({ kind: "error", rows: [], status: "HTTP 0 FETCH_REJECTED" });
      } else {
        setListState(current => ({ ...current, kind: "error", status: "HTTP 0 FETCH_REJECTED" }));
      }
      setNotice("Proposal adapter is temporarily unavailable. The saved draft was not changed.");
    } finally {
      if (seq === listSeq.current) setListing(false);
    }
  }

  useEffect(() => { void listDrafts(); }, []);
  useEffect(() => { onListedDrafts?.(listState.rows); }, [listState, onListedDrafts]);
  useEffect(() => { onListState?.(listState); }, [listState, onListState]);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => {
    onStudioHandle?.({
      openFirstReview() {
        const row = rows.find(item => item.review_state && item.review_state !== "ACCEPTED");
        if (row) void openDraft(row.draft_id);
      },
    });
  }, [onStudioHandle, rows, dirty, editorLocked]);
  useEffect(() => {
    if (dirty) {
      setPreview(null);
      setPreviewIndex(0);
    }
  }, [dirty]);
  useEffect(() => {
    if (pendingSwitch) switchRef.current?.focus();
  }, [pendingSwitch]);

  async function run(action: "propose" | "save" | "load" | "review", extra: Record<string, unknown> = {}) {
    if (editorLocked && !pending) return;
    if (pending) return;
    if (reuseSubmitted) return;
    abortAddStep();
    if (action === "review" && dirty) {
      setStatus("HTTP 422 UNSAVED_CHANGES");
      setNotice("Save or reload the persisted draft before review.");
      return;
    }
    if (action === "review" && addOpen) return;
    if (action === "propose") {
      if (!goal.trim()) {
        setReplaceOpen(false);
        setStatus("HTTP 422 INVALID_GOAL");
        setNotice("Enter a learning goal. The persisted draft was not changed.");
        return;
      }
      if (availableIds.length === 0) {
        setReplaceOpen(false);
        setStatus("HTTP 422 NO_SELECTED_SOURCE");
        setNotice("Choose at least one admitted synthetic source. The persisted draft was not changed.");
        return;
      }
    }
    if (action === "save") {
      const incomplete = materialIncomplete(steps);
      if (incomplete.length > 0) {
        setStatus("HTTP 422 INCOMPLETE_MATERIAL");
        setNotice("Enter a title and HTTPS URL for each opened private material reference, or cancel or remove it. The persisted draft was not changed.");
        return;
      }
      if (draft?.goal_context && !goalContextPayload(goal, selectedCalm, selectedFocus)) {
        setStatus("HTTP 422 INVALID_GOAL");
        setNotice("Keep the stored learning goal and available sources, or cancel. The persisted draft was not changed.");
        return;
      }
    }
    setPending(true);
    setStatus(null);
    setNotice(null);
    try {
      const key = action === "save" ? (saveKey ?? crypto.randomUUID())
        : action === "review" ? (reviewKey ?? crypto.randomUUID())
        : undefined;
      if (action === "save" && !saveKey) setSaveKey(key ?? null);
      if (action === "review" && !reviewKey) setReviewKey(key ?? null);
      const context = goalContextPayload(goal, selectedCalm, selectedFocus);
      const body = action === "review"
        ? { action, draft_id: draft?.draft_id, expected_revision: draft?.revision, key, ...extra }
        : {
          action,
          learning_goal: goal,
          title,
          steps,
          ...(action === "propose" ? { candidate_ids: availableIds } : {}),
          ...(action === "save" && steps.length > 0 ? { time_plan: timePlanPayload(steps, budget) } : {}),
          ...(action === "save" && steps.length > 0 && (hasMaterial(steps) || draft?.material_refs)
            ? { material_refs: materialRefsPayload(steps) } : {}),
          ...(action === "save" && steps.length > 0 && (context || draft?.goal_context) && context
            ? { goal_context: context } : {}),
          draft_id: draft?.draft_id,
          expected_revision: draft?.revision,
          key,
          ...extra,
        };
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(4000),
        body: JSON.stringify(body),
      });
      const payload = await response.json();
      setStatus(`HTTP ${response.status}${payload.error?.code ? " " + payload.error.code : ""}`);
      if (response.ok && payload.data) {
        const incoming = Array.isArray(payload.data.steps) ? payload.data.steps as Step[] : null;
        if (incoming) {
          if (action === "propose") {
            const prior = new Map(steps.map(step => [step.step_id, step]));
            setSteps(incoming.map(step => {
              const old = prior.get(step.step_id);
              if (!old) return step;
              return {
                ...step,
                minutes: old.minutes,
                provenance: old.provenance,
                material_title: old.material_title,
                material_url: old.material_url,
                material_host: old.material_host,
                material_label: old.material_label,
              };
            }));
          } else setSteps(incoming);
        }
        if (payload.data.draft_id) setDraft(payload.data);
        if (typeof payload.data.title === "string") setTitle(payload.data.title);
        const ids = payload.data.goal_context?.selected_candidate_ids;
        if (Array.isArray(ids)) {
          setSelectedCalm(ids.includes(CALM_ID));
          setSelectedFocus(ids.includes(FOCUS_ID));
        } else if (action === "load" && !payload.data.goal_context) {
          setSelectedCalm(false);
          setSelectedFocus(false);
        }
        if (typeof payload.data.learning_goal === "string") setGoal(payload.data.learning_goal);
        else if (action === "load" && !payload.data.goal_context) setGoal("");
        const hasPlan = payload.data.time_plan !== undefined;
        const nextBudget = action === "propose" ? budget : hasPlan
          ? (typeof payload.data.time_plan?.budget_minutes === "number"
            ? String(payload.data.time_plan.budget_minutes) : "")
          : (action === "load" ? "" : budget);
        if (action !== "propose" && (hasPlan || action === "load")) setBudget(nextBudget);
        if (payload.data.draft_id) {
          const nextTitle = typeof payload.data.title === "string" ? payload.data.title : title;
          const nextSteps = incoming ?? steps;
          const nextGoal = typeof payload.data.learning_goal === "string" ? payload.data.learning_goal
            : (action === "load" && !payload.data.goal_context ? "" : goal);
          const nextSelected = Array.isArray(ids) ? ids.filter(id => id === CALM_ID || id === FOCUS_ID)
            : (action === "load" && !payload.data.goal_context ? [] : availableIds);
          setPersisted(snapshot(nextTitle, nextSteps, nextBudget, nextGoal, nextSelected));
        }
        if (action === "load") {
          setPreview(null);
          setPreviewIndex(0);
        }
        if (action === "save") {
          setReviewKey(null);
          clearPreview();
          void listDrafts(undefined, true);
        }
        if (action === "review") {
          const reviewedId = typeof payload.data.draft_id === "string" ? payload.data.draft_id : draft?.draft_id;
          const reviewedState = typeof payload.data.review_state === "string" ? payload.data.review_state : null;
          if (reviewedId && reviewedState) {
            const nextRows = rows.map(row => row.draft_id === reviewedId
              ? { ...row, review_state: reviewedState } : row);
            setRows(nextRows);
            setListState({
              kind: kindFromRows(nextRows),
              rows: nextRows,
              status: `HTTP ${response.status}`,
            });
          }
          void listDrafts(undefined, true);
        }
        setNotice(null);
      } else {
        setNotice(payload.error?.retryable
          ? "Proposal adapter is temporarily unavailable. The saved draft was not changed."
          : action === "save"
            ? "Private material was not saved. The persisted draft was not changed."
            : "This outline is not available.");
      }
    } catch {
      setStatus("HTTP 0 FETCH_REJECTED");
      setNotice(action === "save"
        ? "Private material was not saved. The persisted draft was not changed."
        : "Proposal adapter is temporarily unavailable. The saved draft was not changed.");
    } finally {
      setPending(false);
    }
  }

  function clearReuseIntent() {
    setReuseTarget(null);
    setReuseTitle("");
    setReuseKey(null);
    setReuseSubmitted(false);
    setReuseUncertain(false);
  }

  function resetEditor() {
    abortAddStep();
    setGoal("Build a calm two-source practice");
    setTitle("Calm practice draft");
    setSteps([]);
    setBudget("");
    setDraft(null);
    setSelectedCalm(true);
    setSelectedFocus(true);
    setReplaceOpen(false);
    setPendingAddSource(null);
    setSaveKey(null);
    setReviewKey(null);
    setPersisted(snapshot("Calm practice draft", [], "", "Build a calm two-source practice", [CALM_ID, FOCUS_ID]));
    setPendingSwitch(null);
    clearReuseIntent();
    clearPreview();
  }

  async function openPreview(draftId: string, revision: number) {
    if (editorLocked) return;
    abortAddStep();
    if (dirty) {
      setStatus("HTTP 422 UNSAVED_CHANGES");
      setNotice("Save or discard edits before opening the client view.");
      return;
    }
    setPending(true);
    setStatus(null);
    setNotice(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(4000),
        body: JSON.stringify({ action: "preview", draft_id: draftId, expected_revision: revision }),
      });
      const payload = await response.json();
      setStatus(`HTTP ${response.status}${payload.error?.code ? " " + payload.error.code : ""}`);
      if (response.ok && payload.data?.preview_only === true) {
        setPreview({
          draft_id: payload.data.draft_id,
          title: payload.data.title,
          revision: payload.data.revision,
          steps: payload.data.steps ?? [],
          time_plan: payload.data.time_plan,
          material_refs: payload.data.material_refs,
          learning_goal: payload.data.learning_goal,
          coverage_label: payload.data.coverage_label,
          coverage_state: payload.data.coverage_state,
          test_only: true,
          preview_only: true,
          assignable: false,
          published: false,
        });
        setPreviewIndex(0);
        setNotice(null);
      } else {
        clearPreview();
        setNotice(payload.error?.retryable
          ? "Client view is temporarily unavailable."
          : "This client view is not available.");
      }
    } catch {
      clearPreview();
      setStatus("HTTP 0 FETCH_REJECTED");
      setNotice("Client view is temporarily unavailable.");
    } finally {
      setPending(false);
    }
  }

  function backToEditor() {
    if (editorLocked) {
      clearPreview();
      return;
    }
    abortAddStep();
    const previewId = preview?.draft_id;
    clearPreview();
    if (previewId && previewId !== draft?.draft_id) void load(previewId);
  }

  async function load(draftId?: string) {
    abortAddStep();
    await run("load", draftId ? { draft_id: draftId } : {});
  }

  async function openDraft(draftId: string) {
    if (editorLocked) {
      setStatus("HTTP 409 REUSE_IN_FLIGHT");
      setNotice("Finish or abandon the pending reuse before starting another.");
      return;
    }
    abortAddStep();
    if (dirty) {
      setPendingSwitch(draftId);
      return;
    }
    await load(draftId);
  }

  function startNewDraft() {
    if (editorLocked) {
      setStatus("HTTP 409 REUSE_IN_FLIGHT");
      setNotice("Finish or abandon the pending reuse before starting another.");
      return;
    }
    abortAddStep();
    if (dirty) {
      setPendingSwitch("new");
      return;
    }
    resetEditor();
  }

  function requestReuse(row: DraftRow) {
    if (editorLocked) {
      setStatus("HTTP 409 REUSE_IN_FLIGHT");
      setNotice("Finish or abandon the pending reuse before starting another.");
      return;
    }
    abortAddStep();
    if (dirty) {
      setStatus("HTTP 422 UNSAVED_CHANGES");
      setNotice("Save or discard edits before reusing a saved draft.");
      return;
    }
    setReuseTarget(row);
    setReuseTitle(row.title + " Kopie");
    setReuseKey(null);
    setReuseSubmitted(false);
    setReuseUncertain(false);
    setNotice(null);
    setStatus(null);
  }

  function cancelReuse() {
    if (pending) return;
    const abandonedUncertain = reuseUncertain;
    clearReuseIntent();
    if (abandonedUncertain) {
      setNotice("Reuse request abandoned. If a copy was already created, it remains in the list.");
      void listDrafts(undefined, true);
    }
  }

  async function confirmReuse() {
    if (addOpen) abortAddStep();
    if (!reuseTarget) return;
    if (!reuseSubmitted && dirty) {
      setStatus("HTTP 422 UNSAVED_CHANGES");
      setNotice("Save or discard edits before reusing a saved draft.");
      return;
    }
    let nextTitle = reuseTitle.trim();
    let key = reuseKey;
    if (!reuseSubmitted) {
      if (!nextTitle || nextTitle.length > 200) {
        setStatus("HTTP 422 INVALID");
        setNotice("Enter a valid title for the new draft.");
        return;
      }
      key = crypto.randomUUID();
      setReuseKey(key);
      setReuseTitle(nextTitle);
      setReuseSubmitted(true);
    } else if (!key) {
      return;
    } else {
      nextTitle = reuseTitle;
    }
    const sourceId = reuseTarget.draft_id;
    const expectedRevision = reuseTarget.revision;
    setPending(true);
    setStatus(null);
    setNotice(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(4000),
        body: JSON.stringify({
          action: "reuse",
          draft_id: sourceId,
          expected_revision: expectedRevision,
          title: nextTitle,
          key,
        }),
      });
      const payload = await response.json();
      setStatus(`HTTP ${response.status}${payload.error?.code ? " " + payload.error.code : ""}`);
      if (response.ok && payload.data?.draft_id) {
        if (dirty) {
          clearReuseIntent();
          setNotice("Reuse completed. Unsaved editor changes were kept.");
          void listDrafts(undefined, true);
        } else {
          const nextSteps = payload.data.steps ?? [];
          const nextSavedTitle = typeof payload.data.title === "string" ? payload.data.title : nextTitle;
          const nextBudget = typeof payload.data.time_plan?.budget_minutes === "number"
            ? String(payload.data.time_plan.budget_minutes) : "";
          setDraft(payload.data);
          setTitle(nextSavedTitle);
          setSteps(nextSteps);
          setBudget(nextBudget);
          const reuseIds = payload.data.goal_context?.selected_candidate_ids;
          const nextGoal = typeof payload.data.learning_goal === "string" ? payload.data.learning_goal : "";
          if (Array.isArray(reuseIds)) {
            setSelectedCalm(reuseIds.includes(CALM_ID));
            setSelectedFocus(reuseIds.includes(FOCUS_ID));
          } else {
            setSelectedCalm(false);
            setSelectedFocus(false);
          }
          setGoal(nextGoal);
          setPersisted(snapshot(nextSavedTitle, nextSteps, nextBudget, nextGoal,
            Array.isArray(reuseIds) ? reuseIds.filter((id: string) => id === CALM_ID || id === FOCUS_ID) : []));
          setSaveKey(null);
          setReviewKey(null);
          clearPreview();
          clearReuseIntent();
          setNotice(null);
          void listDrafts(undefined, true);
        }
      } else if (payload.error?.retryable || response.status === 503) {
        setReuseUncertain(true);
        setNotice("Reuse may already have created a copy. Confirm retries the same request. Cancel abandons it; check the list if a copy already exists.");
        void listDrafts(undefined, true);
      } else {
        setReuseKey(null);
        setReuseSubmitted(false);
        setReuseUncertain(false);
        setNotice("This draft cannot be reused.");
      }
    } catch {
      setStatus("HTTP 0 FETCH_REJECTED");
      setReuseUncertain(true);
      setNotice("Reuse may already have created a copy. Confirm retries the same request. Cancel abandons it; check the list if a copy already exists.");
      void listDrafts(undefined, true);
    } finally {
      setPending(false);
    }
  }

  function abortAddStep() {
    addGeneration.current += 1;
    addAbort.current?.abort();
    addAbort.current = null;
    addContext.current = null;
    setAddOpen(false);
    setAddSources([]);
    setAddCandidate(null);
    setAddTitle("");
    setAddLoading(false);
    setPendingAddSource(null);
  }

  function closeAddStep() {
    abortAddStep();
  }

  async function openAddStep() {
    if (editorLocked) return;
    addGeneration.current += 1;
    const generation = addGeneration.current;
    addAbort.current?.abort();
    const controller = new AbortController();
    addAbort.current = controller;
    addContext.current = { draftId: draft?.draft_id, revision: draft?.revision };
    setAddOpen(true);
    setAddCandidate(null);
    setAddTitle("");
    setAddSources([]);
    setAddLoading(true);
    setNotice(null);
    setStatus(null);
    const timeout = window.setTimeout(() => {
      if (addAbort.current === controller) controller.abort();
    }, 4000);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ action: "sources" }),
      });
      if (generation !== addGeneration.current) return;
      const payload = await response.json();
      if (generation !== addGeneration.current) return;
      setStatus(`HTTP ${response.status}${payload.error?.code ? " " + payload.error.code : ""}`);
      if (response.ok && Array.isArray(payload.data?.items) && payload.data.items.length === 2) {
        setAddSources(payload.data.items);
        setNotice(null);
      } else {
        setAddSources([]);
        setAddCandidate(null);
        setNotice("Admitted sources are not available. Existing steps were not changed.");
      }
    } catch (error) {
      if (generation !== addGeneration.current) return;
      setAddSources([]);
      setAddCandidate(null);
      setStatus("HTTP 0 FETCH_REJECTED");
      setNotice("Admitted sources are not available. Existing steps were not changed.");
      if (error instanceof DOMException && error.name === "AbortError") return;
    } finally {
      window.clearTimeout(timeout);
      if (generation === addGeneration.current) setAddLoading(false);
    }
  }

  function confirmAddStep() {
    if (editorLocked || addLoading) return;
    const context = addContext.current;
    if ((context?.draftId ?? undefined) !== draft?.draft_id
      || (context?.revision ?? undefined) !== draft?.revision) {
      abortAddStep();
      setStatus("HTTP 409 STALE_CONTEXT");
      setNotice("The source chooser no longer matches this draft.");
      return;
    }
    if (!addCandidate) return;
    const card = addSources.find(item => item.candidate_id === addCandidate);
    const nextTitle = addTitle.trim();
    if (!card || addSources.length !== 2 || !nextTitle || nextTitle.length > 200) {
      setStatus("HTTP 422 INVALID");
      setNotice("Enter a valid title and choose an admitted source.");
      return;
    }
    if (!availableIds.includes(card.candidate_id)) {
      setPendingAddSource(card.candidate_id);
      return;
    }
    commitAddedStep(card, nextTitle);
  }

  function commitAddedStep(card: SourceCard, nextTitle: string) {
    setSaveKey(null);
    setSteps(current => current.concat([{
      step_id: crypto.randomUUID(),
      title: nextTitle,
      source: {
        candidate_id: card.candidate_id,
        version: card.version,
        content_hash: card.content_hash,
        purpose: card.purpose,
        rights_state: card.rights_state,
        lifecycle: card.lifecycle,
      },
      minutes: fixtureMinutes(card.candidate_id),
      provenance: "FIXTURE_ESTIMATE",
    }]));
    closeAddStep();
    setPendingAddSource(null);
  }

  return (
    <section aria-label="C19 local goal draft fixture" data-journey-studio="true">
      <h2>Journey Studio</h2>
      <p className="lede">Open a review draft, set the goal and time, edit steps, then preview and confirm local review. A reviewed draft is not a published assignment.</p>
      <details className="fixture-diagnostics">
        <summary>Test diagnostics</summary>
        <p>NO_LIVE_KDB. TrustedKdbVerifier=NONE. Two synthetic course candidates only. TEST_ONLY.</p>
        <p>
          <button type="button" disabled={editorLocked} onClick={() => run("propose", { force_adapter_error: true })}>
            Simulate adapter failure
          </button>
          <button type="button" disabled={editorLocked} onClick={() => run("propose", { force_fetch_timeout: true })}>
            Simulate fetch timeout
          </button>
        </p>
      </details>
      <div className="journey-studio-layout">
      <section aria-label="Meine Kursentwürfe" data-c19-workspace="true"
        data-c19-listing={listing ? "true" : "false"} data-c19-list-kind={listState.kind}>
        <h3>Meine Kursentwürfe</h3>
        <form onSubmit={event => { event.preventDefault(); void listDrafts(); }}>
          <p>
            <label>Search drafts <input data-c19-search value={search} maxLength={80}
              onChange={event => setSearch(event.target.value)} /></label>
          </p>
          <p>
            <label>Review status <select data-c19-filter value={filter}
              onChange={event => setFilter(event.target.value)}>
              <option value="">All</option>
              <option value="NONE">NONE</option>
              <option value="ACCEPTED">ACCEPTED</option>
              <option value="INEFFECTIVE">INEFFECTIVE</option>
            </select></label>
          </p>
          <p>
            <button type="submit">Apply filters</button>
            <button type="button" data-c19-new disabled={editorLocked} onClick={startNewDraft}>New draft</button>
          </p>
        </form>
        <ul data-c19-drafts={String(rows.length)}>
          {rows.map(row => (
            <li key={row.draft_id} data-c19-row={row.draft_id} data-c19-row-state={row.review_state}>
              <button type="button" disabled={editorLocked} onClick={() => void openDraft(row.draft_id)}>
                Open {row.title}
              </button>
              <button type="button" data-c19-preview-open={row.draft_id} disabled={editorLocked}
                onClick={() => void openPreview(row.draft_id, row.revision)}>
                Klientensicht prüfen
              </button>
              <button type="button" data-c19-reuse-open={row.draft_id} disabled={editorLocked}
                onClick={() => requestReuse(row)}>
                Als neuen Entwurf verwenden
              </button>
              <span> Revision {row.revision} · {row.step_count} steps · {row.review_state === "ACCEPTED" ? "Reviewed" : row.review_state === "NONE" ? "Needs review" : row.review_state}</span>
            </li>
          ))}
        </ul>
        {nextCursor ? (
          <p><button type="button" data-c19-next disabled={listing}
            onClick={() => void listDrafts(nextCursor)}>Next page</button></p>
        ) : null}
        {reuseTarget ? (
          <form role="alertdialog" aria-label="Als neuen Entwurf verwenden" data-c19-reuse="true"
            data-c19-reuse-submitted={reuseSubmitted ? "true" : "false"}
            data-c19-reuse-uncertain={reuseUncertain ? "true" : "false"}
            data-c19-reuse-key={reuseKey ?? ""}
            onSubmit={event => { event.preventDefault(); void confirmReuse(); }}
            onKeyDown={event => {
              if (event.key === "Escape" && !pending) {
                event.preventDefault();
                cancelReuse();
              }
            }}>
            <p data-c19-reuse-banner="true">TEST_ONLY · NOT_ASSIGNED · NOT_PUBLISHED</p>
            <p data-c19-reuse-source={reuseTarget.draft_id}>
              Source {reuseTarget.title} · revision {reuseTarget.revision}
            </p>
            <p>
              <label>New draft title <input data-c19-reuse-title value={reuseTitle} maxLength={200}
                disabled={reuseSubmitted} onChange={event => setReuseTitle(event.target.value)} /></label>
            </p>
            <button type="submit" data-c19-reuse-confirm="true" disabled={pending}>Confirm reuse</button>
            <button type="button" data-c19-reuse-cancel="true" disabled={pending}
              onClick={cancelReuse}>Cancel</button>
          </form>
        ) : null}
        {pendingSwitch ? (
          <div role="alertdialog" aria-label="Unsaved draft changes" data-c19-switch="true"
            tabIndex={-1}
            ref={switchRef}
            onKeyDown={event => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              setPendingSwitch(null);
            }}>
            <p>Unsaved changes. Discard them to open another draft?</p>
            <button type="button" data-c19-switch-discard="true" onClick={() => {
              if (editorLocked) return;
              abortAddStep();
              const target = pendingSwitch;
              setPendingSwitch(null);
              if (target === "new") resetEditor();
              else void load(target);
            }}>Discard and switch</button>
            <button type="button" onClick={() => setPendingSwitch(null)}>Stay on this draft</button>
          </div>
        ) : null}
      </section>
      <div className="journey-studio-editor" data-journey-studio-editor={preview ? "preview" : "active"}>
      <article className="client360-card" data-journey-studio-card="goal">
      <h3>Goal and time</h3>
      <p>
        <label>Learning goal <input data-c19-goal value={goal} maxLength={200} disabled={editorLocked}
          onChange={event => { setGoal(event.target.value); setSaveKey(null); }} /></label>
      </p>
      <p>
        <label>Draft title <input data-c19-title value={title} maxLength={200} disabled={editorLocked}
          onChange={event => { setTitle(event.target.value); setSaveKey(null); }} /></label>
      </p>
      <p>
        <label>Available minutes <input data-c19-budget type="number" min={1} max={10080} step={1}
          value={budget} disabled={editorLocked}
          onChange={event => { setBudget(event.target.value); setSaveKey(null); }} /></label>
      </p>
      <p data-c19-time="true"
        data-c19-time-status={summary.status}
        data-c19-time-known={String(summary.known)}
        data-c19-time-unknown={String(summary.unknown)}
        data-c19-time-complete={summary.complete ? "true" : "false"}
        data-c19-time-exceeds={summary.exceeds ? "true" : "false"}
        data-c19-time-remaining={summary.remaining == null ? "" : String(summary.remaining)}
        data-c19-time-overrun={summary.overrun == null ? "" : String(summary.overrun)}
        data-c19-time-overrun-at-least={summary.atLeastOverrun == null ? "" : String(summary.atLeastOverrun)}>
        Known {summary.known} min · unknown {summary.unknown} · {summary.status}
        {summary.budgetMinutes != null ? " · budget " + summary.budgetMinutes : ""}
        {timeOutcomeText(summary)}
      </p>
      <p data-c19-sources="true">
        <label><input type="checkbox" data-c19-source-select={CALM_ID} checked={selectedCalm}
          disabled={editorLocked}
          onChange={event => { setSelectedCalm(event.target.checked); setSaveKey(null); }} />
          Synthetic calm foundation</label>
        <label><input type="checkbox" data-c19-source-select={FOCUS_ID} checked={selectedFocus}
          disabled={editorLocked}
          onChange={event => { setSelectedFocus(event.target.checked); setSaveKey(null); }} />
          Synthetic focus reset</label>
      </p>
      <p data-c19-coverage={coverageState}
        data-c19-coverage-label={coverageState === "UNSET" ? "UNSET" : GOAL_GAP}>
        {coverageState === "UNSET" ? "UNSET · no stored learning-goal context" : GOAL_GAP}
      </p>
      <p>
        <button type="button" className="primary-action" disabled={editorLocked} onClick={() => {
          if (!goal.trim() || availableIds.length === 0) {
            void run("propose");
            return;
          }
          if (steps.length > 0) {
            setReplaceOpen(true);
            return;
          }
          void run("propose");
        }}>Propose sourced outline</button>
        <button type="button" className="primary-action" disabled={editorLocked || steps.length === 0} onClick={() => run("save")}>Save draft</button>
        <button type="button" disabled={editorLocked} onClick={() => void load()}>Reload saved draft</button>
        <button type="button" disabled={editorLocked || !draft?.draft_id}
          onClick={() => run("review")}>Confirm local review</button>
        <button type="button" data-c19-preview-editor="true"
          disabled={editorLocked || !draft?.draft_id || typeof draft.revision !== "number"}
          onClick={() => {
            if (!draft?.draft_id || typeof draft.revision !== "number") return;
            void openPreview(draft.draft_id, draft.revision);
          }}>Klientensicht prüfen</button>
      </p>
      </article>
      <article className="client360-card" data-journey-studio-card="steps">
      <h3>Steps and materials</h3>
      {draft?.draft_id ? (
        <p data-c19-revision={String(draft.revision ?? "")}>
          Saved revision {draft.revision} · status {draft.status} · {draft.publication_state}
        </p>
      ) : <p data-c19-revision="">No draft saved in this local fixture.</p>}
      <aside aria-label="C19 local draft review" data-c19-review="true" data-c19-dirty={dirty ? "true" : "false"}
        data-c19-assignable="false">
        <p data-c19-review-label="true">LOCAL TEST REVIEW, NOT PUBLISHING</p>
        <p data-c19-review-state={draft?.review_state ?? "NONE"}>Review {draft?.review_state ?? "NONE"}</p>
        <p data-c19-assignable="false">Not eligible for assignment. Use the published test Journey command instead.</p>
        <details className="fixture-diagnostics">
          <summary>Review identifiers</summary>
          <p data-c19-review-id={draft?.draft_id ?? ""}>Draft {draft?.draft_id ?? "unsaved"}</p>
          <p data-c19-digest={draft?.digest ?? ""}>Digest {draft?.digest ?? "none"}</p>
          <p data-c19-review-actor={draft?.review_receipt?.reviewer_id ?? ""}>
            Reviewer {draft?.review_receipt?.reviewer_id ?? "none"}
          </p>
        </details>
        <ol>
          {steps.map(step => (
            <li key={"review-" + step.step_id}>
              {step.title} · {step.source.candidate_id}@{step.source.version}
              · {step.source.rights_state ?? "SYNTHETIC_TEST_ONLY"}
              · {step.source.lifecycle ?? "ACTIVE"}
            </li>
          ))}
        </ol>
      </aside>
      <ol data-c19-steps={String(steps.length)}>
        {steps.map((step, index) => (
          <li key={step.step_id} data-c19-step={step.step_id}>
            <input
              aria-label={"Step title " + (index + 1)}
              value={step.title}
              disabled={editorLocked}
              onChange={event => {
                setSaveKey(null);
                setSteps(current => current.map((row, rowIndex) =>
                  rowIndex === index ? { ...row, title: event.target.value } : row));
              }}
            />
            <span>{step.source.candidate_id === CALM_ID ? "Calm foundation" : step.source.candidate_id === FOCUS_ID ? "Focus reset" : "Source"}</span>
            <span data-c19-source={step.source.candidate_id} className="fixture-quiet">{step.source.candidate_id}@{step.source.version}</span>
            <span data-c19-hash={step.source.content_hash} className="fixture-quiet">{step.source.content_hash}</span>
            <input
              data-c19-minutes={step.step_id}
              aria-label={"Step minutes " + (index + 1)}
              type="number"
              min={1}
              max={10080}
              step={1}
              value={step.minutes ?? ""}
              disabled={editorLocked}
              onChange={event => {
                setSaveKey(null);
                const raw = event.target.value;
                setSteps(current => current.map((row, rowIndex) => {
                  if (rowIndex !== index) return row;
                  if (raw === "") return { ...row, minutes: undefined, provenance: "UNKNOWN" };
                  return { ...row, minutes: Number(raw), provenance: "COACH_ESTIMATE" };
                }));
              }}
            />
            <span data-c19-provenance={step.provenance ?? "UNKNOWN"}>{step.provenance ?? "UNKNOWN"}</span>
            <p data-c19-material={step.step_id}
              data-c19-material-present={materialEditorOpen(step)
                ? (materialComplete(step) ? "true" : "incomplete")
                : "false"}
              data-c19-material-label="PRIVATE COACH MATERIAL">
              PRIVATE COACH MATERIAL / SYNTHETIC TEST ONLY / NOT A KDB SOURCE
            </p>
            {materialEditorOpen(step) ? (
              <>
                <input
                  data-c19-material-title={step.step_id}
                  aria-label={"Private material title " + (index + 1)}
                  value={step.material_title ?? ""}
                  maxLength={120}
                  disabled={editorLocked}
                  onChange={event => {
                    setSaveKey(null);
                    setSteps(current => current.map((row, rowIndex) =>
                      rowIndex === index ? { ...row, material_title: event.target.value } : row));
                  }}
                />
                <input
                  data-c19-material-url={step.step_id}
                  aria-label={"Private material url " + (index + 1)}
                  value={step.material_url ?? ""}
                  maxLength={2048}
                  disabled={editorLocked}
                  onChange={event => {
                    setSaveKey(null);
                    setSteps(current => current.map((row, rowIndex) =>
                      rowIndex === index ? { ...row, material_url: event.target.value } : row));
                  }}
                />
                <span data-c19-material-host={step.step_id}>{step.material_host ?? ""}</span>
                {incompleteMaterial.some(row => row.step_id === step.step_id) ? (
                  <span data-c19-material-error={step.step_id}>
                    Enter a title and HTTPS URL, or cancel or remove this reference.
                  </span>
                ) : null}
                <button type="button" data-c19-material-remove={step.step_id} disabled={editorLocked} onClick={() => {
                  setSaveKey(null);
                  setSteps(current => current.map((row, rowIndex) =>
                    rowIndex === index
                      ? { ...row, material_title: undefined, material_url: undefined, material_host: undefined, material_label: undefined }
                      : row));
                }}>Remove private material</button>
                <button type="button" data-c19-material-cancel={step.step_id} disabled={editorLocked} onClick={() => {
                  const persistedStep = draft?.steps?.find(item => item.step_id === step.step_id);
                  setSteps(current => current.map((row, rowIndex) =>
                    rowIndex === index
                      ? {
                        ...row,
                        material_title: persistedStep?.material_title,
                        material_url: persistedStep?.material_url,
                        material_host: persistedStep?.material_host,
                        material_label: persistedStep?.material_label,
                      }
                      : row));
                }}>Cancel material edit</button>
              </>
            ) : (
              <button type="button" data-c19-material-add={step.step_id} disabled={editorLocked} onClick={() => {
                setSaveKey(null);
                setSteps(current => current.map((row, rowIndex) =>
                  rowIndex === index
                    ? { ...row, material_title: "", material_url: "", material_label: "PRIVATE COACH MATERIAL" }
                    : row));
              }}>Add private material</button>
            )}
            <button type="button" data-c19-clear-minutes={step.step_id} disabled={editorLocked} onClick={() => {
              setSaveKey(null);
              setSteps(current => current.map((row, rowIndex) =>
                rowIndex === index ? { ...row, minutes: undefined, provenance: "UNKNOWN" } : row));
            }}>Clear duration</button>
            <button type="button" disabled={editorLocked || index === 0} onClick={() => {
              setSaveKey(null);
              setSteps(current => {
                const next = current.slice();
                [next[index - 1], next[index]] = [next[index], next[index - 1]];
                return next;
              });
            }}>Move up</button>
            <button type="button" disabled={editorLocked || index === steps.length - 1} onClick={() => {
              setSaveKey(null);
              setSteps(current => {
                const next = current.slice();
                [next[index + 1], next[index]] = [next[index], next[index + 1]];
                return next;
              });
            }}>Move down</button>
            <button type="button" disabled={editorLocked || steps.length < 2} onClick={() => {
              setSaveKey(null);
              setSteps(current => current.filter((_, rowIndex) => rowIndex !== index));
            }}>Remove step</button>
          </li>
        ))}
      </ol>
      <p>
        <button type="button" data-c19-add-step="true" disabled={editorLocked} onClick={() => void openAddStep()}>
          Schritt hinzufügen
        </button>
      </p>
      {addOpen ? (
        <form role="alertdialog" aria-label="Schritt hinzufügen" data-c19-add="true"
          data-c19-add-loading={addLoading ? "true" : "false"}
          onSubmit={event => { event.preventDefault(); confirmAddStep(); }}
          onKeyDown={event => {
            if (event.key === "Escape") {
              event.preventDefault();
              closeAddStep();
            }
          }}>
          <p data-c19-add-banner="true">TEST_ONLY · SYNTHETIC · NOT_ASSIGNED · NOT_PUBLISHED</p>
          <p>Choose one admitted synthetic course source.</p>
          <ul data-c19-add-sources={String(addSources.length)}>
            {addSources.map(card => (
              <li key={card.candidate_id}>
                <label>
                  <input type="radio" name="c19-add-source" data-c19-add-source={card.candidate_id}
                    checked={addCandidate === card.candidate_id}
                    disabled={addLoading}
                    onChange={() => setAddCandidate(card.candidate_id)} />
                  {card.title} · {card.candidate_id}@{card.version} · {card.rights_state ?? "SYNTHETIC_TEST_ONLY"}
                </label>
              </li>
            ))}
          </ul>
          <p>
            <label>New step title <input data-c19-add-title value={addTitle} maxLength={200}
              disabled={addLoading}
              onChange={event => setAddTitle(event.target.value)} /></label>
          </p>
          <button type="submit" data-c19-add-confirm="true"
            disabled={!addCandidate || addLoading || addSources.length !== 2}>Add step</button>
          <button type="button" data-c19-add-cancel="true" onClick={closeAddStep}>Cancel</button>
        </form>
      ) : null}
      </article>
      {preview ? (
        <section
          aria-label="Klientensicht-Vorschau"
          data-c19-preview="true"
          tabIndex={0}
          onKeyDown={event => {
            if (!preview.steps.length) return;
            if (event.key === "ArrowRight" || event.key === "ArrowDown") {
              event.preventDefault();
              setPreviewIndex(current => Math.min(preview.steps.length - 1, current + 1));
            }
            if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
              event.preventDefault();
              setPreviewIndex(current => Math.max(0, current - 1));
            }
            if (event.key === "Escape") {
              event.preventDefault();
              backToEditor();
            }
          }}
        >
          <p data-c19-preview-banner="true">TEST_ONLY · NOT_ASSIGNED · NOT_PUBLISHED</p>
          <p data-c19-preview-goal={preview.learning_goal ?? "UNSET"}
            data-c19-preview-coverage={preview.coverage_state ?? "UNSET"}>
            {preview.learning_goal
              ? preview.learning_goal + " · " + (preview.coverage_label ?? GOAL_GAP)
              : "UNSET · no stored learning-goal context"}
          </p>
          <h3 data-c19-preview-title="true">{preview.title}</h3>
          <p data-c19-preview-revision={String(preview.revision)}>Saved revision {preview.revision}</p>
          <p data-c19-preview-time={previewSummary?.status ?? "UNSET"}
            data-c19-preview-known={String(previewSummary?.known ?? 0)}
            data-c19-preview-unknown={String(previewSummary?.unknown ?? 0)}
            data-c19-preview-remaining={previewSummary?.remaining == null ? "" : String(previewSummary.remaining)}
            data-c19-preview-overrun={previewSummary?.overrun == null ? "" : String(previewSummary.overrun)}
            data-c19-preview-overrun-at-least={previewSummary?.atLeastOverrun == null ? "" : String(previewSummary.atLeastOverrun)}>
            Known {previewSummary?.known ?? 0} min
            · unknown {previewSummary?.unknown ?? 0}
            · {previewSummary?.status ?? "UNSET"}
            {previewSummary ? timeOutcomeText(previewSummary) : ""}
          </p>
          <ol data-c19-preview-steps={String(preview.steps.length)}>
            {preview.steps.map((step, index) => (
              <li key={step.step_id}
                data-c19-preview-step={step.step_id}
                data-c19-preview-current={index === previewIndex ? "true" : "false"}
                data-c19-preview-minutes={step.minutes == null ? "" : String(step.minutes)}
                data-c19-preview-provenance={step.provenance ?? "UNKNOWN"}
                data-c19-preview-material={step.material_title ? "true" : "false"}
                data-c19-preview-material-title={step.material_title ?? ""}
                data-c19-preview-material-host={step.material_host ?? ""}
                data-c19-preview-material-label={step.material_label ?? ""}>
                {step.ordinal}. {step.title}
                {step.minutes != null ? " · " + step.minutes + " min" : " · duration unknown"}
                · {step.provenance ?? "UNKNOWN"}
                {step.material_title ? (
                  <span data-c19-preview-material-indicator="true">
                    {" · "}PRIVATE COACH MATERIAL / SYNTHETIC TEST ONLY / NOT A KDB SOURCE
                    {" · "}{step.material_title}
                    {step.material_host ? " · " + step.material_host : ""}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
          <p>
            <button type="button" data-c19-preview-prev="true"
              disabled={previewIndex === 0}
              onClick={() => setPreviewIndex(current => Math.max(0, current - 1))}>
              Previous step
            </button>
            <button type="button" data-c19-preview-next="true"
              disabled={previewIndex >= preview.steps.length - 1}
              onClick={() => setPreviewIndex(current => Math.min(preview.steps.length - 1, current + 1))}>
              Next step
            </button>
            <button type="button" data-c19-preview-back="true" disabled={editorLocked} onClick={backToEditor}>
              Back to editor
            </button>
          </p>
        </section>
      ) : null}
      {replaceOpen ? (
        <div role="alertdialog" aria-label="Replace current outline" data-c19-replace="true">
          <p>Replace the current outline with a new synthetic proposal? Time and private material on matching step IDs are kept.</p>
          <button type="button" data-c19-replace-confirm="true" onClick={() => {
            setReplaceOpen(false);
            void run("propose");
          }}>Replace outline</button>
          <button type="button" data-c19-replace-cancel="true" onClick={() => setReplaceOpen(false)}>Cancel</button>
        </div>
      ) : null}
      {pendingAddSource ? (
        <div role="alertdialog" aria-label="Add admitted source to selection" data-c19-add-select="true">
          <p>This admitted source is not in the available selection. Add it before inserting the step?</p>
          <button type="button" data-c19-add-select-confirm="true" onClick={() => {
            const card = addSources.find(item => item.candidate_id === pendingAddSource);
            const nextTitle = addTitle.trim();
            if (!card || !nextTitle) {
              setPendingAddSource(null);
              return;
            }
            if (pendingAddSource === CALM_ID) setSelectedCalm(true);
            if (pendingAddSource === FOCUS_ID) setSelectedFocus(true);
            commitAddedStep(card, nextTitle);
          }}>Add source and step</button>
          <button type="button" data-c19-add-select-cancel="true" onClick={() => setPendingAddSource(null)}>Cancel</button>
        </div>
      ) : null}
      {notice ? <p data-c19-notice="true">{notice}</p> : null}
      {status ? <p role="status" data-c19-status="true">{status}</p> : null}
      </div>
      </div>
    </section>
  );
}
