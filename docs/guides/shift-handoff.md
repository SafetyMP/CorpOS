# After the restart: what the next shift can act on

Ada still has a missing credit and billing may still be unhealthy. The receiving shift lead needs to know which change was approved, what the simulator actually reported, and who owns each unresolved question. A mistaken handoff can produce a duplicate refund, an unjustified retry, or an incident closed without current evidence.

## What changed after comparing public alternatives

| Public evidence | What it changes for CorpOS |
| --- | --- |
| Microsoft Agent Framework's sample checkpoints the workflow and re-emits an outstanding human review on restore.[1] | Durable recovery of review state is already a documented workflow. Do not add another agent framework or treat the pending decision as the whole handoff. |
| Temporal's approval pattern waits on a timed signal and consumes a decision payload.[2] | Separate the approval decision from the later result rather than competing on how replies wake a workflow. |
| Open Incident documents incident timelines with pinned events and prioritized follow-ups with deadlines.[3] | Keep the operational queue and incident response where they already live. Produce an inline briefing with distinct owners and evidence limits instead of asking teams to adopt a second incident tracker. |

These are documented patterns, not a head-to-head execution comparison or a claim that other products cannot produce the same handoff.

## What the note distinguishes

| Input | What appears in the handoff |
| --- | --- |
| One eligible vote | Review is pending; no adapter result observed. |
| Two votes, stop enabled before the second | Approval is recorded; the exact simulator response does not report success. Check with the change owner before considering a retry. |
| Two votes, simulator adapter returns success | Approval and adapter success are recorded. Neither says whether the shared service recovered. |
| Missing, previous-shift, or different-service reading | Billing on-call still needs a current billing reading, even if the old or unrelated reading looks healthy. |
| Current billing reading above target / within target | Billing on-call continues investigating / keeps monitoring. The note does not close an incident or infer what caused the reading. |
| Ledger only / independent posting confirmation | Payments operations traces posting without issuing another refund / Customer support updates Ada. |

The runtime records come from isolated in-memory company days. `decideException` receives the exact pending exception ID; the recorder reads its persisted voting state and its returned execution result. This avoids attributing activity to a case by a tool name found nearby in a mixed log. The audit sequence is verified within each replay, not used to authenticate external evidence. The health and payment inputs are **illustrative, preclassified scenarios**, not imported or verified observations. No real restart, payment, notifications, or browser writes to the API are performed. The default view intentionally pairs simulator success with both follow-ups still open.

Lean generates the service recommendation table used by core and the browser. It proves that the `monitor` recommendation requires both an already-qualified current reading and a within-target result. It does not prove that a real reading is current, that deployment is safe, or that a service recovered. The test fixture reproduces all three published restart receipts with the real simulator. The browser exercises both stale and unrelated evidence and verifies that replacing a reading changes the incoming team’s briefing.

```sh
npx tsx scripts/record-shift-handoff.ts
corepack npm test -- test/shift-handoff*.test.ts
npm run verify:lean
npm run build -w @corpos/console -- --base ./
node scripts/check-shift-handoff.mjs
```

## What would justify a pilot?

A good existing ticket template could do this without new software. Give both arms the same cases and underlying evidence, including successful execution with no fresh metrics, a stale healthy observation, a fresh unhealthy one, and a settled ledger without verified posting. The baseline is a ticket template with separate fields for approval, action result, service observation, payment confirmation, next owner, and next check; the CorpOS arm uses the structured note. Evaluate how often the receiving shift incorrectly closes either branch, initiates a duplicate action, or cannot identify the owner, and measure time to an acceptable handoff. Use shadow cases with no changes to real systems. Retain the template alone if it is as reliable with less work. No human pilot or live integration has run.

## Sources

[1] https://github.com/microsoft/agent-framework/blob/1807b4fd83fb0c412273337909a2e38368bb1984/python/samples/03-workflows/checkpoint/checkpoint_with_human_in_the_loop.py — microsoft/agent-framework: checkpoint
    > "The workflow restores and re-emits the pending request so the human can answer it."
[2] https://github.com/temporal-sa/temporal-design-patterns/blob/66d067801970f302a928d1e8ee0a64e02ddf8bd4/docs/approval.md — temporal-sa/temporal-design-patterns: temporal
    > "The Approval pattern uses a blocking wait with timeout to pause execution until a Signal is received."
[3] https://github.com/open-incident/open-incident/blob/dc8c9f231ee2ae72f0d7db0ccb130af7af9bdc46/README.md — open-incident/open-incident: incident
    > "pinned events, follow-ups with priorities and deadlines"
