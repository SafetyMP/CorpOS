import { pathToFileURL } from "node:url";
import { eq } from "drizzle-orm";
import { runCompanyDay } from "../packages/core/src/company-day.js";
import { decideException } from "../packages/core/src/company.js";
import { exceptions } from "../packages/core/src/schema.js";
import type { RestartReceipt } from "../packages/core/src/shift-handoff.js";

type Variant = "queued" | "stopped" | "ran";

async function recordTrial(variant: Variant): Promise<RestartReceipt> {
  const { company, result } = await runCompanyDay({ dbPath: ":memory:" });
  try {
    const candidates = (await company.db.select().from(exceptions)).filter(
      (row) =>
        row.contractId === result.contractId &&
        row.tool === "ops.restart_service" &&
        row.state === "pending",
    );
    if (candidates.length !== 1) throw new Error("Expected exactly one restart in this trial");
    const id = candidates[0]!.id;
    const first = await decideException(company, id, "approved", "alice@corpos.local");
    if (!first.quorumPending) throw new Error("The seeded restart did not wait for a second voter");
    if (variant === "stopped") await company.gateway.setKilled(true);
    const receipt =
      variant === "queued"
        ? first
        : await decideException(company, id, "approved", "bob@corpos.local");
    const [row] = await company.db.select().from(exceptions).where(eq(exceptions.id, id));
    if (!row || (row.state !== "pending" && row.state !== "approved")) {
      throw new Error("Unexpected restart disposition");
    }
    const votes: unknown = JSON.parse(row.votesJson);
    if (!Array.isArray(votes) || !(await company.audit.verify()).ok)
      throw new Error("Invalid trial records");
    return {
      review: row.state,
      adapter:
        receipt.executed === true
          ? "reported-success"
          : receipt.executed === false
            ? "no-success-reported"
            : "unobserved",
      votes: votes.length,
    };
  } finally {
    company.close();
  }
}

export async function recordRestartTrials() {
  return {
    queued: await recordTrial("queued"),
    stopped: await recordTrial("stopped"),
    ran: await recordTrial("ran"),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(await recordRestartTrials(), null, 2));
}
