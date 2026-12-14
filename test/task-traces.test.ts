import { expect, it } from "vitest";
import { buildApp } from "@corpos/api";
import { runCompanyDay, tasks, type TraceStep } from "@corpos/core";
import { taskTraces } from "../apps/console/src/task-traces";
import { counterfactualReplay } from "../packages/core/src/counterfactual";

it("matches the browser's saved decisions and proposed rules to a fresh API company day", async () => {
  const { company, result } = await runCompanyDay({ dbPath: ":memory:" });
  try {
    const api = buildApp(company, "simulation");
    const jobs = await company.db.select().from(tasks);
    for (const { agent, steps } of taskTraces) {
      const job = jobs.find(
        (t) => t.contractId === result.contractId && t.assignedTo === agent && t.state === "done",
      );
      if (!job) throw Error("Missing completed task for " + agent);
      const route = "/api/traces/" + job.id;
      const saved = await api.request(route);
      expect(saved.status).toBe(200);
      const trace = (await saved.json()) as { steps: TraceStep[] };
      expect(
        trace.steps.flatMap(({ tool, decision }) =>
          tool && decision
            ? [{ tool, decision: { effect: decision.effect, reason: decision.reason } }]
            : [],
        ),
      ).toEqual(steps);
      // The display joins changed steps by tool name within these two short traces.
      expect(new Set(steps.map((step) => step.tool)).size).toBe(steps.length);
      for (const candidate of [
        { rules: [{ tool: "*", effect: "allow" }], maxAutonomousRisk: 0 },
        { rules: [{ tool: "agent.handoff", effect: "deny" }], maxAutonomousRisk: 3 },
        { rules: [{ tool: "billing.*", effect: "approve" }], maxAutonomousRisk: 2 },
        { rules: [{ tool: "knowledge.search", effect: "draft" }], maxAutonomousRisk: 5 },
      ] as const) {
        const response = await api.request(route + "/counterfactual", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(candidate),
        });
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
          diffs: counterfactualReplay(steps, { ...candidate, rules: [...candidate.rules] }),
        });
      }
    }
  } finally {
    company.close();
  }
});
