import { useEffect, useRef, useState } from "preact/hooks";
import { evaluatePolicy, policies, rollout, type Policy } from "../../../packages/core/src/rollout";
import { challengeCsv } from "../../../packages/core/src/approval-comparison";
import {
  replayApproval,
  type ApprovalInput,
  type Outcome,
} from "../../../packages/core/src/approval-replay";
import { requests } from "./billing-observations";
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

const detailTitles = {
  customer: "What happened to Ada’s credit?",
  evidence: "How the two votes were counted",
  cases: "Review the 288 requests",
};

type CaseRow = ReturnType<typeof rollout>["rows"][number];

function VoteRecord({ entry, policy }: { entry: CaseRow; policy: Policy }) {
  const { input } = entry;
  const votes = replayApproval(input);
  const describe = {
    none: "Same staff on duty",
    replace: "Dana takes over from Alice",
    withdraw: "Carol loses approval rights",
    combine: "Alice also takes over Finance",
  };
  return (
    <div class="ro-record">
      <span class="ro-tag">
        Case {entry.id} / {describe[input.change]}
      </span>
      <dl>
        <div>
          <dt>First vote</dt>
          <dd>
            {input.first} · {votes.original}{" "}
            {votes.retained ? "still qualifies" : "no longer qualifies"}
          </dd>
        </div>
        <div>
          <dt>Second vote</dt>
          <dd>
            {input.second} · {votes.atReview ?? "no eligible voter"}
          </dd>
        </div>
        <div>
          <dt>On duty</dt>
          <dd>
            {votes.distinct} of 2 required votes · {votes.eligible.length} of 3 required staff
          </dd>
        </div>
        <div>
          <dt>Manager’s decision</dt>
          <dd>{input.stop ? "Block the restart" : "No objection"}</dd>
        </div>
        <div>
          <dt>{title[policy]}</dt>
          <dd>{outcome[entry.proposed]}</dd>
        </div>
        <div>
          <dt>CorpOS</dt>
          <dd>{outcome[entry.reference]}</dd>
        </div>
      </dl>
    </div>
  );
}

function Cases({ policy, current }: { policy: Policy; current: CaseRow }) {
  const rows = summaries[policy].rows;
  const [id, select] = useState(current.id);
  const entry = rows.find((item) => item.id === id) ?? current;
  const i = rows.indexOf(entry);
  return (
    <>
      <p>
        Compare any request under your rule and the on-duty rule. Your timeline above stays on case{" "}
        {current.id}.
      </p>
      <div class="ro-pager">
        <button type="button" disabled={i === 0} onClick={() => select(rows[i - 1].id)}>
          Previous
        </button>
        <select
          aria-label="Example request"
          value={entry.id}
          onChange={(e) => select(e.currentTarget.value)}
        >
          {rows.map((r) => (
            <option key={r.id} value={r.id}>
              {r.id}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={i === rows.length - 1}
          onClick={() => select(rows[i + 1].id)}
        >
          Next
        </button>
      </div>
      <div aria-live="polite">
        <VoteRecord entry={entry} policy={policy} />
      </div>
      <a
        download={"billing-" + policy + ".csv"}
        href={
          "data:text/csv;charset=utf-8," +
          encodeURIComponent(challengeCsv((input) => evaluatePolicy(input)[policy]))
        }
      >
        Download all 288 results ↓
      </a>
    </>
  );
}

export function Rollout({ view }: { view: string | null }) {
  const detail = view === "customer" || view === "evidence" || view === "cases" ? view : null;
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!detail || !panel.current) return;
    panel.current.focus({ preventScroll: true });
    panel.current.scrollIntoView({ block: "nearest" });
  }, [detail]);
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
                : "With no objection, Operations can restart billing.";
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
    "Ada’s $49 credit is missing. In CorpOS, software agents pass work between teams. People decide whether to restart billing and risk interrupting payments for every customer.";
  const responsibility =
    selected === "ran"
      ? "Operations must check that payments work after the restart."
      : selected === "stopped"
        ? "Operations must resolve the manager’s objection before trying again."
        : policy === "freeze"
          ? "The director must lift the pause before Operations can proceed."
          : "Operations must ask someone else on duty to vote.";
  const followUp = "Support still owes Ada confirmation that her credit arrived.";
  const memo = [
    "CorpOS / Billing approval exercise",
    situation,
    "Support assigns the refund to Finance. Finance asks Operations to check billing. That request alone does not authorize a restart.",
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
    responsibility + " " + followUp,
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
          <a href="#rollout?view=customer">Customer case</a>
          <a href="#rollout?view=evidence">Technical details</a>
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
          <ol class="ro-handoffs" aria-label="How agents pass the work between teams">
            <li>
              <strong>Support</strong> requests a refund
            </li>
            <li>
              <strong>Finance</strong> asks for a billing check
            </li>
            <li>
              <strong>Operations</strong> proposes a restart
            </li>
          </ol>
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
              <span class="ro-next">
                {responsibility} {followUp}
              </span>
            </p>
            <a
              class="ro-export"
              download={"billing-rollout-" + row.id + ".txt"}
              href={"data:text/plain;charset=utf-8," + encodeURIComponent(memo)}
            >
              Download decision brief ↓
            </a>
          </div>
          {detail && (
            <div
              class="ro-detail"
              id={"rollout?view=" + detail}
              ref={panel}
              tabIndex={-1}
              role="region"
              aria-labelledby="ro-detail-title"
            >
              <h2 id="ro-detail-title">{detailTitles[detail]}</h2>
              {detail === "customer" && (
                <>
                  <p>
                    At 09:05 Ada reported that the $49 charge was still on her statement. Finance
                    recorded a refund, but the team has no confirmation that her bank posted it.
                  </p>
                  <p>
                    <strong>Support</strong> should trace that payment before issuing another
                    refund. <strong>Operations</strong> should check whether other customers are
                    seeing failures. Even if both voters agree to restart billing, someone still
                    needs to confirm whether Ada received her money.
                  </p>
                </>
              )}
              {detail === "evidence" && (
                <>
                  <p>
                    CorpOS checks whether both voters still have authority when the second vote
                    arrives. Two names on the request can represent the same person. The team needs
                    two different voters among at least three eligible people. A manager can block
                    an approved restart.
                  </p>
                  <VoteRecord entry={row} policy={policy} />
                  <h3>How agents transfer responsibility</h3>
                  <p>
                    Finance delegates a service check. The Operations agent needs separate approval
                    for the restart. These six steps come from the scripted company day.
                  </p>
                  <ol class="ro-steps">
                    {requests.map((request) => (
                      <li key={request.action}>
                        <strong>
                          {request.team} · {request.action}
                        </strong>{" "}
                        <code>{request.tool}</code>
                        <br />
                        {request.evidence}
                      </li>
                    ))}
                  </ol>
                  <p>
                    This browser model uses fictional people. The test set combines six first-vote
                    labels, six second-vote labels, four staff changes and two manager decisions. It
                    never contacts a billing service.
                  </p>
                  <a href="#rollout?view=cases">Inspect all 288 requests →</a>
                </>
              )}
              {detail === "cases" && <Cases key={row.id} current={row} policy={policy} />}
              <a class="ro-return" href="#rollout">
                ↑ Return to shift timeline
              </a>
            </div>
          )}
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
            <a href="#rollout?view=cases">Review the cases →</a>
          </div>
          <footer>
            The timeline simulates a decision. No money moves and no billing service restarts. These
            examples do not measure real interruptions or losses.{" "}
            <a href="#rollout?view=evidence">Check the results</a>
          </footer>
        </main>
      </div>
    </div>
  );
}
