type Reference = [label: string, path: string];
type Area = {
  id: string;
  title: string;
  boundary: string;
  body: string;
  inspect: string;
  sources: Reference[];
  checks: Reference[];
};

const core = (name: string): Reference => [name + ".ts", "packages/core/src/" + name + ".ts"];
const check = (name: string): Reference => [name + ".test.ts", "test/" + name + ".test.ts"];
const connected: Reference = ["Connected review", "apps/console/src/OperationsReview.tsx"];
const browserCheck: Reference = ["Console test", "scripts/check-operations.ts"];
const api: Reference = ["Hono routes", "apps/api/src/app.ts"];

export const areas: Area[] = [
  {
    id: "day",
    title: "Contracts and task dispatch",
    boundary: "Local simulator",
    body: "Support opens a contract. The orchestrator dispatches assigned tasks, limits concurrency and pauses for review. Drizzle stores agents, contracts, task states and traces in libSQL. Resume callbacks live in the process. Contract deadlines can raise separate SLA exceptions.",
    inspect:
      "Run corepack npm run scenario after building. Expect two handoffs, one pending restart and a simulated refund. The CLI uses an in-memory company. The local API reuses a shared store.",
    sources: [
      core("company-day"),
      core("orchestrator"),
      core("db"),
      core("schema"),
      core("company"),
    ],
    checks: [check("company-day"), check("governance-r3")],
  },
  {
    id: "tools",
    title: "Tool registry and risk ladder",
    boundary: "Browser · metadata and fallback rule",
    body: "Choose one of the eight seeded tools. The default proposal rule looks up risk, the agent’s limit and the tool’s approval flag. An approve result queues human review. No tool executes here.",
    inspect:
      "Read the selected tool’s permission next to ladderEffect. Runtime policy first checks the stop switch, authorization, priority overrides and available capital.",
    sources: [
      core("tools"),
      core("policy"),
      core("risk-ladder.generated"),
      ["Generator", "formal/RiskLadder.lean"],
    ],
    checks: [check("company-day"), ["Override comparison", "scripts/check-policy-overrides.mjs"]],
  },
  {
    id: "authority",
    title: "Delegation and enforcement",
    boundary: "Browser · evaluateThreeLayer",
    body: "A fictional agent requests knowledge.search. The authorization function checks active membership, tool permission, delegation depth and the originating authority. Audit mode reports a denial but lets this layer pass. Other policy checks still apply.",
    inspect:
      "Try a fourth handoff. Compare strict with audit. The simulator logs policy.audit_would_deny in audit mode. This browser check never changes server policy or writes an audit event.",
    sources: [core("authz"), core("policy"), core("gateway")],
    checks: [check("governance"), check("governance-r3")],
  },
  {
    id: "review",
    title: "Decisions, expiry and appeal",
    boundary: "Local simulator",
    body: "Risk 4 defaults to two distinct votes from three eligible owners. The handler records deliberation, dissent and transparency. Approval can resume a task but the gateway can still block execution. A rejected request permits one appeal.",
    inspect:
      "Run corepack npm test -- test/governance-r3.test.ts. Trace concurrent votes, competing appeals and the expiry sweep. Only still-pending records strictly past their deadline expire. The API starts a periodic sweep.",
    sources: [
      core("company"),
      core("exception-expiry.generated"),
      core("appeal.generated"),
      ["TTL scheduler", "apps/api/src/index.ts"],
      connected,
    ],
    checks: [
      check("governance-r3"),
      browserCheck,
      ["Appeal rule", "formal/Appeal.lean"],
      ["Expiry rule", "formal/ExceptionExpiry.lean"],
    ],
  },
  {
    id: "capital",
    title: "Trust, spending and reversals",
    boundary: "Local simulator",
    body: "The trust ledger updates an agent’s risk limit after review. Four accepts with no rejects or violations reach tier 3. Department capital limits still apply. The gateway can stage a draft, settle it and register a compensating tool such as billing.reverse_refund.",
    inspect:
      "Follow settleDraft and compensate through the enforcement check. The company-day tests compare an allowed reversal with a denied one beyond the delegation limit. Refunds and messages are simulated in memory.",
    sources: [core("trust"), core("gateway"), core("policy"), core("tools")],
    checks: [check("company-day"), check("governance")],
  },
  {
    id: "api",
    title: "Operations console and HTTP API",
    boundary: "Local API · route reference",
    body: "The local #ops console shows contracts, budgets, trust, review history and traces. Operators can stop tools, vote, record dissent and appeal a rejection. #governor shows decisions, inventory and spans. Protected mutations require a dashboard bearer by default. The server supplies the operator and tenant. This reference lacks production identity management.",
    inspect:
      "Use Local setup for a disposable operator. Start the server, open #ops and run a company day to populate its queue. The CLI runs separately. This reference sends no requests. Never publish a dashboard token.",
    sources: [
      api,
      ["Console", "apps/console/src/main.tsx"],
      connected,
      ["Local setup", "docs/reference/local-operations.md"],
    ],
    checks: [
      check("dashboard-identity"),
      check("company-day"),
      browserCheck,
      check("event-stream"),
    ],
  },
  {
    id: "audit",
    title: "Audit, events and telemetry",
    boundary: "Local simulator · optional OTLP export",
    body: "The hash chain checks contiguous positions, predecessor links and event digests. Detecting a removed tail requires a trusted head. Server-sent events deliver a snapshot, changes and heartbeats. GenAI spans stay in memory with optional best-effort OTLP export.",
    inspect:
      "Run CORPOS_DB=:memory: corepack npm run audit:verify. It appends a boot event before checking the chain. Leave CORPOS_OTLP_ENDPOINT unset for offline runs. The Governor’s inventory and framework mappings are educational.",
    sources: [
      core("audit"),
      core("events"),
      core("otel"),
      ["Inventory", "docs/aibom.json"],
      ["Audit CLI", "scripts/audit-verify.ts"],
    ],
    checks: [
      check("audit-append"),
      check("event-stream"),
      check("governance"),
      ["Append model", "formal/AuditAppend.lean"],
    ],
  },
  {
    id: "replay",
    title: "Counterfactual policy replay",
    boundary: "Browser and local API · read-only analysis",
    body: "A task trace preserves tool decisions. Counterfactual replay reports only changed effects using the first matching candidate rule. When risk is unknown it assumes tier 3. It does not rerun tools, check budgets or simulate the full gateway.",
    inspect:
      "Inspect GET /api/traces/:taskId and POST /api/traces/:taskId/counterfactual. Run the property test to compare rule ordering, invalid rules and the 0–5 tier boundary. Runtime policy separately sorts overrides by priority.",
    sources: [
      core("counterfactual"),
      core("tool-pattern"),
      api,
      core("policy"),
      connected,
      ["Trace exercise", "apps/console/src/TraceLab.tsx"],
    ],
    checks: [
      check("counterfactual.property"),
      check("task-traces"),
      browserCheck,
      check("dashboard-identity"),
    ],
  },
  {
    id: "providers",
    title: "Model providers and MCP",
    boundary: "Local processes · optional external model",
    body: "SimulationProvider scripts the default day. The HTTP model requires explicit live configuration and a key. With the withMcp option enabled, the knowledge client starts a stdio server and maps knowledge.search to search. Privileged elicitation waits for an exception decision.",
    inspect:
      "Build first. Run corepack npm test -- test/company-day.test.ts to exercise the local MCP subprocess. Keep live credentials unset. The in-process elicitation helper polls the company store. It is separate from the knowledge server.",
    sources: [
      core("llm"),
      core("mcp-client"),
      ["MCP server", "packages/mcp-knowledge/src/server.ts"],
      core("elicitation"),
    ],
    checks: [check("company-day"), check("governance-r3"), check("governance")],
  },
  {
    id: "compare",
    title: "Policy comparison and regression CLI",
    boundary: "Browser · synthetic histories",
    body: "The comparison classifies the same 288 histories against five example implementations. Missing observations and unknown results remain separate. These are synthetic counts. No external engine runs.",
    inspect:
      "In a local checkout, compare-approvals.ts validates CSV observations, replays individual differences and checks engineering handoffs. replay-approval.ts verifies a full and reduced regression against fresh company days.",
    sources: [
      ["Browser comparison", "apps/console/src/SystemMap.tsx"],
      core("approval-comparison"),
      core("approval-handoff"),
      core("rollout"),
      ["Comparison CLI", "scripts/compare-approvals.ts"],
      ["Replay CLI", "scripts/replay-approval.ts"],
    ],
    checks: [
      ["Browser checks", "scripts/check-approval-replay.ts"],
      check("approval-comparison"),
      check("approval-handoff"),
      check("rollout"),
      ["Vote model", "formal/ApprovalReplay.lean"],
    ],
  },
  {
    id: "handoff",
    title: "Customer follow-up and staffing",
    boundary: "Browser model · local fixture recorder",
    body: "The shift planner separates execution receipts, service health and payment confirmation. A stale reading needs verification. A settled ledger still requires a posting trace. The pilot worksheet compares assumed staff time and costs against a manual checklist.",
    inspect:
      "Use the shift brief to vary service and credit independently. Locally run node --import tsx scripts/record-shift-handoff.ts to inspect queued, stopped and executed simulations. No bank, monitoring feed or staffing study supplies these inputs.",
    sources: [
      core("shift-handoff"),
      ["Shift brief", "apps/console/src/DirectorHandoff.tsx"],
      ["Receipt review", "apps/console/src/ShiftHandoff.tsx"],
      ["Pilot", "apps/console/src/BillingCase.tsx"],
      ["Recorder", "scripts/record-shift-handoff.ts"],
    ],
    checks: [
      check("shift-handoff"),
      check("shift-handoff-records"),
      check("billing-observations"),
      ["Service model", "formal/ShiftHandoff.lean"],
    ],
  },
  {
    id: "verify",
    title: "Verification and delivery",
    boundary: "Local tooling and CI",
    body: "Vitest exercises simulator behavior. Browser checks cover static journeys. Lean generates six bounded rules and separately models override selection. The override checker compares 292 seeded refund decisions. Proofs assume classified inputs and cannot verify deployment or real identities.",
    inspect:
      "Run ./scripts/harness/verify.sh, then corepack npm run verify:lean and corepack npm run verify:overrides with Elan. Pages publishes static assets. The Docker image serves the API and console. Fly.io and Render are optional deployment targets.",
    sources: [
      ["Lean scope", "formal/README.md"],
      ["Override model", "formal/Overrides.lean"],
      ["Script entry points", "package.json"],
      ["Container", "Dockerfile"],
      ["Pages", ".github/workflows/pages.yml"],
      ["Fly.io deployment", ".github/workflows/deploy.yml"],
      ["Render blueprint", "render.yaml"],
    ],
    checks: [
      ["CI", ".github/workflows/ci.yml"],
      ["Override check", "scripts/check-policy-overrides.mjs"],
      ["Adversarial probes", "scripts/harness/adversarial-run.mjs"],
      ["Browser checks", "scripts/check-approval-replay.ts"],
    ],
  },
];
