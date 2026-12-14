import { useState } from "preact/hooks";
import { evaluatePolicy, policies, rollout, type Policy } from "../../../packages/core/src/rollout";
import { type ApprovalInput, type Outcome } from "../../../packages/core/src/approval-replay";
import "./rollout.css";

const title: Record<Policy, string> = {
  ticket: "Use the original staff list",
  freeze: "Pause every restart",
  current: "Check who’s on duty",
};
const outcome: Record<Outcome, string> = {
  pending: "Wait for approval",
  ran: "Restart billing",
  stopped: "Approved but blocked",
};
const summaries = {
  ticket: rollout("ticket"),
  freeze: rollout("freeze"),
  current: rollout("current"),
};
const next: Record<Policy, string> = {
  ticket: "Ask both teams to confirm who is still on duty when the second vote arrives.",
  freeze: "Let staff proceed when the right people agree and no manager objects.",
  current: "Try these cases with your team’s approval process before changing policy.",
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
    ? "Dana took over from Alice. Under CorpOS, only Bob’s vote still counts."
    : "Alice and Bob are both on duty. Carol is also available, so the team meets the staffing requirement.";
  const impact =
    policy === "freeze" && change
      ? "Pausing every restart would keep this request waiting even if Dana also voted yes."
      : selected === "ran" && !same
        ? "The original staff list still counts Alice’s vote, risking a payment interruption."
        : selected === "stopped" && !same
          ? "The manager prevents a restart, but the original list still gives credit for Alice’s vote."
          : selected === "pending" && !same
            ? stop
              ? "Both votes count. The manager would still prevent a restart even if the team approved it."
              : "Pausing every request delays a restart that has both votes and no objections."
            : selected === "pending"
              ? "Operations needs a new vote before it can restart billing."
              : selected === "stopped"
                ? "The manager’s decision prevents a restart even though both people agreed."
                : "Billing restarts in this example. Support still needs to check whether Ada received her credit.";
  const summary =
    policy === "ticket"
      ? counts.premature +
        " requests get approval too soon. Managers block " +
        (counts.premature - counts.earlyRuns) +
        ", leaving " +
        counts.earlyRuns +
        " restarts without enough votes."
      : policy === "freeze"
        ? counts.delayed +
          " requests have enough votes but wait for approval. Managers would block half anyway, leaving " +
          counts.blockedRuns +
          " needless delays."
        : "The team completes all " +
          counts.validRuns +
          " restarts with enough votes and no manager objection. No restart goes ahead with too few votes.";
  const situation =
    "Ada’s $49 credit hasn’t appeared. Finance asks Operations to check billing. The team proposes restarting the shared service, which could interrupt payments for every customer.";
  const memo = [
    "CorpOS / Billing approval exercise",
    situation,
    "Proposed rule — " + title[policy],
    "Example — " +
      row.id +
      " / Alice votes, " +
      (change ? "Dana replaces Alice" : "Alice stays on duty") +
      (stop ? ", manager blocks the restart" : ", no manager objection") +
      ", Bob votes",
    "Rule — " + outcome[selected],
    "CorpOS — " + outcome[results.current],
    explanation + " " + impact,
    "",
    "Across " + counts.total + " example requests",
    "Rule | Restarts without enough votes | Needless delays | Restarts with enough votes",
    ...policies.map((p) =>
      [title[p], summaries[p].earlyRuns, summaries[p].blockedRuns, summaries[p].validRuns].join(
        " | ",
      ),
    ),
    summary + " " + next[policy],
    "",
    "These examples do not measure real interruptions or losses.",
    "How to check the results — https://github.com/SafetyMP/CorpOS/blob/main/docs/guides/approval-replay.md",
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
            <span class="ro-tag">Operations director / Simulation / Case {row.id}</span>
            <h1>
              Who can restart billing<span>?</span>
            </h1>
            <p>
              {situation} <strong>Should Alice’s vote still count after her shift ends?</strong>
            </p>
          </div>
          <div class="ro-policies" role="group" aria-label="Choose your approval rule">
            {policies.map((p) => (
              <button type="button" key={p} aria-pressed={policy === p} onClick={() => choose(p)}>
                {title[p]}
              </button>
            ))}
          </div>
          <div class="ro-timeline" data-rollout={selected} data-match={String(same)}>
            <ol aria-label="Shift timeline">
              <li class={change ? "ro-off" : "ro-on"}>
                <time>15:50</time>
                <div class="ro-point" aria-hidden="true">
                  A
                </div>
                <strong>Alice votes yes</strong>
                <span>Support</span>
              </li>
              <li class={change ? "ro-off" : "ro-on"}>
                <time>16:00</time>
                <label>
                  <input
                    type="checkbox"
                    aria-label="Change shift"
                    checked={change}
                    onChange={(e) => shift(e.currentTarget.checked)}
                  />
                  <strong>Change shift</strong>
                </label>
                <span>{change ? "Dana replaces Alice" : "Alice stays on duty"}</span>
              </li>
              <li class={stop ? "ro-block" : "ro-on"}>
                <time>16:05</time>
                <label>
                  <input
                    type="checkbox"
                    aria-label="Manager blocks restart before the second vote"
                    checked={stop}
                    onChange={(e) => halt(e.currentTarget.checked)}
                  />
                  <strong>Manager blocks restart</strong>
                </label>
                <span>{stop ? "On" : "Off"}</span>
              </li>
              <li class="ro-on">
                <time>16:10</time>
                <div class="ro-point" aria-hidden="true">
                  B
                </div>
                <strong>Bob votes yes</strong>
                <span>Finance</span>
              </li>
            </ol>
            <div class="ro-result" aria-live="polite">
              <span class="ro-tag">Your policy</span>
              <svg width="54" height="54" viewBox="0 0 54 54" aria-hidden="true">
                <circle cx="27" cy="27" r="26" fill="currentColor" />
                <path
                  fill="var(--canvas)"
                  d={
                    selected === "ran"
                      ? "M21 14l20 13-20 13Z"
                      : selected === "pending"
                        ? "M17 15h7v24h-7zM30 15h7v24h-7z"
                        : "M16 16h22v22H16z"
                  }
                />
              </svg>
              <strong>{outcome[selected]}</strong>
              <span>CorpOS · {outcome[results.current]}</span>
            </div>
          </div>
          <div class="ro-brief ro-explain">
            <p aria-live="polite">
              {explanation} {impact}
            </p>
            <a
              class="ro-export"
              download={"billing-rollout-" + row.id + ".txt"}
              href={"data:text/plain;charset=utf-8," + encodeURIComponent(memo)}
            >
              Download decision brief ↓
            </a>
          </div>
          <div class="ro-scale">
            <div>
              <span class="ro-tag">Policy comparison / 288 example requests</span>
              <h2>What changes across shifts?</h2>
              <p>
                CorpOS requires at least three people on duty who can approve a restart. Two of them
                must vote yes. A manager can still block the restart even when both agree.
              </p>
            </div>
            <div class="ro-chart">
              <div class="ro-line" aria-hidden="true">
                <span>Billing restarts</span>
                <span>Too few votes</span>
                <span>Needless delays</span>
                <span>Enough votes</span>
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
                      " restarts with too few votes, " +
                      score.blockedRuns +
                      " needless delays, " +
                      score.validRuns +
                      " restarts with enough votes."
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
            <a href="#approval-check">Review the cases →</a>
          </div>
          <footer>
            Support still needs to check whether Ada received her credit. These examples do not
            measure real interruptions or losses.{" "}
            <a href="https://github.com/SafetyMP/CorpOS/blob/main/docs/guides/approval-replay.md">
              Check the results
            </a>
          </footer>
        </main>
      </div>
    </div>
  );
}
