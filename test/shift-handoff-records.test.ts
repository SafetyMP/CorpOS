import { expect, it } from "vitest";
import { recordRestartTrials } from "../scripts/record-shift-handoff";
import captured from "../apps/console/src/shift-receipts.generated.json";

it("reproduces each published receipt using the real seeded company-day path", async () => {
  const trials = await recordRestartTrials();
  expect(trials).toEqual({
    queued: { review: "pending", adapter: "unobserved", votes: 1 },
    stopped: { review: "approved", adapter: "no-success-reported", votes: 2 },
    ran: { review: "approved", adapter: "reported-success", votes: 2 },
  });
  expect(captured).toEqual(trials);
});
