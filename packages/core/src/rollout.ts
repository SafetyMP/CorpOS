import { challenges } from "./approval-comparison.js";
import { replayApproval, type ApprovalInput, type Outcome } from "./approval-replay.js";

export const policies = ["labels", "ticket", "freeze", "current"] as const;
export type Policy = (typeof policies)[number];

export function evaluatePolicy(input: ApprovalInput) {
  const { labels, ticket, core } = replayApproval(input);
  return { labels, ticket, freeze: "pending", current: core } satisfies Record<Policy, Outcome>;
}

// Distinguish approval disagreements from actions that would actually run.
// Each policy sees exactly the same two votes, roster event and stop flag.
export function rollout(policy: Policy) {
  const rows = challenges.map(({ id, input }) => {
    const results = evaluatePolicy(input);
    const proposed = results[policy];
    const reference = results.current;
    return { id, input, proposed, reference };
  });
  const premature = rows.filter((r) => r.proposed !== "pending" && r.reference === "pending");
  const delayed = rows.filter((r) => r.proposed === "pending" && r.reference !== "pending");
  return {
    total: rows.length,
    premature: premature.length,
    earlyRuns: premature.filter((r) => r.proposed === "ran").length,
    delayed: delayed.length,
    blockedRuns: delayed.filter((r) => r.reference === "ran").length,
    validRuns: rows.filter((r) => r.reference === "ran" && r.proposed === "ran").length,
    rows,
  };
}
