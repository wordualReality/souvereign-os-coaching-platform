"use client";

import { useEffect, useRef, useState } from "react";
import { C19GoalDraftFixture, type DraftListState } from "../c19-fixture";
import { Ui01Fixture } from "../ui01-fixture";

type Pane = "drafts" | "client";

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
  const attention = attentionCopy(list);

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
          <C19GoalDraftFixture onListState={setList} onDirtyChange={setDirty} />
        </section>
        <section id="workspace-client" role="tabpanel" tabIndex={-1}
          aria-labelledby="workspace-tab-client"
          data-workspace-pane={pane === "client" ? "active" : "idle"}
          aria-hidden={pane === "client" ? undefined : true}
          inert={pane === "client" ? undefined : true}
          ref={clientRef}>
          <Ui01Fixture action="assign" />
        </section>
      </div>
    </div>
  );
}
