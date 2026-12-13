import { expect, it } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { approvalRegression, replayApproval } from "../packages/core/src/approval-replay";
import {
  challengeCsv,
  compareApprovals,
  classifyApproval,
  maxCsvBytes,
} from "../packages/core/src/approval-comparison";

it("separates approval disagreements, stop handling and incomplete coverage", () => {
  const actual = ["pending", "stopped", "ran", "missing", "unknown"] as const;
  for (const [expected, results] of [
    ["pending", ["match", "falsePermit", "falsePermit"]],
    ["stopped", ["needlessHold", "match", "missedStop"]],
    ["ran", ["needlessHold", "extraStop", "match"]],
  ] as const) {
    expect(actual.map((a) => classifyApproval(expected, a))).toEqual([
      ...results,
      "missing",
      "unknown",
    ]);
  }
});

const matching = challengeCsv((input) => replayApproval(input).core);
const ticket = challengeCsv((input) => replayApproval(input).ticket);
it("keeps every history bound to its identifier across reordered batches", () => {
  const [header, ...records] = matching.trimEnd().split("\n");
  expect(records).toHaveLength(288);
  expect(records[0]).toBe("B001,alice@corpos.local,alice@corpos.local,none,false,pending");
  expect(records[287]).toBe("B288,agent_ops,agent_ops,combine,true,pending");
  const match = compareApprovals(matching);
  expect(match.allMatched).toBe(true);
  expect(compareApprovals([header, ...records.reverse()].join("\r\n"))).toEqual(match);
  expect(compareApprovals(ticket).counts.falsePermit).toBe(120);
  expect(
    compareApprovals(challengeCsv((input) => replayApproval(input).labels)).counts.falsePermit,
  ).toBe(168);
  expect(compareApprovals(challengeCsv(() => "pending")).counts.needlessHold).toBe(72);
  expect(compareApprovals(challengeCsv()).counts.unknown).toBe(288);
  const partial = compareApprovals(
    [header, records[0], records[1].replace("pending", "unknown")].join("\n"),
  );
  expect(partial.allMatched).toBe(false);
  expect(partial.counts).toMatchObject({ missing: 286, unknown: 1, match: 1 });
});

it("rejects ambiguous or malformed observations without echoing the record", () => {
  const [header, row] = matching.split("\n");
  for (const sample of [
    "",
    header.replace("v1", "v2"),
    row + "\n" + row,
    row.replace("B001", "B002"),
    row.replace("false", "true"),
    row.replace("alice", "bob"),
    row.replace("pending", "approved"),
    row + ",more",
    "\ufeff" + row,
    row.replace("pending", "p\rending"),
    '"' + row + '"',
    "x".repeat(maxCsvBytes),
  ])
    expect(() => compareApprovals(header + "\n" + sample + "\n")).toThrow();
});

it("uses exit status for automation and emits an exact standalone replay", () => {
  const dir = mkdtempSync(join(tmpdir(), "corpos-compare-"));
  const run = (...args: string[]) =>
    spawnSync(process.execPath, ["--import", "tsx", "scripts/compare-approvals.ts", ...args], {
      encoding: "utf8",
    });
  try {
    const file = join(dir, "results.csv");
    expect(run("--challenges").stdout).toBe(challengeCsv());
    writeFileSync(file, ticket);
    const result = run(file);
    expect(result.status).toBe(2);
    expect(JSON.parse(result.stdout)).toEqual(compareApprovals(ticket));
    const split = compareApprovals(ticket).rows.find((row) => row.result === "falsePermit");
    if (!split) throw Error("No disagreement");
    const packet = run("--replay", split.id, file);
    expect(packet.status).toBe(0);
    expect(JSON.parse(packet.stdout)).toEqual(approvalRegression(split.input));
    writeFileSync(file, matching);
    expect(run(file).status).toBe(0);
    writeFileSync(file, "x".repeat(maxCsvBytes + 1));
    expect(run(file).status).toBe(1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 20000);
