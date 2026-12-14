import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { preview } from "vite";
import { challengeCsv, compareApprovals } from "../packages/core/src/approval-comparison.js";
import { readHandoff } from "../packages/core/src/approval-handoff.js";
import { checkRegression } from "./replay-approval.js";

const server = await preview({
  configFile: false,
  root: fileURLToPath(new URL("../apps/console", import.meta.url)),
  preview: { host: "127.0.0.1", port: 0, strictPort: true },
});
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  const address = server.httpServer.address();
  assert.ok(address && typeof address === "object");
  const site = "http://127.0.0.1:" + address.port;
  for (const width of [1280, 390, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 880 } });
    page.setDefaultTimeout(6500);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      const u = new URL(r.url());
      if (u.origin !== site || u.pathname.startsWith("/api/") || r.method() !== "GET")
        errors.push(r.url());
    });
    await page.goto(site);
    await page.getByRole("heading", { name: "Who can restart billing?" }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const result = page.locator("[data-rollout]");
    const total = page.locator("[data-rollout-total]");
    assert.match(await result.innerText(), /Restart billing.*Wait for approval/s);
    assert.match(
      await total.innerText(),
      /120 requests get approval too soon.*60 restarts without enough votes/s,
    );
    if (process.env.CORPOS_SCREENSHOT_DIR)
      await page.screenshot({
        path: process.env.CORPOS_SCREENSHOT_DIR + "/rollout-" + width + ".png",
        fullPage: true,
      });
    await page.getByRole("button", { name: "Check who’s on duty", exact: true }).click();
    assert.equal(await result.getAttribute("data-rollout"), "pending");
    await page.getByLabel("Change shift").uncheck();
    assert.equal(await result.getAttribute("data-rollout"), "ran");
    await page.getByLabel("Manager blocks restart before the second vote").check();
    assert.equal(await result.getAttribute("data-rollout"), "stopped");
    await page.getByRole("button", { name: "Pause every restart", exact: true }).click();
    assert.match(await total.innerText(), /72 requests have enough votes.*36 needless delays/s);
    assert.equal(await result.getAttribute("data-rollout"), "pending");
    const briefDownload = page.waitForEvent("download");
    await page.getByRole("link", { name: /Download decision brief/ }).click();
    const memo = await readFile(await (await briefDownload).path(), "utf8");
    assert.match(
      memo,
      /Pause every restart.*B026.*Alice stays on duty, manager blocks the restart.*Approved but blocked.*72 requests have enough votes/s,
    );
    const details = page.locator(".ro-detail");
    assert.match(memo, /software agents.*Support still owes Ada/s);
    assert.equal(await page.locator('.rollout a[href^="#"]:not([href^="#rollout"])').count(), 0);
    await page.getByRole("link", { name: "Customer case" }).click();
    await details.getByRole("heading", { name: "What happened to Ada’s credit?" }).waitFor();
    assert.match(await details.innerText(), /bank posted/);
    await page.getByRole("link", { name: "Technical details" }).click();
    await details.getByRole("heading", { name: "How the two votes were counted" }).waitFor();
    assert.match(await details.innerText(), /B026.*Pause every restart.*Approved but blocked/s);
    assert.equal(await details.locator(".ro-steps li").count(), 6);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.env.CORPOS_SCREENSHOT_DIR)
      await page.screenshot({
        path: process.env.CORPOS_SCREENSHOT_DIR + "/details-" + width + ".png",
        fullPage: true,
      });
    await details.getByRole("link", { name: /Inspect all 288/ }).click();
    const example = page.getByLabel("Example request");
    await example.waitFor();
    assert.equal(await example.inputValue(), "B026");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    assert.equal(await example.inputValue(), "B027");
    await page.getByRole("button", { name: "Previous", exact: true }).click();
    assert.equal(await example.inputValue(), "B026");
    await example.selectOption("B288");
    assert.match(await details.innerText(), /B288/);
    assert.ok(await page.getByRole("button", { name: "Next", exact: true }).isDisabled());
    const results = page.waitForEvent("download");
    await details.getByRole("link", { name: /Download all 288/ }).click();
    assert.equal(
      await readFile(await (await results).path(), "utf8"),
      challengeCsv(() => "pending"),
    );
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await details.getByRole("link", { name: /Return to shift timeline/ }).click();
    await details.waitFor({ state: "detached" });
    assert.equal(await result.getAttribute("data-rollout"), "pending");
    assert.equal(await total.getAttribute("data-rollout-total"), "freeze");
    assert.ok(await page.getByLabel("Manager blocks restart before the second vote").isChecked());
    await page.getByRole("link", { name: /Review the cases/ }).click();
    await example.waitFor();
    assert.equal(await example.inputValue(), "B026");
    await page.goto(site + "/#approval");
    await page.getByRole("heading", { name: "Two votes. How many people?" }).waitFor();
    const brief = await page.locator('[data-case-opening="corp"]').innerText();
    assert.match(brief, /\$49 charge.*every customer.*duty lead/s);
    const preset = page.getByRole("button", { name: "Two owners", exact: true });
    assert.ok(await preset.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight));
    const outcomes = async (expected: string[]) => {
      assert.deepEqual(
        await page
          .locator("[data-approval]")
          .evaluateAll((els) => els.map((e) => e.getAttribute("data-outcome"))),
        expected,
      );
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
    };
    await outcomes(["ran", "pending", "pending"]);
    if (process.env.CORPOS_SCREENSHOT_DIR)
      await page.screenshot({
        path: process.env.CORPOS_SCREENSHOT_DIR + "/approval-" + width + ".png",
      });
    if (width < 860) {
      await page.getByRole("button", { name: "Two owners", exact: true }).click();
      assert.match(await page.locator(".approval-summary").innerText(), /Restart simulated/);
      await page.getByRole("button", { name: "One owner", exact: true }).click();
      assert.match(await page.locator(".approval-summary").innerText(), /One person voted twice/);
      await page.getByRole("button", { name: "See evidence" }).click();
      assert.equal(await page.evaluate(() => document.activeElement?.id), "approval-details");
    }
    const second = page.getByRole("combobox", { name: "Second vote" });
    await second.selectOption("agent_finance");
    await outcomes(["ran", "ran", "ran"]);
    await page.getByLabel("Stop before execution").check();
    await outcomes(["stopped", "stopped", "stopped"]);
    const roster = page.getByLabel("Between votes");
    for (const change of ["withdraw", "combine", "replace"]) {
      await roster.selectOption(change);
      await outcomes(["stopped", "stopped", "pending"]);
    }
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download regression" }).click();
    const packet = await checkRegression(
      JSON.parse(await readFile(await (await download).path(), "utf8")),
    );
    assert.equal(packet.minimal?.input.change, "replace");
    assert.equal(packet.minimal?.input.stop, false);
    await page.getByLabel("First vote").selectOption("agent_finance");
    await second.selectOption("agent_support");
    await outcomes(["stopped", "stopped", "stopped"]);
    await page.getByRole("link", { name: "Ada’s shift handoff" }).click();
    await page.getByRole("heading", { name: "One credit. Three teams.", level: 1 }).waitFor();
    await page.getByRole("link", { name: "Approval replay", exact: true }).click();
    await page.locator("#approval-title").waitFor();
    await page.getByRole("link", { name: "Compare 288 histories" }).click();
    const summary = page.locator("[data-compare-summary]");
    assert.match(await summary.innerText(), /168 of 288 matched/);
    const save = async (label: string) => {
      const pending = page.waitForEvent("download");
      await page.getByText(label, { exact: true }).click();
      return readFile(await (await pending).path(), "utf8");
    };
    // Inspect each generated link and exercise the download itself on B018.
    // This avoids Chromium's per-page burst limit during a rapid sequence.
    const handoffLink = async () => {
      const link = page.getByRole("link", { name: "Download handoff" });
      const href = await link.getAttribute("href");
      const prefix = "data:application/json;charset=utf-8,";
      assert.ok(href && href.startsWith(prefix));
      const report = readHandoff(decodeURIComponent(href.slice(prefix.length)));
      assert.equal(await link.getAttribute("download"), "corpos-handoff-" + report.id + ".json");
      return report;
    };
    assert.equal(await save("Download challenges"), challengeCsv());
    for (const [run, count] of [
      ["Ticket owners", 168],
      ["Labels only", 120],
      ["Hold all", 216],
      ["Ignore stop", 252],
      ["Partial run", 24],
    ] as const) {
      await page.getByRole("button", { name: run }).click();
      assert.ok((await summary.innerText()).includes(count + " of 288 matched"));
      const result = compareApprovals(await save("Download test CSV"));
      assert.equal(result.counts.match, count);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const report = await handoffLink();
      assert.deepEqual(report.candidate, {
        source: "example",
        example: run,
        observed: result.rows.find((r) => r.id === report.id)?.observed,
      });
      const selector = page.getByRole("combobox", { name: "History" });
      assert.equal(await selector.inputValue(), report.id);
      if (run === "Ignore stop") {
        if (width < 860) {
          await page.getByRole("button", { name: "See handoff" }).click();
          assert.equal(await page.evaluate(() => document.activeElement?.id), "handoff-review");
        }
        assert.equal(report.id, "B018");
        assert.deepEqual(readHandoff(await save("Download handoff")), report);
        assert.equal(report.owner, "Platform engineer");
        assert.equal(report.result, "missedStop");
        const item = await checkRegression(JSON.parse(await save("Download this regression")));
        assert.equal(item.full.expected.core, "stopped");
        assert.equal(item.full.input.stop, true);
      }
      if (run === "Partial run") {
        assert.equal(result.counts.missing, 240);
        assert.equal(result.counts.unknown, 24);
        const example = page.locator("[data-compare-example]");
        assert.match(await example.innerText(), /Unknown/);
        if (process.env.CORPOS_SCREENSHOT_DIR)
          await page.screenshot({
            path: process.env.CORPOS_SCREENSHOT_DIR + "/check-" + width + ".png",
            fullPage: true,
          });
        await page.getByRole("button", { name: "Next example" }).click();
        assert.equal(await selector.inputValue(), "B004");
        assert.match(await example.innerText(), /B004/);
        await selector.selectOption("B049");
        const missing = await handoffLink();
        assert.equal(missing.result, "missing");
        assert.equal(missing.id, "B049");
        await selector.selectOption("B001");
        const matching = await handoffLink();
        assert.equal(matching.result, "match");
        assert.equal(matching.id, "B001");
      }
    }
    await page.getByRole("link", { name: "Approval replay", exact: true }).click();
    await page.locator("#approval-title").waitFor();
    for (const route of ["approval", "case", "guide", "approval-check"]) {
      await page.goto(site + "/#" + route);
      await page.getByRole("link", { name: "← Shift timeline", exact: true }).click();
      await result.waitFor();
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Approval replay, downloads, in-memory replay and navigation passed at 1280, 390 and 320 pixels.",
  );
} finally {
  await browser?.close();
  await new Promise<void>((resolve, reject) =>
    server.httpServer.close((error) => (error ? reject(error) : resolve())),
  );
}
