# Project context

CorpOS is a company-day simulation: firm model, work contracts, and a tool gateway. It is not an agent framework and not production SaaS.

Workspaces: `packages/core`, `packages/mcp-knowledge`, `apps/api`, `apps/console`.

Commands: `npm run dev`, `npm test`, `npm run scenario`, `npm run audit:verify`,
`./scripts/harness/verify.sh`, `./scripts/harness/adversarial.sh`.

- `npm run scenario` exits 0 when the scripted refund stays on the ledger
  and the restart awaits review. Only tests may opt into automatic approval.
- Live LLM requires `CORPOS_ALLOW_LIVE=1` and `OPENROUTER_API_KEY` (company-day uses
  `HttpLLMProvider` when live; `/api/health.mode` reports `live` only then).
- Shared mode (`CORPOS_MODE=shared` + `DASHBOARD_API_TOKEN`) gates approve/kill on
  the API via Bearer; console sends `VITE_DASHBOARD_API_TOKEN` when configured.
  Decide/appeal bind `decidedBy` and tenant to `DASHBOARD_OPERATOR_ID` /
  `DASHBOARD_TENANT_ID` (not the request body).

Site id: `corpos`. Program: `corpos-autonomous-company-r3`.
G1–G6 firm governance coded; TTL scheduler; console Bearer; orchestrator-driven day; live SSE.
