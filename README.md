# CorpOS

CorpOS is a TypeScript reference implementation of a company-day simulator. It persists work contracts, routes tool calls through policy checks and pauses consequential actions for human review. Use it to test what happens when agents hand work across teams and the people authorized to approve it change mid-task.

Start with [runCompanyDay](packages/core/src/company-day.ts), the [approval tests](test/approval-replay.test.ts) or the [documentation index](docs/README.md).

## Demo

**[Try the business demo · Investigate a billing failure](https://safetymp.github.io/CorpOS/)**

The browser exercise uses fictional service reports and a local vote model. It runs without the API and never moves money or restarts a service. [SafetyMP explains why authority at shift change matters](https://github.com/SafetyMP/SafetyMP/blob/main/docs/lessons/corp.md).

## Quick start

Use Node.js 22 and Corepack with the pinned npm 11.17.0. Leave `CORPOS_ALLOW_LIVE` and `OPENROUTER_API_KEY` unset. Run from the repository root.

```bash
corepack npm ci --include=dev
corepack npm run build
corepack npm run scenario
corepack npm test
```

The scenario creates an in-memory company. Expect `"ok": true`, `"handoffs": 2` and `"awaitingExceptions": 1`. The simulated refund stays on the ledger while the billing restart waits for review.

Run `corepack npm run dev` to serve the API and [local operations console](http://localhost:3000/#ops). Dashboard mutations require a bearer token by default. See [local operations and API examples](docs/reference/local-operations.md).

## Architecture

| Entry point                                                                                           | Responsibility                                                                   |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| [Company day](packages/core/src/company-day.ts) and [orchestrator](packages/core/src/orchestrator.ts) | Pass the contract from Support to Finance to Operations and record the timeline. |
| [PolicyEngine](packages/core/src/policy.ts) and [ToolGateway](packages/core/src/gateway.ts)           | Evaluate tool requests and recheck policy before executing an approved action.   |
| [decideException](packages/core/src/company.ts)                                                       | Count distinct eligible owners on the current roster and resume approved work.   |
| [Hono API](apps/api/src/app.ts) and [Preact console](apps/console/src/main.tsx)                       | Expose the local simulator, review queue and audit events.                       |
| [MCP knowledge server](packages/mcp-knowledge/src/server.ts)                                          | Serve the example knowledge base over standard input and output.                 |

## Verification

The [replay test](test/approval-replay.test.ts) compares the [browser rule](packages/core/src/approval-replay.ts) against [288 isolated simulator runs](scripts/replay-approval.ts). [Lean checks](formal/README.md) cover specific modeled rules. Run `./scripts/harness/verify.sh` for the contributor checks.

## Security

This educational reference implementation lacks production hardening. `POST /api/company-day` ignores `autoApproveException`. [Review security assumptions or report privately](.github/SECURITY.md).

[Contributing](.github/CONTRIBUTING.md) · [Report a bug](https://github.com/SafetyMP/CorpOS/issues/new?template=bug_report.yml) · [Request a feature](https://github.com/SafetyMP/CorpOS/issues/new?template=feature_request.yml) · [Code of conduct](.github/CODE_OF_CONDUCT.md) · [Apache 2.0](LICENSE)
