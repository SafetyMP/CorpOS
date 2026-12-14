import { Hono, type HonoRequest } from "hono";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import {
  agents,
  appealException,
  contracts,
  controlState,
  counterfactualReplay,
  createCompany,
  decideException,
  deliberationEntries,
  departments,
  exceptions,
  expireExceptionTtl,
  listSpans,
  resolveProvider,
  runCompanyDay,
  subscribeFirmEvents,
  recentFirmEvents,
  transparencyRecords,
  traces,
  type Company,
  type PolicyRule,
} from "@corpos/core";
import { eq } from "drizzle-orm";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_DASHBOARD_OPERATOR_ID = "operator@dashboard";
export const DEFAULT_DASHBOARD_TENANT_ID = "default";

export type DashboardIdentity = {
  operatorId: string;
  tenantId: string;
};

/**
 * Identity bound to the shared dashboard bearer (or unauthenticated opt-in).
 * Never read client-supplied `by` / `tenantId` from the request body.
 */
export function dashboardIdentity(): DashboardIdentity {
  const operatorId = process.env.DASHBOARD_OPERATOR_ID?.trim() || DEFAULT_DASHBOARD_OPERATOR_ID;
  const tenantId = process.env.DASHBOARD_TENANT_ID?.trim() || DEFAULT_DASHBOARD_TENANT_ID;
  return { operatorId, tenantId };
}

