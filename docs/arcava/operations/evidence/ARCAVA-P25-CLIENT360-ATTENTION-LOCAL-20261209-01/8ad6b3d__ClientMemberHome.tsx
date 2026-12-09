"use client";

import { Ui01Fixture } from "../ui01-fixture";

export function ClientMemberHome() {
  return (
    <div className="member-home" data-member-home="true">
      <a className="skip" href="#member-step">Skip to assigned step</a>
      <header>
        <p className="client360-kicker">One active task</p>
        <h1>Member Home</h1>
        <p className="lede">
          Open the step your coach assigned, read the current thread, complete
          it privately, and share only when you choose. This local fixture is
          not a live client identity.
        </p>
        <nav aria-label="Member home">
          <a href="/coach/journeys">Test coach workspace</a>
        </nav>
      </header>
      <section id="member-step" className="member-task" tabIndex={-1} aria-label="Assigned step">
        <Ui01Fixture action="open" />
      </section>
    </div>
  );
}
