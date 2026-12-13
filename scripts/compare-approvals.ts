import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { approvalRegression } from "../packages/core/src/approval-replay.js";
import {
  challengeCsv,
  compareApprovals,
  maxCsvBytes,
} from "../packages/core/src/approval-comparison.js";

import {
  approvalHandoff,
  serializeHandoff,
  readHandoff,
} from "../packages/core/src/approval-handoff.js";
import { runApproval } from "./replay-approval.js";

async function readBounded(file: string) {
  const input = await open(file, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  try {
    const stats = await input.stat();
    if (!stats.isFile() || stats.size > maxCsvBytes)
      throw Error("Expected a regular file of at most 32 KiB");
    const buffer = Buffer.alloc(maxCsvBytes + 1);
    let n = 0;
    while (n < buffer.length) {
      const { bytesRead } = await input.read(buffer, n, buffer.length - n, null);
      if (!bytesRead) break;
      n += bytesRead;
    }
    if (n !== stats.size) throw Error("Observation file changed while reading");
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(buffer.subarray(0, n));
  } finally {
    await input.close();
  }
}

async function observations(file: string) {
  return compareApprovals(await readBounded(file));
}

async function run(args: string[]) {
  if (args[0] === "--handoff" && (args.length === 3 || args.length === 4)) {
    const row = (await observations(args[2])).rows.find((r) => r.id === args[1]);
    if (!row) throw Error("Expected a challenge ID in B001–B288");
    process.stdout.write(
      serializeHandoff(approvalHandoff(row.id, row.observed, { revision: args[3] ?? null })),
    );
    return;
  }
  if (args[0] === "--check-handoff" && (args.length === 2 || args.length === 3)) {
    const report = readHandoff(await readBounded(args[1]));
    if (
      args.length === 3 &&
      (await observations(args[2])).rows.find((row) => row.id === report.id)?.observed !==
        report.candidate.observed
    )
      throw Error("CSV disagrees with this observation");
    const actual = await runApproval(report.input);
    if (actual !== report.reference.expected)
      throw Error("The simulator disagrees with this reference");
    console.log(
      JSON.stringify(
        {
          report,
          referenceReplay: actual,
          csvRowChecked: args.length === 3,
          candidateRerun: false,
        },
        null,
        2,
      ),
    );
    return;
  }
  if (args.length === 1 && args[0] === "--challenges") {
    process.stdout.write(challengeCsv());
    return;
  }
  if (args.length === 3 && args[0] === "--replay") {
    const row = (await observations(args[2])).rows.find((r) => r.id === args[1]);
    if (!row) throw Error("Expected a challenge ID in B001–B288");
    console.log(JSON.stringify(approvalRegression(row.input), null, 2));
    return;
  }
  if (args.length !== 1)
    throw Error(
      "Use FILE.csv, --challenges, --replay ID FILE.csv, --handoff ID FILE.csv [REVISION] or --check-handoff FILE.json [FILE.csv]",
    );
  const report = await observations(args[0]);
  console.log(JSON.stringify(report, null, 2));
  if (!report.allMatched) process.exitCode = 2;
}

run(process.argv.slice(2)).catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : "Unable to compare observations");
  process.exitCode = 1;
});
