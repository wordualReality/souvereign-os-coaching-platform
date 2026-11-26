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
type Step = { step_id: string; title: string; ordinal?: number; source: Source };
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
};
type DraftRow = {
  draft_id: string;
  title: string;
  revision: number;
  step_count: number;
  review_state: string;
};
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
type PreviewStep = { step_id: string; title: string; ordinal: number };
type Preview = {
  draft_id: string;
  title: string;
  revision: number;
  steps: PreviewStep[];
  test_only: boolean;
  preview_only: boolean;
  assignable: boolean;
  published: boolean;
};

function snapshot(title: string, steps: Step[]) {
  return JSON.stringify({
    title,
    steps: steps.map(step => ({
      id: step.step_id,
      title: step.title,
      candidate: step.source.candidate_id,
      version: step.source.version,
      hash: step.source.content_hash,
    })),
  });
}

export function C19GoalDraftFixture() {
  const [goal, setGoal] = useState("Build a calm two-source practice");
  const [title, setTitle] = useState("Calm practice draft");
  const [steps, setSteps] = useState<Step[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);
  const [listing, setListing] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saveKey, setSaveKey] = useState<string | null>(null);
  const [reviewKey, setReviewKey] = useState<string | null>(null);
  const [persisted, setPersisted] = useState<string>(snapshot("Calm practice draft", []));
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
  const dirty = snapshot(title, steps) !== persisted;
  const reuseInFlight = reuseSubmitted;
  const editorLocked = pending || reuseSubmitted;

  function clearPreview() {
    setPreview(null);
    setPreviewIndex(0);
  }

  async function listDrafts(cursor?: string | null, silent = false) {
    setListing(true);
    if (!silent) {
      setStatus(null);
      setNotice(null);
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
      if (response.ok && Array.isArray(payload.data?.items)) {
        setRows(cursor ? current => current.concat(payload.data.items) : payload.data.items);
        setNextCursor(payload.data.next_cursor ?? null);
        if (!silent) {
          setStatus(`HTTP ${response.status}${payload.error?.code ? " " + payload.error.code : ""}`);
          setNotice(null);
        }
      } else {
        if (!cursor) setRows([]);
        setStatus(`HTTP ${response.status}${payload.error?.code ? " " + payload.error.code : ""}`);
        setNotice(payload.error?.retryable
          ? "Proposal adapter is temporarily unavailable. The saved draft was not changed."
          : "Draft list is not available.");
      }
    } catch {
      if (!cursor) setRows([]);
      setStatus("HTTP 0 FETCH_REJECTED");
      setNotice("Proposal adapter is temporarily unavailable. The saved draft was not changed.");
    } finally {
      setListing(false);
    }
  }

  useEffect(() => { void listDrafts(); }, []);
  useEffect(() => {
    if (dirty) {
      setPreview(null);
      setPreviewIndex(0);
    }
  }, [dirty]);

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
    setPending(true);
    setStatus(null);
    setNotice(null);
    try {
      const key = action === "save" ? (saveKey ?? crypto.randomUUID())
        : action === "review" ? (reviewKey ?? crypto.randomUUID())
        : undefined;
      if (action === "save" && !saveKey) setSaveKey(key ?? null);
      if (action === "review" && !reviewKey) setReviewKey(key ?? null);
      const body = action === "review"
        ? { action, draft_id: draft?.draft_id, expected_revision: draft?.revision, key, ...extra }
        : {
          action,
          learning_goal: goal,
          title,
          steps,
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
        if (payload.data.steps) setSteps(payload.data.steps);
        if (payload.data.draft_id) setDraft(payload.data);
        if (typeof payload.data.title === "string") setTitle(payload.data.title);
        if (typeof payload.data.learning_goal === "string") setGoal(payload.data.learning_goal);
        if (payload.data.draft_id) {
          const nextTitle = typeof payload.data.title === "string" ? payload.data.title : title;
          const nextSteps = payload.data.steps ?? steps;
          setPersisted(snapshot(nextTitle, nextSteps));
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
        setNotice(null);
      } else {
        setNotice(payload.error?.retryable
          ? "Proposal adapter is temporarily unavailable. The saved draft was not changed."
          : "This outline is not available.");
      }
    } catch {
      setStatus("HTTP 0 FETCH_REJECTED");
      setNotice("Proposal adapter is temporarily unavailable. The saved draft was not changed.");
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
    setDraft(null);
    setSaveKey(null);
    setReviewKey(null);
    setPersisted(snapshot("Calm practice draft", []));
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
          setDraft(payload.data);
          setTitle(nextSavedTitle);
          setSteps(nextSteps);
          setPersisted(snapshot(nextSavedTitle, nextSteps));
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
    }]));
    closeAddStep();
  }

  return (
    <section aria-label="C19 local goal draft fixture">
      <h2>TEST_ONLY goal to sourced draft</h2>
      <p>NO_LIVE_KDB. TrustedKdbVerifier=NONE. Two synthetic course candidates only.</p>
      <section aria-label="Meine Kursentwürfe" data-c19-workspace="true">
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
            <button type="submit" disabled={listing}>Apply filters</button>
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
              <span> revision {row.revision} · {row.step_count} steps · {row.review_state}</span>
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
          <div role="alertdialog" aria-label="Unsaved draft changes" data-c19-switch="true">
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
      <p>
        <label>Learning goal <input data-c19-goal value={goal} maxLength={200} disabled={editorLocked}
          onChange={event => setGoal(event.target.value)} /></label>
      </p>
      <p>
        <label>Draft title <input data-c19-title value={title} maxLength={200} disabled={editorLocked}
          onChange={event => { setTitle(event.target.value); setSaveKey(null); }} /></label>
      </p>
      <p>
        <button type="button" disabled={editorLocked} onClick={() => run("propose")}>Propose sourced outline</button>
        <button type="button" disabled={editorLocked || steps.length === 0} onClick={() => run("save")}>Save draft</button>
        <button type="button" disabled={editorLocked} onClick={() => void load()}>Reload saved draft</button>
        <button type="button" disabled={editorLocked || !draft?.draft_id}
          onClick={() => run("review")}>Confirm local review</button>
        <button type="button" data-c19-preview-editor="true"
          disabled={editorLocked || !draft?.draft_id || typeof draft.revision !== "number"}
          onClick={() => {
            if (!draft?.draft_id || typeof draft.revision !== "number") return;
            void openPreview(draft.draft_id, draft.revision);
          }}>Klientensicht prüfen</button>
        <button type="button" disabled={editorLocked} onClick={() => run("propose", { force_adapter_error: true })}>
          Simulate adapter failure
        </button>
        <button type="button" disabled={editorLocked} onClick={() => run("propose", { force_fetch_timeout: true })}>
          Simulate fetch timeout
        </button>
      </p>
      {draft?.draft_id ? (
        <p data-c19-revision={String(draft.revision ?? "")}>
          Saved revision {draft.revision} · status {draft.status} · {draft.publication_state}
        </p>
      ) : <p data-c19-revision="">No draft saved in this local fixture.</p>}
      <aside aria-label="C19 local draft review" data-c19-review="true" data-c19-dirty={dirty ? "true" : "false"}>
        <p data-c19-review-label="true">LOCAL TEST REVIEW, NOT PUBLISHING</p>
        <p data-c19-review-id={draft?.draft_id ?? ""}>Draft {draft?.draft_id ?? "unsaved"}</p>
        <p data-c19-review-state={draft?.review_state ?? "NONE"}>Review {draft?.review_state ?? "NONE"}</p>
        <p data-c19-digest={draft?.digest ?? ""}>Digest {draft?.digest ?? "none"}</p>
        <p data-c19-review-actor={draft?.review_receipt?.reviewer_id ?? ""}>
          Reviewer {draft?.review_receipt?.reviewer_id ?? "none"}
        </p>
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
            <span data-c19-source={step.source.candidate_id}>{step.source.candidate_id}@{step.source.version}</span>
            <span data-c19-hash={step.source.content_hash}>{step.source.content_hash}</span>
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
          <h3 data-c19-preview-title="true">{preview.title}</h3>
          <p data-c19-preview-revision={String(preview.revision)}>Saved revision {preview.revision}</p>
          <ol data-c19-preview-steps={String(preview.steps.length)}>
            {preview.steps.map((step, index) => (
              <li key={step.step_id}
                data-c19-preview-step={step.step_id}
                data-c19-preview-current={index === previewIndex ? "true" : "false"}>
                {step.ordinal}. {step.title}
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
      {notice ? <p data-c19-notice="true">{notice}</p> : null}
      {status ? <p role="status" data-c19-status="true">{status}</p> : null}
    </section>
  );
}
