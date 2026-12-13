# CorpOS documentation

[Run locally](../README.md#quick-start) · [Open Ada’s case](https://safetymp.github.io/CorpOS/) · [Report a vulnerability](../SECURITY.md)

## Follow the refund

| Question | Start here |
| --- | --- |
| Who owns each handoff? | [Company-day walkthrough](future-of-the-firm.md) and [script](../packages/core/src/company-day.ts) |
| What can the next shift infer from a restart? | [Handoff exercise and evidence limits](guides/shift-handoff.md) |
| How could a team evaluate this workflow? | [Pilot worksheet source](../apps/console/src/BillingCase.tsx) and [suggested comparison](guides/shift-handoff.md#what-would-justify-a-pilot) |

## Replay and verify

After the [local build](../README.md#quick-start), run these commands from the repository root.

```bash
npx vitest run test/billing-observations.test.ts
npx vitest run test/shift-handoff*.test.ts
```

The [billing tests](../test/billing-observations.test.ts) replay the [saved observations](../apps/console/src/billing-observations.ts) in fresh companies. The handoff tests check which questions remain open. A successful adapter result still leaves service recovery and payment posting to verify.

For a local audit check, `npm run audit:verify` appends a boot event and checks the chain in `CORPOS_DB` (default `data/company.db`). Use a disposable database. See [Lean rules and runtime comparisons](../formal/README.md) for the limits of each check.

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
