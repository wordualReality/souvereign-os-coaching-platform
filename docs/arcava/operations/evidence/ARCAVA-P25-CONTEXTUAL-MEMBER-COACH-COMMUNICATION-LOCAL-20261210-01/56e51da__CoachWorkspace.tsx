"use client";

import { useEffect, useRef, useState } from "react";
import { ActivityCard } from "../activity-card";
import type { AssignmentNotice } from "../activity-status";
import { C19GoalDraftFixture, type DraftListState, type StudioHandle } from "../c19-fixture";
import { Ui01Fixture } from "../ui01-fixture";

type Pane = "drafts" | "client";

function Glyph({ d, label }: { d: string; label: string }) {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" className="client360-glyph">
      <title>{label}</title>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function attentionCopy(state: DraftListState) {
  switch (state.kind) {
    case "loading":
      return { kind: "loading" as const, text: "Owned drafts are still loading." };
    case "empty":
      return { kind: "empty" as const, text: "No owned drafts in the current list." };
    case "review": {
      const review = state.rows.filter(row => row.review_state !== "ACCEPTED");
      return {
        kind: "review" as const,
        text: review.length === 1
          ? "1 owned draft on this list still needs local review."
          : review.length + " owned drafts on this list still need local review.",
      };
    }
    case "accepted":
      return { kind: "accepted" as const, text: "Every draft on this list already has a local review." };
    case "denied":
      return { kind: "denied" as const, text: "Draft list is not authorized for this session." };
    case "unknown":
      return { kind: "unknown" as const, text: "Draft list state is not recognized." };
    default:
      return { kind: "error" as const, text: "Draft list could not be loaded." };
  }
}

export function CoachWorkspace() {
  const [pane, setPane] = useState<Pane>("drafts");
  const [list, setList] = useState<DraftListState>({ kind: "loading", rows: [], status: null });
  const [dirty, setDirty] = useState(false);
  const [pendingPane, setPendingPane] = useState<Pane | null>(null);
  const draftsRef = useRef<HTMLElement>(null);
  const clientRef = useRef<HTMLElement>(null);
  const dirtyRef = useRef<HTMLDivElement>(null);
  const draftsTabRef = useRef<HTMLButtonElement>(null);
  const clientTabRef = useRef<HTMLButtonElement>(null);
  const switched = useRef(false);
  const studioRef = useRef<StudioHandle | null>(null);
  const attention = attentionCopy(list);
  const [configVersion, setConfigVersion] = useState<string | null>(null);
  const [assignment, setAssignment] = useState<AssignmentNotice>({ binding: "unknown" });
  const reviewed = list.rows.find(row => row.review_state === "ACCEPTED");

  function activate(next: Pane) {
    setPendingPane(null);
    setPane(next);
  }

  function requestPane(next: Pane) {
    if (next === pane) {
      const node = next === "drafts" ? draftsRef.current : clientRef.current;
      node?.focus();
      node?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (dirty && next === "client") {
      setPendingPane(next);
      return;
    }
    activate(next);
  }

  useEffect(() => {
    if (!switched.current) {
      switched.current = true;
      return;
    }
    const node = pane === "drafts" ? draftsRef.current : clientRef.current;
    node?.focus();
    node?.scrollIntoView({ block: "start" });
  }, [pane]);

  useEffect(() => {
    if (!pendingPane) return;
    const confirm = dirtyRef.current?.querySelector("button");
    if (confirm instanceof HTMLElement) confirm.focus();
  }, [pendingPane]);

  return (
    <div className="coach-workspace" data-workspace="coach" data-workspace-active={pane}>
      <a className="skip" href="#workspace-drafts" onClick={event => {
        event.preventDefault();
        requestPane("drafts");
      }}>Skip to drafts</a>
      <header>
        <h1>Journey Builder</h1>
        <p className="lede">
          Work owned drafts, confirm local review, then read assigned-step
          messages and only the completion the client has currently shared.
          This is not a tenant-wide client roster.
        </p>
        <nav aria-label="Coach workspace" role="tablist"
          onKeyDown={event => {
            if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
            event.preventDefault();
            requestPane(pane === "drafts" ? "client" : "drafts");
          }}>
          <button type="button" role="tab" id="workspace-tab-drafts"
            data-workspace-nav="drafts"
            aria-controls="workspace-drafts"
            aria-selected={pane === "drafts"}
            aria-current={pane === "drafts" ? "page" : undefined}
            tabIndex={pane === "drafts" ? 0 : -1}
            ref={draftsTabRef}
            onClick={() => requestPane("drafts")}>
            Drafts
          </button>
          <button type="button" role="tab" id="workspace-tab-client"
            data-workspace-nav="client"
            aria-controls="workspace-client"
            aria-selected={pane === "client"}
            aria-current={pane === "client" ? "page" : undefined}
            tabIndex={pane === "client" ? 0 : -1}
            ref={clientTabRef}
            onClick={() => requestPane("client")}>
            Assigned step
          </button>
          <a href="/client/member-home">Test client home</a>
        </nav>
        <p data-workspace-attention={attention.kind} aria-live="polite">{attention.text}</p>
        {attention.kind === "review" ? (
          <button type="button" className="primary-action" data-journey-studio-open-review="true"
            onClick={() => {
              requestPane("drafts");
              studioRef.current?.openFirstReview();
            }}>
            Open review draft
          </button>
        ) : null}
      </header>
      {pendingPane ? (
        <div role="alertdialog" aria-modal="true" aria-label="Unsaved draft changes"
          data-workspace-dirty="true" ref={dirtyRef}
          onKeyDown={event => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            setPendingPane(null);
            draftsTabRef.current?.focus();
          }}>
          <p>Unsaved draft changes stay in Drafts. Switch to the assigned step anyway?</p>
          <button type="button" data-workspace-dirty-confirm="true" onClick={() => {
            activate(pendingPane);
          }}>Switch anyway</button>
          <button type="button" data-workspace-dirty-stay="true" onClick={() => {
            setPendingPane(null);
            draftsTabRef.current?.focus();
          }}>Stay on drafts</button>
        </div>
      ) : null}
      <div className="coach-panes">
        <section id="workspace-drafts" role="tabpanel" tabIndex={-1}
          aria-labelledby="workspace-tab-drafts"
          data-workspace-pane={pane === "drafts" ? "active" : "idle"}
          aria-hidden={pane === "drafts" ? undefined : true}
          inert={pane === "drafts" ? undefined : true}
          ref={draftsRef}>
          <C19GoalDraftFixture onListState={setList} onDirtyChange={setDirty}
            onStudioHandle={handle => { studioRef.current = handle; }} />
        </section>
        <section id="workspace-client" role="tabpanel" tabIndex={-1}
          aria-labelledby="workspace-tab-client"
          data-workspace-pane={pane === "client" ? "active" : "idle"}
          aria-hidden={pane === "client" ? undefined : true}
          inert={pane === "client" ? undefined : true}
          ref={clientRef}>
          <div className="client360" data-client360="true">
            <header className="client360-head">
              <p className="client360-kicker">Client360</p>
              <h2>Assigned client context</h2>
              <p className="lede">
                Readable assigned PA-05 context, current authorized shared
                completion, and ordered step messages. This is not a tenant-wide
                client roster.
              </p>
              <p data-client360-source="PA-05">
                Source PA-05 · KDB_PROTOCOL_VERSION · local fixture only
              </p>
              <article className="client360-card" data-client360-attention={attention.kind}>
                <h3>
                  <Glyph label="Attention" d="M8 2.5 14 13.5H2z M8 7v3 M8 11.5v.5" />
                  Attention
                </h3>
                <p>{attention.text}</p>
                <p data-client360-attention-scope="owned-draft-list">
                  From the current owned-draft list on this page. Not a tenant-wide
                  or clinical signal.
                </p>
              </article>
              <p data-client360-calendar="unavailable">
                <Glyph label="Calendar" d="M3 5h10v8H3z M5 3v2 M11 3v2 M3 7h10" />
                Calendar is not available in this local fixture.
              </p>
              <p data-client360-booking="unavailable">
                Booking is not available in this local fixture.
              </p>
              <p data-client360-roster="unavailable">
                <Glyph label="Roster" d="M8 3.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4z M3.5 13c.4-2.2 2.1-3.5 4.5-3.5s4.1 1.3 4.5 3.5" />
                A tenant-wide client roster is not available here.
              </p>
              <ActivityCard kind="delivery" data-delivery="reviewed-draft" data-delivery-assignable="false"
                data-delivery-revision={reviewed ? String(reviewed.revision) : ""}
                title="Reviewed draft">
                <p>
                  {reviewed
                    ? `Reviewed draft “${reviewed.title}” revision ${reviewed.revision} is not eligible for assignment.`
                    : "No locally reviewed draft is eligible for assignment. Review stays unpublished."}
                </p>
              </ActivityCard>
              <ActivityCard kind="delivery" data-delivery="published-version"
                data-delivery-config-version={configVersion ?? ""}
                title="Prepublished test version">
                <p>
                  {configVersion
                    ? `Prepublished local test version ${configVersion}. Fixture GET is version and client, not assignment status.`
                    : "Prepublished test version is still loading."}
                </p>
              </ActivityCard>
              <ActivityCard kind="delivery" data-delivery="assignment"
                data-assignment-status={assignment.binding}
                data-assignment-id={assignment.binding === "assigned" ? (assignment.receiptId ?? "") : ""}
                data-assignment-receipt={assignment.receiptId ?? ""}
                title="Assignment">
                <p>
                  {assignment.binding === "assigned"
                    ? `Current assignment binding ${assignment.receiptId} from the existing assign command.`
                    : assignment.binding === "bound"
                      ? "Current guarded read confirms an assignment binding. Historical receipt is not current authority."
                      : assignment.receiptId
                        ? `Historical receipt ${assignment.receiptId} is not current binding.`
                        : "Assignment status is unknown until the existing assign command or a current guarded read."}
                </p>
              </ActivityCard>
            </header>
            <Ui01Fixture
              action="assign"
              onConfig={fixture => setConfigVersion(fixture.journey_version_id)}
              onAssignment={setAssignment}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
