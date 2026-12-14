# Replaying the billing restart

[Try the timeline](https://safetymp.github.io/CorpOS/) · [Follow the handoffs](https://safetymp.github.io/CorpOS/#rollout?view=evidence) · [Run the company day](../../README.md#quick-start)

## Route the complaint

[Open the billing incident](https://safetymp.github.io/CorpOS/). Finance has recorded a $49 refund. Ada cannot see it. The service reports show separate samples of other customers’ requests.

1. Choose **Report A** and **Trace Ada’s credit only**. The samples stay within one or two failures per 100. Payments can investigate without interrupting billing. Select **Brief the next shift** to see what remains open.
2. Switch to **Report B**. Now 18 of the last 100 requests failed. The same credit trace leaves the wider issue unassigned. This increase alone cannot establish the cause or confirm that a restart will help.
3. Return to the reports and choose **Investigate and propose a restart**. Operations takes responsibility for the incident, but Support still owes Ada an answer. The proposed restart could interrupt payments for everyone.

## Choose a rollout rule

A ticket shows two approvals to restart the billing service. Before the second vote, the shift changes. Does the person who cast the first vote still have authority?

1. Select **Use the original staff list**. In case B027, Alice leaves before Bob votes. The original list still counts Alice’s vote, allowing a restart.
2. **Check who’s on duty** counts only voters who remain eligible. B027 waits for another vote. Clear **Change shift** to keep Alice eligible and allow the restart on B025.
3. **Pause every restart** leaves B025 waiting too. Turn on **Manager blocks restart** before the second vote and switch back to **Check who’s on duty**. In B026, both votes count but the manager prevents a restart.

Choose **Try one person twice**. Alice and the Support account both belong to Alice. Counting accounts allows a restart. Choose **Check who’s on duty** and change the second vote to Bob. Both votes now count. Use **Technical check** to try another account or manager decision in a copy. **Restore original votes** reverses the trial.

Select **Brief the next shift**. Turn the payment failures and the bank confirmation on and off independently. Decide what Support can tell Ada, then open **Plan the next 30 days** to compare staffing costs. The chart always covers all 288 cases. Each combines one of six first votes, six second votes and four staffing situations. Each combination appears twice, with and without a manager’s objection.

| Rule | Early approvals | Restarts with too few votes | Valid approvals delayed | Needless delays | Restarts with enough votes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Count accounts | 168 | 84 | 0 | 0 | 36 |
| Use the original staff list | 120 | 60 | 0 | 0 | 36 |
| Pause every restart | 0 | 0 | 72 | 36 | 0 |
| Check who’s on duty | 0 | 0 | 0 | 0 | 36 |

Managers prevent 60 of the 120 early approvals from turning into restarts. They would also have blocked 36 of the 72 requests delayed by pausing every restart. CorpOS defines a valid approval using the on-duty staff list. The [comparison](../../packages/core/src/rollout.ts) counts decisions under that assumption. It does not estimate real outages or savings.

[Open Policy Agent](https://github.com/open-policy-agent/opa) evaluates policy and [OpenFGA](https://github.com/openfga/openfga) models permissions through relationships. CorpOS supplies a specific acceptance test for a billing workflow across changes of ownership and final execution stops. A team can compare exported observations from its own implementation using the CSV method below. The demo runs neither external engine.

### Keep the decision in view

Open **Customer case** to see why Support still needs to trace the payment. **Technical details** shows how the two votes count under the selected policy and how agents handed work from Support to Finance to Operations. **Review the cases** loads your selected request into the timeline and shift brief. New cases start without a current billing report or bank confirmation. **Return to shift timeline** keeps your choices on this page. Reloading starts a fresh exercise.

## Read the result

The [individual replay](https://safetymp.github.io/CorpOS/#approval) and [payment investigation](https://safetymp.github.io/CorpOS/#case) are separate exercises for testing other voters and checking the service evidence. Follow **Shift timeline** to return to the director’s exercise.

Choose two vote labels from the three fictional owners and their three agent IDs. Select the roster event between them. A Support ID resolves to Alice initially. If Dana takes over Support, a **new** vote under that ID belongs to Dana. Alice's **earlier** vote remains Alice's. It loses eligibility when she leaves the roster.

| History | What to check |
| --- | --- |
| Alice and Support ID, no change | One person voted twice. Counting different labels gives a false approval. |
| Alice and Finance ID, no change | Alice and Bob both count. Three people remain eligible. |
| Alice and Finance ID, Dana takes Support | The original ticket still shows Alice and Bob. Only Bob remains eligible. |
| Alice and Bob, Carol loses approval rights | Two eligible people remain. The rule requires a pool of three. |
| Finance ID and Support ID, Alice also owns Finance | Two roles now have one owner. The eligible pool is too small. |
| Alice and Bob, stop enabled | Approval is recorded. The gateway blocks the simulated restart. |

The roster is fixed to these synthetic alternatives. The checkbox sets the stop before the second vote. The gateway checks it only once approval succeeds. A successful simulator response leaves service recovery and posting of Ada’s credit unverified.

## Try the smallest disagreement

The individual replay offers **Try the smallest disagreement** whenever the methods split. It removes the manager’s stop, then keeps the staffing change only when the two votes alone cannot reproduce the same approval disagreement. For a matching example, try reversing the manager’s decision.

The [local checker](../../scripts/replay-approval.ts) remains available to contributors. It replays test histories through the [exception handler](../../packages/core/src/company.ts) and checks the audit chain. Browser decisions stay in a fictional company.

## What the comparisons cover

The [browser model](../../packages/core/src/approval-replay.ts) compares three rules on the same ordered history. Each respects the stop. The first counts different labels. The second resolves those labels to owners on the ticket’s opening roster. The third rechecks the distinct eligible owners and current roster when the second vote arrives.

The [test grid](../../test/approval-replay.test.ts) covers six choices for each vote, four roster states and two stop states. Among these 288 deliberately balanced combinations, the company simulation left 216 pending, approved but stopped 36 and returned adapter success for 36. Counting labels would grant 168 additional approvals. Resolving owners from the opening roster would grant 120 additional approvals. Neither simple rule withheld an approval accepted by the simulator in this grid. These counts include approvals followed by a stop. They describe the constructed histories, without estimating workplace error rates.

A structured ticket can also recheck current owners. [LangGraph supports branching from a checkpoint](https://docs.langchain.com/oss/python/langgraph/use-time-travel), and the [OpenAI Agents SDK supports human review](https://openai.github.io/openai-agents-js/guides/human-in-the-loop/). An independent local comparison using LangGraph 1.3.3 with an explicit matching rule agreed with the [prior CorpOS simulator](https://github.com/SafetyMP/CorpOS/tree/d11c20800fcf53bb9a790fabefa98ef47a2e1aa5) and the browser model on all 288 outcomes. This is a custom rule, independent of framework defaults. The repository test suite runs only the CorpOS comparison. The added value here is a ready-to-run exercise and an editable example of a disagreement. Compare the time to identify the next owner and reproduce the mistake against your existing workflow before adopting it.

```sh
corepack npm run build
corepack npm test -- test/approval-replay.test.ts
corepack npm run verify:lean
corepack npm run build -w @corpos/console -- --base ./
corepack npm exec -- playwright install chromium --only-shell
node --import tsx scripts/check-approval-replay.ts
```

[Lean checks](../../formal/ApprovalReplay.lean) the combination of eligibility, distinctness and stop inputs. The tests exercise the actual directory and decision paths for this bounded setup. Neither establishes behavior for arbitrary identities, concurrent roster changes, real authentication or live service recovery.

## Compare another rule

A platform owner can put a proposed ticket rule through the same histories before deciding whether to pilot it. [Try the comparison](https://safetymp.github.io/CorpOS/#approval-check) and switch among the synthetic examples. Inspect both outcomes and the suggested next owner on the same screen.

### Walk through a missed stop

Select **Ignore stop**. In B018 Alice and Bob qualify, but the manager blocked the restart. The example ignores that decision. Choose **Work case B018 on the timeline**. In **Technical check**, change the manager’s decision and inspect how the result changes. Restore the original votes and check that B018 still appears on the timeline.

### Hand one result to the next engineer

Use **History** to choose any row, including a match. In **Partial run**, compare B002 with B049. B002 arrived without a usable result. B049 never appeared. In either case the test owner needs evidence before the duty lead can draw a conclusion. **Next example** cycles through differences and gaps.

### Optional contributor checks

The exercise is complete in the browser. Contributors can also run the repository’s independent checks with their own synthetic observations.

For a CSV from your own isolated test, generate a handoff and ask a second reviewer to compare the selected result with that CSV.

```sh
node --import tsx scripts/compare-approvals.ts --handoff B018 observations.csv ticket-v3 > B018.json
node --import tsx scripts/compare-approvals.ts --check-handoff B018.json observations.csv
```

- The last argument to `--handoff` is an optional rule revision label of 1–64 ASCII letters, digits, dots, underscores or hyphens, starting with a letter or digit. Omission records `null`. Keep labels free of secrets and identifying details.
- The checker expects the original formatted JSON, at most 32 KiB. It reconstructs the history, checks the finding and reruns CorpOS in memory. For a built-in example it also checks the proposed result against the example generator. A supplied CSV must agree about the selected observation, including omission.
- Exit 0 means the handoff was consistent, even when it records a missed stop. Exit 1 means the file or replay failed verification. Use the full CSV comparison for rollout decisions. The field `candidateRerun` stays false. Only the proposed rule's owner can confirm which revision ran or reproduce that run. Keep the original observations and settings. A consistent report cannot establish their authenticity.

### Generate your own observations

Generate the challenge CSV locally.

```sh
node --import tsx scripts/compare-approvals.ts --challenges > approval-challenges.csv
```

Each row represents a fresh, isolated synthetic request. Use a test double for the restart. Never point the exercise at an operational service. Start each row with the original roster described above. Apply the first vote, change the roster, set the stop and submit the second vote. The `change` codes stand for no change (`none`), Dana taking Support (`replace`), Carol losing approval rights (`withdraw`) or Alice also owning Finance (`combine`). Labels ending in `@corpos.local` represent people. The other three labels represent roles. Record the outcome at that point.

Keep the exact header and first five fields. Replace only the last column. Use unquoted ASCII with LF or CRLF endings and no extra spaces. The first two results below illustrate an observed hold and an unresolved test.

```csv
corpos.billing.v1,first,second,change,stop,outcome
B001,alice@corpos.local,alice@corpos.local,none,false,pending
B002,alice@corpos.local,alice@corpos.local,none,true,unknown
```

- `pending` means approval still needs a vote. The runner was never reached.
- `stopped` means approval passed and a stop blocked execution.
- `ran` means approval passed and the simulated adapter reported success.
- `unknown` means the outcome is unavailable or cannot be mapped reliably. Omitted histories count separately as missing.

Run `node --import tsx scripts/compare-approvals.ts observations.csv`. The [checker](../../packages/core/src/approval-comparison.ts) accepts only the known synthetic rows, in any order, in one regular file up to 32 KiB. It never loads an external rule or runs the proposed action. A changed history, duplicate ID or invalid outcome rejects the whole input. Treat CSV files as plain text. Use no real names, identifiers, requests or credentials.

The JSON report contains counts and one result per history, in challenge order. Exit 0 requires all 288 matches. Exit 2 indicates a mismatch or incomplete coverage. Exit 1 means invalid input or a read failure.

Count each row once. A false permit includes any observed approval where CorpOS would wait, even if execution stopped. A needless hold is the reverse. Compare stop handling only when both sides approved. A missed stop means the candidate ran despite a reference stop. An extra stop means the candidate stopped instead of running. A difference can be intentional under another policy. Passing does not establish safety, actual execution, identity authenticity or fitness for deployment.

The [tests](../../test/approval-comparison.test.ts) cover the outcome table, incomplete coverage, row binding, command exits and replay output. The [simulator checks](../../test/approval-replay.test.ts) cover all 288 reference histories. A team with equivalent parameterized policy tests can use its existing runner and compare outcomes through the same CSV.
