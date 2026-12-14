import { useMemo, useState } from "preact/hooks";
import { challengeCsv } from "../../../packages/core/src/approval-comparison";
import {
  examples,
  sample,
  findings,
  approvalHandoff,
  serializeHandoff,
  type Example,
} from "../../../packages/core/src/approval-handoff";
import { events, names, status, download } from "./ApprovalReplay";

const shown = { ...status, missing: "Missing", unknown: "Unknown" };

export function ApprovalComparison() {
  const [example, choose] = useState<Example>("Ticket owners");
  const [history, select] = useState<string | null>(null);
  const { counts, rows, csv } = useMemo(() => sample(example), [example]);
  const exceptions = rows.filter((row) => row.result !== "match");
  const row = rows.find((r) => r.id === history) ?? exceptions[0];
  const index = exceptions.indexOf(row);
  const report = approvalHandoff(row.id, row.observed, { example });
  const input = row.input;

  return (
    <div class="case-page">
      <div class="case-wrap">
        <nav aria-label="Approval comparison">
          <a href="#rollout">← Shift timeline</a>
          <a href="#approval">Approval replay</a>
        </nav>
        <main class="approval-lab">
          <header class="case-header">
            <p class="case-kicker">Billing restart · Synthetic test</p>
            <h1>Would your ticket rule agree?</h1>
            <p>
              Operations is considering a new approval rule for the shared billing service. As duty
              lead, find a restart it would allow too early or delay unnecessarily. Give the
              engineer the history and both results to investigate.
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
                  select(null);
                }}
              >
                {key}
              </button>
            ))}
          </div>
          <div class="approval-summary">
            <span>
              {row.id} · {report.finding}
            </span>
            <button
              type="button"
              onClick={() => {
                const target = document.getElementById("handoff-review");
                target?.focus({ preventScroll: true });
                target?.scrollIntoView({ block: "start" });
              }}
            >
              See handoff
            </button>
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
              <h2 id="handoff-review" tabIndex={-1}>
                Review {row.id}
              </h2>
              <div class="shift-controls review-selector">
                <label>
                  History
                  <select value={row.id} onChange={(event) => select(event.currentTarget.value)}>
                    {rows.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.id} · {findings[r.result]}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => select(exceptions[(index + 1) % exceptions.length].id)}
                >
                  Next example
                </button>
              </div>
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
                  <dd>{report.reference.eligibleOwners.length}</dd>
                </div>
                <div>
                  <dt>Distinct eligible votes</dt>
                  <dd>{report.reference.distinctVotes}</dd>
                </div>
              </dl>
              <div class="approval-result" role="status">
                <h3>
                  {report.finding} · {report.owner}
                </h3>
                <p>{report.nextStep}</p>
              </div>
              <div class="comparison-tools">
                <a
                  class="handoff-link"
                  href={
                    "data:application/json;charset=utf-8," +
                    encodeURIComponent(serializeHandoff(report))
                  }
                  download={"corpos-handoff-" + row.id + ".json"}
                >
                  Download handoff
                </a>
                <button type="button" class="reference-link" onClick={() => download(input)}>
                  {row.result === "missing" || row.result === "unknown" || row.result === "match"
                    ? "Download reference replay"
                    : "Download this regression"}
                </button>
              </div>
              <p class="approval-note">
                The handoff records {row.id}, the comparison and the next step for the{" "}
                {report.owner.toLowerCase()}. The separate replay tests CorpOS alone. Neither file
                runs the other rule.
              </p>
            </section>
          </div>
          <section class="comparison-files">
            <h2>Compare a rule offline</h2>
            <p>
              Use the same histories in an isolated test. Replace the last column with each observed
              outcome. Run the local checker to create a handoff or verify one against your CSV.
              Files stay on your machine.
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
