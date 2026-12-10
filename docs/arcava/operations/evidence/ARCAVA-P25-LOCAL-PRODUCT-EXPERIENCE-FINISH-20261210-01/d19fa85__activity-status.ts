export type FetchStatus =
  | "idle"
  | "loading"
  | "ready"
  | "empty"
  | "error"
  | "denied"
  | "unavailable";

export type ActivityView = "plan" | "activity" | "conversation";

export type OpenOutcome = "idle" | "validated" | "empty" | "denied" | "unavailable" | "timeout";

export type AssignmentNotice = {
  binding: "unknown" | "bound" | "assigned";
  receiptId?: string;
};

export type LoadState = "loading" | "ready" | "error";

export function memberFetchStatus(loadState: LoadState, outcome: OpenOutcome): FetchStatus {
  if (loadState === "loading") return "loading";
  if (loadState === "error") return "error";
  if (outcome === "validated") return "ready";
  if (outcome === "denied") return "denied";
  if (outcome === "unavailable" || outcome === "timeout") return "unavailable";
  if (outcome === "empty") return "empty";
  return "idle";
}

export function memberFetchCopy(status: FetchStatus, stepTitle: string | null, hintTitle: string | null): string {
  switch (status) {
    case "loading":
      return "The assigned step is still loading.";
    case "error":
      return "This step is not available.";
    case "empty":
      return hintTitle
        ? "Local hint only: “" + hintTitle + "”. Open the assigned step to read the current activity."
        : "No assigned step is open. Open the step your coach assigned.";
    case "denied":
      return "That activity is not available for this session.";
    case "unavailable":
      return "Current activity could not be loaded.";
    case "ready":
      return stepTitle ? "Current activity: " + stepTitle : "Assigned step is open.";
    default:
      return hintTitle
        ? "Local hint only: “" + hintTitle + "”. Open the assigned step to confirm."
        : "Checking the assigned step.";
  }
}
