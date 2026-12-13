import { buildApp } from "@corpos/api";
import { createCompany, traces } from "@corpos/core";
import fc from "fast-check";
import { expect, it } from "vitest";

async function withReplay(check: (request: (body: unknown) => Promise<Response>) => Promise<void>) {
  const company = await createCompany({ dbPath: ":memory:" });
  try {
    const app = buildApp(company, "simulation");
    await company.db.insert(traces).values({
      id: "trace",
      taskId: "synthetic-task",
      contractId: "synthetic-contract",
      createdAt: new Date().toISOString(),
      stepsJson: JSON.stringify([
        { tool: "docs.read", decision: { effect: "allow", reason: "fixture" } },
      ]),
    });
    const before = await company.db.select().from(traces);
    await check(async (body) =>
      app.request("/api/traces/synthetic-task/counterfactual", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    expect(await company.db.select().from(traces)).toEqual(before);
  } finally {
    company.close();
  }
}

it("uses the first matching replay rule at every allowed tier, without rewriting the trace", async () => {
  await withReplay(async (request) => {
    for (let maxAutonomousRisk = 0; maxAutonomousRisk <= 5; maxAutonomousRisk++) {
      for (const tool of ["docs.read", "docs.*", "*"]) {
        for (const effect of ["allow", "deny", "approve", "draft"]) {
          const rules = [
            { tool: "other.*", effect: "deny" },
            { tool, effect, reason: "first" },
            { tool: "*", effect: "draft", reason: "later" },
          ];
          const result = await request({ maxAutonomousRisk, rules });
          expect(result.status).toBe(200);
          const diff = { tool: "docs.read", did: "allow", would: effect, reason: "first" };
          expect(await result.json()).toEqual({ diffs: effect === "allow" ? [] : [diff] });
        }
      }

      const unmatched = await request({ maxAutonomousRisk, rules: [] });
      expect(unmatched.status).toBe(200);
      expect(await unmatched.json()).toMatchObject({
        diffs: [{ would: maxAutonomousRisk < 3 ? "approve" : "draft" }],
      });
    }
  });
});

it("rejects invalid tiers and malformed rules even after a matching rule", async () => {
  await withReplay(async (request) => {
    for (let i = -2; i <= 7; i++) {
      for (const tier of [i, i + 0.5, String(i), [i]]) {
        if (typeof tier === "number" && [0, 1, 2, 3, 4, 5].includes(tier)) continue;
        expect((await request({ maxAutonomousRisk: tier })).status).toBe(400);
      }
    }
    const valid = { tool: "*", effect: "draft", reason: "fixture" };
    for (const field of ["tool", "effect", "reason"]) {
      for (const value of [null, true, false, 0, [], {}]) {
        const invalid = { ...valid, [field]: value };
        for (const rules of [
          [invalid, valid],
          [valid, invalid],
        ]) {
          expect((await request({ rules })).status).toBe(400);
        }
      }
    }
  });
});

// For the fixed docs.read trace these are all matching patterns. Use this set
// as the oracle instead of calling the policy engine from its own test.
const matches = ["docs.read", "docs.read.*", "docs.*", "*"];
const rule = fc.record({
  tool: fc.oneof(fc.constantFrom(...matches), fc.string({ maxLength: 32 })),
  effect: fc.option(fc.constantFrom("allow", "deny", "approve", "draft"), { nil: undefined }),
  reason: fc.option(fc.string({ maxLength: 64 }), { nil: undefined }),
});
const rules = fc.array(rule, { maxLength: 12 });
const tier = fc.integer({ min: 0, max: 5 });

it("replays generated rule lists with first-match precedence and correct defaults", async () => {
  await withReplay(async (request) => {
    await fc.assert(
      fc.asyncProperty(rules, tier, async (candidate, maxAutonomousRisk) => {
        const first = candidate.find(({ tool }) => matches.includes(tool));
        const unmatched = maxAutonomousRisk < 3 ? "approve" : "draft";
        const would = first ? (first.effect ?? "deny") : unmatched;
        const reason = first?.reason ?? "candidate policy";
        const diffs = would === "allow" ? [] : [{ tool: "docs.read", did: "allow", would, reason }];
        const response = await request({ rules: candidate, maxAutonomousRisk });
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ diffs });
      }),
      { seed: 20261213, numRuns: 250 },
    );
  });
});

it("rejects generated malformed rules anywhere in an otherwise valid list", async () => {
  const nonString = fc.oneof(fc.boolean(), fc.integer(), fc.constant(null), fc.array(fc.string()));
  const malformed = fc.oneof(
    fc.record({ tool: nonString }),
    fc.record({ tool: fc.string(), reason: nonString }),
    fc.record({ tool: fc.string(), effect: nonString }),
    fc.record({ tool: fc.string(), effect: fc.string().map((value) => `invalid-${value}`) }),
  );
  await withReplay(async (request) => {
    await fc.assert(
      fc.asyncProperty(
        rules,
        malformed,
        rules,
        tier,
        async (before, invalid, after, maxAutonomousRisk) => {
          const response = await request({
            rules: [...before, invalid, ...after],
            maxAutonomousRisk,
          });
          expect(response.status).toBe(400);
          expect(await response.json()).toEqual({ error: "invalid replay rules" });
        },
      ),
      { seed: 20261214, numRuns: 250 },
    );
  });
});
