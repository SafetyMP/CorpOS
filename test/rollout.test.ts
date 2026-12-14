import { expect, it } from "vitest";
import { rollout, evaluatePolicy, policies } from "../packages/core/src/rollout";
import { sample } from "../packages/core/src/approval-handoff";

it("separates approval errors from restarts that would run", () => {
  expect(rollout("ticket")).toMatchObject({
    total: 288,
    premature: 120,
    earlyRuns: 60,
    delayed: 0,
    blockedRuns: 0,
    validRuns: 36,
  });
  expect(rollout("freeze")).toMatchObject({
    total: 288,
    premature: 0,
    earlyRuns: 0,
    delayed: 72,
    blockedRuns: 36,
    validRuns: 0,
  });
  expect(rollout("current")).toMatchObject({
    total: 288,
    premature: 0,
    earlyRuns: 0,
    delayed: 0,
    blockedRuns: 0,
    validRuns: 36,
  });
});

it("preserves comparison IDs and the stop on every paired vote history", () => {
  for (const policy of policies) {
    const { rows } = rollout(policy);
    const run =
      policy === "current"
        ? undefined
        : sample(
            policy === "labels"
              ? "Labels only"
              : policy === "ticket"
                ? "Ticket owners"
                : "Hold all",
          );
    rows.forEach((row, i) => {
      const original = run?.rows[i];
      if (original)
        expect(row).toEqual({
          id: original.id,
          input: original.input,
          proposed: original.observed,
          reference: original.expected,
        });
      const clear = evaluatePolicy({ ...row.input, stop: false })[policy];
      const stopped = evaluatePolicy({ ...row.input, stop: true })[policy];
      expect(stopped).toEqual(clear === "ran" ? "stopped" : "pending");
    });
  }
});
