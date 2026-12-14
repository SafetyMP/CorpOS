# ADR-06 Insight surface

`docs/future-of-the-firm.md`, README thesis, Governor tools (counterfactual + hash-chained audit).

## Billing rollout

The public entry point compares four rules against the same ordered synthetic histories. Distinguish incorrect approvals from premature runs, since an execution stop can intervene after approval. The [rollout calculation](../../packages/core/src/rollout.ts) shares the replay model and history IDs with the technical comparison. An inline brief follows the selected history. The [smaller test](../guides/approval-replay.md#try-the-smallest-disagreement) isolates a difference in approval requirements.
