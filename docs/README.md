# CorpOS documentation

[Quick start](../README.md#quick-start) · [Source map](../README.md#architecture) · [Security](../.github/SECURITY.md)

## Implementation and reference

| Task | Start here |
| --- | --- |
| Follow a contract from intake to review | [Company-day design](future-of-the-firm.md) and [architecture decisions](adr/README.md) |
| Run a local service | [Docker](reference/local-operations.md#run-the-container), [decision API](reference/local-operations.md#decide-an-exception) and [MCP search](reference/local-operations.md#search-the-knowledge-base) |
| Debug a vote | [Trace an exception through the code](reference/local-operations.md#trace-an-exception), then [replay the tests](reference/local-operations.md#replay-and-verify) |
| Compare a different policy | [Interpret one result](guides/approval-replay.md#read-the-result) or [test all 288 histories](guides/approval-replay.md#compare-another-rule) |
| Check assumptions | [Lean proofs and limits](../formal/README.md), [tool inventory](aibom.json) and [governance mapping](reference/governance-crosswalk.md) |

## Business demo guides

[Open the billing incident](https://safetymp.github.io/CorpOS/). The exercise runs in the browser, independently of the local API.

1. [Compare service reports](guides/approval-replay.md#route-the-complaint) and decide which team should investigate.
2. [Compare approval rules](guides/approval-replay.md#choose-a-rollout-rule) and [inspect how the votes count](https://safetymp.github.io/CorpOS/#rollout?view=evidence).
3. [Prepare the next shift](guides/shift-handoff.md#what-the-note-distinguishes) and [evaluate a pilot](guides/shift-handoff.md#what-would-justify-a-pilot).

## Maintenance

[Contributing](../.github/CONTRIBUTING.md) · [Project context](maintainers/project-context.md) · [Site contract and historical receipts](maintainers/site-contract.md) · [Historical operator captures](assets/README.md)
