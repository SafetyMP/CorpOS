# CorpOS — agent notes

CorpOS is a **company-day simulation**: firm model, work contracts, PDP/PEP
policy gates, and humans who Approve / Reject / Kill. It is not an agent
orchestration framework (not LangGraph, not CrewAI). LLM calls are optional
actors inside the sim (`CORPOS_ALLOW_LIVE=1`) and must never run in CI.

Factory / corporate-site overlay: [`docs/maintainers/site-contract.md`](docs/maintainers/site-contract.md).
Positioning: [`docs/adr/simulation-scope.md`](docs/adr/simulation-scope.md).

## Commands

| Command                            | Purpose                                                                 |
| ---------------------------------- | ----------------------------------------------------------------------- |
| `./scripts/harness/verify.sh`      | Definition of Done — build, typecheck, test, lint, format, stack guards |
| `./scripts/harness/adversarial.sh` | Authorized local adversarial probes                                     |
| `npm test`                         | Unit tests                                                              |
| `npm run scenario`                 | Simulated day succeeds with the refund recorded and restart pending     |
| `npm run audit:verify`             | Hash-chained audit receipts                                             |

A change is not done until `./scripts/harness/verify.sh` is green.

## Layout

| Path                     | Responsibility                                               |
| ------------------------ | ------------------------------------------------------------ |
| `packages/core`          | Firm model, work contracts, gateway / PDP / PEP, company day |
| `packages/mcp-knowledge` | Local MCP knowledge server (stdio)                           |
| `apps/api`               | Hono REST + SSE                                              |
| `apps/console`           | Vite + Preact ops console                                    |

## Hard rules

- **Never auto-approve from HTTP.** `POST /api/company-day` ignores
  `autoApproveException`. Tests may pass that flag to the in-process
  `runCompanyDay` helper only.
- **Never live LLM in CI.** Default provider is `SimulationProvider`.
  `CORPOS_ALLOW_LIVE` and `OPENROUTER_API_KEY` must stay unset in verify and CI.
- Do not add LangGraph, CrewAI, or other graph/crew runtimes to “keep up.”
  See [`docs/adr/simulation-scope.md`](docs/adr/simulation-scope.md).
- Do not introduce Express or `better-sqlite3`.
- Never commit secrets, `*.db`, `.env`, or `dist/`.

## Coding standards (September 2026)

Path-specific Copilot instructions: [`.github/instructions/`](.github/instructions/).
Repository-wide Copilot file: [`.github/copilot-instructions.md`](.github/copilot-instructions.md).
Copilot code review skill: [`.github/skills/code-review/SKILL.md`](.github/skills/code-review/SKILL.md).
