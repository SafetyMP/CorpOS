# Replaying the billing restart

[Try the case](https://safetymp.github.io/CorpOS/#approval) · [Follow the payment and service evidence](https://safetymp.github.io/CorpOS/#case) · [Run the company day](../../README.md#quick-start)

A ticket shows two approvals to restart the billing service. Before the second vote, the shift changes. Does the person who cast the first vote still have authority? A platform lead can test that question without calling a live service.

## Read the result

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

## Run a downloaded regression

After [installing dependencies](../../README.md#quick-start), select **Download regression** and use the actual download path. Keep live provider settings unset.

```sh
corepack npm run replay:approval -- ~/Downloads/corpos-approval.json
```

The file contains one full history and its expected outcomes. If an approval decision differs, it also contains the shortest example preserving the same approval split **under deletion of events**. Both votes are necessary. The stop affects execution only. The reducer omits the roster event when the split survives without it. The reduced example can therefore have a different execution result. A matching control has no reduced example.

The [checker](../../scripts/replay-approval.ts) validates the synthetic input and expected outputs against the current model. It runs each included history in a fresh in-memory company, submits both votes through the real [exception handler](../../packages/core/src/company.ts), reads the decision and adapter result, and checks the audit chain. The browser never submits a vote to an API. The export is a portable test input. It provides no proof of a real approval or authentic identity.

## What the comparisons cover

The [browser model](../../packages/core/src/approval-replay.ts) compares three rules on the same ordered history. Each respects the stop. The first counts different labels. The second resolves those labels to owners on the ticket’s opening roster. The third rechecks the distinct eligible owners and current roster when the second vote arrives.

The [test grid](../../test/approval-replay.test.ts) covers six choices for each vote, four roster states and two stop states. Among these 288 deliberately balanced combinations, the company simulation left 216 pending, approved but stopped 36 and returned adapter success for 36. Counting labels would grant 168 additional approvals. Resolving owners from the opening roster would grant 120 additional approvals. Neither simple rule withheld an approval accepted by the simulator in this grid. These counts include approvals followed by a stop. They describe the constructed histories, without estimating workplace error rates.

A structured ticket can also recheck current owners. [LangGraph supports branching from a checkpoint](https://docs.langchain.com/oss/python/langgraph/use-time-travel), and the [OpenAI Agents SDK supports human review](https://openai.github.io/openai-agents-js/guides/human-in-the-loop/). An independent local comparison using LangGraph 1.3.3 with an explicit matching rule agreed with the [prior CorpOS simulator](https://github.com/SafetyMP/CorpOS/tree/d11c20800fcf53bb9a790fabefa98ef47a2e1aa5) and the browser model on all 288 outcomes. This is a custom rule, independent of framework defaults. The repository test suite runs only the CorpOS comparison. The added value here is a ready-to-run exercise and a downloadable failing example. Compare the time to identify the next owner and reproduce the mistake against your existing workflow before adopting it.

```sh
corepack npm run build
corepack npm test -- test/approval-replay.test.ts
corepack npm run verify:lean
corepack npm run build -w @corpos/console -- --base ./
corepack npm exec -- playwright install chromium --only-shell
node --import tsx scripts/check-approval-replay.ts
```

[Lean checks](../../formal/ApprovalReplay.lean) the combination of eligibility, distinctness and stop inputs. The tests exercise the actual directory and decision paths for this bounded setup. Neither establishes behavior for arbitrary identities, concurrent roster changes, real authentication or live service recovery.
