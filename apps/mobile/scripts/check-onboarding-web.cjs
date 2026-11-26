// Uses the repository's existing browser test tooling; no install is required.
// Every scenario owns a fresh browser context and never clears user storage.
const { chromium } = require("../../../frontend/node_modules/playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const base = process.env.ONBOARDING_PREVIEW_URL || "http://localhost:8084";
const key = "aat.companion.value.onboarding.v1";
const evidence = path.join(path.dirname(require.resolve("../package.json")), "evidence");

(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const results = [];
  const errors = [];
  async function scenario(name, mode, run) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      await context.addInitScript(
        ({ key, mode }) => {
          window.__onboardingStorageFailure = mode;
          const read = Storage.prototype.getItem;
          const write = Storage.prototype.setItem;
          Storage.prototype.getItem = function (name) {
            if (name === key && window.__onboardingStorageFailure === "read")
              throw new Error("Synthetic read denial");
            return read.call(this, name);
          };
          Storage.prototype.setItem = function (name, value) {
            if (name === key && window.__onboardingStorageFailure === "write")
              throw new Error("Synthetic write denial");
            return write.call(this, name, value);
          };
          if (mode === "malformed") localStorage.setItem(key, "invalid-fixture");
        },
        { key, mode },
      );
      await context.route("**/api/v1/**", (route) => route.abort());
      const page = await context.newPage();
      page.on("pageerror", (error) =>
        errors.push({ scenario: name, message: error.message }),
      );
      await page.goto(base);
      await run(page, context);
      results.push({ scenario: name, status: "passed" });
    } finally {
      await context.close();
    }
  }
  const introduction = async (page) => {
    await page.getByRole("button", { name: "Skip introduction and explore" }).waitFor();
    assert.equal(await page.getByRole("tab").count(), 0);
  };
  const home = async (page) => {
    await page.getByRole("tab", { name: "Home", exact: true }).waitFor();
    assert.equal(await page.getByRole("tab").count(), 5);
    assert.equal(
      await page.getByRole("button", { name: "Skip introduction and explore" }).count(),
      0,
    );
  };
  try {
    await scenario(
      "first launch, restart incomplete, completion and restart",
      "none",
      async (page, context) => {
        await introduction(page);
        await page.waitForFunction(() => document.fonts.check("24px NippoRegular"));
        await page.screenshot({
          path: path.join(evidence, "onboarding-startup-fixed-web.png"),
        });
        await page.getByRole("button", { name: "Next →" }).click();
        await page.getByRole("heading", { name: "Your Garage. Your Way." }).waitFor();
        assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), null);
        await page.getByRole("button", { name: "Next →" }).click();
        await page
          .getByRole("heading", { name: "Stay Connected, Every Step." })
          .waitFor();
        assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), null);
        await page.getByRole("button", { name: "Back", exact: true }).click();
        await page.getByRole("heading", { name: "Your Garage. Your Way." }).waitFor();
        await page.goto(base);
        await introduction(page);
        await page.reload();
        await introduction(page);
        await page.getByRole("button", { name: "Skip introduction and explore" }).click();
        await home(page);
        assert.equal(
          await page.evaluate((key) => localStorage.getItem(key), key),
          "complete",
        );
        await page.reload();
        await home(page);
        await page.getByRole("tab", { name: "Explore", exact: true }).click();
        await page.getByRole("tab", { name: "Home", exact: true }).click();
        await home(page);
        const nextPage = await context.newPage();
        await nextPage.goto(base);
        await home(nextPage);
      },
    );
    await scenario("read failure and Try again recovery", "read", async (page) => {
      await page.getByText("Your introduction preference could not be read.").waitFor();
      assert.equal(await page.getByRole("tab").count(), 0);
      await page.screenshot({
        path: path.join(evidence, "onboarding-storage-error-fixed-web.png"),
      });
      await page.getByRole("button", { name: "Try again" }).click();
      await page.getByText("Your introduction preference could not be read.").waitFor();
      await page.evaluate(() => {
        window.__onboardingStorageFailure = "none";
      });
      await page.getByRole("button", { name: "Try again" }).click();
      await introduction(page);
    });
    await scenario("write failure and Skip recovery", "write", async (page) => {
      await introduction(page);
      await page.getByRole("button", { name: "Skip introduction and explore" }).click();
      await page
        .getByText(
          "Your introduction preference could not be saved. Please try Skip again.",
        )
        .waitFor();
      assert.equal(await page.getByRole("tab").count(), 0);
      assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), null);
      await page.evaluate(() => {
        window.__onboardingStorageFailure = "none";
      });
      await page.getByRole("button", { name: "Skip introduction and explore" }).click();
      await home(page);
    });
    await scenario("malformed value preserved and blocked", "malformed", async (page) => {
      await page.getByText("Your introduction preference could not be read.").waitFor();
      assert.equal(await page.getByRole("tab").count(), 0);
      assert.equal(
        await page.evaluate((key) => localStorage.getItem(key), key),
        "invalid-fixture",
      );
    });
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      path.join(evidence, "onboarding-startup-web-results.json"),
      JSON.stringify(
        {
          results,
          pageErrors: errors,
          platform: "Edge web; isolated browser contexts; API requests aborted",
        },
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
