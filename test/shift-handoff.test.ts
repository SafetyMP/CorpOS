import { describe, expect, it } from "vitest";
import { buildShiftHandoff } from "../packages/core/src/shift-handoff";

const initial = {
  runtime: { review: "approved", adapter: "reported-success", votes: 2 },
  service: { scope: "missing" },
  payment: "ledger-only",
} as const;

describe("billing shift handoff", () => {
  it("preserves both open obligations when only simulator success and ledger settlement are known", () => {
    expect(buildShiftHandoff(initial)).toEqual({
      review: "approved",
      votes: 2,
      adapter: "reported-success",
      service: { disposition: "verify", owner: "Billing on-call" },
      credit: { disposition: "trace-posting", owner: "Payments operations" },
    });
  });

  it.each(["missing", "stale", "other-service"] as const)(
    "does not advance the service decision with %s telemetry",
    (scope) => {
      const service = scope === "missing" ? { scope } : { scope, result: "within-target" as const };
      expect(buildShiftHandoff({ ...initial, service }).service.disposition).toBe("verify");
    },
  );

  it("changes only the supported obligation when evidence changes", () => {
    const service = { scope: "current", result: "above-target" } as const;
    const baseline = buildShiftHandoff({ ...initial, service });
    expect(baseline.service.disposition).toBe("investigate");
    const paid = buildShiftHandoff({ ...initial, service, payment: "posted-confirmed" });
    expect(paid).toEqual({
      ...baseline,
      credit: { disposition: "notify-customer", owner: "Customer support" },
    });
    expect(
      buildShiftHandoff({ ...initial, service: { ...service, result: "within-target" } }),
    ).toEqual({
      ...baseline,
      service: { ...baseline.service, disposition: "monitor" },
    });
  });
});
