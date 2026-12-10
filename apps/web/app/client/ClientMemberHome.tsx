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
import { Ui01Fixture, type MemberHandle } from "../ui01-fixture";

const VIEWS: ActivityView[] = ["plan", "activity", "conversation"];

function Glyph({ d, label }: { d: string; label: string }) {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" className="member-glyph">
      <title>{label}</title>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ClientMemberHome() {
  const [view, setView] = useState<ActivityView>("plan");
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [outcome, setOutcome] = useState<OpenOutcome>("idle");
  const [stepTitle, setStepTitle] = useState<string | null>(null);
  const [hintTitle, setHintTitle] = useState<string | null>(null);
  const [handle, setHandle] = useState<MemberHandle | null>(null);
  const planRef = useRef<HTMLElement>(null);
  const activityRef = useRef<HTMLElement>(null);
  const conversationRef = useRef<HTMLElement>(null);
  const planTabRef = useRef<HTMLButtonElement>(null);
  const activityTabRef = useRef<HTMLButtonElement>(null);
  const conversationTabRef = useRef<HTMLButtonElement>(null);
  const switched = useRef(false);
  const viewRef = useRef(view);
  viewRef.current = view;
  const status: FetchStatus = memberFetchStatus(loadState, outcome);
  const copy = memberFetchCopy(status, stepTitle, hintTitle);
  const conversationReady = status === "ready";

  function activate(next: ActivityView) {
    if (next === "conversation" && !conversationReady) {
      setView("activity");
      return;
    }
    setView(next);
  }

  function cycle(direction: 1 | -1) {
    const current = VIEWS.indexOf(view);
    let index = (current + direction + VIEWS.length) % VIEWS.length;
    if (VIEWS[index] === "conversation" && !conversationReady) {
      index = direction === 1 ? 0 : 1;
    }
    activate(VIEWS[index]);
  }

  useEffect(() => {
    if (!switched.current) {
      switched.current = true;
      return;
    }
    const node = view === "plan" ? planRef.current
      : view === "conversation" ? conversationRef.current
      : activityRef.current;
    node?.focus();
    node?.scrollIntoView({ block: "start" });
  }, [view]);

  useEffect(() => {
    if (view === "conversation" && status !== "ready") {
      setView("activity");
    }
  }, [status, view]);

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
          Start on Plan. Open the assigned step, then the conversation for that
          step. Complete privately and share only when you choose.
        </p>
        <nav aria-label="Member home" role="tablist"
          onKeyDown={event => {
            if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
            event.preventDefault();
            cycle(event.key === "ArrowRight" ? 1 : -1);
          }}>
          <button type="button" role="tab" id="member-tab-plan"
            data-member-nav="plan"
            aria-controls="member-plan"
            aria-selected={view === "plan"}
            aria-current={view === "plan" ? "page" : undefined}
            tabIndex={view === "plan" ? 0 : -1}
            ref={planTabRef}
            onClick={() => activate("plan")}>
            <Glyph label="Plan" d="M3 3.5h10v9H3z M6 2.5v2 M10 2.5v2 M3 6.5h10" />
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
            <Glyph label="Activity" d="M3 12 7 4l3 5 1.5-2.5L13 12" />
            Activity
          </button>
          <button type="button" role="tab" id="member-tab-conversation"
            data-member-nav="conversation"
            aria-controls="member-conversation"
            aria-selected={view === "conversation"}
            aria-current={view === "conversation" ? "page" : undefined}
            aria-disabled={conversationReady ? undefined : true}
            disabled={!conversationReady}
            tabIndex={view === "conversation" ? 0 : -1}
            ref={conversationTabRef}
            onClick={() => activate("conversation")}>
            <Glyph label="Conversation" d="M3 4h10v7H6l-3 3z" />
            Conversation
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
        <p className="member-chrome">
          <button type="button" data-member-return="plan" onClick={() => activate("plan")}>
            Return to plan
          </button>
        </p>
        <h2>{stepTitle ?? "Assigned activity"}</h2>
        <p>{copy}</p>
        {conversationReady ? (
          <button type="button" className="primary-action" data-member-open-conversation="true"
            onClick={() => activate("conversation")}>
            Open conversation
          </button>
        ) : (
          <button type="button" className="primary-action" data-member-open-assigned="true"
            onClick={() => handle?.openAssigned()}>
            Open assigned step
          </button>
        )}
      </section>
      <section id="member-conversation" className="member-task" tabIndex={-1}
        role="tabpanel" aria-labelledby="member-tab-conversation" aria-label="Assigned conversation"
        data-member-pane={view === "conversation" ? "active" : "idle"}
        aria-hidden={view === "conversation" ? undefined : true}
        inert={view === "conversation" ? undefined : true}
        ref={conversationRef}>
        <p className="member-chrome">
          <button type="button" data-member-return="activity" onClick={() => activate("activity")}>
            Return to activity
          </button>
          <button type="button" data-member-return="plan" onClick={() => activate("plan")}>
            Return to plan
          </button>
        </p>
        <h2>Conversation</h2>
        <p>Only the thread for the currently open assigned step.</p>
      </section>
      <div id="member-fixture-host"
        hidden={view === "plan" ? true : undefined}
        data-member-fixture={view}>
        <Ui01Fixture
          action="open"
          onHandle={setHandle}
          onLoadState={setLoadState}
          onHint={setHintTitle}
          onOpenOutcome={next => {
            setOutcome(next);
            if (next === "validated") activate("activity");
            else if (viewRef.current === "conversation") activate("activity");
          }}
          onStepChange={step => {
            setStepTitle(step?.title ?? null);
          }}
        />
      </div>
    </div>
  );
}
