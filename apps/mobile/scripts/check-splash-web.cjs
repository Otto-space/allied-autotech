// Rendered React splash evidence; this is not a native/Expo Go cold-start pass.
const { chromium } = require("../../../frontend/node_modules/playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const base = process.env.ONBOARDING_PREVIEW_URL || "http://localhost:8086";
const output = path.join(path.dirname(require.resolve("../package.json")), "evidence");
const key = "aat.companion.value.onboarding.v1";

(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const results = [];
  try {
    const cases =
      process.env.SPLASH_PREVIEW_ONLY === "1"
        ? [["preview-02", null, false, "preview"]]
        : [
            ["first-launch", null, false, "normal"],
            ["returning", "complete", false, "normal"],
            ["reduced-motion", null, true, "normal"],
            ["slow-photo", null, false, "slow"],
            ["storage-error", null, false, "error"],
          ];
    for (const [name, saved, reduced, mode] of cases) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        reducedMotion: reduced ? "reduce" : "no-preference",
      });
      try {
        await context.addInitScript(
          ({ key, saved, mode }) => {
            if (saved) localStorage.setItem(key, saved);
            window.__denySplashRead = mode === "error";
            const read = Storage.prototype.getItem;
            Storage.prototype.getItem = function (name) {
              if (name === key && window.__denySplashRead)
                throw new Error("Synthetic storage denial");
              return read.call(this, name);
            };
            const trace = (window.__splashTrace = {
              mountAt: null,
              fadeAt: null,
              removedAt: null,
              intermediateOpacity: false,
              wrongDestination: false,
              frames: 0,
            });
            let ended = false;
            function sample() {
              const splash = document.querySelector('[data-testid="boot-splash"]');
              const now = performance.now();
              if (splash) {
                if (trace.mountAt === null) trace.mountAt = now;
                const alpha = parseFloat(getComputedStyle(splash).opacity);
                if (alpha < 0.999 && trace.fadeAt === null) trace.fadeAt = now;
                if (alpha > 0 && alpha < 0.99) trace.intermediateOpacity = true;
                if (alpha < 0.999) {
                  const content = document.querySelector(
                    '[data-testid="onboarding-screen"]',
                  );
                  const recovery = document.body.textContent.includes(
                    "Your introduction preference could not be read.",
                  );
                  if (
                    mode === "error"
                      ? !recovery
                      : saved === "complete"
                        ? !document.querySelector('[role="tab"]')
                        : !content
                  )
                    trace.wrongDestination = true;
                }
                trace.frames++;
              } else if (trace.mountAt !== null && !ended) {
                trace.removedAt = now;
                ended = true;
              }
              if (!ended) requestAnimationFrame(sample);
            }
            requestAnimationFrame(sample);
          },
          { key, saved, mode },
        );
        const page = await context.newPage();
        const errors = [];
        const consoleErrors = [];
        page.on("console", (message) => {
          if (
            message.type() === "error" &&
            !message.text().startsWith("Failed to load resource: net::ERR_FAILED")
          )
            consoleErrors.push(message.text());
        });
        page.on("pageerror", (error) => errors.push(error.message));
        await page.route("**/*", async (route) => {
          const url = route.request().url();
          if (url.includes("/api/v1/")) return route.abort();
          if (mode === "slow" && url.includes("onboarding-01-background.webp"))
            await new Promise((resolve) => setTimeout(resolve, 4500));
          return route.continue();
        });
        await page.goto(base, { waitUntil: "commit", timeout: 90000 });
        const splash = page.getByTestId("boot-splash");
        await splash.waitFor({ timeout: 60000 });
        assert.equal(
          await splash.evaluate((el) => getComputedStyle(el).backgroundColor),
          "rgb(215, 25, 32)",
        );
        assert.equal(await splash.textContent(), "");
        await page.screenshot({
          path: path.join(output, "splash-fade-" + name + "-hold.png"),
        });
        await splash.waitFor({ state: "detached", timeout: 20000 });
        await page.waitForFunction(() => window.__splashTrace.removedAt !== null);
        const trace = await page.evaluate(() => window.__splashTrace);
        const heldMs = (trace.fadeAt ?? trace.removedAt) - trace.mountAt;
        const fadeMs = trace.fadeAt === null ? 0 : trace.removedAt - trace.fadeAt;
        assert.equal(trace.wrongDestination, false);
        assert.ok(heldMs >= 3000, "Visible hold shorter than 3000ms: " + heldMs);
        if (reduced) assert.equal(trace.intermediateOpacity, false);
        else {
          assert.equal(trace.intermediateOpacity, true);
          assert.ok(fadeMs >= 300 && fadeMs < 650, "Unexpected fade duration: " + fadeMs);
        }
        if (mode === "slow")
          assert.ok(heldMs >= 4200, "Slow destination was not awaited");
        if (mode === "error") {
          await page
            .getByText("Your introduction preference could not be read.")
            .waitFor();
          assert.equal(await page.getByRole("tab").count(), 0);
          await page.evaluate(() => {
            window.__denySplashRead = false;
          });
          await page.getByRole("button", { name: "Try again" }).click();
        }
        if (saved === "complete")
          await page.getByRole("tab", { name: "Home", exact: true }).waitFor();
        else
          await page
            .getByRole("heading", {
              name:
                mode === "preview"
                  ? "Your Garage. Your Way."
                  : "Everything Automotive, One Companion.",
            })
            .waitFor();
        await page.screenshot({
          path: path.join(output, "splash-fade-" + name + "-destination.png"),
        });
        if (mode === "normal" && !saved) {
          await page.getByRole("button", { name: "Next →" }).click();
          await page.getByRole("heading", { name: "Your Garage. Your Way." }).waitFor();
          assert.equal(await page.getByTestId("boot-splash").count(), 0);
        }
        assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), saved);
        assert.deepEqual(errors, []);
        assert.deepEqual(consoleErrors, []);
        results.push({ name, heldMs, fadeMs, reducedMotion: reduced, trace, errors });
      } finally {
        await context.close();
      }
    }
    fs.writeFileSync(
      path.join(
        output,
        process.env.SPLASH_PREVIEW_ONLY === "1"
          ? "splash-fade-preview-results.json"
          : "splash-fade-web-results.json",
      ),
      JSON.stringify(
        {
          platform: "Edge / local Expo React presentation; native acceptance pending",
          results,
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
