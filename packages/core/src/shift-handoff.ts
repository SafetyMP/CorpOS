import { serviceFollowUp } from "./shift-handoff.generated.js";

export type RestartReceipt = {
  review: "pending" | "approved" | "rejected";
  adapter: "no-success-reported" | "reported-success" | "unobserved";
  votes: number;
};

export type ServiceReading =
  | { scope: "missing" }
  | { scope: "current" | "stale" | "other-service"; result: "within-target" | "above-target" };

export type ShiftEvidence = {
  runtime: RestartReceipt;
  service: ServiceReading;
  payment: "ledger-only" | "posted-confirmed";
};

/** Read-only handoff for the billing exercise, not a source or execution verifier. */
export function buildShiftHandoff(evidence: ShiftEvidence) {
  return { ...evidence.runtime, ...planFollowUp(evidence) };
}

// The receiving team can follow the payment and service even when no restart was proposed.
export function planFollowUp({ service, payment }: Pick<ShiftEvidence, "service" | "payment">) {
  const current = service.scope === "current";
  const withinTarget = service.scope !== "missing" && service.result === "within-target";
  return {
    service: {
      disposition: serviceFollowUp[current ? 1 : 0][withinTarget ? 1 : 0],
      owner: "Billing on-call",
    },
    credit:
      payment === "posted-confirmed"
        ? { disposition: "notify-customer" as const, owner: "Customer support" }
        : { disposition: "trace-posting" as const, owner: "Payments operations" },
  };
}
