import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

import { fileURLToPath } from "node:url";
import { chromium, type Locator } from "playwright";
import { preview } from "vite";
import {
  sample,
  approvalHandoff,
  serializeHandoff,
} from "../packages/core/src/approval-handoff.js";
import { approvalRegression } from "../packages/core/src/approval-replay.js";
import { readHandoff } from "../packages/core/src/approval-handoff.js";
import { checkRegression } from "./replay-approval.js";

async function checkSelection(chosen: Locator, alternative: Locator) {
  await alternative.hover();
  const state = (button: Locator) =>
    button.evaluate((node) => ({
      pressed: node.getAttribute("aria-pressed"),
      background: getComputedStyle(node).backgroundColor,
      marker: getComputedStyle(node, "::before").content,
      decoration: getComputedStyle(node).textDecorationLine,
    }));
  const active = await state(chosen);
  const hover = await state(alternative);
  assert.equal(active.pressed, "true");
  assert.equal(hover.pressed, "false");
  assert.notEqual(hover.background, active.background);
  assert.notEqual(active.marker, "none");
  assert.equal(hover.marker, "none");
  assert.equal(hover.decoration, "underline");
}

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
    const page = await browser.newPage({
      acceptDownloads: false,
      viewport: { width, height: 880 },
    });
    page.setDefaultTimeout(6500);
    const errors: string[] = [];
    page.on("download", () => errors.push("Unexpected download"));
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      const u = new URL(r.url());
      if (u.origin !== site || u.pathname.startsWith("/api/") || r.method() !== "GET")
        errors.push(r.url());
    });
    await page.goto(site);
    await page.getByRole("heading", { name: "One missing credit or a billing failure?" }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.env.CORPOS_SCREENSHOT_DIR)
      await page.screenshot({
        path: process.env.CORPOS_SCREENSHOT_DIR + "/rollout-" + width + ".png",
        fullPage: true,
      });
    assert.ok(
      await page
        .getByRole("button", { name: "Investigate and propose a restart" })
        .evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
    );
    await checkSelection(
      page.getByRole("button", { name: "Report B" }),
      page.getByRole("button", { name: "Report A" }),
    );
    if (process.env.CORPOS_SCREENSHOT_DIR)
      await page.screenshot({
        path: process.env.CORPOS_SCREENSHOT_DIR + "/hover-" + width + ".png",
      });
    await page.getByRole("button", { name: "Report A", exact: true }).click();
    assert.match(
      await page.locator("[data-report=A]").innerText(),
      /15:20\s+1\s+15:30\s+2\s+15:40\s+1/,
    );
    await page.getByRole("button", { name: "Trace Ada’s credit only" }).click();
    assert.match(
      await page.locator("[data-route=payments]").innerText(),
      /No restart requested.*typical/s,
    );
    assert.equal(await page.locator("[data-rollout]").count(), 0);
    await page.getByRole("link", { name: /Brief the next shift/ }).click();
    const traceNote = page.locator('[data-brief="Credit trace"]');
    await traceNote.waitFor();
    assert.match(await traceNote.innerText(), /Report A.*No restart requested.*Trace the credit/s);
    await page.getByRole("button", { name: "Report B" }).click();
    assert.match(await traceNote.innerText(), /Report B.*18.*no one owns/s);
    await page.getByRole("link", { name: /Return to billing reports/ }).click();
    await traceNote.waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Investigate and propose a restart" }).click();
    assert.match(await page.locator("[data-route=incident]").innerText(), /surge/);
    await checkSelection(
      page.getByRole("button", { name: "Investigate and propose a restart" }),
      page.getByRole("button", { name: "Trace Ada’s credit only" }),
    );
    assert.equal(
      await page
        .locator('a[href="https://github.com/SafetyMP/SafetyMP/blob/main/docs/lessons/corp.md"]')
        .count(),
      1,
    );

    await page.getByRole("button", { name: "Report A", exact: true }).click();
    assert.match(await page.locator("[data-route=incident]").innerText(), /usual range/);
    await page.getByRole("button", { name: "Report B", exact: true }).click();
    assert.equal(await page.getByRole("region", { name: "Source for this vote" }).count(), 0);
    assert.equal(await page.locator('a[href^="https://github.com/SafetyMP/CorpOS"]').count(), 0);
    assert.equal(await page.locator("#corp-systems").count(), 0);
    assert.equal(await page.locator("#saved-trace").count(), 0);
    const result = page.locator("[data-rollout]");
    const total = page.locator("[data-rollout-total]");
    assert.match(await result.innerText(), /Restart billing.*Wait for approval/s);
    assert.equal(await page.locator("[data-proposed]").getAttribute("data-proposed"), "ran");
    assert.equal(await page.locator("[data-safeguard]").getAttribute("data-safeguard"), "pending");
    if (width <= 390) {
      const layout = await page
        .locator(".ro-edit select")
        .evaluateAll((controls) => controls.map((c) => c.getBoundingClientRect()));
      assert.ok(layout[0].bottom <= layout[1].top && layout[1].bottom <= layout[2].top);
      assert.ok(layout[1].width > width * 0.9);
    }
    assert.match(
      await total.innerText(),
      /120 requests get approval too soon.*60 restarts without enough votes/s,
    );
    if (process.env.CORPOS_SCREENSHOT_DIR)
      await page.screenshot({
        path: process.env.CORPOS_SCREENSHOT_DIR + "/timeline-" + width + ".png",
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
    const details = page.locator(".ro-detail");
    assert.equal(await page.locator("a[download],input[type=file]").count(), 0);
    assert.equal(await page.locator('.rollout a[href^="#"]:not([href^="#rollout"])').count(), 0);
    await page.getByRole("link", { name: "Customer case" }).click();
    await details.getByRole("heading", { name: "What happened to Ada’s credit?" }).waitFor();
    assert.match(await details.innerText(), /B026.*Pause every restart.*Wait for approval/s);
    await page.getByRole("link", { name: "Technical details" }).click();
    await details
      .getByRole("heading", { name: "Technical details · Trace and approvals" })
      .waitFor();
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
    assert.equal(await result.getAttribute("data-history"), "B288");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await details.getByRole("link", { name: /Return to shift timeline/ }).click();
    await details.waitFor({ state: "detached" });
    assert.equal(await result.getAttribute("data-rollout"), "pending");
    assert.equal(await total.getAttribute("data-rollout-total"), "freeze");
    assert.ok(await page.getByLabel("Manager blocks restart before the second vote").isChecked());
    await page.getByRole("link", { name: /Review the cases/ }).click();
    await example.waitFor();
    assert.equal(await example.inputValue(), "B288");
    await details.getByRole("link", { name: /Return to shift timeline/ }).click();
    await details.waitFor({ state: "detached" });
    const p = page;
    {
      const timeline = p.locator("[data-rollout]");
      const link = (name: string | RegExp) => p.getByRole("link", { name });
      const button = (name: string | RegExp) => p.getByRole("button", { name, exact: true });
      await button("Try one person twice").click();
      assert.equal(await timeline.getAttribute("data-history"), "B009");
      assert.match(await p.locator(".ro-explain").innerText(), /One person voted twice/);
      assert.match(await timeline.innerText(), /Restart billing.*Wait for approval/s);
      await button("Check who’s on duty").click();
      assert.equal(await timeline.getAttribute("data-rollout"), "pending");
      await p.getByLabel("Second vote", { exact: true }).selectOption("bob@corpos.local");
      assert.equal(await timeline.getAttribute("data-rollout"), "ran");
      await p.getByLabel("Manager blocks restart before the second vote").check();
      assert.equal(await timeline.getAttribute("data-rollout"), "stopped");
      await p.getByLabel("Between votes").selectOption("withdraw");
      assert.match(await p.locator(".ro-explain").innerText(), /Only 2 eligible/);
      await link(/Review the cases/).click();
      await p.getByLabel("Example request").selectOption("B018");
      assert.equal(await timeline.getAttribute("data-history"), "B018");
      await link(/Technical check/).click();
      const trial = p.locator("[data-trial]");
      await trial.waitFor();
      assert.equal(await trial.getAttribute("data-trial"), "B018");
      const lab = p.getByRole("region", { name: "Saved task replay" });
      const changes = lab.getByRole("status");
      assert.equal(
        await p.getByRole("link", { name: "Technical details" }).getAttribute("aria-current"),
        "location",
      );
      const selectedTask = lab.getByLabel("Saved task");
      await selectedTask.focus();
      await p.keyboard.press("Tab");
      assert.ok(
        await lab
          .getByLabel("Candidate tool")
          .evaluate(
            (el) => document.activeElement === el && getComputedStyle(el).outlineWidth === "3px",
          ),
      );
      assert.match(
        await changes.innerText(),
        /1 of 2 decisions would change.*agent.handoff.*allow → deny/s,
      );
      await lab.getByLabel("Candidate tool").selectOption("billing.*");
      await lab.getByLabel("Candidate effect").selectOption("approve");
      assert.match(
        await changes.innerText(),
        /2 of 2 decisions would change.*billing.issue_refund.*draft → approve.*agent.handoff.*allow → draft.*Tier 3 fallback/s,
      );
      await lab.getByLabel("Autonomy limit").selectOption("2");
      assert.match(await changes.innerText(), /allow → approve/);
      await lab.getByLabel("Saved task").selectOption("1");
      assert.match(await changes.innerText(), /3 of 3 decisions would change/);
      await lab.getByLabel("Candidate tool").selectOption("*");
      await lab.getByLabel("Candidate effect").selectOption("allow");
      assert.match(await changes.innerText(), /0 of 3 decisions would change/);
      assert.equal(await lab.locator("[data-effect=changed]").count(), 0);
      await button("Reset trace").click();
      assert.equal(await lab.getByLabel("Autonomy limit").inputValue(), "3");
      assert.match(
        await changes.innerText(),
        /1 of 2 decisions would change.*agent.handoff.*allow → deny/s,
      );
      await lab.getByLabel("Candidate tool").selectOption("billing.issue_refund");
      await lab.getByLabel("Candidate effect").selectOption("approve");
      await lab.getByLabel("Autonomy limit").selectOption("2");
      assert.match(
        await changes.innerText(),
        /draft → approve.*Rule match.*allow → approve.*Tier 3 fallback/s,
      );
      await lab.evaluate((el) => el.scrollIntoView({ block: "start" }));
      for (const a of await lab.getByRole("link").all()) {
        const file = (await a.getAttribute("href"))?.split("/blob/main/")[1];
        assert.ok(file && existsSync(new URL("../" + file, import.meta.url)));
      }
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

      await button("Test a vote ↓").press("Enter");
      assert.ok(await p.locator("#corp-trial").evaluate((el) => document.activeElement === el));
      assert.equal(await timeline.getAttribute("data-history"), "B018");

      await p.getByLabel("Test manager decision").selectOption("clear");
      assert.match(await trial.innerText(), /Trial B017.*CorpOS → Restart billing/s);
      await p.getByLabel("Test second vote").selectOption("agent_support");
      assert.match(
        await trial.innerText(),
        /Trial B009.*1 distinct eligible vote.*CorpOS → Wait for approval/s,
      );
      const source = p.getByRole("region", { name: "Source for this vote" });
      await source.waitFor();
      const links = await source.getByRole("link").evaluateAll((anchors) =>
        anchors.map((a) => ({
          href: a.getAttribute("href"),
          target: a.getAttribute("target"),
          rel: a.getAttribute("rel"),
        })),
      );
      const repository = "https://github.com/SafetyMP/CorpOS";
      assert.deepEqual(
        links.map((link) => link.href),
        [
          repository,
          ...[
            "packages/core/src/approval-replay.ts",
            "packages/core/src/rollout.ts",
            "packages/core/src/company.ts",
            "packages/core/src/gateway.ts",
            "test/approval-replay.test.ts",
            "scripts/replay-approval.ts",
          ].map((file) => repository + "/blob/main/" + file),
        ],
      );
      assert.ok(
        links.every(({ target, rel }) => target === "_blank" && rel === "noopener noreferrer"),
      );
      assert.match(
        await source.locator("[data-replay-input]").innerText(),
        /second: "agent_support".*stop: false/s,
      );
      assert.match(
        await source.locator("[data-replay-output]").innerText(),
        /distinct = 1.*core = "pending"/,
      );
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await button("Explore all 12 systems ↓").click();
      const systems = p.getByRole("region", { name: "Explore CorpOS systems" });
      const area = systems.getByLabel("System area", { exact: true });
      const check = systems.locator("output");
      await button("Next system").click();
      assert.match(await check.innerText(), /draft/);
      await systems.getByLabel("Agent risk limit").selectOption("2");
      assert.match(await check.innerText(), /approve/);
      await systems.getByLabel("Seed tool").selectOption({ label: "crm.lookup" });
      assert.match(await check.innerText(), /allow/);
      await area.selectOption({ label: "Operations console and HTTP API" });
      await systems.getByLabel("API route").selectOption({ label: "GET /api/events" });
      assert.match(await check.innerText(), /15-second heartbeat/);
      await area.selectOption({ label: "Policy comparison and regression CLI" });
      assert.match(await check.innerText(), /missedStop = 36/);
      const detail = systems.getByRole("status").filter({ hasText: /Observed/ });
      assert.match(
        await detail.innerText(),
        /B018.*Missed stop.*Observed ran.*expected stopped.*Platform engineer/s,
      );
      await systems.getByLabel("Difference to investigate").selectOption("1");
      assert.match(await detail.innerText(), /B026.*manager stop on/s);

      await systems.getByLabel("Synthetic implementation").selectOption({ label: "Partial run" });
      assert.match(await check.innerText(), /missing = 240.*unknown = 24/);
      assert.match(await detail.innerText(), /B002.*Unknown result.*Test owner/s);
      await systems
        .getByLabel("Difference to investigate")
        .selectOption({ label: "B288 · Missing row" });
      assert.match(await detail.innerText(), /B288.*Missing row.*Observed missing/s);
      await button("Reset comparison").click();
      assert.match(await detail.innerText(), /B018.*Missed stop/s);

      await area.selectOption({ label: "Delegation and enforcement" });
      assert.match(await check.innerText(), /deny · L2/);
      await systems.getByLabel("Enforcement mode").selectOption("audit");
      assert.match(await check.innerText(), /would deny.*allow · L2/s);
      await systems.evaluate((el) => el.scrollIntoView({ block: "start" }));
      assert.equal(await area.locator("option").count(), 12);
      for (const value of await area
        .locator("option")
        .evaluateAll((items) => items.map((item) => item.getAttribute("value")))) {
        assert.ok(value);
        await area.selectOption(value);
        const refs = await systems.getByRole("link").evaluateAll((anchors) =>
          anchors.map((a) => ({
            href: a.getAttribute("href"),
            rel: a.getAttribute("rel"),
            target: a.getAttribute("target"),
          })),
        );
        assert.ok(refs.length >= 3);
        for (const ref of refs) {
          assert.ok(ref.href?.startsWith(repository + "/blob/main/"));
          assert.equal(ref.rel, "noopener noreferrer");
          assert.equal(ref.target, "_blank");
          const path = ref.href?.slice((repository + "/blob/main/").length);
          assert.ok(path && existsSync(new URL("../" + path, import.meta.url)), path);
        }
        if (await systems.locator("[data-system=api]").count()) {
          const routes = [
            ...readFileSync(new URL("../apps/api/src/app.ts", import.meta.url), "utf8").matchAll(
              /app\.(get|post)\("([^"]+)"/g,
            ),
          ].map((m) => m[1].toUpperCase() + " " + m[2]);
          assert.deepEqual(
            await systems.getByLabel("API route").locator("option").allTextContents(),
            routes,
          );
        }
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      await area.selectOption("0");
      await button("Inspect 288 comparisons ↓").click();
      assert.match(await detail.innerText(), /B018.*Missed stop/s);
      await systems.getByLabel("Synthetic implementation").selectOption({ label: "Labels only" });
      assert.match(await detail.innerText(), /B009.*False permit.*agent_support.*Ticket owner/s);
      await area.selectOption({ label: "Counterfactual policy replay" });
      await button("↑ Try a saved task").click();
      assert.ok(await lab.evaluate((el) => document.activeElement === el));
      assert.match(await changes.innerText(), /draft → approve.*allow → approve/s);

      await button("↑ Back to the vote trial").click();
      assert.equal(await trial.getAttribute("data-trial"), "B009");
      await button("Restore original votes").click();
      assert.match(
        await source.locator("[data-replay-output]").innerText(),
        /distinct = 2.*core = "stopped"/,
      );
      assert.match(await trial.innerText(), /B018.*Approved but blocked/s);
      await link(/Return to shift timeline/).click();
      await trial.waitFor({ state: "detached" });
      assert.equal(await source.count(), 0);
      assert.equal(await timeline.getAttribute("data-history"), "B018");
      await link(/Brief the next shift/).click();
      await p.getByLabel("Billing report").selectOption("clear");
      const brief = p.locator("[data-brief]");
      assert.match(
        await brief.innerText(),
        /B018.*Approved but blocked.*Keep watching.*Trace the credit/s,
      );
      await button("Your credit arrived").click();
      await checkSelection(button("Your credit arrived"), button("We’re tracing your credit"));
      assert.match(await p.locator(".ro-reaction").innerText(), /Hold that message/);
      await p.getByLabel("Credit report").selectOption("posted-confirmed");
      await p.getByLabel("Billing report").selectOption("errors");
      assert.match(
        await brief.innerText(),
        /Investigate the continuing payment failures.*Tell Ada her credit arrived/s,
      );
      assert.equal(await p.locator(".ro-reaction").count(), 0);
      await button("Your credit arrived").click();
      assert.match(await p.locator(".ro-reaction").innerText(), /Ready for Support/);
      await p.getByText("Plan the next 30 days", { exact: true }).click();
      const budget = p.locator(".case-result");
      assert.match(await budget.innerText(), /-\$180.*5 minutes/s);
      await button("10 minutes saved").click();
      await checkSelection(button("10 minutes saved"), button("4 minutes saved"));
      await p.getByRole("radio", { name: "Fund a 30-day shadow pilot" }).check();
      assert.match(await p.locator("#pilot .case-reading").innerText(), /\$900/);
      assert.equal(await p.locator("a[download],input[type=file]").count(), 0);

      if (process.env.CORPOS_SCREENSHOT_DIR)
        await page.screenshot({
          path: process.env.CORPOS_SCREENSHOT_DIR + "/inline-" + width + ".png",
          fullPage: true,
        });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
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
    await page.getByText("How to verify this result", { exact: true }).click();
    await page.getByRole("region", { name: "Source for this vote" }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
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
    await page.getByRole("button", { name: "Try the smallest disagreement" }).click();
    await outcomes(["ran", "ran", "pending"]);
    assert.equal(await page.getByLabel("Stop before execution").isChecked(), false);
    const packet = await checkRegression(
      approvalRegression({
        first: "alice@corpos.local",
        second: "agent_finance",
        change: "replace",
        stop: true,
      }),
    );
    await page.getByLabel("Stop before execution").check();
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
    const reportFor = async (run: Parameters<typeof sample>[0]) => {
      const id = await page.getByRole("combobox", { name: "History" }).inputValue();
      const row = sample(run).rows.find((row) => row.id === id);
      assert.ok(row);
      const report = approvalHandoff(id, row.observed, { example: run });
      const text = await page.locator("[data-compare-example]").innerText();
      assert.ok(text.includes(report.finding) && text.includes(report.nextStep));
      assert.equal(
        await page
          .getByRole("link", { name: "Work case " + id + " on the timeline" })
          .getAttribute("href"),
        "#rollout?view=evidence&case=" + id,
      );
      return report;
    };
    for (const [run, count] of [
      ["Ticket owners", 168],
      ["Labels only", 120],
      ["Hold all", 216],
      ["Ignore stop", 252],
      ["Partial run", 24],
    ] as const) {
      await page.getByRole("button", { name: run }).click();
      assert.ok((await summary.innerText()).includes(count + " of 288 matched"));
      const result = sample(run);
      assert.equal(result.counts.match, count);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const report = await reportFor(run);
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
        assert.deepEqual(readHandoff(serializeHandoff(report)), report);
        assert.equal(report.owner, "Platform engineer");
        assert.equal(report.result, "missedStop");
        const item = await checkRegression(approvalRegression(report.input));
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
        const missing = await reportFor(run);
        assert.equal(missing.result, "missing");
        assert.equal(missing.id, "B049");
        await selector.selectOption("B001");
        const matching = await reportFor(run);
        assert.equal(matching.result, "match");
        assert.equal(matching.id, "B001");
      }
    }
    await page.getByRole("link", { name: "Approval replay", exact: true }).click();
    await page.locator("#approval-title").waitFor();
    await page.goto(site + "/#approval-check");
    await page.getByRole("button", { name: "Ignore stop" }).click();
    await page.getByRole("link", { name: "Work case B018 on the timeline" }).click();
    await result.waitFor();
    assert.equal(await result.getAttribute("data-history"), "B018");
    for (const route of ["approval", "case", "guide", "approval-check"]) {
      await page.goto(site + "/#" + route);
      await page.getByRole("link", { name: "← Shift timeline", exact: true }).waitFor();
      assert.equal(await page.locator("a[download],input[type=file]").count(), 0);
      await page.getByRole("link", { name: "← Shift timeline", exact: true }).click();
      await page.getByRole("button", { name: "Investigate and propose a restart" }).waitFor();
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Approval replay, inline decisions, in-memory replay and navigation passed at 1280, 390 and 320 pixels.",
  );
} finally {
  await browser?.close();
  await new Promise<void>((resolve, reject) =>
    server.httpServer.close((error) => (error ? reject(error) : resolve())),
  );
}
