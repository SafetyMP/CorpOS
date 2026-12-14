import type { ApprovalInput, replayApproval } from "../../../packages/core/src/approval-replay";

const repository = "https://github.com/SafetyMP/CorpOS";

export function SourceLink({ file, children }: { file?: string; children: string }) {
  return (
    <a
      href={file ? repository + "/blob/main/" + file : repository}
      target="_blank"
      rel="noopener noreferrer"
      title={(file ?? "SafetyMP/CorpOS") + " · Opens in a new tab"}
    >
      {children}
    </a>
  );
}

export function ApprovalSource({
  input,
  votes,
}: {
  input: ApprovalInput;
  votes: ReturnType<typeof replayApproval>;
}) {
  return (
    <section class="approval-source" aria-label="Source for this vote">
      <div>
        <strong>Trace the decision</strong>
        <SourceLink>SafetyMP/CorpOS ↗</SourceLink>
      </div>
      <code data-replay-input="">
        {"replayApproval({ "}
        {Object.entries(input).map(([key, value], index, entries) => (
          <span key={key}>
            {key}: <span>{JSON.stringify(value)}</span>
            {index + 1 < entries.length && ", "}
          </span>
        ))}
        {" })"}
      </code>
      <code data-replay-output="">
        <span>eligible.length = {votes.eligible.length}</span>
        {" · "}
        <span>distinct = {votes.distinct}</span>
        {" · "}
        <span>core = "{votes.core}"</span>
      </code>
      <dl>
        <div>
          <dt>Browser</dt>
          <dd>
            <SourceLink file="packages/core/src/approval-replay.ts">replayApproval</SourceLink>{" "}
            retains the first vote only if its owner still qualifies and resolves the second alias
            against the new roster.{" "}
            <SourceLink file="packages/core/src/rollout.ts">evaluatePolicy</SourceLink> compares the
            selected rule with <code>core</code>. This trial runs locally without a server or
            billing connection.
          </dd>
        </div>
        <div>
          <dt>Simulator</dt>
          <dd>
            <SourceLink file="packages/core/src/company.ts">decideException</SourceLink> counts
            unique eligible owners. After quorum,{" "}
            <SourceLink file="packages/core/src/gateway.ts">executeApproved</SourceLink> rechecks
            policy, including the stop switch.
          </dd>
        </div>
        <div>
          <dt>Test</dt>
          <dd>
            <SourceLink file="test/approval-replay.test.ts">approval-replay.test.ts</SourceLink>{" "}
            checks all 288 reference outcomes against{" "}
            <SourceLink file="scripts/replay-approval.ts">runApproval</SourceLink> in fresh
            in-memory company simulations.
          </dd>
        </div>
      </dl>
    </section>
  );
}
