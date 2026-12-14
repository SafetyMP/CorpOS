# CorpOS

CorpOS is a TypeScript reference implementation of a company-day simulator. It persists work contracts, routes tool calls through policy checks and pauses consequential actions for human review. Use it to test what happens when agents hand work across teams and the people authorized to approve it change mid-task.

[Quick start](#quick-start) · [Connected console](#connected-console) · [API](#api) · [Architecture](#architecture) · [Developer tools](#developer-tools) · [Verification](#verification) · [Documentation](docs/README.md)

## Demo

**[Try the business demo · Investigate a billing failure](https://safetymp.github.io/CorpOS/)**

The browser uses fictional service reports and a local vote model. It never calls the API, moves money or restarts a service. Open **Technical details** to try the saved-task replay. With Finance selected, set `billing.issue_refund` to **Require approval** and the limit to **Tier 2**. The refund and handoff both need approval. Raise the limit to 3 and only the handoff changes to a draft. **Inspect 288 comparisons** opens a separate test of simulated approval implementations. Select **Labels only** to inspect the two accounts behind B009. Both experiments preserve the business decision. [SafetyMP explains why authority at shift change matters](https://github.com/SafetyMP/SafetyMP/blob/main/docs/lessons/corp.md).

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

For a local run, leave `CORPOS_ALLOW_UNAUTHENTICATED` unset. This shell example binds one seeded approver and the default tenant. **Anyone who can read the built JavaScript can use its token.** Keep this machine isolated. Never reuse a credential or publish this build.

```bash
export DASHBOARD_API_TOKEN="$(node -p 'crypto.randomUUID()')"
export DASHBOARD_OPERATOR_ID=alice@corpos.local DASHBOARD_TENANT_ID=default
VITE_DASHBOARD_API_TOKEN="$DASHBOARD_API_TOKEN" corepack npm run build -w @corpos/console
CORPOS_DB=:memory: corepack npm run dev
```

1. Open [Operations](http://localhost:3000/#ops). Confirm `SimulationProvider`, then select **Run company day**. Review the timeline, department spending, agent trust and contract. **Refresh records** reloads server state.
2. Choose **Review traces**, select a completed Support task and **Compare rule** with **Deny**. Expect three changed decisions. This [experimental view](apps/console/src/OperationsReview.tsx) applies a single wildcard rule to up to 20 recent successful tasks, one task at a time. Inspect paused work in the queue.
3. Open **Review history** for `ops.restart_service`. **Approve** counts one eligible vote. Repeating it cannot meet a two-owner quorum. The server binds decisions and appeals to its configured operator and tenant. The default operator `operator@dashboard` has no seeded owner vote.
4. To exercise the rejection path, enter a **Dissent reason**, **Reject**, then give a reason to **Submit one-time appeal**. The request returns to review with its original deadline. The shortcut covers only the latest eligible rejection in this session. **Governor** shows the recorded decisions, local audit check, tool inventory, recent spans and educational OWASP and NIST mappings.
5. **Kill switch** blocks tool calls across the company. **Release kill** permits checks to resume. Neither action reverses completed work. Stop the server with Ctrl+C and discard the test build before sharing assets.

```bash
unset DASHBOARD_API_TOKEN VITE_DASHBOARD_API_TOKEN DASHBOARD_OPERATOR_ID DASHBOARD_TENANT_ID
corepack npm run build -w @corpos/console
```

<details>
<summary>Events, storage and local testing</summary>

Use `corepack npm start` for the server without file watching. `PORT` defaults to 3000. Without `CORPOS_DB`, the store uses `data/company.db` relative to the process working directory. Restarting loses pending callbacks, adapter state and in-memory traces of telemetry. The database can retain saved task steps. A stored approval alone cannot guarantee recovery.

The [event stream](apps/api/src/app.ts) at `GET /api/events` begins with a snapshot of agents, pending requests and recent events. It forwards new events and sends a heartbeat immediately, then about every 15 seconds. Leaving the connected console closes its subscription. A disconnect cancels that client’s timer and listener while other clients continue. The [process-local buffer](packages/core/src/events.ts) holds up to 200 events and resets on a new company day. [Disconnect regression](test/event-stream.test.ts).

With a token-free build and Playwright Chromium installed, run `node --import tsx scripts/check-operations.ts`. The [connected browser test](scripts/check-operations.ts) starts a disposable loopback server, checks refusal without credentials, then exercises the queue, replay, appeal and Governor. See [local setup](docs/reference/local-operations.md).

</details>

## API

The [Hono service](apps/api/src/app.ts) exposes 14 routes. On a disposable local server, read `GET /api/health` for provider and enforcement mode. `GET /api/firm`, `/api/contracts`, `/api/exceptions` and `/api/governance` expose company state. **Reads and the read-only replay POST are unauthenticated.** Keep the service private and use fictional data only.

<details>
<summary>Replay a stored task and interpret the changes</summary>

After a company day, use the completed Finance task ID displayed in **Review traces**. Replace `TASK_ID` in this shell example.

```bash
trace="http://localhost:3000/api/traces/TASK_ID"
curl -fsS "$trace"
curl -fsS "$trace/counterfactual" -H 'Content-Type: application/json' \
  -d '{"rules":[{"tool":"billing.*","effect":"approve"}],"maxAutonomousRisk":2}'
```

The GET returns parsed steps. The POST returns only changed decisions in `diffs`, with `tool`, `did`, `would` and `reason`. For this trace expect `draft → approve` on the refund and `allow → approve` on the handoff. Rules use the first exact, prefix (`billing.*`) or wildcard (`*`) match. Effects are `allow`, `deny`, `draft` or `approve`. Unmatched tools assume risk 3 and require approval below that limit, otherwise a draft. Limits are integers from 0 through 5. This approximation compares recorded steps independently. It never executes tools or checks available capital. The runtime policy engine separately orders overrides by priority.

</details>

<details>
<summary>Control the simulator and inspect a review</summary>

By default, these POST routes require `Authorization: Bearer <DASHBOARD_API_TOKEN>`. Send JSON bodies with `Content-Type: application/json`. Read deliberation at `GET /api/exceptions/:id/deliberation`.

| Route                         | Body and outcome                                                                                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/company-day`            | `{}` runs a day in the server company. HTTP cannot auto-approve the restart.                                                                                                 |
| `/api/exceptions/:id/decide`  | `{"decision":"approved"}` or `{"decision":"rejected","dissentReason":"Check posting"}`. Inspect `quorumPending`, `votes`, `resumed` and `executed` before reporting success. |
| `/api/exceptions/:id/appeal`  | `{"reason":"New evidence"}` reopens an eligible rejection once. The server sweeps expired requests at startup and every 30 seconds.                                          |
| `/api/kill`                   | `{"killed":true}` sets the company stop. Use `false` to release it.                                                                                                          |
| `/api/governance/enforcement` | `{"mode":"strict"}` enforces authorization. `audit` records would-be denials and lets that layer pass. Other checks still apply. `CORPOS_ENFORCEMENT` sets the initial mode. |

Expect 400 for malformed decision fields, 401 for missing bearer, 403 for cross-tenant decisions and 404 for unknown IDs. See the [decision example](docs/reference/local-operations.md#decide-an-exception).

</details>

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

| Surface             | Entry points and limits                                                                                                                                                                                                                                                                                                                              | Check                                                                                          |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| HTTP service        | [Hono routes](apps/api/src/app.ts) expose firm state, contracts, deliberation, decisions, appeals, kill control, governance and trace replay. [Server startup](apps/api/src/index.ts) schedules expiry. The operator and tenant come from server configuration.                                                                                      | [Dashboard identity](test/dashboard-identity.test.ts)                                          |
| Operations          | [Preact console](apps/console/src/main.tsx) uses `#ops` for the live simulator timeline and queue and `#governor` for governance, [inventory](docs/aibom.json) and audit status. [Server-sent events](packages/core/src/events.ts) stream changes.                                                                                                   | [Connected browser](scripts/check-operations.ts) · [Shared simulator](test/governance.test.ts) |
| Telemetry           | [GenAI spans](packages/core/src/otel.ts) stay in memory. Optional OTLP export is best effort. [Control mappings](docs/reference/governance-crosswalk.md) are educational.                                                                                                                                                                            | [Local probes](scripts/harness/adversarial-run.mjs)                                            |
| Model and knowledge | [SimulationProvider](packages/core/src/llm.ts) scripts the day. An explicitly configured HTTP provider can send requests externally. With `withMcp`, the [client](packages/core/src/mcp-client.ts) invokes a [stdio search server](packages/mcp-knowledge/src/server.ts). [Elicitation](packages/core/src/elicitation.ts) polls the exception queue. | [MCP subprocess](test/company-day.test.ts) · [Elicitation](test/governance-r3.test.ts)         |

<details>
<summary>Optional integrations and their limits</summary>

- For local knowledge search after build, use `runCompanyDay({ withMcp: true })` with a fresh company. The client launches a stdio subprocess. An MCP client can start `node packages/mcp-knowledge/dist/server.js` and call `search` with `{"query":"refund"}` for a policy excerpt. Missing queries fail validation. A miss returns `No KB hit`. [Protocol example](docs/reference/local-operations.md#search-the-knowledge-base).
- `elicitViaException(company, id)` polls a queued decision for up to 30 seconds by default. It is an in-process helper, separate from the knowledge server.
- `CORPOS_PROVIDER=simulation` selects scripted behavior. A configured OpenRouter key with live selection can send prompts externally. `CORPOS_OTLP_ENDPOINT` enables best-effort HTTP export of span data. Leave both integrations off for local tests and CI. The console cannot confirm collector delivery.

</details>

### Browser models

| Inspect                        | Source                                                                                                                                                                                                                                                                                       | Check                                                                                                                              |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Incident reports and follow-up | [Incident desk](apps/console/src/IncidentDesk.tsx), [shift planner](packages/core/src/shift-handoff.ts) and [pilot worksheet](apps/console/src/BillingCase.tsx) keep service readings, payment confirmation and staffing assumptions separate.                                               | [Observations](test/billing-observations.test.ts) · [Receipts](test/shift-handoff-records.test.ts)                                 |
| Approval behavior              | [Vote replay](packages/core/src/approval-replay.ts) resolves aliases and roster changes. [Rollout](packages/core/src/rollout.ts) compares four rules on 288 synthetic histories. [Comparison](packages/core/src/approval-comparison.ts) distinguishes missing results from unknown outcomes. | [Simulator parity](test/approval-replay.test.ts) · [Rule totals](test/rollout.test.ts) · [Handoffs](test/approval-handoff.test.ts) |
| Saved task replay              | [Trace exercise](apps/console/src/TraceLab.tsx) runs the API comparison function on [five saved decisions](apps/console/src/task-traces.ts).                                                                                                                                                 | [Fresh simulator and API parity](test/task-traces.test.ts)                                                                         |
| Technical exploration          | [System map](apps/console/src/SystemMap.tsx) reads real tool metadata, evaluates delegation and runs synthetic comparisons. The API inspector is a route reference.                                                                                                                          | [Browser checks](scripts/check-approval-replay.ts)                                                                                 |

The [router](apps/console/src/main.tsx) opens the shift timeline by default. Existing bookmarks still work for `#case` (billing and handoff), `#guide` (request traces), `#approval` (vote history) and `#approval-check` (implementation comparison). Only `#ops` and `#governor` require the connected service.

## Developer tools

Run these from the root after building. Use fictional inputs and a disposable database.

| Command                                                       | Purpose                                                                                                                                                       |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `corepack npm test -- test/approval-replay.test.ts`           | Compare the reference outcome against isolated simulator runs for all 288 histories.                                                                          |
| `node --import tsx scripts/compare-approvals.ts --challenges` | Print synthetic cases. The [comparison guide](docs/guides/approval-replay.md#compare-another-rule) covers observed CSV, per-case replay and checked handoffs. |
| `corepack npm run replay:approval -- example.json`            | Validate a local regression and replay the full and reduced cases with the [regression CLI](scripts/replay-approval.ts).                                      |
| `node --import tsx scripts/record-shift-handoff.ts`           | Reproduce pending, stopped and successful [simulator receipts](scripts/record-shift-handoff.ts).                                                              |
| `CORPOS_DB=:memory: corepack npm run audit:verify`            | Append a boot event and [verify the audit chain](scripts/audit-verify.ts) on a fresh store.                                                                   |

<details>
<summary>Turn a comparison into a local regression</summary>

Use a temporary directory for the following generated files. The [comparison CLI](scripts/compare-approvals.ts) emits 288 synthetic rows. The initial `unknown` placeholders are sufficient to reproduce the reference case.

```bash
work="$(mktemp -d)"
compare_corpos_approvals() { node --import tsx scripts/compare-approvals.ts "$@"; }
compare_corpos_approvals --challenges > "$work/observed.csv"
compare_corpos_approvals --replay B018 "$work/observed.csv" > "$work/case.json"
corepack npm run replay:approval -- "$work/case.json"
compare_corpos_approvals --handoff B018 "$work/observed.csv" rev1 > "$work/handoff.json"
compare_corpos_approvals --check-handoff "$work/handoff.json" "$work/observed.csv"
```

B018 should resolve to `stopped` in an isolated company. The handoff still reports an unknown observation. Only the reference runs. Replace the CSV outcome column with actual `ran`, `stopped`, `pending` or `unknown` observations, keeping synthetic IDs and inputs intact. Run `compare_corpos_approvals "$work/observed.csv"`. Exit 0 means all matched, 2 reports differences or incomplete observations, and 1 indicates invalid input. The CLI accepts regular files up to 32 KiB for comparisons and handoffs.

</details>

## Verification

- Run `./scripts/harness/verify.sh` for build, type checks, tests, lint and formatting. Run `./scripts/harness/adversarial.sh` for local adversarial probes.
- With Elan installed, run `corepack npm run verify:lean` and `corepack npm run verify:overrides`. [Lean](formal/README.md) checks six bounded rules and models override selection. The separate override comparison exercises 292 seeded refund decisions. Neither authenticates real identities or proves production behavior.
- [Pages CI](.github/workflows/pages.yml) builds relative assets and checks desktop and mobile journeys in Chromium. The [Docker image](Dockerfile) serves the API and built console. [Fly.io](.github/workflows/deploy.yml) and [Render](render.yaml) are optional deployment paths. See [local operations](docs/reference/local-operations.md#run-the-container).

## Security

This educational reference implementation lacks production hardening. `POST /api/company-day` ignores `autoApproveException`. [Review security assumptions or report privately](.github/SECURITY.md).

[Contributing](.github/CONTRIBUTING.md) · [Report a bug](https://github.com/SafetyMP/CorpOS/issues/new?template=bug_report.yml) · [Request a feature](https://github.com/SafetyMP/CorpOS/issues/new?template=feature_request.yml) · [Code of conduct](.github/CODE_OF_CONDUCT.md) · [Apache 2.0](LICENSE)
