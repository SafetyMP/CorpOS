import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function scanPrompt(prompt: unknown) {
  const output = execFileSync("python3", ["-B", ".cursor/hooks/scan-prompt.py"], {
    input: JSON.stringify({ prompt }),
    encoding: "utf8",
    timeout: 5_000,
  });
  return JSON.parse(output);
}

describe("Cursor prompt guard", () => {
  it("lets ordinary prompts through", () => {
    expect(scanPrompt("Explain the refund policy.")).toEqual({ continue: true });
  });

  it("blocks credentials without disclosing their value or kind", () => {
    const blocked = scanPrompt("Example sk-" + "x".repeat(22));
    expect(blocked.continue).toBe(false);
    expect(blocked.user_message).toContain("Remove or redact");
    expect(blocked.user_message).toContain("Rotate");
    expect(scanPrompt("Example AKIA" + "A".repeat(16))).toEqual(blocked);
  });

  it("fails closed if the scanner cannot parse the prompt", () => {
    expect(scanPrompt({ unexpected: true }).continue).toBe(false);
  });
});

describe("Cursor hook privacy", () => {
  const marker = "private-fixture-value";

  function runHook(name: string, payload: object, script?: string) {
    const dir = mkdtempSync(join(tmpdir(), "corpos-hooks-"));
    try {
      if (script) {
        mkdirSync(join(dir, "scripts"));
        writeFileSync(join(dir, "scripts", "verify.sh"), script, { mode: 0o700 });
      }
      const result = spawnSync("python3", ["-B", `.cursor/hooks/${name}.py`], {
        input: JSON.stringify({ cwd: dir, ...payload }),
        encoding: "utf8",
        env: {
          PATH: process.env.PATH,
          HOME: dir,
          CURSOR_HOOK_LOG_DIR: dir,
          CURSOR_TRACE_ID: marker,
        },
        timeout: 5_000,
      });
      expect(result.status).toBe(0);
      const logs = readdirSync(dir)
        .filter((file) => file.endsWith(".jsonl"))
        .map((file) => readFileSync(join(dir, file), "utf8"))
        .join("");
      expect(result.stdout + result.stderr + logs).not.toContain(marker);
      return { reply: JSON.parse(result.stdout), logs };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it.each([
    ["guard-shell", { command: `echo ${marker}`, cwd: marker }, "allow"],
    ["guard-shell", { command: `docker compose ps # ${marker}`, cwd: ".worktrees" }, "deny"],
    ["guard-network", { command: `curl --data @${marker}` }, "ask"],
    ["guard-network", { command: `curl ${marker}` }, "allow"],
    ["guard-mcp", { tool: "exec", server: marker }, "deny"],
    ["guard-mcp", { tool: marker, [marker]: true }, "allow"],
  ] as const)("keeps %s %s private on %s", (name, input, permission) => {
    const { reply, logs } = runHook(name, { ...input, loop_count: marker });
    expect(reply.permission).toBe(permission);
    if (permission !== "allow") expect(reply.user_message).toBeTruthy();
    expect(JSON.parse(logs).decision).toBe(permission);
  });

  it("keeps sensitive filenames out of denial messages", () => {
    const { reply } = runHook("protect-secrets", { file_path: `.env.${marker}` });
    expect(reply.permission).toBe("deny");
  });

  it("keeps a successful verification quiet", () => {
    const { reply, logs } = runHook(
      "verify-on-stop",
      { had_code_edits: true },
      `#!/bin/sh\necho ${marker}\n`,
    );
    expect(reply).toEqual({});
    expect(logs).toContain("verify_pass");
  });

  it("reports verification failure without exposing child process output", () => {
    const { reply, logs } = runHook(
      "verify-on-stop",
      { had_code_edits: true, loop_count: 3 },
      `#!/bin/sh\necho ${marker} >&2\nexit 7\n`,
    );
    expect(reply.followup_message).toContain("exit 7");
    expect(JSON.parse(logs.split("\n")[0]!)).toMatchObject({
      event: "verify_loop_exhausted",
      exit_code: 7,
      loop_count: 3,
    });
  });
});
