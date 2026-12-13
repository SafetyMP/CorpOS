# CorpOS documentation

[Run locally](../README.md#quick-start) · [Replay two votes](https://safetymp.github.io/CorpOS/#approval) · [Open Ada’s case](https://safetymp.github.io/CorpOS/#case) · [Report a vulnerability](../SECURITY.md)

## Follow the refund

| Question | Start here |
| --- | --- |
| Who is eligible to approve at shift change? | [Approval replay, ticket comparison and regression export](guides/approval-replay.md) |
| Who owns each handoff? | [Company-day walkthrough](future-of-the-firm.md) and [script](../packages/core/src/company-day.ts) |
| What can the next shift infer from a restart? | [Handoff exercise and evidence limits](guides/shift-handoff.md) |
| How could a team evaluate this workflow? | [Pilot worksheet source](../apps/console/src/BillingCase.tsx) and [suggested comparison](guides/shift-handoff.md#what-would-justify-a-pilot) |

## Replay and verify

After the [local build](../README.md#quick-start), run these commands from the repository root.

```bash
npx vitest run test/approval-replay.test.ts
npx vitest run test/billing-observations.test.ts
npx vitest run test/shift-handoff*.test.ts
```

The [billing tests](../test/billing-observations.test.ts) replay the [saved observations](../apps/console/src/billing-observations.ts) in fresh companies. The handoff tests check which questions remain open. A successful adapter result still leaves service recovery and payment posting to verify.

For a local audit check, `npm run audit:verify` appends a boot event and checks the chain in `CORPOS_DB` (default `data/company.db`). Use a disposable database. See [Lean rules and runtime comparisons](../formal/README.md) for the limits of each check.

## Decision API and knowledge search

### Decide an exception

Start the [local simulator](../README.md#quick-start) with `DASHBOARD_API_TOKEN` set. By default, both POST requests below require `Authorization: Bearer <token>` with that token.

1. Check `GET /api/exceptions` for pending cases. If the list is empty, send `POST /api/company-day` to run a simulation, then fetch the list again.
2. For this example, choose the case whose `tool` is `ops.restart_service`. Substitute its `id` for `:id` in [`POST /api/exceptions/:id/decide`](../apps/api/src/app.ts). Send `Content-Type: application/json` and a decision like this one.

```json
{"decision":"rejected","dissentReason":"Check the payment record first."}
```

Send `approved` or `rejected` as `decision`. The optional `dissentReason` must be a string. The server supplies the operator and tenant from `DASHBOARD_OPERATOR_ID` and `DASHBOARD_TENANT_ID`. With their defaults, a rejection of a pending case returns HTTP 200 and this JSON.

```json
{"ok":true,"decidedBy":"operator@dashboard","tenantId":"default","resumed":true,"executed":false}
```

Check the [decision result](../packages/core/src/company.ts) before reporting success. An approval awaiting quorum returns `quorumPending: true` and a `votes` count. For a resumed task, `executed` tells you whether the action succeeded. A closed or expired case can return only `ok`, `decidedBy` and `tenantId` without changing the decision.

Request errors return JSON with an `error` string. Expect `400` for invalid JSON, decision or reason, `401` for missing or invalid authentication, `403` for another tenant’s case and `404` for an unknown ID.

### Search the knowledge base

After the [local build](../README.md#quick-start), configure an MCP client to start `node packages/mcp-knowledge/dist/server.js` from the repository root. This [local server](../packages/mcp-knowledge/src/server.ts) uses standard input and output and requires no dashboard token.

Call `search` with arguments `{"query":"refund"}`. The first case-insensitive match returns a text item.

```json
{"content":[{"type":"text","text":"refund: Refunds under $100 may be issued after CRM lookup."}]}
```

A miss returns `No KB hit` in the same text field. A missing or non-string `query` returns `isError: true` and a text item describing the validation error.

## Navigate the implementation

- [Repository layout](../README.md#architecture) and [architecture decisions](adr/README.md) explain the workspace boundaries.
- [Design scope](DESIGN-PIVOT.md), [governance crosswalk](guides/governance-crosswalk.md) and [agent and tool inventory](aibom.json) describe the reference model. The mapping is educational and provides no certification.
- [Contributing](../CONTRIBUTING.md) covers local checks and pull requests. See [operator captures](assets/README.md) for the historical images. The [factory overlay](factory-overlay.md) describes the separate site handoff process.

## Run the container

From the repository root, build the image and bind the demo to loopback.

```bash
docker build -t corpos .
docker run --rm -p 127.0.0.1:3000:3000 corpos
```

Open [localhost:3000](http://localhost:3000). For release automation see the optional [Fly.io workflow](../.github/workflows/deploy.yml) and [service configuration](../fly.toml). The workflow skips deployment when `FLY_API_TOKEN` is absent.
