const { chromium } = require("../../../frontend/node_modules/playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const base = process.env.ONBOARDING_PREVIEW_URL || "http://localhost:8088";
const output = path.join(path.dirname(require.resolve("../package.json")), "evidence");
const key = "aat.companion.value.onboarding.v1";

(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const results = [];
  try {
    for (const saved of [null, "complete"]) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      try {
        // Fixtures live only in new contexts, never in an owner's browser profile.
        await context.addInitScript(
          ({ key, saved }) => {
            if (saved) localStorage.setItem(key, saved);
          },
          { key, saved },
        );
        const page = await context.newPage();
        const errors = [];
        const diagnostics = [];
        let apiRequests = 0;
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => {
          if (message.text().startsWith("[onboarding preview]"))
            diagnostics.push(message.text());
        });
        await page.route("**/api/v1/**", (route) => {
          apiRequests++;
          return route.abort();
        });
        await page.goto(base, { waitUntil: "commit", timeout: 90000 });
        await page
          .getByRole("button", { name: "Skip introduction and explore" })
          .waitFor({ timeout: 60000 });
        const url = page.url();
        for (const name of ["Next →", "Skip introduction and explore"]) {
          await page.getByRole("button", { name }).click();
          assert.equal(page.url(), url);
          assert.equal(
            await page.evaluate((key) => localStorage.getItem(key), key),
            saved,
          );
          assert.equal(await page.getByRole("tab").count(), 0);
        }
        await page.reload();
        await page
          .getByRole("button", { name: "Skip introduction and explore" })
          .waitFor();
        assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), saved);
        assert.equal(apiRequests, 0);
        assert.deepEqual(errors, []);
        await page.screenshot({
          path: path.join(
            output,
            `onboarding-development-preview-${saved || "fresh"}-web.png`,
          ),
        });
        results.push({
          savedPreference: saved,
          unchanged: true,
          repeatedPreview: true,
          apiRequests,
          diagnostics,
          errors,
        });
      } finally {
        await context.close();
      }
    }
    fs.writeFileSync(
      path.join(output, "onboarding-development-preview-web-results.json"),
      JSON.stringify(
        { platform: "Edge development web; isolated fixtures", results },
        null,
        2,
      ) + "\n",
    );
    console.log(JSON.stringify(results, null, 2));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