/** Dashboard bearer gate — exported for adversarial behavioral probes. */
export function requireAuth(c: { req: { header: (n: string) => string | undefined } }): boolean {
  // Ungated simulation only with an explicit opt-in (FO-017). CORPOS_MODE !== "shared" must not imply allow.
  if (process.env.CORPOS_ALLOW_UNAUTHENTICATED === "true") return true;
  const expected = process.env.DASHBOARD_API_TOKEN?.trim();
  if (!expected) return false;
  const header = c.req.header("authorization") ?? "";
  return header === `Bearer ${expected}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Decode at the HTTP boundary. The route still validates each field before use. */
async function requestObject(req: HonoRequest): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json<unknown>();
    return isRecord(body) ? body : null;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

function isReplayRule(rule: unknown): rule is Pick<PolicyRule, "tool" | "reason" | "effect"> {
  if (!isRecord(rule) || typeof rule.tool !== "string") return false;
  const { reason, effect } = rule;
  return (
    (reason === undefined || typeof reason === "string") &&
    (effect === undefined ||
      effect === "allow" ||
      effect === "deny" ||
      effect === "approve" ||
      effect === "draft")
  );
}

type ExceptionRow = (typeof exceptions)["$inferSelect"];

type BoundException =
  | { status: 200; ex: ExceptionRow }
  | { status: 403; error: string }
  | { status: 404; error: string };

async function bindExceptionTenant(
  company: Company,
  exceptionId: string,
  tenantId: string,
): Promise<BoundException> {
  const ex = (await company.db.select().from(exceptions).where(eq(exceptions.id, exceptionId)))[0];
  if (!ex) return { status: 404, error: "not found" };
  if (ex.tenantId !== tenantId) return { status: 403, error: "cross-tenant approval denied" };
  return { status: 200, ex };
}

function loadAibom(): unknown {
  const candidates = [
    path.resolve(process.cwd(), "docs/aibom.json"),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../docs/aibom.json"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, "utf8"));
  }
  return { error: "aibom missing" };
}

export function buildApp(company: Company, mode: "simulation" | "live" = "simulation"): Hono {
  const app = new Hono();
  app.use("*", cors());

  const envMode = process.env.CORPOS_ENFORCEMENT;
  if (envMode === "strict" || envMode === "audit") {
    company.policy.setEnforcementMode(envMode);
  }

  app.get("/api/health", (c) =>
    c.json({
      ok: true,
      mode,
      product: "autonomous-company-reference",
      provider: mode === "live" ? "HttpLLMProvider" : "SimulationProvider",
      enforcement: company.policy.getEnforcementMode(),
    }),
  );

  app.get("/api/firm", async (c) => {
    const depts = await company.db.select().from(departments);
    const ag = await company.db.select().from(agents);
    const ctrl = (
      await company.db.select().from(controlState).where(eq(controlState.id, "global"))
    )[0];
    return c.json({
      departments: depts,
      agents: ag,
      killed: Boolean(ctrl?.killed),
      auditHead: await company.audit.head(),
    });
  });

  app.get("/api/contracts", async (c) => c.json(await company.db.select().from(contracts)));
  app.get("/api/exceptions", async (c) =>
    c.json((await company.db.select().from(exceptions)).filter((e) => e.state === "pending")),
  );

  app.get("/api/exceptions/:id/deliberation", async (c) => {
    const rows = await company.db
      .select()
      .from(deliberationEntries)
      .where(eq(deliberationEntries.exceptionId, c.req.param("id")));
    return c.json(rows);
  });

  app.post("/api/exceptions/:id/decide", async (c) => {
    if (!requireAuth(c)) return c.json({ error: "dashboard authentication required" }, 401);
    const identity = dashboardIdentity();
    const body = await requestObject(c.req);
    if (!body || (body.decision !== "approved" && body.decision !== "rejected")) {
      return c.json({ error: "decision must be approved|rejected" }, 400);
    }
    if (body.dissentReason !== undefined && typeof body.dissentReason !== "string") {
      return c.json({ error: "dissentReason must be text" }, 400);
    }
    await expireExceptionTtl(company);
    const bound = await bindExceptionTenant(company, c.req.param("id"), identity.tenantId);
    if (bound.status !== 200) return c.json({ error: bound.error }, bound.status);
    const out = await decideException(
      company,
      bound.ex.id,
      body.decision,
      identity.operatorId,
      body.dissentReason,
    );
    return c.json({
      ok: true,
      decidedBy: identity.operatorId,
      tenantId: identity.tenantId,
      ...out,
    });
  });

  app.post("/api/exceptions/:id/appeal", async (c) => {
    if (!requireAuth(c)) return c.json({ error: "dashboard authentication required" }, 401);
    const identity = dashboardIdentity();
    const body = await requestObject(c.req);
    if (!body || (body.reason !== undefined && typeof body.reason !== "string")) {
      return c.json({ error: "expected an object with an optional text reason" }, 400);
    }
    const bound = await bindExceptionTenant(company, c.req.param("id"), identity.tenantId);
    if (bound.status !== 200) return c.json({ error: bound.error }, bound.status);
    const out = await appealException(
      company,
      bound.ex.id,
      identity.operatorId,
      body.reason ?? "appeal",
    );
    if (!out.ok) return c.json(out, 400);
    return c.json({ ...out, decidedBy: identity.operatorId, tenantId: identity.tenantId });
  });

  app.post("/api/kill", async (c) => {
    if (!requireAuth(c)) return c.json({ error: "dashboard authentication required" }, 401);
    const body = await requestObject(c.req);
    if (typeof body?.killed !== "boolean") {
      return c.json({ error: "killed must be a boolean" }, 400);
    }
    await company.gateway.setKilled(body.killed);
    return c.json({ ok: true, killed: body.killed });
  });

  app.post("/api/company-day", async (c) => {
    if (!requireAuth(c)) return c.json({ error: "dashboard authentication required" }, 401);
    await expireExceptionTtl(company);
    // Dashboard auth is required. The JSON body cannot settle the restart:
    // autoApproveException is ignored. Approve, Reject, or Kill moves the queue.
    const { result } = await runCompanyDay({ company });
    return c.json(result);
  });

  app.get("/api/governance", async (c) => {
    const aibom = loadAibom();
    const spans = listSpans().slice(-50);
    const recentDenies = (await company.audit.verify()).ok;
    const ctrl = (
      await company.db.select().from(controlState).where(eq(controlState.id, "global"))
    )[0];
    const transparency = (await company.db.select().from(transparencyRecords)).slice(-50);
    return c.json({
      aibom,
      spans,
      auditOk: recentDenies,
      killed: Boolean(ctrl?.killed),
      enforcement: company.policy.getEnforcementMode(),
      transparency,
      gLabels: {
        G1: "membership/active",
        G2: "deliberation trail",
        G3: "quorum N-of-M",
        G4: "dissent on reject",
        G5: "decision transparency",
        G6: "appeal/escalation",
      },
      asiControls: {
        ASI01: "untrusted KB/CRM boundary",
        ASI02: "fail-closed gateway + draft/settle",
        ASI03: "three-layer authz",
        ASI04: "AIBOM + policy bundle hash",
        ASI05: "no shell/eval tools registered",
        ASI06: "untrusted memory/context flags",
        ASI07: "handoff envelopes with depth/origin",
        ASI08: "capital/kill/depth caps",
        ASI09: "L3+ exception HITL",
        ASI10: "kill switch + trust demotion",
      },
      nistRmf: {
        GOVERN: "policy PDP/PEP + enforcement modes",
        MAP: "AIBOM inventory",
        MEASURE: "OTel GenAI spans + trust ledger",
        MANAGE: "exceptions, kill, compensators",
      },
      note: "Crosswalk is pedagogical; not a certification claim.",
    });
  });

  app.post("/api/governance/enforcement", async (c) => {
    if (!requireAuth(c)) return c.json({ error: "dashboard authentication required" }, 401);
    const body = await requestObject(c.req);
    if (!body || (body.mode !== "strict" && body.mode !== "audit")) {
      return c.json({ error: "mode must be strict|audit" }, 400);
    }
    company.policy.setEnforcementMode(body.mode);
    return c.json({ ok: true, mode: body.mode });
  });

  app.get("/api/traces/:taskId", async (c) => {
    const row = (await company.db.select().from(traces)).find(
      (t) => t.taskId === c.req.param("taskId"),
    );
    if (!row) return c.json({ error: "not found" }, 404);
    return c.json({ ...row, steps: JSON.parse(row.stepsJson) });
  });

  app.post("/api/traces/:taskId/counterfactual", async (c) => {
    const row = (await company.db.select().from(traces)).find(
      (t) => t.taskId === c.req.param("taskId"),
    );
    if (!row) return c.json({ error: "not found" }, 404);
    const body = await requestObject(c.req);
    if (!body) return c.json({ error: "expected a replay object" }, 400);
    const {
      rules = [{ tool: "*", effect: "deny", reason: "stricter pack" }],
      maxAutonomousRisk = 0,
    } = body;
    if (!Array.isArray(rules) || !rules.every(isReplayRule)) {
      return c.json({ error: "invalid replay rules" }, 400);
    }
    if (
      typeof maxAutonomousRisk !== "number" ||
      !Number.isInteger(maxAutonomousRisk) ||
      maxAutonomousRisk < 0 ||
      maxAutonomousRisk > 5
    ) {
      return c.json({ error: "maxAutonomousRisk must be an integer from 0 to 5" }, 400);
    }
    const diffs = counterfactualReplay(JSON.parse(row.stepsJson), { rules, maxAutonomousRisk });
    return c.json({ diffs });
  });

  app.get("/api/events", (c) =>
    streamSSE(c, async (stream) => {
      // Hono absorbs writer errors. Tie both request abort and body cancellation
      // to the stream lifetime, including disconnects during the initial snapshot.
      const signal = c.req.raw.signal;
      if (signal.aborted) return;
      const disconnect = () => stream.abort();
      signal.addEventListener("abort", disconnect, { once: true });
      let timer: ReturnType<typeof setTimeout> | undefined;
      let wake: (() => void) | undefined;
      let unsubscribe: (() => void) | undefined;
      const cleanup = () => {
        clearTimeout(timer);
        unsubscribe?.();
        unsubscribe = undefined;
        wake?.();
        wake = undefined;
      };
      stream.onAbort(cleanup);
      try {
        await stream.writeSSE({
          data: JSON.stringify({
            type: "snapshot",
            recent: recentFirmEvents(),
            firm: {
              agents: await company.db.select().from(agents),
              exceptions: (await company.db.select().from(exceptions)).filter(
                (e) => e.state === "pending",
              ),
            },
          }),
        });
        if (stream.aborted) return;
        unsubscribe = subscribeFirmEvents((event) => {
          void stream.writeSSE({ data: JSON.stringify(event) });
        });
        while (!stream.aborted) {
          await stream.writeSSE({ data: JSON.stringify({ type: "heartbeat", at: Date.now() }) });
          if (stream.aborted) break;
          await new Promise<void>((resolve) => {
            wake = resolve;
            timer = setTimeout(resolve, 15_000);
          });
        }
      } finally {
        signal.removeEventListener("abort", disconnect);
        cleanup();
      }
    }),
  );

  return app;
}

export async function createDefaultCompany(): Promise<{
  company: Company;
  mode: "simulation" | "live";
}> {
  const { mode } = resolveProvider();
  const company = await createCompany({ dbPath: process.env.CORPOS_DB });
  await expireExceptionTtl(company);
  return { company, mode };
}

export function startTtlScheduler(company: Company, intervalMs = 30_000): NodeJS.Timeout {
  return setInterval(() => {
    void expireExceptionTtl(company);
  }, intervalMs);
}
