import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { approvalRegression } from "../packages/core/src/approval-replay.js";
import {
  challengeCsv,
  compareApprovals,
  maxCsvBytes,
} from "../packages/core/src/approval-comparison.js";

async function observations(file: string) {
  const input = await open(file, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  try {
    const stats = await input.stat();
    if (!stats.isFile() || stats.size > maxCsvBytes)
      throw Error("Expected a regular CSV file of at most 32 KiB");
    const buffer = Buffer.alloc(maxCsvBytes + 1);
    let n = 0;
    while (n < buffer.length) {
      const { bytesRead } = await input.read(buffer, n, buffer.length - n, null);
      if (!bytesRead) break;
      n += bytesRead;
    }
    if (n !== stats.size) throw Error("Observation file changed while reading");
    return compareApprovals(buffer.toString("utf8", 0, n));
  } finally {
    await input.close();
  }
}

async function run(args: string[]) {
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
    throw Error("Pass --challenges, a CSV path or --replay B001 observations.csv");
  const report = await observations(args[0]);
  console.log(JSON.stringify(report, null, 2));
  if (!report.allMatched) process.exitCode = 2;
}

run(process.argv.slice(2)).catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : "Unable to compare observations");
  process.exitCode = 1;
});
