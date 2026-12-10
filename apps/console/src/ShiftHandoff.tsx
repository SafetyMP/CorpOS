import { useState } from "preact/hooks";
import {
  buildShiftHandoff,
  type RestartReceipt,
  type ShiftEvidence,
  type ServiceReading,
} from "../../../packages/core/src/shift-handoff";
import captured from "./shift-receipts.generated.json";

type Trial = keyof typeof captured;
const receipts = captured as Record<Trial, RestartReceipt>; // Reproduced by the company-day test.
const trialLabels: Record<Trial, string> = {
  queued: "One eligible vote",
  stopped: "Two eligible votes; stop enabled before the second",
  ran: "Two eligible votes; adapter returned success",
};
const readings = {
  missing: { label: "No reading attached", evidence: { scope: "missing" } },
  stale: {
    label: "Within target, but from the previous shift",
    evidence: { scope: "stale", result: "within-target" },
  },
  "other-service": {
    label: "Within target, but for another service",
    evidence: { scope: "other-service", result: "within-target" },
  },
  "above-target": {
    label: "Current billing reading: above target",
    evidence: { scope: "current", result: "above-target" },
  },
  "within-target": {
    label: "Current billing reading: within target",
    evidence: { scope: "current", result: "within-target" },
  },
} as const satisfies Record<string, { label: string; evidence: ServiceReading }>;
const paymentLabels: Record<ShiftEvidence["payment"], string> = {
  "ledger-only": "Ledger settled; customer posting not confirmed",
  "posted-confirmed": "Separate posting confirmation available",
};
const reviewLabels: Record<RestartReceipt["review"], string> = {
  pending: "Awaiting second vote — authorized reviewers own that decision",
  approved: "Approval recorded — not a recovery finding",
  rejected: "Review rejected — not a recovery finding",
};
const adapterLabels: Record<RestartReceipt["adapter"], string> = {
  unobserved: "No adapter result observed",
  "no-success-reported":
    "No adapter success reported — check with the change owner before considering a retry",
  "reported-success": "Simulator adapter reported success — not evidence of service recovery",
};
const serviceActions = {
  verify: "Get a current billing service reading",
  investigate: "Continue investigating billing errors",
  monitor: "Keep billing under observation",
};
const creditActions = {
  "trace-posting": "Trace the credit posting without issuing another refund",
  "notify-customer": "Update Ada with confirmed posting",
};

export function ShiftHandoff() {
  const [trial, setTrial] = useState<Trial>("ran");
  const [reading, setReading] = useState<keyof typeof readings>("missing");
  const [payment, setPayment] = useState<ShiftEvidence["payment"]>("ledger-only");
  const input = readings[reading];
  const handoff = buildShiftHandoff({ runtime: receipts[trial], service: input.evidence, payment });
  const review = reviewLabels[handoff.review];
  const adapter = adapterLabels[handoff.adapter];
  const service = serviceActions[handoff.service.disposition];
  const credit = creditActions[handoff.credit.disposition];

  function download() {
    const note = [
      "SIMULATION ONLY — Ada’s billing case · CorpOS shift handoff v1",
      `Saved isolated trial: ${trialLabels[trial]}`,
      `Review: ${review} (${handoff.votes} eligible vote${handoff.votes === 1 ? "" : "s"})`,
      `Adapter: ${adapter}`,
      `Illustrative service evidence: ${input.label}`,
      `Service: ${handoff.service.owner} — ${service}`,
      `Illustrative credit evidence: ${paymentLabels[payment]}`,
      `Credit: ${handoff.credit.owner} — ${credit}`,
      "Do not retry the restart or issue another refund on this evidence.",
      "This note does not authorize a change, resolve an incident, or assert what caused any change in health.",
      "",
    ].join("\n");
    const url = URL.createObjectURL(new Blob([note], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "corpos-simulated-shift-note.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section id="shift-handoff" class="case-block" aria-labelledby="shift-handoff-title">
      <p class="case-kicker">Shift change · Simulation only</p>
      <h2 id="shift-handoff-title" tabIndex={-1}>
        What should the next shift do?
      </h2>
      <p>
        It is time to hand over. The restart may have run, but that does not tell you whether
        billing recovered or Ada saw her credit. Give each open question a next step and an owner.
      </p>
      <div class="shift-controls">
        <label>
          Saved restart trial
          <select value={trial} onChange={(e) => setTrial(e.currentTarget.value as Trial)}>
            {Object.entries(trialLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Illustrative service reading
          <select
            value={reading}
            onChange={(e) => setReading(e.currentTarget.value as keyof typeof readings)}
          >
            {Object.entries(readings).map(([key, value]) => (
              <option key={key} value={key}>
                {value.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Illustrative credit evidence
          <select
            value={payment}
            onChange={(e) => setPayment(e.currentTarget.value as ShiftEvidence["payment"])}
          >
            {Object.entries(paymentLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div class="case-reading" aria-live="polite">
        <h3>Incoming shift note</h3>
        <dl class="shift-note">
          <dt>Restart decision</dt>
          <dd>
            {review} ({handoff.votes} eligible {handoff.votes === 1 ? "vote" : "votes"})
          </dd>
          <dt>Action result</dt>
          <dd>{adapter}</dd>
          <dt>Billing service</dt>
          <dd>
            <b>{handoff.service.owner}</b> · {service}
          </dd>
          <dt>Ada’s credit</dt>
          <dd>
            <b>{handoff.credit.owner}</b> · {credit}
          </dd>
        </dl>
      </div>
      <p class="case-note">
        The restart rows come from separately replayed simulator trials. The readings and posting
        evidence are examples you select, not measurements produced by that simulator. A healthy
        reading is not a root-cause or closure claim.
      </p>
      <p>
        <strong>Do not retry the restart or issue another refund on this evidence.</strong>
      </p>
      <button type="button" class="case-vote" onClick={download}>
        Download shift note
      </button>
      <details>
        <summary>Compare with the current incident ticket</summary>
        <p>
          Give both shifts the same receipts and readings in a structured ticket. Compare ownerless
          follow-ups, premature closure, duplicate actions, and time to an accepted handoff. Keep
          the ticket if it preserves both obligations with less work.
        </p>
      </details>
    </section>
  );
}
