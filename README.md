# CorpOS

**One missing credit or a billing failure?** Support has one complaint. Finance recorded a $49 refund, but Ada still can’t see it. Check other customers’ payments before deciding whether to trace her credit or ask Operations to investigate a shared failure.

CorpOS rehearses a company day where software agents can pass work between teams. People keep authority over changes that might disrupt customers. [SafetyMP examines who retains that authority at shift change](https://github.com/SafetyMP/SafetyMP/blob/main/docs/lessons/corp.md).

[Try the billing incident](https://safetymp.github.io/CorpOS/) · [Documentation](docs/README.md) · [Contributing](.github/CONTRIBUTING.md)

## Demo

- Compare **Report A** and **Report B**. Route one credit to Payments or propose a shared restart. Both paths lead to **Brief the next shift**. Check what Support can tell Ada and decide whether a 30-day pilot justifies the staff time.
- If you request a restart, choose how to count votes. Across 288 example requests, trusting the original staff list allows 60 restarts without enough votes. Pausing every request causes 36 needless delays.
- Choose **Try one person twice**, then **Technical check** to test another voter without changing the business decision. [Inspect the agents’ handoffs](https://safetymp.github.io/CorpOS/#rollout?view=evidence) or [walk through the cases](docs/guides/approval-replay.md).

These counts describe a fixed test set. The browser runs locally with fictional identities, without a login, live payments or service changes.

## Quick start

Use Node.js 22 and Corepack with the pinned npm 11.17.0. Leave `CORPOS_ALLOW_LIVE` and `OPENROUTER_API_KEY` unset.

```bash
corepack npm ci --include=dev
corepack npm run build
corepack npm run scenario
```

Expect `"ok": true`, `"handoffs": 2` and `"awaitingExceptions": 1`. The simulator records a refund in memory and waits for a human decision on the restart. Run `corepack npm run dev` to open the [local console](http://localhost:3000/#ops). See [Docker and API examples](docs/guides/local-operations.md).

## Architecture

The [company-day simulator](packages/core/src/company-day.ts) hands work between departments. The [exception handler](packages/core/src/company.ts) checks votes before the [gateway](packages/core/src/gateway.ts) decides whether the action can run. The [HTTP API](apps/api/), [console](apps/console/) and [knowledge server](packages/mcp-knowledge/) expose that model.

## Verification

Run `corepack npm test` after building or `./scripts/harness/verify.sh` for the full contributor checks. [Lean proofs and runtime comparisons](formal/README.md) cover specific modeled rules.

## Security

This educational reference architecture lacks production hardening. The API ignores `autoApproveException` on `POST /api/company-day` and requires a dashboard token for approve and kill operations by default. [Review assumptions or report privately](.github/SECURITY.md).

[Report a bug](https://github.com/SafetyMP/CorpOS/issues/new?template=bug_report.yml) · [Request a feature](https://github.com/SafetyMP/CorpOS/issues/new?template=feature_request.yml) · [Code of conduct](.github/CODE_OF_CONDUCT.md) · [Apache 2.0](LICENSE)
