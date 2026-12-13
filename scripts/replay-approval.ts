import { isDeepStrictEqual } from "node:util";
import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { eq } from "drizzle-orm";
import {
  approvalRegression,
  isApprovalInput,
  type ApprovalInput,
  type Outcome,
} from "../packages/core/src/approval-replay.js";
import { runCompanyDay } from "../packages/core/src/company-day.js";
import { decideException } from "../packages/core/src/company.js";
import { resolveProvider } from "../packages/core/src/llm.js";
import { agents, exceptions } from "../packages/core/src/schema.js";

export async function runApproval(input: ApprovalInput): Promise<Outcome> {
  if (!isApprovalInput(input)) throw new Error("Only synthetic approval histories can be replayed");
  if (resolveProvider().mode !== "simulation")
    throw new Error("Disable live providers before running this check");
  const { company, result } = await runCompanyDay({ dbPath: ":memory:" });
  try {
    const pending = (await company.db.select().from(exceptions)).filter(
      (r) =>
        r.contractId === result.contractId &&
        r.tool === "ops.restart_service" &&
        r.state === "pending",
    );
    const [row] = pending;
    if (!row || pending.length !== 1) throw new Error("Expected one pending restart");
    const first = await decideException(company, row.id, "approved", input.first);
    assert.equal(first.quorumPending, true);
    assert.equal(first.votes, 1);
    switch (input.change) {
      case "none":
        break;
      case "withdraw":
        await company.db
          .update(agents)
          .set({ approverRoles: '["owner"]' })
          .where(eq(agents.id, "agent_ops"));
        break;
      case "replace":
        await company.db
          .update(agents)
          .set({ owner: "dana@corpos.local" })
          .where(eq(agents.id, "agent_support"));
        break;
      case "combine":
        await company.db
          .update(agents)
          .set({ owner: "alice@corpos.local" })
          .where(eq(agents.id, "agent_finance"));
        break;
      default:
        throw new Error("Invalid roster event");
    }
    if (input.stop) await company.gateway.setKilled(true);
    const receipt = await decideException(company, row.id, "approved", input.second);
    const [record] = await company.db.select().from(exceptions).where(eq(exceptions.id, row.id));
    assert.equal((await company.audit.verify()).ok, true);
    if (record?.state === "pending" && receipt.quorumPending && receipt.executed === undefined)
      return "pending";
    if (record?.state === "approved" && receipt.executed === true) return "ran";
    if (record?.state === "approved" && receipt.executed === false && input.stop) return "stopped";
    throw new Error("Unexpected decision or adapter result");
  } finally {
    company.close();
  }
}

export async function checkRegression(data: unknown) {
  const input = (data as { full?: { input?: unknown } } | null)?.full?.input;
  if (!isApprovalInput(input)) throw new Error("Invalid synthetic regression");
  const packet = approvalRegression(input);
  if (!isDeepStrictEqual(data, packet))
    throw new Error("The regression does not match the current rule or schema");
  for (const trial of [packet.full, packet.minimal]) {
    if (!trial) continue;
    assert.equal(await runApproval(trial.input), trial.expected.core);
  }
  return packet;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 3) throw new Error("Supply one downloaded CorpOS regression file");
  const packet = await checkRegression(JSON.parse(await readFile(process.argv[2], "utf8")));
  console.log("Isolated company replay matched", packet.full.expected);
  if (packet.minimal) console.log("Reduced approval disagreement reproduced", packet.minimal.input);
}
