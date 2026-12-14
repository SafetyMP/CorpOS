# Future of the Firm

CorpOS is a **company-day simulation**. The thesis:

> Autonomy is an organizational design problem. Future companies are policy + authority + capital + trust + exception queues + **community governance** — not chatbots with tools.

## Four layers

1. **Firm model** — org graph, membership (G1), deliberation (G2), quorum (G3), dissent (G4), transparency (G5), appeal (G6), capital, SLAs.
2. **Work model** — work contracts, handoffs with delegation envelopes, draft→settle, compensating actions, orchestrator `enqueueAndRun` / `waitForResume`.
3. **Control plane** — MCP-gated tools (+ elicitation), fail-closed risk ladder, durable HITL, kill/budgets, run traces, TTL scheduler.
4. **Governance plane** — PEP (ToolGateway) plus TypeScript three-layer checks in `packages/core/src/authz.ts`. There is no Cedar engine and no Rego runtime. Strict and audit modes, OTel GenAI (+ optional OTLP), AIBOM, and the OWASP ASI / NIST AI RMF crosswalk sit beside that.

Interop protocols (MCP, optional A2A later) are **transport**. They do not encode community governance — CorpOS does.

Humans govern **by exception** in the ops console (Approve / Reject / Kill). Autonomy is **earned** from evidence (trust ledger), not granted in prompts. `POST /api/company-day` ignores `autoApproveException`. Tests pass that flag only to `runCompanyDay`.

## Explore one company day

Follow the [quick start](../README.md#quick-start) to start the local service. Open the [billing case](http://localhost:3000/#case), inspect the settled credit and service samples, and decide who should own the next action. Open **Trace this case** to see the six-call timeline and compare the restart under three quorum and gateway trials. Returning restores your investigation and sponsor worksheet.

## Providers

- **Simulation** (default): deterministic CI and demos (scripted company-day)
- **Live**: `CORPOS_ALLOW_LIVE=1` + `OPENROUTER_API_KEY` wires `HttpLLMProvider` into company-day/orchestrator; health `mode` is `live` only then

## Stack appendix

Node 22+ · TypeScript · npm workspaces · Hono · Drizzle + libsql · official MCP TypeScript SDK · Vite + Preact · custom agent loop · SimulationProvider CI · OTel GenAI attribute spans.

Rejected for this reference: Temporal, Next.js, agent frameworks as core, `better-sqlite3`, Python rewrite, Microsoft AGT as a hard dependency.
