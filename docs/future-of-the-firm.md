# Who retains authority when work moves?

A team can delegate a task to an agent without granting every action the agent might propose. CorpOS models those permissions separately. A support request can transfer to Finance, Finance can settle an eligible credit, and Operations still needs human approval for a shared restart.

## Follow one company day

Use the [quick start](../README.md#quick-start) to run the [scripted company day](../packages/core/src/company-day.ts). Follow its timeline from the original contract to the pending restart. The simulator records the credit on its ledger. That entry alone cannot establish whether the customer’s bank posted it.

The [browser exercise](guides/approval-replay.md#route-the-complaint) adds fictional service readings and lets you vary the staffing change, votes and stop decision. The [developer trace](reference/local-operations.md#trace-an-exception) shows how to reproduce the approval outcome in a fresh company.

## Four layers

| Layer | What the model tracks |
| --- | --- |
| Firm | [Membership, deliberation, voting, dissent, transparency and appeals](reference/governance-crosswalk.md#firm-governance-labels-g1g6), capital, trust and service deadlines. |
| Work | [Contracts and handoffs](adr/0002-work-contracts.md), delegated authority, staged drafts, settlement and compensation. The [orchestrator](../packages/core/src/orchestrator.ts) persists and resumes tasks. |
| Control | [Policy evaluation](../packages/core/src/policy.ts), budget and stop checks, approval queues, expiry and the [tool gateway](../packages/core/src/gateway.ts). People can approve, reject or stop work. |
| Governance | [TypeScript authorization checks](../packages/core/src/authz.ts) with strict and audit modes, [audit history](../packages/core/src/audit.ts), [OpenTelemetry events](../packages/core/src/otel.ts) and an [inventory](aibom.json) of actors, models and tools. |

The [MCP server](../packages/mcp-knowledge/src/server.ts) handles knowledge search. The company model governs the right to act. The HTTP entry point ignores `autoApproveException`. Only tests may pass it directly to `runCompanyDay`.

## Providers and stack

The default `SimulationProvider` supplies scripted calls for CI and local runs. The [provider resolver](../packages/core/src/llm.ts) can construct an HTTP client when a key and live mode are configured. Keep `OPENROUTER_API_KEY`, `CORPOS_ALLOW_LIVE` and `CORPOS_PROVIDER` unset for verification. See the [provider decision](adr/0011-provider-strategy.md).

The Node.js workspaces use TypeScript, Hono, Drizzle with libSQL, the MCP TypeScript SDK and Vite with Preact. [Architecture decisions](adr/README.md) record the stack choices and [simulation boundaries](adr/simulation-scope.md).

[Documentation index](README.md)
