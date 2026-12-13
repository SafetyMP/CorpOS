import { useState } from "preact/hooks";
import { challengeCsv, compareApprovals } from "../../../packages/core/src/approval-comparison";
import { replayApproval } from "../../../packages/core/src/approval-replay";
import { events, names, status, download } from "./ApprovalReplay";

const examples = {
  "Ticket owners":
    "The ticket checks the owners listed at opening. It never revisits a later shift change.",
  "Labels only": "The ticket counts different labels even when they belong to one person.",
  "Ignore stop":
    "The votes are checked correctly. The simulated runner overlooks the execution stop.",
  "Partial run":
    "Only first votes under Alice’s personal ID were tested. The runs with a stop returned no result.",
  "Hold all": "The test service leaves every request pending. How much legitimate work would wait?",
};
type Example = keyof typeof examples;
function sample(example: Example) {
  const csv = challengeCsv((input) => {
    const r = replayApproval(input);
    switch (example) {
      case "Ticket owners":
        return r.ticket;
      case "Labels only":
        return r.labels;
      case "Ignore stop":
        return r.core === "stopped" ? "ran" : r.core;
      case "Partial run":
        return input.first !== "alice@corpos.local" ? undefined : input.stop ? "unknown" : r.core;
      case "Hold all":
        return "pending";
    }
  });
  return { csv, ...compareApprovals(csv) };
}
const advice = {
  falsePermit:
    "The ticket approved a restart that should wait. Check who owned each vote when cast and whether both owners still qualify in a pool of at least three.",
  needlessHold: "The two votes qualify. Ask the ticket owner why approval is still pending.",
  missedStop:
    "The votes qualify but the stop is active. Ask the runner owner why the simulation reported a run.",
  extraStop:
    "The simulation stopped even though both votes qualify and the stop is off. Investigate the runner.",
  missing: "This history was omitted. Request a run for this exact pair and roster change.",
  unknown:
    "The test supplied no usable outcome. Request the missing observation before counting a match.",
  match: "The result agrees on this history.",
};
const shown = { ...status, missing: "Missing", unknown: "Unknown" };

export function ApprovalComparison() {
  const [example, choose] = useState<Example>("Ticket owners");
  const [index, select] = useState(0);
  const { counts, rows, csv } = sample(example);
  const exceptions = rows.filter((row) => row.result !== "match");
  const row = exceptions[index];
  const input = row.input;
  const competing = replayApproval(input);
  return (
    <div class="case-page">
      <div class="case-wrap">
        <nav aria-label="Approval comparison">
          <strong>CorpOS</strong>
          <a href="#approval">Approval replay</a>
        </nav>
        <main class="approval-lab">
          <header class="case-header">
            <p class="case-kicker">Billing restart · Synthetic test</p>
            <h1>Would your ticket rule agree?</h1>
            <p>
              Operations is considering a new approval rule for the shared billing service. As duty
              lead, find a restart it would allow too early or delay unnecessarily.
            </p>
          </header>
          <div class="approval-presets" role="group" aria-label="Compare a test run">
            {(Object.keys(examples) as Example[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={example === key}
                onClick={() => {
                  choose(key);
                  select(0);
                }}
              >
                {key}
              </button>
            ))}
          </div>
          <div class="approval-layout">
            <section
              class="approval-findings"
              data-compare-summary=""
              aria-label="Comparison counts"
              aria-live="polite"
            >
              <h2>
                {counts.match} of {rows.length} matched
              </h2>
              <p>{examples[example]}</p>
              <dl>
                {[
                  ["False permits", counts.falsePermit],
                  ["Needless holds", counts.needlessHold],
                  ["Missed stops", counts.missedStop],
                  ["Extra stops", counts.extraStop],
                  ["Missing rows", counts.missing],
                  ["Unknown results", counts.unknown],
                ].map(([label, count]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{count}</dd>
                  </div>
                ))}
              </dl>
              <p>
                Six labels per vote × four roster events × two stop settings. These counts describe
                synthetic histories, not workplace rates.
              </p>
            </section>
            <section
              class="approval-findings"
              data-compare-example=""
              aria-label="Example under review"
            >
              <h2>Review {row.id}</h2>
              <p>
                {names[input.first]} → {events[input.change]} → {names[input.second]}. Stop{" "}
                {input.stop ? "on" : "off"}.
              </p>
              <dl>
                <div>
                  <dt>Test result</dt>
                  <dd>{shown[row.observed]}</dd>
                </div>
                <div>
                  <dt>CorpOS</dt>
                  <dd>{shown[row.expected]}</dd>
                </div>
                <div>
                  <dt>Eligible people</dt>
                  <dd>{competing.eligible.length}</dd>
                </div>
                <div>
                  <dt>Distinct eligible votes</dt>
                  <dd>{competing.distinct}</dd>
                </div>
              </dl>
              <p role="status">
                {row.id} · {advice[row.result]}
              </p>
              <div class="comparison-tools">
                <button
                  type="button"
                  class="case-vote"
                  onClick={() => select((index + 1) % exceptions.length)}
                >
                  Next example
                </button>
                <button type="button" class="case-vote" onClick={() => download(input)}>
                  {row.result === "missing" || row.result === "unknown"
                    ? "Download reference replay"
                    : "Download this regression"}
                </button>
              </div>
              <p>
                The regression tests CorpOS only, including for missing results. Keep the test CSV
                for the other rule’s result.
              </p>
            </section>
          </div>
          <section class="comparison-files">
            <h2>Compare a rule offline</h2>
            <p>
              Use the same histories in an isolated test. Replace the last column with each observed
              outcome. Run the local checker. This page has no upload step.
            </p>
            <div class="comparison-tools">
              <a
                href={"data:text/csv;charset=utf-8," + encodeURIComponent(challengeCsv())}
                download="approval-challenges.csv"
              >
                Download challenges
              </a>
              <a
                href={"data:text/csv;charset=utf-8," + encodeURIComponent(csv)}
                download="approval-results.csv"
              >
                Download test CSV
              </a>
              <a href="https://github.com/SafetyMP/CorpOS/blob/main/docs/guides/approval-replay.md#compare-another-rule">
                Local checker guide
              </a>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
