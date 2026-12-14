# ADR-06 Insight surface

`docs/future-of-the-firm.md`, README thesis, Governor tools (counterfactual + hash-chained audit).

## Billing rollout

The public entry point compares three rules against the same ordered synthetic histories. Distinguish incorrect approvals from premature runs, since an execution stop can intervene after approval. The [rollout calculation](../../packages/core/src/rollout.ts) shares the replay model and history IDs with the technical comparison. Its downloadable brief explains one scenario and its full test population. A [regression](../guides/approval-replay.md#run-a-downloaded-regression) remains a separate machine-checkable artifact.
