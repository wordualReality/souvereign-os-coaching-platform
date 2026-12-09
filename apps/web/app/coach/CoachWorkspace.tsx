"use client";

import { useState } from "react";
import { C19GoalDraftFixture } from "../c19-fixture";
import { Ui01Fixture } from "../ui01-fixture";

type Pane = "drafts" | "client";
type Listed = { draft_id: string; title: string; review_state: string };

function attentionCopy(rows: Listed[]) {
  const review = rows.filter(row => row.review_state !== "ACCEPTED");
  if (rows.length === 0) {
    return { kind: "clear" as const, text: "No owned drafts in the current list." };
  }
  if (review.length === 0) {
    return { kind: "clear" as const, text: "Every draft on this list already has a local review." };
  }
  return {
    kind: "review" as const,
    text: review.length === 1
      ? "1 owned draft on this list still needs local review."
      : review.length + " owned drafts on this list still need local review.",
  };
}

export function CoachWorkspace() {
  const [pane, setPane] = useState<Pane>("drafts");
  const [rows, setRows] = useState<Listed[]>([]);
  const [dirty, setDirty] = useState(false);
  const [pendingPane, setPendingPane] = useState<Pane | null>(null);
  const attention = attentionCopy(rows);

  function requestPane(next: Pane) {
    if (next === pane) return;
    if (dirty && next === "client") {
      setPendingPane(next);
      return;
    }
    setPendingPane(null);
    setPane(next);
  }

  return (
    <div className="coach-workspace" data-workspace="coach">
      <a className="skip" href="#workspace-drafts">Skip to drafts</a>
      <header>
        <h1>Journey Builder</h1>
        <p className="lede">
          Work owned drafts, confirm local review, then open the assigned-step
          context that this fixture already authorizes. This is not a tenant-wide
          client roster.
        </p>
        <nav aria-label="Coach workspace">
          <button type="button" data-workspace-nav="drafts"
            aria-current={pane === "drafts" ? "page" : undefined}
            onClick={() => requestPane("drafts")}>
            Drafts
          </button>
          <button type="button" data-workspace-nav="client"
            aria-current={pane === "client" ? "page" : undefined}
            onClick={() => requestPane("client")}>
            Assigned step
          </button>
          <a href="/client/member-home">Test client home</a>
        </nav>
        <p data-workspace-attention={attention.kind}>{attention.text}</p>
      </header>
      {pendingPane ? (
        <div role="alertdialog" aria-label="Unsaved draft changes" data-workspace-dirty="true">
          <p>Unsaved draft changes stay in Drafts. Switch to the assigned step anyway?</p>
          <button type="button" data-workspace-dirty-confirm="true" onClick={() => {
            setPane(pendingPane);
            setPendingPane(null);
          }}>Switch anyway</button>
          <button type="button" data-workspace-dirty-stay="true" onClick={() => setPendingPane(null)}>
            Stay on drafts
          </button>
        </div>
      ) : null}
      <div className="coach-panes">
        <section id="workspace-drafts" data-workspace-pane={pane === "drafts" ? "active" : "idle"}
          aria-label="Owned drafts">
          <C19GoalDraftFixture onListedDrafts={setRows} onDirtyChange={setDirty} />
        </section>
        <section id="workspace-client" data-workspace-pane={pane === "client" ? "active" : "idle"}
          aria-label="Assigned step context">
          <Ui01Fixture action="assign" />
        </section>
      </div>
    </div>
  );
}
