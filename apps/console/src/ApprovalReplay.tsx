import { useState } from "preact/hooks";
import {
  approvalRegression,
  replayApproval,
  voters,
  changes,
  type ApprovalInput,
  type Voter,
  type Change,
  type Outcome,
} from "../../../packages/core/src/approval-replay";
import "./approval-replay.css";

const initial: ApprovalInput = {
  first: "alice@corpos.local",
  second: "agent_support",
  change: "none",
  stop: false,
};
const presets: Record<string, ApprovalInput> = {
  "One owner": initial,
  "Two owners": { ...initial, second: "agent_finance" },
  "Shift change": { ...initial, second: "agent_finance", change: "replace" },
  "Execution stop": { ...initial, second: "agent_finance", stop: true },
};
export const names: Record<Voter, string> = {
  "alice@corpos.local": "Alice",
  "bob@corpos.local": "Bob",
  "carol@corpos.local": "Carol",
  agent_support: "Support ID",
  agent_finance: "Finance ID",
  agent_ops: "Ops ID",
};
export const events: Record<Change, string> = {
  none: "Keep original roster",
  replace: "Dana takes over Support",
  withdraw: "Carol loses approval rights",
  combine: "Alice also owns Finance",
};
export const status: Record<Outcome, string> = {
  pending: "Waiting",
  stopped: "Stopped",
  ran: "Simulated run",
};

function person(id: string | null | undefined) {
  if (!id) return "Ineligible";
  const name = id.split("@")[0];
  return name[0].toUpperCase() + name.slice(1);
}

export function download(input: ApprovalInput) {
  const data = JSON.stringify(approvalRegression(input), null, 2);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  link.download = "corpos-approval.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function advice(r: ReturnType<typeof replayApproval>) {
  if (r.eligible.length < 3)
    return [
      "Restore the roster",
      "The policy owner needs three eligible people before a restart can proceed.",
    ];
  if (!r.atReview && !r.retained)
    return [
      "Replace both votes",
      "The duty lead needs two votes from the current roster. Neither vote belongs to an eligible owner.",
    ];
  if (!r.atReview)
    return [
      "Replace the second vote",
      "The duty lead must request a vote from someone currently eligible.",
    ];
  if (!r.retained)
    return [
      "Replace the first vote",
      "The duty lead needs a new reviewer. A shift change cannot transfer the previous owner’s approval.",
    ];
  if (r.distinct < 2)
    return [
      "One person voted twice",
      "The duty lead needs another eligible owner. Both votes belong to " +
        person(r.original) +
        ".",
    ];
  if (r.core === "stopped")
    return [
      "Approved, then stopped",
      "The change owner must check the stop. Both votes count, but the gateway blocked the simulated restart.",
    ];
  return [
    "Restart simulated",
    "Billing on-call needs a fresh reading to check recovery. Payments still needs evidence that Ada received her credit.",
  ];
}

