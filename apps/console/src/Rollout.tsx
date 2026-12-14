import { TechnicalWorkspace } from "./SystemMap";
import { ApprovalSource, SourceLink } from "./ApprovalSource";
import { useEffect, useRef, useState } from "preact/hooks";
import { evaluatePolicy, policies, rollout, type Policy } from "../../../packages/core/src/rollout";
import { DirectorHandoff, type Service } from "./DirectorHandoff";
import { events, names, person } from "./ApprovalReplay";
import {
  replayApproval,
  voters,
  changes,
  type Change,
  type Voter,
  type ApprovalInput,
  type Outcome,
} from "../../../packages/core/src/approval-replay";
import {
  requests,
  investigationReceipt,
  serviceCaptures,
  type Investigation,
  type Capture,
} from "./billing-observations";
import { IncidentDesk } from "./IncidentDesk";
import { initial } from "./case-selection";
import "./rollout.css";

const title: Record<Policy, string> = {
  labels: "Count accounts",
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
  labels: rollout("labels"),
  ticket: rollout("ticket"),
  freeze: rollout("freeze"),
  current: rollout("current"),
};
const next: Record<Policy, string> = {
  labels: "Check whether two accounts belong to the same person before accepting both votes.",
  ticket: "Ask both teams to confirm who is still on duty when the second vote arrives.",
  freeze: "Let staff proceed when the right people agree and no manager objects.",
  current: "Try these cases with your team’s approval process before changing policy.",
};

