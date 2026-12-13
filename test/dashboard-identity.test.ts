import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "@corpos/api";
import { createCompany, exceptions, traces } from "@corpos/core";
import { eq } from "drizzle-orm";

const AUTH = {
  "content-type": "application/json",
  authorization: "Bearer secret",
};

const ENV_KEYS = [
  "DASHBOARD_API_TOKEN",
  "DASHBOARD_OPERATOR_ID",
  "DASHBOARD_TENANT_ID",
  "CORPOS_ALLOW_UNAUTHENTICATED",
  "CORPOS_MODE",
] as const;

const saved: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};

function stashEnv(): void {
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key];
  }
}

function restoreEnv(): void {
  for (const key of ENV_KEYS) {
    const value = saved[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

async function openException(
  company: Awaited<ReturnType<typeof createCompany>>,
  tenantId: string,
): Promise<string> {
  const invoked = await company.gateway.invoke(
    "comms.send_email",
    { to: "x@y.z", body: "hi" },
    {
      agentId: "agent_support",
      taskId: "t",
      contractId: "c",
      tenantId,
      originatingAuthority: "alice@corpos.local",
    },
  );
  const id = invoked.decision.approvalId;
  if (!id) throw new Error("expected HITL exception");
  return id;
}

describe("dashboard identity binding", () => {
  afterEach(() => {
    restoreEnv();
  });

  it("only replays well-formed rules and a risk tier in range", async () => {
    stashEnv();
    const company = await createCompany({ dbPath: ":memory:" });
    try {
      await company.db.insert(traces).values({
        id: "trace1",
        taskId: "task1",
        contractId: "contract1",
        stepsJson: JSON.stringify([
          { tool: "inspect", decision: { effect: "allow", reason: "test" } },
        ]),
        createdAt: new Date().toISOString(),
      });
      const app = buildApp(company);
      const replay = (body: unknown) =>
        app.request("/api/traces/task1/counterfactual", {
          method: "POST",
          headers: AUTH,
          body: JSON.stringify(body),
        });
      for (const body of [
        null,
        { rules: {} },
        { rules: [null] },
        { rules: [{ tool: "*", effect: "invalid" }] },
        { maxAutonomousRisk: -1 },
        { maxAutonomousRisk: 1.1 },
        { maxAutonomousRisk: 6 },
      ]) {
        expect((await replay(body)).status).toBe(400);
      }
      expect(await (await replay({})).json()).toMatchObject({ diffs: [{ would: "deny" }] });
      expect((await replay({ maxAutonomousRisk: 5, rules: [] })).status).toBe(200);
    } finally {
      company.close();
    }
  });

  it("requires an explicit boolean to change the kill switch", async () => {
    stashEnv();
    delete process.env.CORPOS_ALLOW_UNAUTHENTICATED;
    process.env.DASHBOARD_API_TOKEN = "secret";
    const company = await createCompany({ dbPath: ":memory:" });
    try {
      const app = buildApp(company);
      const setKill = (body: string) =>
        app.request("/api/kill", { method: "POST", headers: AUTH, body });
      expect((await setKill('{"killed":true}')).status).toBe(200);
      for (const invalid of ["{", "null", "[]", "{}", '{"killed":0}', '{"killed":"false"}']) {
        expect((await setKill(invalid)).status).toBe(400);
        const snapshot = await app.request("/api/firm");
        expect(await snapshot.json()).toMatchObject({ killed: true });
      }
      expect((await setKill('{"killed":false}')).status).toBe(200);
      expect(await (await app.request("/api/firm")).json()).toMatchObject({ killed: false });
    } finally {
      company.close();
    }
  });

  it("validates operator actions before changing exception state", async () => {
    stashEnv();
    delete process.env.CORPOS_ALLOW_UNAUTHENTICATED;
    process.env.DASHBOARD_API_TOKEN = "secret";
    process.env.DASHBOARD_TENANT_ID = "default";
    const company = await createCompany({ dbPath: ":memory:" });
    try {
      const app = buildApp(company);
      const id = await openException(company, "default");
      for (const [path, body] of [
        [`/api/exceptions/${id}/decide`, '{"decision":"approved","dissentReason":{}}'],
        [`/api/exceptions/${id}/appeal`, '{"reason":false}'],
        ["/api/governance/enforcement", "null"],
      ]) {
        expect((await app.request(path, { method: "POST", headers: AUTH, body })).status).toBe(400);
        expect((await app.request(path, { method: "POST", body })).status).toBe(401);
      }
      const [row] = await company.db.select().from(exceptions).where(eq(exceptions.id, id));
      expect(row?.state).toBe("pending");
    } finally {
      company.close();
    }
  });

  it("derives decidedBy from the token-bound operator, not the request body", async () => {
    stashEnv();
    delete process.env.CORPOS_ALLOW_UNAUTHENTICATED;
    process.env.DASHBOARD_API_TOKEN = "secret";
    process.env.DASHBOARD_OPERATOR_ID = "governor@corpos.local";
    process.env.DASHBOARD_TENANT_ID = "default";

    const company = await createCompany({ dbPath: ":memory:" });
    const app = buildApp(company, "simulation");
    const exId = await openException(company, "default");

    const res = await app.request(`/api/exceptions/${exId}/decide`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify({
        decision: "rejected",
        by: "attacker@evil.example",
        tenantId: "other-tenant",
        dissentReason: "nope",
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { decidedBy?: string; tenantId?: string };
    expect(body.decidedBy).toBe("governor@corpos.local");
    expect(body.tenantId).toBe("default");

    const row = (await company.db.select().from(exceptions).where(eq(exceptions.id, exId)))[0];
    expect(row?.decidedBy).toBe("governor@corpos.local");
    expect(row?.state).toBe("rejected");
    company.close();
  });

  it("rejects cross-tenant decide and appeal", async () => {
    stashEnv();
    delete process.env.CORPOS_ALLOW_UNAUTHENTICATED;
    process.env.DASHBOARD_API_TOKEN = "secret";
    process.env.DASHBOARD_OPERATOR_ID = "operator@dashboard";
    process.env.DASHBOARD_TENANT_ID = "default";

    const company = await createCompany({ dbPath: ":memory:" });
    const app = buildApp(company, "simulation");
    const foreignId = await openException(company, "other-tenant");

    const decide = await app.request(`/api/exceptions/${foreignId}/decide`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify({ decision: "approved", by: "default-operator" }),
    });
    expect(decide.status).toBe(403);
    const decideBody = (await decide.json()) as { error?: string };
    expect(decideBody.error).toBe("cross-tenant approval denied");

    const foreign = (
      await company.db.select().from(exceptions).where(eq(exceptions.id, foreignId))
    )[0];
    expect(foreign?.state).toBe("pending");

    await company.db
      .update(exceptions)
      .set({ state: "rejected", decidedBy: "ttl", dissentReason: "TTL expired" })
      .where(eq(exceptions.id, foreignId));

    const appeal = await app.request(`/api/exceptions/${foreignId}/appeal`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify({ by: "default-operator", reason: "please" }),
    });
    expect(appeal.status).toBe(403);

    const missing = await app.request("/api/exceptions/ex_missing/decide", {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify({ decision: "approved" }),
    });
    expect(missing.status).toBe(404);
    company.close();
  });

  it("still requires bearer when identity env is set", async () => {
    stashEnv();
    delete process.env.CORPOS_ALLOW_UNAUTHENTICATED;
    process.env.DASHBOARD_API_TOKEN = "secret";
    process.env.DASHBOARD_OPERATOR_ID = "governor@corpos.local";

    const company = await createCompany({ dbPath: ":memory:" });
    const app = buildApp(company, "simulation");
    const exId = await openException(company, "default");
    const res = await app.request(`/api/exceptions/${exId}/decide`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision: "approved" }),
    });
    expect(res.status).toBe(401);
    company.close();
  });
});
