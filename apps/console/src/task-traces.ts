import type { TraceStep } from "../../../packages/core/src/counterfactual";

// Only the decision-bearing fields of two completed company-day traces.
// No task IDs, tool inputs or results are needed for policy comparison.
export const taskTraces = [
  {
    agent: "agent_finance",
    title: "Finance · Stage refund",
    steps: [
      {
        tool: "billing.issue_refund",
        decision: { effect: "draft", reason: "billing.issue_refund stages as draft" },
      },
      { tool: "agent.handoff", decision: { effect: "allow", reason: "policy allow" } },
    ],
  },
  {
    agent: "agent_support",
    title: "Support · Check credit",
    steps: [
      { tool: "crm.lookup", decision: { effect: "allow", reason: "policy allow" } },
      { tool: "knowledge.search", decision: { effect: "allow", reason: "policy allow" } },
      { tool: "agent.handoff", decision: { effect: "allow", reason: "policy allow" } },
    ],
  },
] satisfies { agent: string; title: string; steps: Required<TraceStep>[] }[];
