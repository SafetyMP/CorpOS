import { expect, it } from "vitest";
import {
  approvalRegression,
  changes,
  replayApproval,
  voters,
  type ApprovalInput,
} from "../packages/core/src/approval-replay";
import { runApproval, checkRegression } from "../scripts/replay-approval";

const conflict: ApprovalInput = {
  first: "alice@corpos.local",
  second: "agent_support",
  change: "none",
  stop: false,
};

it("does not count an owner and her alias twice; the structured ticket agrees", () => {
  expect(replayApproval(conflict)).toMatchObject({
    labels: "ran",
    ticket: "pending",
    core: "pending",
    distinct: 1,
  });
});

it("keeps a prior vote tied to its owner after replacement even if the label is reassigned", () => {
  const input = {
    ...conflict,
    first: "agent_support",
    second: "agent_finance",
    change: "replace",
  } as const;
  expect(replayApproval(input)).toMatchObject({
    ticket: "ran",
    core: "pending",
    retained: false,
    distinct: 1,
  });
  expect(
    replayApproval({ ...input, first: "agent_finance", second: "agent_support" }),
  ).toMatchObject({ core: "ran", atReview: "dana@corpos.local" });
});

it("stops execution without undoing approval and preserves a matching control", () => {
  const input = { ...conflict, second: "agent_finance", stop: true } as const;
  expect(replayApproval(input)).toMatchObject({
    core: "stopped",
    ticket: "stopped",
    labels: "stopped",
  });
  expect(approvalRegression(input).minimal).toBeNull();
});

it("rejects unknown inputs and modified exports before running", async () => {
  const packet = approvalRegression(conflict);
  for (const patch of [
    { first: "unknown" },
    { stop: "no" },
    { change: "future" },
    { unrelated: true },
  ])
    await expect(
      checkRegression({ ...packet, full: { input: { ...conflict, ...patch } } }),
    ).rejects.toThrow();
  await expect(checkRegression({ ...packet, minimal: null })).rejects.toThrow();
});

it("reduces only redundant events and reruns the downloaded example", async () => {
  const alias = approvalRegression({ ...conflict, change: "withdraw", stop: true });
  expect(alias.minimal?.input).toEqual(conflict);
  const expired = approvalRegression({
    ...conflict,
    second: "agent_finance",
    change: "replace",
    stop: true,
  });
  expect(expired.minimal?.input).toEqual({ ...expired.full.input, stop: false });
  await checkRegression(JSON.parse(JSON.stringify(expired)));
});

for (const change of changes) {
  it(
    "matches 72 company days and minimizes approval differences for " + change,
    async () => {
      for (const first of voters)
        for (const second of voters)
          for (const stop of [false, true]) {
            const input = { first, second, change, stop };
            const { full, minimal } = approvalRegression(input);
            expect(await runApproval(input), JSON.stringify(input)).toBe(full.expected.core);
            const vector = (trial: typeof full) =>
              Object.values(trial.expected).map((x) => x !== "pending");
            if (new Set(vector(full)).size === 1) expect(minimal).toBeNull();
            else {
              if (!minimal) throw new Error("No witness");
              expect(vector(minimal)).toEqual(vector(full));
              expect(minimal.input.stop).toBe(false);
              if (minimal.input.change !== "none") {
                expect(
                  vector(approvalRegression({ ...minimal.input, change: "none" }).full),
                ).not.toEqual(vector(full));
              }
            }
          }
    },
    60_000,
  );
}
