import { useState } from "preact/hooks";
import {
  buildShiftHandoff,
  type ServiceReading,
  type ShiftEvidence,
} from "../../../packages/core/src/shift-handoff";
import { type Outcome } from "../../../packages/core/src/approval-replay";
import { Pilot } from "./BillingCase";
import { type CaseProps } from "./case-selection";

const samples = {
  missing: { scope: "missing" },
  stale: { scope: "stale", result: "within-target" },
  errors: { scope: "current", result: "above-target" },
  clear: { scope: "current", result: "within-target" },
} as const satisfies Record<string, ServiceReading>;
export type Service = keyof typeof samples;
type Props = CaseProps & {
  id: string;
  policy: string;
  decision: string;
  result: Outcome;
  votes: number;
  service: Service;
  payment: ShiftEvidence["payment"];
  changeService: (s: Service) => void;
  changePayment: (p: ShiftEvidence["payment"]) => void;
};

export function DirectorHandoff({
  id,
  policy,
  decision,
  result,
  votes,
  service,
  payment,
  changeService,
  changePayment,
  selection,
  change,
}: Props) {
  const brief = buildShiftHandoff({
    runtime: {
      review: result === "pending" ? "pending" : "approved",
      adapter:
        result === "ran"
          ? "reported-success"
          : result === "stopped"
            ? "no-success-reported"
            : "unobserved",
      votes,
    },
    service: samples[service],
    payment,
  });
  const posted = brief.credit.disposition === "notify-customer";
  const action = {
    monitor: "Payments are within target. Keep watching for new errors.",
    verify: "Check billing now. We have no current reading.",
    investigate: "Investigate the continuing payment failures.",
  }[brief.service.disposition];
  return (
    <>
      <p>
        Finance recorded a $49 refund. A restart cannot establish whether the bank posted it. Try
        changing the two reports separately.
      </p>
      <div class="ro-edit ro-checks">
        <label>
          Billing report
          <select value={service} onChange={(e) => changeService(e.currentTarget.value as Service)}>
            <option value="missing">No report</option>
            <option value="stale">Last shift looked healthy</option>
            <option value="errors">Payments still failing</option>
            <option value="clear">Payments back within target</option>
          </select>
        </label>
        <label>
          Credit report
          <select
            value={payment}
            onChange={(e) => changePayment(e.currentTarget.value as ShiftEvidence["payment"])}
          >
            <option value="ledger-only">Refund recorded only</option>
            <option value="posted-confirmed">Bank confirms credit</option>
          </select>
        </label>
      </div>
      <div class="ro-note" aria-live="polite" data-brief={id}>
        <h3>Shift brief · {id}</h3>
        <p>
          <strong>{policy}</strong> · {decision}
        </p>
        <p>
          <strong>{brief.service.owner}</strong> · {action}
        </p>
        <p>
          <strong>{brief.credit.owner}</strong> ·{" "}
          {posted
            ? "Tell Ada her credit arrived."
            : "Trace the credit before issuing another refund."}
        </p>
      </div>
      <CustomerReply key={[id, policy, service, payment].join("-")} posted={posted} />
      <details class="ro-pilot">
        <summary>Plan the next 30 days</summary>
        <Pilot selection={selection} change={change} />
      </details>
    </>
  );
}

function CustomerReply({ posted }: { posted: boolean }) {
  const [reply, selectReply] = useState<"trace" | "confirm" | null>(null);

  return (
    <>
      <fieldset class="ro-reply">
        <legend>What should Support tell Ada?</legend>
        <button type="button" aria-pressed={reply === "trace"} onClick={() => selectReply("trace")}>
          We’re tracing your credit
        </button>
        <button
          type="button"
          aria-pressed={reply === "confirm"}
          onClick={() => selectReply("confirm")}
        >
          Your credit arrived
        </button>
      </fieldset>
      {reply && (
        <p class="ro-reaction" role="status">
          {reply === "confirm"
            ? posted
              ? "Ready for Support. The bank confirms $49 reached Ada. Operations still owns the billing report."
              : "Hold that message. The bank has not confirmed the credit. Ask Payments to trace it."
            : posted
              ? "The bank has confirmed the credit. Support can give Ada a definite answer now."
              : "Ready for Support. Tell Ada the refund is on the ledger and Payments is checking when it will reach her."}{" "}
          No message is sent.
        </p>
      )}
    </>
  );
}
