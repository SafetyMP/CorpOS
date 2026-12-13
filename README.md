# CorpOS

CorpOS simulates one day at a company. Support hands a refund to Finance, Finance asks Operations to check a shared billing service, and a human reviewer decides whether to authorize a restart. Each handoff records who owns the work and which actions they can take.

[Open Ada’s case](https://safetymp.github.io/CorpOS/) · [Quick start](#quick-start) · [Documentation](docs/README.md) · [Contributing](CONTRIBUTING.md)

[![CI](https://github.com/SafetyMP/CorpOS/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/SafetyMP/CorpOS/actions/workflows/ci.yml)
[![CodeQL](https://github.com/SafetyMP/CorpOS/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/SafetyMP/CorpOS/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/SafetyMP/CorpOS/badge)](https://scorecard.dev/viewer/?uri=github.com/SafetyMP/CorpOS)
[![License: Apache-2.0](https://img.shields.io/github/license/SafetyMP/CorpOS)](LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A522-339933?logo=node.js&logoColor=white)](#quick-start)

## Demo

Ada’s statement still shows a $49 charge. The refund ledger shows a credit. Should Support trace the payment or ask Operations to restart a service shared by every customer?

### Trace Ada’s handoff through the simulator

1. [Inspect the case file](https://safetymp.github.io/CorpOS/) and choose a handoff.
2. [Trace the decision](https://safetymp.github.io/CorpOS/#guide) through the approval votes and the gateway’s final policy check.
3. [Prepare the next shift’s note](docs/guides/shift-handoff.md). Separate the restart result from evidence of recovery, and the refund entry from confirmation of posting.

The public case replays saved simulation records. It never issues a payment or restarts a service.

## Quick start

Use Node.js 22, Corepack and the repository’s pinned npm 11.17.0. Run these commands from the repository root. Leave `CORPOS_ALLOW_LIVE` and `OPENROUTER_API_KEY` unset for the default simulation.

```bash
corepack npm ci --include=dev
corepack npm run build
corepack npm run scenario
```

Look for `"ok": true`, `"handoffs": 2` and `"awaitingExceptions": 1`. The simulated refund remains on the ledger and the restart awaits a human decision. The command uses an in-memory database.

Run `corepack npm run dev` and open [localhost:3000](http://localhost:3000) for the local console. The API uses `PORT` if set. See [container setup](docs/README.md#run-the-container) for Docker.

## Architecture

| Component                                   | Responsibility                                                                                                                                                                                |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Core](packages/core/)                      | Work contracts, [company day](packages/core/src/company-day.ts), [policy](packages/core/src/policy.ts), [gateway](packages/core/src/gateway.ts) and [audit trail](packages/core/src/audit.ts) |
| [API](apps/api/)                            | Hono HTTP routes and server-sent events                                                                                                                                                       |
| [Console](apps/console/)                    | Vite and Preact interface for the billing case and operations                                                                                                                                 |
| [Knowledge server](packages/mcp-knowledge/) | Local Model Context Protocol server over standard input                                                                                                                                       |

`POST /api/company-day` ignores `autoApproveException`. The [exception handler](packages/core/src/company.ts) checks eligible votes before the gateway checks whether the action can run. See the [architecture decisions](docs/adr/README.md).

See [Decision API and knowledge search](docs/README.md#decision-api-and-knowledge-search) for request examples, authentication and results.

## Verification

After building, run `npm test` for the suite or `./scripts/harness/verify.sh` for the full contributor gate. [Reproduce the saved trials](docs/README.md#replay-and-verify) to compare the displayed votes and results with a fresh simulation.

### Lean verification

The [proofs and runtime checks](formal/README.md) cover proposal risk, policy overrides, appeals, expiry, audit ordering and handoff recommendations. Their scope ends at the modeled rules and the tested inputs.

## Security

CorpOS is an educational reference architecture with simulated actors. It lacks production hardening. Approve and kill operations require `DASHBOARD_API_TOKEN` by default, including in local mode. Review [security assumptions](SECURITY.md) before configuring identities or network access. Keep live models disabled in CI.

## Feedback

[Report a bug](https://github.com/SafetyMP/CorpOS/issues/new?template=bug_report.yml) or [request a feature](https://github.com/SafetyMP/CorpOS/issues/new?template=feature_request.yml). For security issues, [report privately](SECURITY.md).

[Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Apache License 2.0](LICENSE)
