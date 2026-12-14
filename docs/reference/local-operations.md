# Local operations

[Documentation](../README.md) · [Build the simulator](../../README.md#quick-start)

The [example environment](local.env.example) documents optional settings. Export values in the shell running the API. Keep credentials out of version control.

## Exercise the connected console

Follow the [disposable console setup](../../README.md#connected-console) to build with a local-only test token. The server prints the [operations URL](http://localhost:3000/#ops). Select **Run company day** there to populate this server. The command-line scenario uses its own in-memory database. The public Pages site runs the browser exercise only.

- **Connected.** The header identifies the provider and enforcement mode. **Refresh records** reads the current queue, contracts, trust scores, spending and governance evidence. **Governor** shows the audit check, decision summaries, tool inventory and recent in-memory spans. Collector delivery is unverified.
- **Protected operator actions.** **Review history** shows deliberation for the selected request. Approval and rejection use the server-bound identity. After rejecting, the same session can submit a reason to appeal the latest eligible rejection once. The original deadline still applies. Refreshing the page clears this local shortcut. The API remains authoritative. A single operator cannot supply two independent votes.
- **Experimental trace comparison.** **Review traces** offers up to 20 recent successful tasks from the live event stream or its snapshot. Select a completed task and compare a candidate rule. This reads its stored steps and calculates changed effects without changing policy or calling the tools. It omits capital and execution checks. Paused tasks may have no saved trace. Use the queue to review those requests.

The server uses `DASHBOARD_API_TOKEN` by default. The optional console variable `VITE_DASHBOARD_API_TOKEN` is embedded in the browser bundle at build time. Keep credentials out of public assets. For a disposable local check, install Playwright Chromium and run `node --import tsx scripts/check-operations.ts` from the root after building. It creates an in-memory company and a temporary loopback-only test client, checks refusal without authentication, then tests review, replay and appeal. It leaves live integrations off.

## Trace an exception

For a concrete case, open [B009](https://safetymp.github.io/CorpOS/#rollout?view=evidence&case=B009). Alice and the Support account both resolve to Alice. The browser shows a pending result because only one distinct owner voted.

1. [TechnicalCheck](../../apps/console/src/Rollout.tsx) passes the two labels, roster event and stop flag to [replayApproval](../../packages/core/src/approval-replay.ts). The browser uses a synthetic directory. It never opens the company database.
2. [runApproval](../../scripts/replay-approval.ts) creates a fresh in-memory company, finds the pending restart and submits each vote to [decideException](../../packages/core/src/company.ts). The handler checks eligible owners against the current roster and counts each owner once.
3. After quorum, [executeApproved](../../packages/core/src/gateway.ts) checks policy again. A stop can prevent execution even after a valid approval. [The comparison test](../../test/approval-replay.test.ts) checks all 288 browser reference outcomes against simulator results.

## Replay and verify

After the [local build](../../README.md#quick-start), run these commands from the repository root.

```bash
corepack npm test -- test/approval-replay.test.ts
corepack npm test -- test/billing-observations.test.ts
corepack npm test -- test/shift-handoff*.test.ts
```

The [billing tests](../../test/billing-observations.test.ts) replay the [saved observations](../../apps/console/src/billing-observations.ts) in fresh companies. The handoff tests check which questions remain open. A successful adapter result still leaves service recovery and payment posting to verify.

For a local audit check, `npm run audit:verify` appends a boot event and checks the chain in `CORPOS_DB` (default `data/company.db`). Use a disposable database. See [Lean rules and runtime comparisons](../../formal/README.md) for the limits of each check.

## Decision API and knowledge search

### Decide an exception

Start the [local simulator](../../README.md#quick-start) with `DASHBOARD_API_TOKEN` set. By default, both POST requests below require `Authorization: Bearer <token>` with that token.

1. Check `GET /api/exceptions` for pending cases. If the list is empty, send `POST /api/company-day` to run a simulation, then fetch the list again.
2. For this example, choose the case whose `tool` is `ops.restart_service`. Substitute its `id` for `:id` in [`POST /api/exceptions/:id/decide`](../../apps/api/src/app.ts). Send `Content-Type: application/json` and a decision like this one.

```json
{"decision":"rejected","dissentReason":"Check the payment record first."}
```

Send `approved` or `rejected` as `decision`. The optional `dissentReason` must be a string. The server supplies the operator and tenant from `DASHBOARD_OPERATOR_ID` and `DASHBOARD_TENANT_ID`. With their defaults, a rejection of a pending case returns HTTP 200 and this JSON.

```json
{"ok":true,"decidedBy":"operator@dashboard","tenantId":"default","resumed":true,"executed":false}
```

Check the [decision result](../../packages/core/src/company.ts) before reporting success. An approval awaiting quorum returns `quorumPending: true` and a `votes` count. For a resumed task, `executed` tells you whether the action succeeded. A closed or expired case can return only `ok`, `decidedBy` and `tenantId` without changing the decision.

Request errors return JSON with an `error` string. Expect `400` for invalid JSON, decision or reason, `401` for missing or invalid authentication, `403` for another tenant’s case and `404` for an unknown ID.

### Search the knowledge base

After the [local build](../../README.md#quick-start), configure an MCP client to start `node packages/mcp-knowledge/dist/server.js` from the repository root. This [local server](../../packages/mcp-knowledge/src/server.ts) uses standard input and output and requires no dashboard token.

Call `search` with arguments `{"query":"refund"}`. The first case-insensitive match returns a text item.

```json
{"content":[{"type":"text","text":"refund: Refunds under $100 may be issued after CRM lookup."}]}
```

A miss returns `No KB hit` in the same text field. A missing or non-string `query` returns `isError: true` and a text item describing the validation error.

## Run the container

From the repository root, build the image and bind the demo to loopback.

```bash
docker build -t corpos .
docker run --rm -p 127.0.0.1:3000:3000 corpos
```

Open [localhost:3000](http://localhost:3000). For release automation see the optional [Fly.io workflow](../../.github/workflows/deploy.yml) and [service configuration](../../fly.toml). The workflow skips deployment when `FLY_API_TOKEN` is absent.
