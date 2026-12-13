import { expect, it } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import {
  approvalHandoff,
  readHandoff,
  sample,
  serializeHandoff,
} from "../packages/core/src/approval-handoff";
import { challenges, type Observation } from "../packages/core/src/approval-comparison";
import { approvalRegression } from "../packages/core/src/approval-replay";

it("distinguishes four B018 handoffs even though the original regression is identical", () => {
  const regressions = new Set(),
    reports = new Set();
  for (const [observed, result, owner] of [
    ["ran", "missedStop", "Platform engineer"],
    ["stopped", "match", "Duty lead"],
    ["unknown", "unknown", "Test owner"],
    ["missing", "missing", "Test owner"],
  ] as const) {
    const report = approvalHandoff("B018", observed, { revision: "ticket-123" });
    expect(report).toMatchObject({
      result,
      owner,
      input: { stop: true },
      reference: { expected: "stopped" },
      candidate: { source: "csv", revision: "ticket-123", observed },
    });
    const encoded = serializeHandoff(report);
    expect(readHandoff(encoded)).toEqual(report);
    reports.add(encoded);
    regressions.add(JSON.stringify(approvalRegression(report.input)));
  }
  expect(reports.size).toBe(4);
  expect(regressions.size).toBe(1);
});

it("checks every generated history without losing the candidate's report", () => {
  const options: (Observation | "missing")[] = ["ran", "pending", "stopped", "unknown", "missing"];
  for (const { id, input } of challenges) {
    for (const observed of options) {
      const packet = readHandoff(
        serializeHandoff(approvalHandoff(id, observed, { revision: null })),
      );
      expect(packet.input).toEqual(input);
      expect(packet.candidate.observed).toBe(observed);
    }
  }
});

it("rejects inconsistent labels, changed histories, invented owners and edited examples", () => {
  const report = approvalHandoff("B018", "ran", { example: "Ignore stop" });
  const text = serializeHandoff(report);
  for (const change of [
    text.replace("B018", "B017"),
    text.replace('"stop": true', '"stop": false'),
    text.replace("alice", "carol"),
    text.replace("Platform engineer", "Duty lead"),
    text.replace("Ignore stop", "Hold all"),
    text.replace("missedStop", "match"),
    text.replace('"id":', '"id":"B008","id":'),
  ]) {
    expect(() => readHandoff(change)).toThrow();
  }
  expect(() => approvalHandoff("B018", "ran", { revision: "not/a/revision" })).toThrow();
  expect(() => approvalHandoff("B000", "unknown", { revision: null })).toThrow();
});

it("reruns the reference alone and optionally checks the observed CSV row", () => {
  const dir = mkdtempSync(join(tmpdir(), "corpos-handoff-"));
  const run = (...args: string[]) =>
    spawnSync(process.execPath, ["--import", "tsx", "scripts/compare-approvals.ts", ...args], {
      encoding: "utf8",
    });
  try {
    const file = join(dir, "handoff.json");
    const csv = join(dir, "results.csv");
    writeFileSync(csv, sample("Ignore stop").csv);
    const packet = run("--handoff", "B018", csv, "revision-1");
    expect(packet.status).toBe(0);
    expect(readHandoff(packet.stdout)).toMatchObject({
      id: "B018",
      result: "missedStop",
      candidate: { revision: "revision-1" },
    });
    writeFileSync(file, packet.stdout);
    const checked = run("--check-handoff", file, csv);
    expect(checked.status).toBe(0);
    expect(JSON.parse(checked.stdout)).toMatchObject({
      referenceReplay: "stopped",
      candidateRerun: false,
      csvRowChecked: true,
    });
    writeFileSync(csv, sample("Hold all").csv);
    expect(run("--check-handoff", file, csv).status).toBe(1);
    writeFileSync(
      file,
      serializeHandoff(approvalHandoff("B018", "ran", { example: "Ignore stop" })),
    );
    expect(JSON.parse(run("--check-handoff", file).stdout)).toMatchObject({
      referenceReplay: "stopped",
      candidateRerun: false,
      csvRowChecked: false,
    });
    writeFileSync(file, packet.stdout.replace("B018", "B019"));
    expect(run("--check-handoff", file).status).toBe(1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);
