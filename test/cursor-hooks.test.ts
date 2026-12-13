import { execFileSync } from "node:child_process";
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
