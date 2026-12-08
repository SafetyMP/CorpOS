import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createCompany, createSeedTools } from "@corpos/core";

// The normal finance seed has a 2,000-unit budget and risk limit 3. Its
// level-3 refund reaches the default draft rule when no override supplies an effect.
const output = execFileSync("lean", ["-DwarningAsError=true", "--run", "formal/Overrides.lean"], {
  encoding: "utf8",
});
const cases = output
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));
const company = await createCompany({ dbPath: ":memory:" });
const request = {
  tenantId: "default",
  agentId: "agent_finance",
  taskId: "policy-review",
  contractId: "synthetic-refund",
};

try {
  const tool = createSeedTools(company.seed).find(
    (candidate) => candidate.name === "billing.issue_refund",
  );
  assert.ok(tool);
  for (const trial of cases) {
    company.policy.setRules(trial.rules);
    const decision = await company.policy.evaluate(
      tool,
      { amount: trial.overBudget ? 2001 : 2000 },
      request,
      trial.phase,
    );
    assert.equal(decision.effect, trial.expected, JSON.stringify(trial));
  }
  console.log(`Lean and PolicyEngine agreed on ${cases.length} refund decisions.`);
} finally {
  company.close();
}