const detailTitles = {
  customer: "What happened to Ada’s credit?",
  evidence: "Technical details · Trace and approvals",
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

function TechnicalCheck({ entry, policy }: { entry: CaseRow; policy: Policy }) {
  const [trial, setTrial] = useState(entry.input);
  const results = evaluatePolicy(trial);
  const votes = replayApproval(trial);
  const matched = summaries[policy].rows.find(
    (entry) =>
      entry.input.first === trial.first &&
      entry.input.second === trial.second &&
      entry.input.stop === trial.stop &&
      entry.input.change === trial.change,
  );
  if (!matched) throw Error("Invalid trial");
  return (
    <div class="ro-note">
      <h3 tabIndex={-1} id="corp-trial">
        Technical check · test another vote
      </h3>
      <p>
        Change the second account or the manager’s decision in this copy. The director’s case{" "}
        {entry.id} stays unchanged.
      </p>
      <div class="ro-edit ro-checks">
        <label>
          Test second vote
          <select
            value={trial.second}
            onChange={(event) => setTrial({ ...trial, second: event.currentTarget.value as Voter })}
          >
            {voters.map((id) => (
              <option key={id} value={id}>
                {names[id]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Test manager decision
          <select
            value={trial.stop ? "block" : "clear"}
            onChange={(event) =>
              setTrial({ ...trial, stop: event.currentTarget.value === "block" })
            }
          >
            <option value="block">Block restart</option>
            <option value="clear">No objection</option>
          </select>
        </label>
        <button type="button" onClick={() => setTrial(entry.input)}>
          Restore original votes
        </button>
      </div>
      <div aria-live="polite" data-trial={matched.id}>
        <p>
          <strong>Trial {matched.id}</strong> · {person(votes.original)}{" "}
          {votes.retained ? "still qualifies" : "is no longer on duty"} · {names[trial.second]} →{" "}
          {person(votes.atReview)} · {votes.distinct} distinct eligible{" "}
          {votes.distinct === 1 ? "vote" : "votes"}
        </p>
        <p>
          {title[policy]} → {outcome[results[policy]]} · CorpOS → {outcome[results.current]}
        </p>
        <p>
          {votes.eligible.length < 3
            ? "Too few people remain on duty."
            : votes.distinct < 2
              ? "Two independent votes are required."
              : trial.stop
                ? "Two voters qualify, but the manager prevents the restart."
                : "Both voters qualify and no one blocked the restart."}
        </p>
      </div>
      <ApprovalSource input={trial} votes={votes} />
    </div>
  );
}

function Cases({
  policy,
  current: entry,
  apply,
}: {
  policy: Policy;
  current: CaseRow;
  apply: (value: ApprovalInput) => void;
}) {
  const rows = summaries[policy].rows;
  const i = rows.indexOf(entry);
  function select(id: string) {
    const target = rows.find((item) => item.id === id);
    if (target) apply(target.input);
  }
  return (
    <>
      <p>
        Selecting a request changes the timeline, both votes and the shift brief. Change the
        staffing or the manager’s decision to test a different outcome.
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
      <a href="#rollout">Edit case {entry.id} on the timeline ↑</a>
    </>
  );
}

export function Rollout({ view, caseId }: { view: string | null; caseId: string | null }) {
  const detail = view === "customer" || view === "evidence" || view === "cases" ? view : null;
  const panel = useRef<HTMLDivElement>(null);
  const assignment = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!detail || !panel.current) return;
    panel.current.focus({ preventScroll: true });
    panel.current.scrollIntoView({ block: "nearest" });
  }, [detail]);
  const [plan, setPlan] = useState(initial);
  const [policy, choose] = useState<Policy>("ticket");
  const [input, setInput] = useState<ApprovalInput>(
    () =>
      summaries.ticket.rows.find((r) => r.id === caseId)?.input ?? {
        first: "alice@corpos.local",
        second: "agent_finance",
        change: "replace",
        stop: false,
      },
  );
  const [service, changeService] = useState<Service>("missing");
  const [payment, changePayment] = useState<"ledger-only" | "posted-confirmed">("ledger-only");
  function apply(nextInput: ApprovalInput) {
    if (nextInput !== input) {
      changeService("missing");
      changePayment("ledger-only");
    }
    setInput(nextInput);
  }
  const { first, second, change, stop } = input;
  const results = evaluatePolicy(input);
  const votes = replayApproval(input);
  const selected = results[policy];
  const counts = summaries[policy];
  const row = counts.rows.find(
    (r) =>
      r.input.first === first &&
      r.input.second === second &&
      r.input.change === change &&
      r.input.stop === stop,
  );
  if (!row) throw Error("Billing history missing");
  const same = selected === results.current;
  const tooSmall = votes.eligible.length < 3;
  const firstOwner = person(votes.original),
    secondOwner = person(votes.atReview);
  const explanation = tooSmall
    ? "Only " + votes.eligible.length + " eligible people remain. The team needs at least three."
    : !votes.retained
      ? firstOwner + " went off duty. The replacement cannot inherit that vote."
      : !votes.atReview
        ? "The second voter is no longer eligible."
        : votes.distinct < 2
          ? "One person voted twice. " + firstOwner + " owns both votes."
          : firstOwner + " and " + secondOwner + " both qualify. Two different people voted.";
  const impact = !same
    ? selected === "pending"
      ? "The blanket pause delays a valid approval, even when both people are on duty."
      : selected === "stopped"
        ? "The manager blocks a restart that your rule approved too soon."
        : "The proposed restart risks interrupting payments for everyone. CorpOS keeps billing running until the staffing and voting rules are met."
    : selected === "pending"
      ? "The request stays open."
      : selected === "stopped"
        ? "The manager blocks the restart after approval."
        : "Operations can restart billing.";
  const summary =
    policy === "ticket" || policy === "labels"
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
  const [capture, setCapture] = useState<Capture>("B");
  const [route, setRoute] = useState<Investigation | null>(
    caseId || detail === "evidence" || detail === "cases" ? "incident" : null,
  );
  function changeReport(value: Capture) {
    if (value === capture) return;
    setCapture(value);
    changeService("missing");
    changePayment("ledger-only");
  }
  const investigative = route === "incident";
  const receipt = investigationReceipt(route, capture);
  const report =
    "Report " +
    capture +
    " · " +
    serviceCaptures[capture][2] +
    " of the last 100 billing requests failed for other customers.";
  const consequence = investigative
    ? capture === "B"
      ? "Operations owns the surge in failed payments. A restart could clear stalled requests. Check for a backlog first. Ada still needs a separate credit trace."
      : "Failures are in the usual range. A restart could interrupt everyone’s payments without helping Ada. Compare the cost of tracing one credit."
    : capture === "A"
      ? "The current failure rate is typical. Payments can trace the original $49 without interrupting the service."
      : "The credit gets attention, but no one owns the rise in billing failures. Other customers may still be unable to pay.";
  const context =
    "At 15:40 · " + report + " " + (receipt ? consequence : "No team has been assigned yet.");
  const responsibility =
    results.current === "ran"
      ? "Under CorpOS, Operations must check payments after any restart."
      : results.current === "stopped"
        ? "Operations must resolve the manager’s objection before trying again."
        : tooSmall
          ? "Restore the team to at least three eligible people before voting."
          : "Ask another person on duty to approve the restart.";
  const followUp =
    payment === "posted-confirmed"
      ? "Support can confirm Ada’s credit."
      : "Support still owes Ada confirmation that her credit arrived.";
  const ownerOptions = (slot: "first" | "second") => (
    <label>
      {slot === "first" ? "First vote" : "Second vote"}
      <select
        aria-label={slot === "first" ? "First vote" : "Second vote"}
        value={input[slot]}
        onChange={(e) => apply({ ...input, [slot]: e.currentTarget.value as Voter })}
      >
        {voters.map((v) => (
          <option key={v} value={v}>
            {names[v]}
          </option>
        ))}
      </select>
    </label>
  );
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
          <a
            href="#rollout?view=customer"
            aria-current={detail === "customer" ? "location" : undefined}
          >
            Customer case
          </a>
          <a
            href="#rollout?view=evidence"
            aria-current={detail === "evidence" ? "location" : undefined}
          >
            Technical details
          </a>
        </nav>
        <main>
          <div class="ro-heading">
            <span class="ro-tag">Operations director / Fictional shift</span>
            <h1>
              One missing credit or a billing failure<span>?</span>
            </h1>
            <p>
              Finance recorded Ada’s $49 refund. She still can’t see it. The same service handles
              credits and payments. Restarting it could interrupt every customer at checkout.
              <strong> Who needs to act before the shift ends?</strong>
            </p>
          </div>
          <IncidentDesk
            capture={capture}
            route={route}
            changeReport={changeReport}
            decide={(value) => {
              setRoute(value);
              requestAnimationFrame(() => assignment.current?.scrollIntoView({ block: "start" }));
            }}
          />
          {receipt && (
            <div ref={assignment} class="incident-action" data-route={route} aria-live="polite">
              <div>
                <span class="ro-tag">Assigned to {receipt.owner}</span>
                <h2>{investigative ? "Review the restart request" : "No restart requested"}</h2>
                <p>{consequence}</p>
                {investigative ? (
                  <p>
                    Software agents can pass a billing check from Finance to Operations. The current
                    ticket keeps the original staff list. CorpOS asks whether the people who voted
                    still have a say.
                  </p>
                ) : (
                  <p>Check the original refund with the bank. {followUp}</p>
                )}
              </div>
              {!investigative && <a href="#rollout?view=customer">Brief the next shift →</a>}
            </div>
          )}
          {investigative && (
            <>
              <h2 class="incident-vote">
                Who can restart billing? <span class="ro-tag">Case {row.id}</span>
              </h2>
              <div class="ro-policies" role="group" aria-label="Choose your approval rule">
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
              <div class="ro-edit">
                {ownerOptions("first")}
                <label>
                  Between votes
                  <select
                    value={change}
                    onChange={(e) => apply({ ...input, change: e.currentTarget.value as Change })}
                  >
                    {changes.map((key) => (
                      <option key={key} value={key}>
                        {events[key]}
                      </option>
                    ))}
                  </select>
                </label>
                {ownerOptions("second")}
                <button
                  type="button"
                  onClick={() => {
                    choose("labels");
                    apply({
                      first: "alice@corpos.local",
                      second: "agent_support",
                      stop: false,
                      change: "none",
                    });
                  }}
                >
                  Try one person twice
                </button>
              </div>
              <div
                data-history={row.id}
                class="ro-timeline"
                data-rollout={selected}
                data-match={String(same)}
              >
                <ol aria-label="Shift timeline">
                  <li class={change !== "none" ? "ro-off" : "ro-on"}>
                    <time>15:50</time>
                    <div class="ro-point" aria-hidden="true">
                      {firstOwner[0]}
                    </div>
                    <strong>{names[first]}</strong>
                    <span>{firstOwner} votes yes</span>
                  </li>
                  <li class={change !== "none" ? "ro-off" : "ro-on"}>
                    <time>16:00</time>
                    <label>
                      <input
                        type="checkbox"
                        aria-label="Change shift"
                        checked={change !== "none"}
                        onChange={(e) =>
                          apply({ ...input, change: e.currentTarget.checked ? "replace" : "none" })
                        }
                      />
                      <strong>Change shift</strong>
                    </label>
                    <span>{events[change]}</span>
                  </li>
                  <li class={stop ? "ro-block" : "ro-on"}>
                    <time>16:05</time>
                    <label>
                      <input
                        type="checkbox"
                        aria-label="Manager blocks restart before the second vote"
                        checked={stop}
                        onChange={(e) => apply({ ...input, stop: e.currentTarget.checked })}
                      />
                      <strong>Manager blocks restart</strong>
                    </label>
                    <span>{stop ? "On" : "Off"}</span>
                  </li>
                  <li class="ro-on">
                    <time>16:10</time>
                    <div class="ro-point" aria-hidden="true">
                      {votes.atReview ? secondOwner[0] : "–"}
                    </div>
                    <strong>{names[second]}</strong>
                    <span>{votes.atReview ? secondOwner + " votes yes" : "No eligible voter"}</span>
                  </li>
                </ol>
                <div class="ro-result" aria-live="polite">
                  <div data-proposed={selected}>
                    <span class="ro-tag">Proposed rule</span>
                    <strong>{outcome[selected]}</strong>
                  </div>
                  <div data-safeguard={results.current}>
                    <span class="ro-tag">CorpOS safeguard</span>
                    <strong>{outcome[results.current]}</strong>
                  </div>
                </div>
              </div>
              <div class="ro-brief ro-explain">
                <p aria-live="polite">
                  <strong>{same ? "Rules agree." : "Rules disagree."}</strong> {explanation}{" "}
                  {impact}
                  <span class="ro-next">
                    {responsibility} {followUp}
                  </span>
                </p>
                <div class="ro-branch">
                  <a href="#rollout?view=customer">Brief the next shift →</a>
                  <a href="#rollout?view=evidence">Technical check →</a>
                </div>
              </div>
            </>
          )}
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
                <DirectorHandoff
                  selection={plan}
                  change={(patch) => setPlan({ ...plan, ...patch })}
                  id={investigative ? row.id : route === "payments" ? "Credit trace" : "Unassigned"}
                  policy={investigative ? title[policy] : "No restart requested"}
                  context={context}
                  decision={
                    !investigative
                      ? receipt
                        ? "Ask Payments to check the original refund with the bank."
                        : "Choose the first team to investigate."
                      : outcome[selected] +
                        " · " +
                        names[first] +
                        " and " +
                        names[second] +
                        " · " +
                        explanation +
                        " " +
                        impact
                  }
                  service={service}
                  payment={payment}
                  changeService={changeService}
                  changePayment={changePayment}
                />
              )}
              {detail === "evidence" && (
                <>
                  <TechnicalWorkspace>
                    {!investigative && (
                      <p>
                        Compare a hypothetical restart below. It does not change your team’s
                        assignment.
                      </p>
                    )}
                    <p>
                      CorpOS checks whether both voters still have authority when the second vote
                      arrives. Two names on the request can represent the same person. The team
                      needs two different voters among at least three eligible people. A manager can
                      block an approved restart.
                    </p>
                    <TechnicalCheck key={row.id} entry={row} policy={policy} />
                  </TechnicalWorkspace>
                  <VoteRecord entry={row} policy={policy} />
                  <h3>How agents transfer responsibility</h3>
                  <p>
                    Finance delegates a service check. The Operations agent needs separate approval
                    for the restart. The{" "}
                    <SourceLink file="apps/console/src/billing-observations.ts">
                      browser fixture
                    </SourceLink>{" "}
                    reconstructs six requests from the{" "}
                    <SourceLink file="packages/core/src/company-day.ts">
                      company-day script
                    </SourceLink>
                    .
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
              {detail === "cases" && (
                <Cases
                  apply={(value) => {
                    apply(value);
                    setRoute("incident");
                  }}
                  current={row}
                  policy={policy}
                />
              )}
              <a class="ro-return" href="#rollout">
                {investigative ? "↑ Return to shift timeline" : "↑ Return to billing reports"}
              </a>
            </div>
          )}
          {investigative && (
            <>
              <div class="ro-scale">
                <div>
                  <span class="ro-tag">Policy comparison / 288 example requests</span>
                  <h2>What changes across shifts?</h2>
                  <p>
                    CorpOS requires at least three people on duty who can approve a restart. Two of
                    them must vote yes. A manager can still block the restart even when both agree.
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
                            <i style={{ width: (n / summaries.labels.earlyRuns) * 100 + "%" }} />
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
            </>
          )}
          {receipt && (
            <div class="incident-review">
              <h2>Would a checklist do the job?</h2>
              <p>
                Have the duty lead compare these same cases with a ticket that names the current
                voters and the person calling Ada. Count premature restarts, needless delays and
                credits Support actually confirms. Keep the checklist if it does as well with less
                staff time.
              </p>
              <a
                href="https://github.com/SafetyMP/SafetyMP/blob/main/docs/lessons/corp.md"
                target="_blank"
                rel="noopener noreferrer"
              >
                SafetyMP · Who keeps the authority when a shift changes?
              </a>
            </div>
          )}
          <footer>
            The timeline simulates a decision. No money moves and no billing service restarts. These
            examples do not measure real interruptions or losses.{" "}
            {receipt && <a href="#rollout?view=evidence">Check the results</a>}
          </footer>
        </main>
      </div>
    </div>
  );
}
