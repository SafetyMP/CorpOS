# CorpOS verification

[Documentation](../docs/README.md) · [Run the simulator](../README.md#quick-start)

## Proposal risk

The policy engine uses a Lean-generated table for its default proposal decision. The proof covers all six risk levels, both sides of the agent's risk limit and the explicit-approval flag. In this fallback, risk levels 4 and 5, an exceeded limit or an explicit approval request always require review. Only levels 0 and 1 can automatically allow a proposal. [Proof and generator](RiskLadder.lean) · [Policy engine](../packages/core/src/policy.ts)

## Votes and appeals

The exception handler separately counts eligible owner identities. Each eligible owner has one vote even when represented by several roster entries or identifiers. Older pending votes are resolved against the current roster. The operator directory determines which identities represent different people. Quorum persistence and owner identity remain separate from the risk-ladder proof. [Exception handler](../packages/core/src/company.ts) · [Quorum tests](../test/governance-r3.test.ts)

[ApprovalReplay.lean](ApprovalReplay.lean) proves the two-vote exercise can report a simulated run exactly when the pool is sufficient, the pair is eligible and distinct, and the stop is off. It generates the browser decision table. The inputs are booleans. The proof assumes the roster lookup and vote classification, and does not verify the database, adapter or any person’s identity. [The finite comparison](../test/approval-replay.test.ts) tests the model against the simulator on 288 histories.

The same file proves that a premature ticket run with no stop corresponds to a stopped approval with the reference still pending when only the stop changes. The [rollout tests](../test/rollout.test.ts) check the paired outcomes and totals on the generated histories. Lean does not count those histories or predict how often a stop occurs in practice.

A rejected exception can be reopened for appeal once. The exception handler applies the [Lean-generated transition](Appeal.lean) in one conditional SQLite update. Lean proves that consuming the appeal prevents another appeal even if a later decision rejects the exception again. The [governance regression](../test/governance-r3.test.ts) submits competing appeals through the real handler and checks that only one succeeds and records appeal history. The rule covers the exception state and its appeal allowance. Authority to call the handler is a separate API decision.

## Audit ordering

Audit appends reserve the next position inside the SQLite insert and retry when another writer takes it first. The [Lean rule](AuditAppend.lean) proves that two writers cannot both advance the same position. The ordinary verifier checks contiguous positions, predecessor hashes and event digests. Checking for a removed suffix still requires a separately trusted head.

## Expiry

The exception expiry sweep uses a [Lean-generated SQLite predicate](ExceptionExpiry.lean). It rejects a row only while it is still pending and its stored UTC deadline is strictly earlier than the sweep time. A decision committed before this update survives the sweep. The [governance regression](../test/governance-r3.test.ts) races a real approval against expiry and checks that expiry history is written only for the returned row. This verifies the records changed by a sweep. Sweep scheduling and the authorization of a review are separate decisions.

## Shift handoff

[ShiftHandoff.lean](ShiftHandoff.lean) generates the recommendation table. Monitoring requires a current reading within target. The caller supplies the classification of the reading. See the [handoff trials](../docs/guides/shift-handoff.md) for coverage and limits.

## Run the checks

With Elan installed, run `npm run verify:lean` from the repository root. CI uses the version in `lean-toolchain` to check the proofs and compare the generated runtime table byte for byte. After a risk-ladder change, run `lean --run formal/RiskLadder.lean --write` and review the table diff.

CI also runs `npm run verify:overrides` after building the core package. Lean selects the maximum-priority matching rule, retains the earlier declaration on ties and models the result of the proposal and enforcement phases. The checker runs those same rule lists through the actual `PolicyEngine.evaluate` with an in-memory finance ledger at and above the spending limit. The 292 comparisons cover 73 ordered rule lists, both phases and both budget observations. The universal theorem covers priority selection in the Lean model. The comparisons exercise the seeded refund path. They do not establish every tool, roster, transaction or external execution. [Override model](Overrides.lean) · [Runtime comparison](../scripts/check-policy-overrides.mjs)
