import type { InArgs, InStatement } from "@libsql/client";
import { describe, expect, it, vi } from "vitest";
import {
  appealException,
  auditChain,
  createCompany,
  decideException,
  deliberationEntries,
  elicitViaException,
  expireExceptionTtl,
  Orchestrator,
  SimulationProvider,
  tc,
  transparencyRecords,
} from "@corpos/core";
import { eq } from "drizzle-orm";
import { agents, exceptions, tasks } from "@corpos/core";

describe("r3 firm governance", () => {
  it("quorum policy test: L4+ requires N-of-M approvers (R-FIRM-005)", async () => {
    const company = await createCompany({ dbPath: ":memory:" });
    company.policy.setQuorumForRisk(4, { n: 2, m: 3, role: "approver" });
    const provider = new SimulationProvider({
      "Ops Agent": [[tc("ops.restart_service", { service: "billing-api" })]],
    });
    company.orchestrator = new Orchestrator(company, { provider, awaitHitl: false });
    await company.db.insert(tasks).values({
      id: "task_q",
      contractId: "c_q",
      tenantId: "default",
      title: "restart",
      description: "restart",
      state: "queued",
      assignedTo: "agent_ops",
      attempts: 0,
      createdAt: new Date().toISOString(),
    });
    const out = await company.orchestrator.enqueueAndRun("task_q");
    expect(out.awaitingExceptionId).toBeTruthy();
    const exId = out.awaitingExceptionId!;
    const first = await decideException(company, exId, "approved", "alice@corpos.local");
    expect(first.quorumPending).toBe(true);
    const still = (await company.db.select().from(exceptions).where(eq(exceptions.id, exId)))[0];
    expect(still?.state).toBe("pending");
    const repeatedOwner = await decideException(company, exId, "approved", "agent_support");
    expect(repeatedOwner).toMatchObject({ quorumPending: true, votes: 1 });
    const second = await decideException(company, exId, "approved", "bob@corpos.local");
    expect(second.quorumPending).toBeFalsy();
    expect(second.executed || second.resumed).toBeTruthy();
    const done = (await company.db.select().from(exceptions).where(eq(exceptions.id, exId)))[0];
    expect(done?.state).toBe("approved");
    company.close();
  });

  it("preserves distinct concurrent votes on a pending legacy record", async () => {
    const company = await createCompany({ dbPath: ":memory:" });
    try {
      company.policy.setQuorumForRisk(4, { n: 3, m: 3, role: "approver" });
      const at = new Date().toISOString();
      await company.db.insert(exceptions).values({
        id: "legacy_quorum",
        tenantId: "default",
        contractId: "c",
        taskId: "t",
        agentId: "agent_ops",
        tool: "ops.restart_service",
        argsJson: "{}",
        reason: "owner normalization",
        riskLevel: 4,
        state: "pending",
        ttlAt: new Date(Date.now() + 60_000).toISOString(),
        createdAt: at,
        votesJson: JSON.stringify([
          { by: "agent_support", at },
          { by: "alice@corpos.local", at },
        ]),
      });
      const results = await Promise.all([
        decideException(company, "legacy_quorum", "approved", "bob@corpos.local"),
        decideException(company, "legacy_quorum", "approved", "carol@corpos.local"),
      ]);
      expect(results.filter((result) => result.quorumPending)).toHaveLength(1);
      const [record] = await company.db
        .select()
        .from(exceptions)
        .where(eq(exceptions.id, "legacy_quorum"));
      expect(record?.state).toBe("approved");
      const votes = JSON.parse(record!.votesJson) as { owner: string }[];
      expect(votes.map((vote) => vote.owner).sort()).toEqual([
        "alice@corpos.local",
        "bob@corpos.local",
        "carol@corpos.local",
      ]);
    } finally {
      company.close();
    }
  });

  it("ignores a voter outside the quorum role and refuses a pool smaller than M", async () => {
    const company = await createCompany({ dbPath: ":memory:" });
    company.policy.setQuorumForRisk(4, { n: 2, m: 3, role: "approver" });
    const provider = new SimulationProvider({
      "Ops Agent": [[tc("ops.restart_service", { service: "billing-api" })]],
    });
    company.orchestrator = new Orchestrator(company, { provider, awaitHitl: false });
    await company.db.insert(tasks).values({
      id: "task_role",
      contractId: "c_role",
      tenantId: "default",
      title: "restart",
      description: "restart",
      state: "queued",
      assignedTo: "agent_ops",
      attempts: 0,
      createdAt: new Date().toISOString(),
    });
    const out = await company.orchestrator.enqueueAndRun("task_role");
    const exId = out.awaitingExceptionId!;
    const stranger = await decideException(company, exId, "approved", "mallory@example.com");
    expect(stranger.quorumPending).toBe(true);
    expect(stranger.votes).toBe(0);
    const pending = (await company.db.select().from(exceptions).where(eq(exceptions.id, exId)))[0];
    expect(pending?.state).toBe("pending");
    expect(JSON.parse(pending?.votesJson || "[]")).toEqual([]);

    await company.db.update(agents).set({ active: 0 }).where(eq(agents.id, "agent_finance"));
    const shrunk = await decideException(company, exId, "approved", "alice@corpos.local");
    expect(shrunk.quorumPending).toBe(true);
    expect(shrunk.executed).toBeFalsy();
    const still = (await company.db.select().from(exceptions).where(eq(exceptions.id, exId)))[0];
    expect(still?.state).toBe("pending");
    company.close();
  });

  it("deliberation trail on exception open/decide (G2)", async () => {
    const company = await createCompany({ dbPath: ":memory:" });
    const provider = new SimulationProvider({
      "Ops Agent": [[tc("ops.restart_service", { service: "x" })]],
    });
    company.orchestrator = new Orchestrator(company, { provider, awaitHitl: false });
    await company.db.insert(tasks).values({
      id: "task_d",
      contractId: "c_d",
      tenantId: "default",
      title: "d",
      description: "d",
      state: "queued",
      assignedTo: "agent_ops",
      attempts: 0,
      createdAt: new Date().toISOString(),
    });
    const out = await company.orchestrator.enqueueAndRun("task_d");
    const rows = await company.db
      .select()
      .from(deliberationEntries)
      .where(eq(deliberationEntries.exceptionId, out.awaitingExceptionId!));
    expect(rows.some((r) => r.kind === "opened")).toBe(true);
    await decideException(company, out.awaitingExceptionId!, "rejected", "op", "nope");
    const after = await company.db
      .select()
      .from(deliberationEntries)
      .where(eq(deliberationEntries.exceptionId, out.awaitingExceptionId!));
    expect(after.some((r) => r.kind === "vote_reject")).toBe(true);
    company.close();
  });

  it("transparency records on decide (G5)", async () => {
    const company = await createCompany({ dbPath: ":memory:" });
    const provider = new SimulationProvider({
      "Ops Agent": [[tc("ops.restart_service", { service: "x" })]],
    });
    company.orchestrator = new Orchestrator(company, { provider, awaitHitl: false });
    await company.db.insert(tasks).values({
      id: "task_t",
      contractId: "c_t",
      tenantId: "default",
      title: "t",
      description: "t",
      state: "queued",
      assignedTo: "agent_ops",
      attempts: 0,
      createdAt: new Date().toISOString(),
    });
    const out = await company.orchestrator.enqueueAndRun("task_t");
    await decideException(company, out.awaitingExceptionId!, "approved", "alice@corpos.local");
    await decideException(company, out.awaitingExceptionId!, "approved", "carol@corpos.local");
    const tr = await company.db.select().from(transparencyRecords);
    expect(tr.length).toBeGreaterThanOrEqual(1);
    expect(tr[0]?.decisionId).toBeTruthy();
    company.close();
  });

  it("appeal rejected exception once (G6)", async () => {
    const company = await createCompany({ dbPath: ":memory:" });
    const provider = new SimulationProvider({
      "Ops Agent": [[tc("ops.restart_service", { service: "x" })]],
    });
    company.orchestrator = new Orchestrator(company, { provider, awaitHitl: false });
    await company.db.insert(tasks).values({
      id: "task_a",
      contractId: "c_a",
      tenantId: "default",
      title: "a",
      description: "a",
      state: "queued",
      assignedTo: "agent_ops",
      attempts: 0,
      createdAt: new Date().toISOString(),
    });
    const out = await company.orchestrator.enqueueAndRun("task_a");
    const exId = out.awaitingExceptionId!;
    await decideException(company, exId, "rejected", "op", "no");
    const attempts = await Promise.all([
      appealException(company, exId, "owner@corpos.local", "escalate"),
      appealException(company, exId, "backup@corpos.local", "also escalate"),
    ]);
    expect(attempts.filter((attempt) => attempt.ok)).toHaveLength(1);
    const [reopened] = await company.db.select().from(exceptions).where(eq(exceptions.id, exId));
    expect(reopened).toMatchObject({ state: "pending", appealUsed: 1, decidedAt: null });
    await decideException(company, exId, "rejected", "reviewer", "uphold");
    const again = await appealException(company, exId, "owner@corpos.local", "again");
    expect(again).toEqual({ ok: false, error: "appeal already used" });
    const appeals = await company.db
      .select()
      .from(deliberationEntries)
      .where(eq(deliberationEntries.kind, "appeal"));
    expect(appeals).toHaveLength(1);
    expect(
      await company.db
        .select()
        .from(auditChain)
        .where(eq(auditChain.eventType, "exception.appealed")),
    ).toHaveLength(1);
    expect(
      await company.db
        .select()
        .from(transparencyRecords)
        .where(eq(transparencyRecords.kind, "exception.appealed")),
    ).toHaveLength(1);
    company.close();
  });

  it("does not expire a competing approval or an exception exactly at the sweep deadline", async () => {
    const company = await createCompany({ dbPath: ":memory:" });
    try {
      const instant = "2026-01-02T00:00:00.000Z";
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(instant));
      const row = {
        tenantId: "default",
        contractId: "c",
        taskId: "t",
        agentId: "agent_finance",
        tool: "billing.issue_refund",
        argsJson: "{}",
        reason: "expiry fixture",
        riskLevel: 1,
        state: "pending",
        createdAt: "2026-01-01T00:00:00.000Z",
      };
      const past = "2026-01-01T23:59:59.999Z";
      await company.db.insert(exceptions).values([
        { ...row, id: "reviewed", ttlAt: past },
        { ...row, id: "expired", ttlAt: past },
        { ...row, id: "at_deadline", ttlAt: instant },
      ]);

      // Commit the real decision immediately before the sweep's first SQLite write.
      // All statements, including the intercepted write, use the same real database.
      const execute = company.client.execute.bind(company.client);
      let reviewPending = true;
      vi.spyOn(company.client, "execute").mockImplementation(
        async (stmt: InStatement, args?: InArgs) => {
          const sql = typeof stmt === "string" ? stmt : stmt.sql;
          if (reviewPending && /^update "exceptions"/i.test(sql)) {
            reviewPending = false;
            await decideException(company, "reviewed", "approved", "fixture-reviewer");
          }
          return typeof stmt === "string" ? execute(stmt, args) : execute(stmt);
        },
      );

      expect(await expireExceptionTtl(company)).toBe(1);
      expect(reviewPending).toBe(false);
      const records = await company.db.select().from(exceptions);
      expect(records.find((r) => r.id === "reviewed")).toMatchObject({
        state: "approved",
        decidedBy: "fixture-reviewer",
      });
      expect(records.find((r) => r.id === "expired")).toMatchObject({
        state: "rejected",
        decidedBy: "ttl",
      });
      expect(records.find((r) => r.id === "at_deadline")).toMatchObject({
        state: "pending",
        decidedBy: null,
      });
      expect(await expireExceptionTtl(company)).toBe(0);
      const expirations = await company.db
        .select()
        .from(deliberationEntries)
        .where(eq(deliberationEntries.kind, "ttl_expire"));
      expect(expirations.map((e) => e.exceptionId)).toEqual(["expired"]);
    } finally {
      vi.restoreAllMocks();
      vi.useRealTimers();
      company.close();
    }
  });

  it("TTL expireTtl fail-closes pending exceptions", async () => {
    const company = await createCompany({ dbPath: ":memory:" });
    await company.db.insert(exceptions).values({
      id: "ex_ttl",
      tenantId: "default",
      contractId: "c",
      taskId: "t",
      agentId: "agent_ops",
      tool: "ops.restart_service",
      argsJson: "{}",
      reason: "ttl test",
      riskLevel: 4,
      state: "pending",
      ttlAt: new Date(Date.now() - 1000).toISOString(),
      createdAt: new Date().toISOString(),
      votesJson: "[]",
      appealUsed: 0,
    });
    const n = await expireExceptionTtl(company);
    expect(n).toBe(1);
    const row = (await company.db.select().from(exceptions).where(eq(exceptions.id, "ex_ttl")))[0];
    expect(row?.state).toBe("rejected");
    expect(row?.decidedBy).toBe("ttl");
    company.close();
  });

  it("enforcement audit mode logs would-deny without silent fail-open", async () => {
    const company = await createCompany({ dbPath: ":memory:" });
    company.policy.setEnforcementMode("audit");
    const denied = await company.gateway.invoke(
      "nope.tool",
      {},
      { agentId: "agent_support", taskId: "t", contractId: "c", tenantId: "default" },
    );
    // unknown tool still fail-closed at tool lookup before authz allow path
    expect(denied.decision.effect).toBe("deny");
    company.policy.setEnforcementMode("strict");
    company.close();
  });

  it("approved exception still passes the PEP kill switch", async () => {
    const company = await createCompany({ dbPath: ":memory:" });
    const provider = new SimulationProvider({
      "Ops Agent": [[tc("ops.restart_service", { service: "billing-api" })]],
    });
    company.orchestrator = new Orchestrator(company, { provider, awaitHitl: false });
    await company.db.insert(tasks).values({
      id: "task_kill",
      contractId: "c_kill",
      tenantId: "default",
      title: "restart",
      description: "restart",
      state: "queued",
      assignedTo: "agent_ops",
      attempts: 0,
      createdAt: new Date().toISOString(),
    });
    const out = await company.orchestrator.enqueueAndRun("task_kill");
    expect(out.awaitingExceptionId).toBeTruthy();
    await company.gateway.setKilled(true);
    await decideException(company, out.awaitingExceptionId!, "approved", "alice@corpos.local");
    const decided = await decideException(
      company,
      out.awaitingExceptionId!,
      "approved",
      "carol@corpos.local",
    );
    expect(decided.executed).toBe(false);
    const rows = await company.db.select().from(auditChain);
    const ran = rows.filter(
      (r) => r.eventType === "tool.execute" && r.payloadJson.includes("ops.restart_service"),
    );
    expect(ran).toHaveLength(0);
    const task = (await company.db.select().from(tasks).where(eq(tasks.id, "task_kill")))[0];
    expect(task?.state).toBe("failed");
    company.close();
  });

  it("orchestrator waitForResume on HITL (R-WORK-005)", async () => {
    const company = await createCompany({ dbPath: ":memory:" });
    const provider = new SimulationProvider({
      "Ops Agent": [[tc("ops.restart_service", { service: "x" })]],
    });
    company.orchestrator = new Orchestrator(company, { provider, awaitHitl: true });
    await company.db.insert(tasks).values({
      id: "task_h",
      contractId: "c_h",
      tenantId: "default",
      title: "h",
      description: "h",
      state: "queued",
      assignedTo: "agent_ops",
      attempts: 0,
      createdAt: new Date().toISOString(),
    });
    const run = company.orchestrator.enqueueAndRun("task_h");
    for (let i = 0; i < 100; i++) {
      const pending = (await company.db.select().from(exceptions)).find(
        (e) => e.state === "pending",
      );
      if (pending) {
        await decideException(company, pending.id, "approved", "alice@corpos.local");
        await decideException(company, pending.id, "approved", "carol@corpos.local");
        break;
      }
      await new Promise((r) => setTimeout(r, 5));
    }
    const result = await run;
    expect(result.ok).toBe(true);
    company.close();
  });

  it("MCP elicitation resolves via exception decide", async () => {
    const company = await createCompany({ dbPath: ":memory:" });
    const provider = new SimulationProvider({
      "Ops Agent": [[tc("ops.restart_service", { service: "x" })]],
    });
    company.orchestrator = new Orchestrator(company, { provider, awaitHitl: false });
    await company.db.insert(tasks).values({
      id: "task_e",
      contractId: "c_e",
      tenantId: "default",
      title: "e",
      description: "e",
      state: "queued",
      assignedTo: "agent_ops",
      attempts: 0,
      createdAt: new Date().toISOString(),
    });
    const out = await company.orchestrator.enqueueAndRun("task_e");
    const elicited = await elicitViaException(company, out.awaitingExceptionId!, {
      autoDecide: "approved",
      by: "elicit",
    });
    expect(elicited.ok).toBe(false);
    expect(elicited.error).toBe("quorum pending");
    const still = (await company.db.select().from(exceptions)).find(
      (row) => row.id === out.awaitingExceptionId,
    );
    expect(still?.state).toBe("pending");
    company.close();
  });
});
