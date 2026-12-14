# CorpOS

**Which approval rule would you trust for a shared billing restart?** When Ada’s $49 credit goes missing, Finance asks Operations to check billing. The team proposes a restart that could interrupt payments for everyone. One of the two voters goes off duty before the second vote. CorpOS lets teams rehearse a company day where software agents transfer work across departments. People retain authority over changes that could disrupt customers.

[Try the rollout simulation](https://safetymp.github.io/CorpOS/) · [Documentation](docs/README.md) · [Contributing](.github/CONTRIBUTING.md)

## Demo

Choose how to count votes. Change who’s on duty or let a manager block the restart. Across 288 example requests, trusting the original staff list allows 60 restarts without enough votes. Pausing every request causes 36 needless delays. Open [Technical details](https://safetymp.github.io/CorpOS/#rollout?view=evidence) to see which votes counted and how the agents passed the work along. Choose **Try one person twice**, then use **Technical check** to test a second voter without changing your decision. In **Brief the next shift**, decide what Support can tell Ada and what the next month of staffing would cost. [Explore the same cases](docs/guides/approval-replay.md).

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
