import { useState } from "preact/hooks";
import { evaluatePolicy, policies, rollout, type Policy } from "../../../packages/core/src/rollout";
import { type ApprovalInput, type Outcome } from "../../../packages/core/src/approval-replay";
import "./rollout.css";

const title: Record<Policy, string> = {
  ticket: "Trust the ticket",
  freeze: "Pause every restart",
  current: "Recheck both owners",
};
const outcome: Record<Outcome, string> = {
  pending: "Wait for approval",
  ran: "Restart billing",
  stopped: "Approved, then stopped",
};
const summaries = {
  ticket: rollout("ticket"),
  freeze: rollout("freeze"),
  current: rollout("current"),
};
const next: Record<Policy, string> = {
  ticket: "Ask Engineering to recheck eligibility before counting the second vote.",
  freeze: "Give Operations a way to clear requests with two valid votes and no stop.",
  current: "Test your own approval service against these cases before a pilot.",
};

export function Rollout() {
  const [policy, choose] = useState<Policy>("ticket");
  const [change, shift] = useState(true);
  const [stop, halt] = useState(false);
  const input: ApprovalInput = {
    first: "alice@corpos.local",
    second: "agent_finance",
    change: change ? "replace" : "none",
    stop,
  };
  const results = evaluatePolicy(input);
  const selected = results[policy];
  const counts = summaries[policy];
  const row = counts.rows.find(
    (r) =>
      r.input.first === input.first &&
      r.input.second === input.second &&
      r.input.change === input.change &&
      r.input.stop === stop,
  );
  if (!row) throw Error("Billing history missing");
  const same = selected === results.current;
  const explanation = change
    ? "Alice left the roster. Dana cannot inherit her vote. Only Bob still counts."
    : "Alice and Bob are both eligible. Carol is the third available owner.";
  const impact =
    policy === "freeze" && change
      ? "A blanket pause keeps this request on hold even if a new owner votes."
      : selected === "ran" && !same
        ? "The ticket would allow a restart on one valid vote, risking a service interruption."
        : selected === "stopped" && !same
          ? "The stop prevents a run, but the ticket still records an invalid approval."
          : selected === "pending" && !same
            ? stop
              ? "The freeze hides a valid approval. The stop would still prevent a restart."
              : "The freeze delays a restart that meets the rule."
            : selected === "pending"
              ? "Operations needs a new vote before it can restart billing."
              : selected === "stopped"
                ? "The stop blocks execution even with both approvals."
                : "The simulated restart runs. Support still needs to trace Ada’s credit.";
  const summary =
    policy === "ticket"
      ? counts.premature +
        " approvals come too early. Stops catch " +
        (counts.premature - counts.earlyRuns) +
        " of them, leaving " +
        counts.earlyRuns +
        " premature restarts."
      : policy === "freeze"
        ? counts.delayed +
          " valid approvals wait. " +
          counts.blockedRuns +
          " of those restarts could have run."
        : "All " +
          counts.validRuns +
          " eligible restarts without a stop run under the reference rule.";
  const situation =
    "Ada’s $49 credit hasn’t appeared. Finance asks Operations to check billing. The team proposes restarting the shared service, which could interrupt payments for every customer.";
  const memo = [
    "CorpOS / Simulated billing rollout",
    situation,
    "Proposed rule — " + title[policy],
    "Example — " +
      row.id +
      " / Alice votes, " +
      (change ? "Dana replaces Alice" : "unchanged roster") +
      (stop ? ", stop set" : ", no stop") +
      ", Bob votes",
    "Rule — " + outcome[selected],
    "CorpOS — " + outcome[results.current],
    explanation + " " + impact,
    "",
    "Across " + counts.total + " synthetic histories",
    "Rule | Early restarts | Delayed restarts | Valid runs",
    ...policies.map((p) =>
      [title[p], summaries[p].earlyRuns, summaries[p].blockedRuns, summaries[p].validRuns].join(
        " | ",
      ),
    ),
    summary + " " + next[policy],
    "",
    "Counts describe synthetic tests only. No measured downtime or customer impact.",
    "Verification guide — https://github.com/SafetyMP/CorpOS/blob/main/docs/guides/approval-replay.md",
  ].join("\n");
  return (
    <div class="rollout" data-case-opening="corp">
      <div class="ro-wrap">
        <nav aria-label="CorpOS">
          <strong>
            <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
              <path fill="currentColor" d="M0 0h30v7H7v16h23v7H0zM12 12h18v6H12z" />
            </svg>
            CorpOS
          </strong>
          <a href="#case">Customer case</a>
          <a href="#approval">Vote replay</a>
        </nav>
        <main>
          <div class="ro-heading">
            <div>
              <span class="ro-tag">Operations director / Simulation</span>
              <h1>
                Who can
                <br /> restart billing<span>?</span>
              </h1>
            </div>
            <p>
              {situation} <strong>Should a vote still count when its owner goes off duty?</strong>
            </p>
          </div>
          <div class="ro-board">
            <div class="ro-ticket">
              <div class="ro-line">
                <h2>Billing restart</h2>
                <span class="ro-tag">Ticket {row.id}</span>
              </div>
              <ol aria-label="Shift timeline">
                <li>
                  <time>15:50</time>
                  <span aria-hidden="true">A</span>
                  <div>
                    <strong>Alice votes yes</strong>Support owner
                  </div>
                </li>
                <li>
                  <time>16:00</time>
                  <span aria-hidden="true">⇄</span>
                  <div>
                    <label>
                      <input
                        type="checkbox"
                        checked={change}
                        onChange={(e) => shift(e.currentTarget.checked)}
                      />
                      Change shift
                    </label>
                    {change ? "Dana replaces Alice" : "Alice stays on duty"}
                  </div>
                </li>
                <li>
                  <time>16:10</time>
                  <span aria-hidden="true">B</span>
                  <div>
                    <strong>Bob votes yes</strong>Finance owner
                  </div>
                </li>
              </ol>
              <label class="ro-stop">
                <input
                  type="checkbox"
                  checked={stop}
                  onChange={(e) => halt(e.currentTarget.checked)}
                />
                Set an execution stop before vote two
              </label>
            </div>
            <div class="ro-choice">
              <div class="ro-tag" id="ro-rules">
                Choose a rollout rule
              </div>
              <div class="ro-policies" role="group" aria-labelledby="ro-rules">
                {policies.map((p) => (
                  <button
                    type="button"
                    key={p}
                    aria-pressed={policy === p}
                    onClick={() => choose(p)}
                  >
                    {title[p]}
                  </button>
                ))}
              </div>
              <div aria-live="polite" data-rollout={selected} data-match={String(same)}>
                <div class="ro-line">
                  <span>Under your rule</span>
                  <strong>{outcome[selected]}</strong>
                </div>
                <div class="ro-line">
                  <span>Under CorpOS</span>
                  <strong>{outcome[results.current]}</strong>
                </div>
                <p>
                  {explanation} {impact}
                </p>
              </div>
              <a
                class="ro-export"
                download={"billing-rollout-" + row.id + ".txt"}
                href={"data:text/plain;charset=utf-8," + encodeURIComponent(memo)}
              >
                Download decision brief ↓
              </a>
            </div>
          </div>
          <div class="ro-scale">
            <div>
              <span class="ro-tag">Rollout comparison / 288 synthetic tickets</span>
              <h2>What changes across shifts?</h2>
              <p>
                CorpOS requires two distinct, eligible voters in a pool of at least three. A stop
                blocks execution after approval.
              </p>
            </div>
            <div class="ro-chart">
              <div class="ro-line" aria-hidden="true">
                <span>Restart outcomes</span>
                <span>Early</span>
                <span>Delayed</span>
                <span>Valid runs</span>
              </div>
              {policies.map((p) => {
                const score = summaries[p];
                return (
                  <button
                    type="button"
                    key={p}
                    class="ro-line"
                    aria-pressed={policy === p}
                    onClick={() => choose(p)}
                    aria-label={
                      title[p] +
                      ". " +
                      score.earlyRuns +
                      " early, " +
                      score.blockedRuns +
                      " delayed, " +
                      score.validRuns +
                      " valid runs."
                    }
                  >
                    <span>{title[p]}</span>
                    {[score.earlyRuns, score.blockedRuns, score.validRuns].map((n, i) => (
                      <span key={i}>
                        <i style={{ width: (n / summaries.ticket.earlyRuns) * 100 + "%" }} />
                        {n}
                      </span>
                    ))}
                  </button>
                );
              })}
            </div>
          </div>
          <div class="ro-brief" aria-live="polite" data-rollout-total={policy}>
            <strong>{title[policy]}</strong>
            <p>
              {summary} {next[policy]}
            </p>
            <a href="#approval-check">Compare histories →</a>
          </div>
          <footer>
            A restart cannot confirm Ada’s credit. Support still needs to trace the payment. Counts
            describe this test set only. No live service, payment or measured downtime.{" "}
            <a href="https://github.com/SafetyMP/CorpOS/blob/main/docs/guides/approval-replay.md">
              How to verify
            </a>
          </footer>
        </main>
      </div>
    </div>
  );
}
