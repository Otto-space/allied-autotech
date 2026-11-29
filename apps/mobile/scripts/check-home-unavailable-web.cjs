// Real browser requests to the configured backend. No route mocks or fulfill calls.
const { chromium } = require("../../../frontend/node_modules/playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const base = process.env.MOBILE_HOME_PREVIEW_URL || "http://127.0.0.1:8084";
const output = path.join(path.dirname(require.resolve("../package.json")), "evidence");
(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const results = [];
  try {
    for (const [name, width, height] of [
      ["phone", 390, 844],
      ["tablet", 768, 1024],
    ]) {
      const context = await browser.newContext({ viewport: { width, height } });
      try {
        // Only this disposable context receives a completed introduction preference.
        await context.addInitScript(() =>
          localStorage.setItem("aat.companion.value.onboarding.v1", "complete"),
        );
        const page = await context.newPage();
        const calls = [],
          failures = [],
          errors = [];
        page.on("request", (request) => {
          if (request.url().includes("/api/v1/"))
            calls.push({
              url: request.url(),
              method: request.method(),
              hasAuthorization: !!request.headers().authorization,
            });
        });
        page.on("requestfailed", (request) => {
          if (request.url().includes("/api/v1/"))
            failures.push({ url: request.url(), error: request.failure()?.errorText });
        });
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto(base, { waitUntil: "domcontentloaded", timeout: 90000 });
        await page.getByTestId("public-home").waitFor({ timeout: 60000 });
        await page
          .getByTestId("boot-splash")
          .waitFor({ state: "hidden", timeout: 60000 });
        await page
          .getByText("Could not connect. Check your connection and try again.", {
            exact: true,
          })
          .first()
          .waitFor({ timeout: 60000 });
        const before = calls.filter((call) =>
          call.url.endsWith("/public/services"),
        ).length;
        await page
          .getByRole("button", { name: "Try again", exact: true })
          .first()
          .click();
        await page
          .getByRole("button", { name: "Try again", exact: true })
          .first()
          .waitFor({ timeout: 60000 });
        assert.ok(
          calls.filter((call) => call.url.endsWith("/public/services")).length > before,
        );
        assert.equal(await page.getByRole("tab").count(), 5);
        assert.equal(
          await page.getByText("Service layout test fixture", { exact: true }).count(),
          0,
        );
        assert.equal(
          await page.getByRole("button", { name: "Reserve", exact: true }).count(),
          0,
        );
        await page
          .getByRole("heading", { name: "Welcome to Allied AutoTech" })
          .scrollIntoViewIfNeeded();
        await page.screenshot({
          path: path.join(output, `public-home-actual-api-unavailable-${name}-web.png`),
        });
        await page
          .getByRole("heading", { name: "Need help with your vehicle?" })
          .scrollIntoViewIfNeeded();
        await page.screenshot({
          path: path.join(
            output,
            `public-home-actual-api-unavailable-${name}-support-web.png`,
          ),
        });
        assert.deepEqual(errors, []);
        assert.ok(calls.every((call) => call.method === "GET" && !call.hasAuthorization));
        assert.equal(
          await page.evaluate(() =>
            localStorage.getItem("aat.companion.value.onboarding.v1"),
          ),
          "complete",
        );
        results.push({
          name,
          width,
          height,
          realRequests: calls,
          failures,
          retrySentNewRead: true,
          errors,
        });
      } finally {
        await context.close();
      }
    }
    const evidence = {
      evidenceType: "Actual browser backend requests; no API mocks",
      status: "Frontend unavailable-state verified; live-service integration BLOCKED",
      actualServicesVerified: false,
      results,
    };
    fs.writeFileSync(
      path.join(output, "public-home-actual-unavailable-web-results.json"),
      JSON.stringify(evidence, null, 2) + "\n",
    );
    console.log(JSON.stringify(evidence, null, 2));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