export function ApprovalReplay() {
  const [input, set] = useState(initial);
  const r = replayApproval(input);
  const [title, next] = advice(r);
  const minimal = approvalRegression(input).minimal;
  const rows = [
    ["labels", "Ticket labels", "Count distinct IDs."],
    ["ticket", "Ticket owners", "Resolve IDs on the opening roster."],
    ["core", "CorpOS", "Recheck owners and pool at vote two."],
  ] as const;
  return (
    <article class="approval-lab" aria-labelledby="approval-title">
      <header class="case-header" data-case-opening="corp">
        <p class="case-kicker">Billing restart · Simulation</p>
        <h1 id="approval-title">Two votes. How many people?</h1>
        <p>
          Ada still sees a $49 charge. Operations wants to restart the billing service every
          customer relies on. You’re the duty lead. Do the two votes on the ticket authorize that
          restart?
        </p>
        <p>
          Try <strong>Two owners</strong>, then <strong>Shift change</strong>. Which approvals still
          count? <a href="#approval-check">Compare 288 histories</a>
        </p>
      </header>
      <div class="approval-presets" role="group" aria-label="Try a history">
        {Object.entries(presets).map(([label, preset]) => (
          <button
            key={label}
            type="button"
            aria-pressed={
              preset.first === input.first &&
              preset.second === input.second &&
              preset.change === input.change &&
              preset.stop === input.stop
            }
            onClick={() => set(preset)}
          >
            {label}
          </button>
        ))}
      </div>
      <div class="approval-summary">
        <span role="status">
          {title} · {status[r.core]}
        </span>
        <button
          type="button"
          aria-controls="approval-details"
          onClick={() => document.getElementById("approval-details")?.focus()}
        >
          See evidence ↓
        </button>
      </div>
      <div class="approval-layout">
        <div class="approval-editor">
          <h2>Replay the ticket</h2>
          <p>Two different owners must vote. At least three people must remain eligible.</p>
          <div class="approval-controls shift-controls">
            <label>
              First vote
              <select
                aria-label="First vote"
                value={input.first}
                onChange={(e) => set({ ...input, first: e.currentTarget.value as Voter })}
              >
                {voters.map((v) => (
                  <option key={v} value={v}>
                    {names[v]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Between votes
              <select
                aria-label="Between votes"
                value={input.change}
                onChange={(e) => set({ ...input, change: e.currentTarget.value as Change })}
              >
                {changes.map((k) => (
                  <option key={k} value={k}>
                    {events[k]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Second vote
              <select
                aria-label="Second vote"
                value={input.second}
                onChange={(e) => set({ ...input, second: e.currentTarget.value as Voter })}
              >
                {voters.map((v) => (
                  <option key={v} value={v}>
                    {names[v]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label class="approval-stop">
            <input
              type="checkbox"
              checked={input.stop}
              onChange={(e) => set({ ...input, stop: e.currentTarget.checked })}
            />
            Stop before execution
          </label>
          <table class="approval-roster">
            <caption>Eligible roster · {r.eligible.length} of 3 required</caption>
            <thead>
              <tr>
                <th>Vote label</th>
                <th>At opening</th>
                <th>At review</th>
              </tr>
            </thead>
            <tbody>
              {(["agent_support", "agent_finance", "agent_ops"] as const).map((role, i) => {
                const before = ["Alice", "Bob", "Carol"][i],
                  after = person(r.current[role]);
                return (
                  <tr key={role}>
                    <th scope="row">{names[role]}</th>
                    <td>{before}</td>
                    <td data-changed={before !== after}>{after}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div
          id="approval-details"
          tabIndex={-1}
          class="approval-findings"
          aria-live="polite"
          aria-atomic="true"
        >
          <div class="approval-trace">
            <div>
              <small>01 · {names[input.first]}</small>
              <strong>{person(r.original)}</strong>
              {!r.retained && <small>Left roster</small>}
            </div>
            <div>
              <small>02 · {names[input.second]}</small>
              <strong>{person(r.atReview)}</strong>
            </div>
          </div>
          <div class="approval-result" data-state={r.core}>
            <h2>{title}</h2>
            <p>{next}</p>
          </div>
          <dl>
            {rows.map(([key, name, rule]) => (
              <div key={key} data-approval={key} data-outcome={r[key]}>
                <dt>
                  {name}
                  <small>{rule}</small>
                </dt>
                <dd>{status[r[key]]}</dd>
              </div>
            ))}
          </dl>
          <p class="approval-note">
            {r.core === "pending"
              ? "Approval pending · Gateway not reached."
              : r.core === "stopped"
                ? "Approved · No adapter success."
                : "Approved · Adapter reported success."}{" "}
            Recovery unverified.
          </p>
        </div>
      </div>
      <div class="approval-export">
        <div>
          <b>{minimal ? "Smallest approval disagreement" : "Matching control"}</b>
          <p>
            {minimal
              ? (minimal.input.change === "none"
                  ? "The two votes alone reproduce the split."
                  : "Keep the roster change and both votes to reproduce the split.") +
                " The reduced example omits any execution stop."
              : "All three methods agree on this history. Save it as a regression check."}
          </p>
        </div>
        <button type="button" class="case-vote" onClick={() => download(input)}>
          Download regression
        </button>
      </div>
      <details>
        <summary>How to verify this result</summary>
        <p>
          All three methods honor the same stop after approval. Only CorpOS checks the current
          roster here. A ticket workflow that checks the same rules can agree throughout.
        </p>
        <p>
          The browser models a synthetic request locally. After setup, run{" "}
          <code>corepack npm run replay:approval -- corpos-approval.json</code> from the repository
          with your download. The command checks the expected outcomes against an isolated simulator
          and never contacts the billing service.
        </p>
        <a href="https://github.com/SafetyMP/CorpOS/blob/main/docs/guides/approval-replay.md">
          Replay protocol and limits
        </a>
      </details>
    </article>
  );
}
