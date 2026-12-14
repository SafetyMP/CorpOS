# CorpOS

CorpOS is a TypeScript reference implementation of a company-day simulator. It persists work contracts, routes tool calls through policy checks and pauses consequential actions for human review. Use it to test what happens when agents hand work across teams and the people authorized to approve it change mid-task.

[Quick start](#quick-start) · [Connected console](#connected-console) · [Architecture](#architecture) · [Developer tools](#developer-tools) · [Verification](#verification) · [Documentation](docs/README.md)

## Demo

**[Try the business demo · Investigate a billing failure](https://safetymp.github.io/CorpOS/)**

The browser uses fictional service reports and a local vote model. It never calls the API, moves money or restarts a service. Open **Technical details → Explore all 12 systems** to inspect the code, test delegation and compare rules without changing the business decision. [SafetyMP explains why authority at shift change matters](https://github.com/SafetyMP/SafetyMP/blob/main/docs/lessons/corp.md).

## Quick start

Use Node.js 22 and Corepack with the pinned npm 11.17.0. For offline simulation, leave `CORPOS_ALLOW_LIVE`, `CORPOS_PROVIDER`, `OPENROUTER_API_KEY` and `CORPOS_OTLP_ENDPOINT` unset. Run from the repository root.

```bash
corepack npm ci --include=dev
corepack npm run build
corepack npm run scenario
corepack npm test
```

The scenario creates an in-memory company. Expect `"ok": true`, `"handoffs": 2` and `"awaitingExceptions": 1`. The simulated refund stays on the ledger while the billing restart waits for review.

## Connected console

The CLI scenario exits with its own in-memory company. It does **not** populate the server. For a disposable local simulator, use an isolated development machine and keep live integrations off.

1. For console actions, export a fresh, throwaway `DASHBOARD_API_TOKEN` in your shell. Run `VITE_DASHBOARD_API_TOKEN="$DASHBOARD_API_TOKEN" corepack npm run build -w @corpos/console`. **Anyone who can read the built JavaScript can use this token.** Never use a real credential or publish this build.
2. In that shell, run `CORPOS_DB=:memory: corepack npm run dev`. Open [Operations](http://localhost:3000/#ops) and select **Run company day**. The API checks the bearer before creating the server’s own contracts and review queue.
3. Expand **Review history** for a request. The server binds decisions and appeals to `DASHBOARD_OPERATOR_ID` and `DASHBOARD_TENANT_ID`. One operator cannot meet a two-owner quorum by repeating a vote. **Review traces** compares rules on recent completed tasks. **Governor** shows audit status, tool inventory, decisions and spans.
4. Stop the server, discard the token and rebuild without either token variable before sharing any assets. See the [operator guide](docs/reference/local-operations.md#exercise-the-connected-console) and [connected browser test](scripts/check-operations.ts).

The [event stream](apps/api/src/app.ts) at `GET /api/events` begins with a snapshot of agents, pending requests and recent events. It forwards new events and sends a heartbeat immediately, then about every 15 seconds. Leaving the connected console closes its subscription. A disconnect cancels that client’s timer and listener while other clients continue. The [process-local buffer](packages/core/src/events.ts) holds up to 200 events and resets on a new company day. Use **Refresh records** for current server state. [Disconnect regression](test/event-stream.test.ts).

## Architecture

The four npm workspaces share a [TypeScript core](packages/core/src/index.ts). Start at [runCompanyDay](packages/core/src/company-day.ts). Support opens a work contract, Finance stages and settles a refund, and Operations proposes a shared restart. The policy engine queues an exception. A human decision can resume the task, but the gateway checks authority again before execution.

### Core runtime

| Capability                 | Implementation                                                                                                                                                                                                                                                                   | Check                                                                                                      |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Company and work contracts | [Company](packages/core/src/company.ts) seeds departments, owners, budgets and agents. The [orchestrator](packages/core/src/orchestrator.ts) dispatches tasks, limits concurrency and waits for decisions.                                                                       | [Company day](test/company-day.test.ts)                                                                    |
| Persistence                | [Drizzle schema](packages/core/src/schema.ts) and [libSQL store](packages/core/src/db.ts) hold contracts, tasks, deadlines and traces. Resume callbacks and seeded adapter state live in process memory.                                                                         | [Shared store](test/governance.test.ts)                                                                    |
| Tool policy                | [Eight seed tools](packages/core/src/tools.ts) cover CRM, search, handoff, communication, billing and service operations. [PolicyEngine](packages/core/src/policy.ts) applies priority overrides and a [risk ladder](formal/RiskLadder.lean).                                    | [Override comparison](scripts/check-policy-overrides.mjs)                                                  |
| Delegated authority        | [Authorization](packages/core/src/authz.ts) checks membership, tool permission, depth and originating authority. Audit mode records would-be denials. Strict mode enforces them.                                                                                                 | [Authorization tests](test/governance.test.ts)                                                             |
| Spending and reversals     | [TrustLedger](packages/core/src/trust.ts) adjusts the agent’s risk limit. [ToolGateway](packages/core/src/gateway.ts) rechecks policy, the stop switch and spending limits before execution, draft settlement or compensation.                                                   | [Settlement and reversal](test/company-day.test.ts)                                                        |
| Human review               | [decideException](packages/core/src/company.ts) counts eligible owners once. Risk 4 defaults to two of three. Decisions preserve deliberation, dissent and transparency. [Expiry](formal/ExceptionExpiry.lean) and [single-use appeal](formal/Appeal.lean) govern later changes. | [Concurrent votes, expiry and appeal](test/governance-r3.test.ts)                                          |
| Audit and traces           | [AuditLog](packages/core/src/audit.ts) verifies event hashes and sequence positions. Detecting a removed suffix needs a trusted head. [Counterfactual replay](packages/core/src/counterfactual.ts) compares first-match rule effects without executing tools.                    | [Audit concurrency](test/audit-append.test.ts) · [Replay properties](test/counterfactual.property.test.ts) |

### Services and integrations

| Surface             | Entry points and limits                                                                                                                                                                                                                                                                                                                              | Check                                                                                  |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| HTTP service        | [Hono routes](apps/api/src/app.ts) expose firm state, contracts, deliberation, decisions, appeals, kill control, governance and trace replay. [Server startup](apps/api/src/index.ts) schedules expiry. The operator and tenant come from server configuration.                                                                                      | [Dashboard identity](test/dashboard-identity.test.ts)                                  |
| Operations          | [Preact console](apps/console/src/main.tsx) uses `#ops` for the live simulator timeline and queue and `#governor` for governance, [inventory](docs/aibom.json) and audit status. [Server-sent events](packages/core/src/events.ts) stream changes.                                                                                                   | [Shared simulator](test/governance.test.ts)                                            |
| Telemetry           | [GenAI spans](packages/core/src/otel.ts) stay in memory. Optional OTLP export is best effort. [Control mappings](docs/reference/governance-crosswalk.md) are educational.                                                                                                                                                                            | [Local probes](scripts/harness/adversarial-run.mjs)                                    |
| Model and knowledge | [SimulationProvider](packages/core/src/llm.ts) scripts the day. An explicitly configured HTTP provider can send requests externally. With `withMcp`, the [client](packages/core/src/mcp-client.ts) invokes a [stdio search server](packages/mcp-knowledge/src/server.ts). [Elicitation](packages/core/src/elicitation.ts) polls the exception queue. | [MCP subprocess](test/company-day.test.ts) · [Elicitation](test/governance-r3.test.ts) |

### Browser models

| Inspect                        | Source                                                                                                                                                                                                                                                                                       | Check                                                                                                                              |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Incident reports and follow-up | [Incident desk](apps/console/src/IncidentDesk.tsx), [shift planner](packages/core/src/shift-handoff.ts) and [pilot worksheet](apps/console/src/BillingCase.tsx) keep service readings, payment confirmation and staffing assumptions separate.                                               | [Observations](test/billing-observations.test.ts) · [Receipts](test/shift-handoff-records.test.ts)                                 |
| Approval behavior              | [Vote replay](packages/core/src/approval-replay.ts) resolves aliases and roster changes. [Rollout](packages/core/src/rollout.ts) compares four rules on 288 synthetic histories. [Comparison](packages/core/src/approval-comparison.ts) distinguishes missing results from unknown outcomes. | [Simulator parity](test/approval-replay.test.ts) · [Rule totals](test/rollout.test.ts) · [Handoffs](test/approval-handoff.test.ts) |
| Technical exploration          | [System map](apps/console/src/SystemMap.tsx) reads real tool metadata, evaluates delegation and runs synthetic comparisons. The API inspector is a route reference.                                                                                                                          | [Browser checks](scripts/check-approval-replay.ts)                                                                                 |

## Developer tools

Run these from the root after building. Use fictional inputs and a disposable database.

| Command                                                       | Purpose                                                                                                                                                       |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `corepack npm test -- test/approval-replay.test.ts`           | Compare the reference outcome against isolated simulator runs for all 288 histories.                                                                          |
| `node --import tsx scripts/compare-approvals.ts --challenges` | Print synthetic cases. The [comparison guide](docs/guides/approval-replay.md#compare-another-rule) covers observed CSV, per-case replay and checked handoffs. |
| `corepack npm run replay:approval -- example.json`            | Validate a local regression and replay the full and reduced cases with the [regression CLI](scripts/replay-approval.ts).                                      |
| `node --import tsx scripts/record-shift-handoff.ts`           | Reproduce pending, stopped and successful [simulator receipts](scripts/record-shift-handoff.ts).                                                              |
| `CORPOS_DB=:memory: corepack npm run audit:verify`            | Append a boot event and [verify the audit chain](scripts/audit-verify.ts) on a fresh store.                                                                   |

## Verification

- Run `./scripts/harness/verify.sh` for build, type checks, tests, lint and formatting. Run `./scripts/harness/adversarial.sh` for local adversarial probes.
- With Elan installed, run `corepack npm run verify:lean` and `corepack npm run verify:overrides`. [Lean](formal/README.md) checks six bounded rules and models override selection. The separate override comparison exercises 292 seeded refund decisions. Neither authenticates real identities or proves production behavior.
- [Pages CI](.github/workflows/pages.yml) builds relative assets and checks desktop and mobile journeys in Chromium. The [Docker image](Dockerfile) serves the API and built console. [Fly.io](.github/workflows/deploy.yml) and [Render](render.yaml) are optional deployment paths. See [local operations](docs/reference/local-operations.md#run-the-container).

## Security

This educational reference implementation lacks production hardening. `POST /api/company-day` ignores `autoApproveException`. [Review security assumptions or report privately](.github/SECURITY.md).

[Contributing](.github/CONTRIBUTING.md) · [Report a bug](https://github.com/SafetyMP/CorpOS/issues/new?template=bug_report.yml) · [Request a feature](https://github.com/SafetyMP/CorpOS/issues/new?template=feature_request.yml) · [Code of conduct](.github/CODE_OF_CONDUCT.md) · [Apache 2.0](LICENSE)
