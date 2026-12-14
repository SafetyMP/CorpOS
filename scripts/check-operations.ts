import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createCompany } from "@corpos/core";
import { buildApp } from "@corpos/api";
import { chromium } from "playwright";

// Bind a disposable operator to this process only. Production defaults stay unchanged.
delete process.env.CORPOS_ALLOW_UNAUTHENTICATED;
delete process.env.CORPOS_ALLOW_LIVE;
delete process.env.OPENROUTER_API_KEY;
delete process.env.CORPOS_OTLP_ENDPOINT;
process.env.CORPOS_PROVIDER = "simulation";
process.env.DASHBOARD_API_TOKEN = randomUUID();
process.env.DASHBOARD_OPERATOR_ID = "alice@corpos.local";
process.env.DASHBOARD_TENANT_ID = "default";
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});
try {
  for (const width of [1280, 390]) {
    const company = await createCompany({ dbPath: ":memory:" });
    const app = buildApp(company);
    app.use("/*", serveStatic({ root: "apps/console/dist" }));
    const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 0 });
    await once(server, "listening");
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.setDefaultTimeout(7500);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    try {
      const address = server.address();
      assert.ok(address && typeof address === "object");
      const origin = "http://127.0.0.1:" + address.port;
      await page.route("**/*", (route) =>
        route
          .request()
          .url()
          .startsWith(origin + "/")
          ? route.continue()
          : route.abort(),
      );
      await page.goto(origin + "/#ops");
      await page.getByText(/Connected · SimulationProvider/).waitFor();
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      await button("Run company day").click();
      await page.getByText(/Dashboard credentials are required/).waitFor();
      assert.equal(await page.locator("[data-review-tool]").count(), 0);
      await page.setExtraHTTPHeaders({
        authorization: "Bearer " + process.env.DASHBOARD_API_TOKEN,
      });
      await button("Run company day").click();
      const entry = page.locator('[data-review-tool="ops.restart_service"]');
      await entry.waitFor();
      await entry.locator("summary").click();
      await entry.getByText("opened", { exact: true }).waitFor();
      await button("Review traces").click();
      assert.equal(await page.evaluate(() => document.activeElement?.id), "op-traces");
      await page.getByText(/Experimental · read only/).waitFor();
      const tasks = page.getByRole("combobox", { name: "Completed task" });
      await tasks.waitFor();
      assert.match(await tasks.innerText(), /agent_support/);
      await button("Compare rule").click();
      await page
        .getByText(/crm.lookup/)
        .first()
        .waitFor();
      await page.getByText(/3 of 3 recorded decisions would change/).waitFor();
      await page.getByLabel("Rule for all tools").selectOption("approve");
      assert.equal(await page.getByText(/recorded decisions would change/).count(), 0);
      await button("Compare rule").click();
      await page
        .getByText(/allow → approve/)
        .first()
        .waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (process.env.CORPOS_SCREENSHOT_DIR)
        await page.screenshot({
          path: process.env.CORPOS_SCREENSHOT_DIR + "/ops-review-" + width + ".png",
          fullPage: true,
        });
      await entry.getByLabel("Dissent reason").fill("Review workload before restarting.");
      await entry.getByRole("button", { name: "Reject" }).click();
      await page.getByLabel("Reason for appeal").fill("Recheck with the incoming lead.");
      await button("Submit one-time appeal").click();
      await entry.getByText(/Appeal used/).waitFor();
      await entry.locator("summary").click();
      await entry.getByText("appeal", { exact: true }).waitFor();
      await button("Governor").click();
      await page.getByText(/Audit chain · verified locally/).waitFor();
      await page.getByText(/Appeal by alice/).waitFor();
      await page.getByText(/Inspect \d+ spans/).click();
      await page
        .getByText(/invoke_agent/)
        .first()
        .waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (process.env.CORPOS_SCREENSHOT_DIR)
        await page.screenshot({
          path: process.env.CORPOS_SCREENSHOT_DIR + "/governor-" + width + ".png",
          fullPage: true,
        });
      await button("Ops").click();
      await entry.waitFor();
      assert.deepEqual(errors, []);
    } catch (e) {
      console.error((await page.locator(".shell").innerText()).slice(0, 1900));
      throw e;
    } finally {
      await page.close();
      server.close();
      if ("closeAllConnections" in server) server.closeAllConnections();
      company.close();
    }
  }
  console.log(
    "Connected operations, authentication, trace comparison, appeal and governor passed on desktop and mobile.",
  );
} finally {
  await browser.close();
}

// The local SSE handler keeps a heartbeat timer after disconnect. All assertions
// and cleanup above must finish before ending this standalone test process.
process.exit();
