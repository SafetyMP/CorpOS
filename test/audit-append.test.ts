import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AuditLog, hashEntry } from "../packages/core/src/audit.js";
import { openDb } from "../packages/core/src/db.js";
import { auditChain } from "../packages/core/src/schema.js";

describe("audit append positions", () => {
  it("keeps every event on one chain when two connections append concurrently", async () => {
    const dir = mkdtempSync(join(tmpdir(), "corpos-audit-"));
    const path = join(dir, "test.db");
    const first = await openDb(path);
    const second = await openDb(path);
    try {
      const logs = [new AuditLog(first.db), new AuditLog(second.db)];
      const ids = Array.from({ length: 12 }, (_, i) => i + 1);
      const stored = await Promise.all(ids.map((id) => logs[id % 2]!.append("fixture", { id })));
      expect(stored.map((r) => r.seq).sort((a, b) => a - b)).toEqual(ids);
      expect(await logs[0]!.verify()).toEqual({ ok: true });
      const rows = await first.db.select().from(auditChain);
      expect(rows.map((r) => JSON.parse(r.payloadJson).id).sort((a, b) => a - b)).toEqual(ids);
    } finally {
      first.client.close();
      second.client.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejects a hash-consistent event at a skipped position", async () => {
    const { db, client } = await openDb(":memory:");
    try {
      const log = new AuditLog(db);
      const prev = await log.append("first", {});
      const ts = new Date().toISOString();
      const entryHash = hashEntry(prev.entryHash, { eventType: "later", payload: {}, seq: 3, ts });
      await db.insert(auditChain).values({
        id: "later",
        seq: 3,
        prevHash: prev.entryHash,
        entryHash,
        eventType: "later",
        payloadJson: "{}",
        createdAt: ts,
      });
      expect(await log.verify()).toEqual({ ok: false, error: "expected seq 2, found 3" });
    } finally {
      client.close();
    }
  });
});
