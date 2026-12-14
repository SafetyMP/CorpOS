# Governance crosswalk

[Documentation](../README.md) · [Tool inventory](../aibom.json) · [Authorization code](../../packages/core/src/authz.ts)

This educational mapping describes the simulation. It provides no certification.

## NIST AI RMF

| Function | CorpOS control |
| --- | --- |
| GOVERN | ToolGateway PEP + TypeScript three-layer checks in `packages/core/src/authz.ts` (`strict` default; `audit` via env/API). No Cedar engine and no Rego runtime |
| MAP | `docs/aibom.json` inventory of agents, models, tools, MCP servers |
| MEASURE | OTel GenAI spans (`invoke_agent`, `execute_tool`, `chat`) + trust ledger |
| MANAGE | Exception HITL, kill switch, compensators, capital caps, appeal (G6) |

## Firm governance labels (G1–G6)

| Label | Status in this reference |
| --- | --- |
| **G1** membership / agent `active` | Implemented |
| **G2** deliberation trail | Implemented |
| **G3** quorum N-of-M for L4+ | Implemented |
| **G4** dissent on reject | Implemented |
| **G5** decision transparency | Implemented |
| **G6** appeal / escalation | Implemented |

The [governance tests](../../test/governance-r3.test.ts) exercise deliberation entries, quorum, transparency records and single-use appeals. The [company implementation](../../packages/core/src/company.ts) records exception state.

## OWASP Top 10 for Agentic Applications 2026

See the Governor endpoint `/api/governance` and the [local scenario checks](../../scripts/harness/adversarial-run.mjs).

## Related standards

- ISO/IEC 42001 / EU AI Act Art. 50: transparency records via Governor + audit chain
- MCP 2025-11-25: elicitation-aligned privileged flows via exception queue; shared demo uses Bearer token (`DASHBOARD_API_TOKEN` / `VITE_DASHBOARD_API_TOKEN`), not a full OAuth flow
- OTel GenAI semantic conventions (Development): span attributes `gen_ai.*`; optional OTLP export
