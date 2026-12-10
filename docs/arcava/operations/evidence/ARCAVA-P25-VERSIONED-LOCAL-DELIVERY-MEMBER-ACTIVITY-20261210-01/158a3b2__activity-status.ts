export type FetchStatus =
  | "idle"
  | "loading"
  | "ready"
  | "empty"
  | "error"
  | "denied"
  | "unavailable";

export type ActivityView = "plan" | "activity";

export type AssignmentNotice =
  | { kind: "unknown" }
  | { kind: "bound" }
  | { kind: "assigned"; assignmentId: string };

export type LoadState = "loading" | "ready" | "error";

export function memberFetchStatus(loadState: LoadState, hasStep: boolean): FetchStatus {
  if (loadState === "loading") return "loading";
  if (loadState === "error") return "error";
  if (!hasStep) return "empty";
  return "ready";
}

export function memberFetchCopy(status: FetchStatus, stepTitle: string | null): string {
  switch (status) {
    case "loading":
      return "The assigned step is still loading.";
    case "error":
      return "This step is not available.";
    case "empty":
      return "No assigned step is open. Open the step your coach assigned.";
    case "denied":
      return "That activity is not available for this session.";
    case "unavailable":
      return "Current activity could not be loaded.";
    case "ready":
      return stepTitle ? "Current activity: " + stepTitle : "Assigned step is open.";
    default:
      return "Checking the assigned step.";
  }
}
