import { useState } from "preact/hooks";
import { counterfactualReplay } from "../../../packages/core/src/counterfactual";
import { globMatch } from "../../../packages/core/src/tool-pattern";
import type { Effect } from "../../../packages/core/src/types";
import { SourceLink } from "./ApprovalSource";
import { taskTraces } from "./task-traces";

const initial = { task: 0, tool: "agent.handoff", effect: "deny" as Effect, limit: 3 };
const effects: Record<Effect, string> = {
  allow: "Allow",
  deny: "Deny",
  draft: "Stage draft",
  approve: "Require approval",
};
const patterns = [
  "*",
  "billing.*",
  ...new Set(taskTraces.flatMap((t) => t.steps.map((s) => s.tool))),
];

export function TraceLab() {
  const [candidate, update] = useState(initial);
  const { task, tool, effect, limit } = candidate;
  const { steps } = taskTraces[task];
  const diffs = counterfactualReplay(steps, {
    rules: [{ tool, effect }],
    maxAutonomousRisk: limit,
  });
  const handoff =
    diffs.find((d) => d.tool === "agent.handoff")?.would ??
    steps.find((step) => step.tool === "agent.handoff")?.decision.effect;
  return (
    <section
      class="sys-map trace-lab"
      id="saved-trace"
      aria-label="Saved task replay"
      tabIndex={-1}
    >
      <div class="sys-head">
        <h3>Would this rule interrupt the handoff?</h3>
        <button type="button" onClick={() => update(initial)}>
          Reset trace
        </button>
      </div>
      <p>
        Compare a saved simulator task against one proposed rule. No tools run.{" "}
        <SourceLink file="packages/core/src/counterfactual.ts">Replay code</SourceLink>
        {" · "}
        <SourceLink file="test/task-traces.test.ts">API parity test</SourceLink>
      </p>
      <div class="sys-demo">
        <label>
          Saved task
          <select
            value={task}
            onChange={(e) => update({ ...candidate, task: Number(e.currentTarget.value) })}
          >
            {taskTraces.map((trace, i) => (
              <option key={trace.agent} value={i}>
                {trace.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Candidate tool
          <select
            value={tool}
            onChange={(e) => update({ ...candidate, tool: e.currentTarget.value })}
          >
            {patterns.map((pattern) => (
              <option key={pattern} value={pattern}>
                {pattern === "*" ? "* · All tools" : pattern}
              </option>
            ))}
          </select>
        </label>
        <label>
          Candidate effect
          <select
            value={effect}
            onChange={(e) => update({ ...candidate, effect: e.currentTarget.value as Effect })}
          >
            {Object.entries(effects).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
        <label>
          Autonomy limit
          <select
            value={limit}
            onChange={(e) => update({ ...candidate, limit: Number(e.currentTarget.value) })}
          >
            {[0, 1, 2, 3, 4, 5].map((l) => (
              <option key={l} value={l}>
                Tier {l}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div role="status" class="trace-result">
        <strong>
          {diffs.length} of {steps.length} decisions would change
        </strong>
        {handoff && (
          <>
            {" "}
            · Handoff to {taskTraces[task].agent === "agent_finance"
              ? "Operations"
              : "Finance"} → {effects[handoff]}
          </>
        )}
        <ol>
          {steps.map((step) => {
            const diff = diffs.find((d) => d.tool === step.tool);
            const matched = globMatch(tool, step.tool);
            return (
              <li key={step.tool} data-effect={diff ? "changed" : "same"}>
                <code>{step.tool}</code>
                <strong>
                  {step.decision.effect} → {diff?.would ?? step.decision.effect}
                </strong>
                <span>
                  {matched ? "Rule match" : "Tier 3 fallback"} · {diff ? "changed" : "unchanged"}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      <p>
        Unmatched tools assume risk tier 3. A limit below 3 requires approval. At 3 or above they
        become drafts. This replay skips budgets and execution checks, so each step is compared even
        if an earlier one would stop.
      </p>
      <div class="sys-shortcuts">
        <SourceLink file="apps/console/src/task-traces.ts">Saved steps</SourceLink>
        <SourceLink file="apps/console/src/OperationsReview.tsx">Connected review</SourceLink>
        <SourceLink file="scripts/check-operations.ts">Console test</SourceLink>
      </div>
    </section>
  );
}
