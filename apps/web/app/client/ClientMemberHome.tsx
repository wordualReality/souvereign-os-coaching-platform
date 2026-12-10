"use client";

import { useEffect, useRef, useState } from "react";
import { ActivityCard } from "../activity-card";
import {
  memberFetchCopy,
  memberFetchStatus,
  type ActivityView,
  type FetchStatus,
  type LoadState,
  type OpenOutcome,
} from "../activity-status";
import { Ui01Fixture } from "../ui01-fixture";

export function ClientMemberHome() {
  const [view, setView] = useState<ActivityView>("plan");
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [outcome, setOutcome] = useState<OpenOutcome>("idle");
  const [stepTitle, setStepTitle] = useState<string | null>(null);
  const [hintTitle, setHintTitle] = useState<string | null>(null);
  const planRef = useRef<HTMLElement>(null);
  const activityRef = useRef<HTMLElement>(null);
  const planTabRef = useRef<HTMLButtonElement>(null);
  const activityTabRef = useRef<HTMLButtonElement>(null);
  const switched = useRef(false);
  const status: FetchStatus = memberFetchStatus(loadState, outcome);
  const copy = memberFetchCopy(status, stepTitle, hintTitle);

  function activate(next: ActivityView) {
    setView(next);
  }

  useEffect(() => {
    if (!switched.current) {
      switched.current = true;
      return;
    }
    const node = view === "plan" ? planRef.current : activityRef.current;
    node?.focus();
    node?.scrollIntoView({ block: "start" });
  }, [view]);

  return (
    <div className="member-home" data-member-home="true" data-member-active={view}
      data-activity-status={status} data-step-hint={hintTitle ?? ""}>
      <a className="skip" href="#member-plan" onClick={event => {
        event.preventDefault();
        activate("plan");
      }}>Skip to current plan</a>
      <header>
        <p className="client360-kicker">One active task</p>
        <h1>Member Home</h1>
        <p className="lede">
          Start on Plan. Open the exact assigned step in Activity, then use the
          conversation and permitted material. Complete privately and share only
          when you choose. This local fixture is not a live client identity.
        </p>
        <nav aria-label="Member home" role="tablist"
          onKeyDown={event => {
            if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
            event.preventDefault();
            activate(view === "plan" ? "activity" : "plan");
          }}>
          <button type="button" role="tab" id="member-tab-plan"
            data-member-nav="plan"
            aria-controls="member-plan"
            aria-selected={view === "plan"}
            aria-current={view === "plan" ? "page" : undefined}
            tabIndex={view === "plan" ? 0 : -1}
            ref={planTabRef}
            onClick={() => activate("plan")}>
            Plan
          </button>
          <button type="button" role="tab" id="member-tab-activity"
            data-member-nav="activity"
            aria-controls="member-step"
            aria-selected={view === "activity"}
            aria-current={view === "activity" ? "page" : undefined}
            tabIndex={view === "activity" ? 0 : -1}
            ref={activityTabRef}
            onClick={() => activate("activity")}>
            Activity
          </button>
          <a href="/coach/journeys">Test coach workspace</a>
        </nav>
      </header>
      <section id="member-plan" className="member-task" tabIndex={-1}
        role="tabpanel" aria-labelledby="member-tab-plan"
        data-member-pane={view === "plan" ? "active" : "idle"}
        aria-hidden={view === "plan" ? undefined : true}
        inert={view === "plan" ? undefined : true}
        ref={planRef}>
        <ActivityCard kind="delivery" title="Current plan">
          <p data-member-plan-status={status}>{copy}</p>
          {status === "loading" ? (
            <p data-activity-skeleton="true">Loading the current assignment.</p>
          ) : null}
          {status === "denied" || status === "unavailable" || status === "error" ? (
            <p data-step-notice="true">{copy}</p>
          ) : null}
          <button type="button" className="primary-action" data-member-open-activity="true"
            onClick={() => activate("activity")}>
            Continue to activity
          </button>
        </ActivityCard>
      </section>
      <section id="member-step" className="member-task" tabIndex={-1}
        role="tabpanel" aria-labelledby="member-tab-activity" aria-label="Assigned step"
        data-member-pane={view === "activity" ? "active" : "idle"}
        aria-hidden={view === "activity" ? undefined : true}
        inert={view === "activity" ? undefined : true}
        ref={activityRef}>
        <p>
          <button type="button" data-member-return="plan" onClick={() => activate("plan")}>
            Return to plan
          </button>
        </p>
        <Ui01Fixture
          action="open"
          onLoadState={setLoadState}
          onHint={setHintTitle}
          onOpenOutcome={next => {
            setOutcome(next);
            if (next === "validated") activate("activity");
          }}
          onStepChange={step => {
            setStepTitle(step?.title ?? null);
          }}
        />
      </section>
    </div>
  );
}
