// Build the Pages bundle with --base ./ first.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { preview } from "vite";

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
  const site = `http://127.0.0.1:${address.port}`;
  for (const width of [1280, 375]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    const liveRequests = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.origin !== site || request.method() !== "GET" || url.pathname.startsWith("/api/"))
        liveRequests.push(request.url());
    });
    await page.goto(site);
    await page.getByRole("link", { name: "Customer case" }).click();
    await page.getByRole("button", { name: "Read the outgoing shift note" }).press("Enter");
    assert.equal(await page.locator(".observation-desk").count(), 0);
    const handoff = page.getByRole("region", { name: "What should the next shift do?" });
    await handoff.waitFor({ timeout: 5000 });
    await handoff.getByLabel("Saved restart trial").selectOption("queued");
    assert.match(await handoff.innerText(), /Awaiting second vote/);
    await handoff.getByLabel("Saved restart trial").selectOption("stopped");
    assert.match(await handoff.innerText(), /No adapter success reported/);
    await handoff.getByLabel("Saved restart trial").selectOption("ran");
    assert.match(await handoff.innerText(), /Simulator adapter reported success/);
    assert.match(await handoff.innerText(), /Get a current billing service reading/);
    assert.match(await handoff.innerText(), /Trace the credit posting/);
    const reading = handoff.getByLabel("Illustrative service reading");
    for (const value of ["stale", "other-service"]) {
      await reading.selectOption(value);
      assert.match(await handoff.innerText(), /Get a current billing service reading/);
    }
    await reading.selectOption("above-target");
    assert.match(await handoff.innerText(), /Continue investigating billing errors/);
    await reading.selectOption("within-target");
    assert.match(await handoff.innerText(), /Keep billing under observation/);
    await handoff.getByLabel("Illustrative credit evidence").selectOption("posted-confirmed");
    assert.match(await handoff.innerText(), /Update Ada with confirmed posting/);
    const download = page.waitForEvent("download");
    await handoff.getByRole("button", { name: "Download shift note" }).click();
    const data = await readFile(await (await download).path(), "utf8");
    assert.match(data, /SIMULATION ONLY/);
    assert.match(data, /Credit: Customer support — Update Ada with confirmed posting/);
    await reading.selectOption("missing");
    const nextDownload = page.waitForEvent("download");
    await handoff.getByRole("button", { name: "Download shift note" }).click();
    const updated = await readFile(await (await nextDownload).path(), "utf8");
    assert.match(updated, /Service: Billing on-call — Get a current billing service reading/);
    assert.match(updated, /Do not retry the restart or issue another refund on this evidence/);
    assert.doesNotMatch(updated, /Keep billing under observation/);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(liveRequests, []);
    await page.close();
  }
  console.log(
    "Shift handoff: desktop and mobile verified saved receipts, current and mismatched evidence, owner changes, regenerated downloads, and no live API calls.",
  );
} finally {
  await browser?.close();
  await new Promise((resolve, reject) =>
    server.httpServer.close((error) => (error ? reject(error) : resolve())),
  );
}
