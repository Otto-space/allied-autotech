// Isolated mocked browser evidence; never touches an owner's browser profile.
const { chromium } = require("../../../frontend/node_modules/playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const base = process.env.MOBILE_HOME_PREVIEW_URL || "http://localhost:8091";
const output = path.join(path.dirname(require.resolve("../package.json")), "evidence");
const fixture = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Service layout test fixture",
  shortDescription: "Synthetic service summary for local layout verification only.",
  description: null,
  pricingType: "QUOTE_REQUIRED",
  priceKobo: null,
  currency: "NGN",
  durationMinutes: null,
  isActive: true,
};
(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const results = [];
  // Viewport cases resize one isolated page; state cases reload its query state.
  const isolatedContext = await browser.newContext();
  const page = await isolatedContext.newPage();
  try {
    for (const [name, width, height, mode] of [
      ["narrow", 320, 720, "success"],
      ["phone", 390, 844, "success"],
      ["tablet", 768, 1024, "success"],
      ["landscape", 1366, 1024, "success"],
      ["large-text", 390, 844, "large"],
      ["empty", 390, 844, "empty"],
      ["retry", 390, 844, "error"],
    ]) {
      const context = isolatedContext;
      const calls = [],
        errors = [];
      let failed = mode === "error";
      await context.addInitScript(() =>
        localStorage.setItem("aat.companion.value.onboarding.v1", "complete"),
      );
      await page.setViewportSize({ width, height });
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/api/v1/**", async (route) => {
        const request = route.request();
        calls.push({ url: new URL(request.url()).pathname, method: request.method() });
        if (!request.url().endsWith("/public/services")) return route.abort();
        if (failed)
          return route.fulfill({
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({
              success: false,
              message: "Synthetic unavailable state",
            }),
          });
        return route.fulfill({
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            message: "Synthetic fixture",
            data: { items: mode === "empty" ? [] : [fixture] },
            meta: { requestId: "home-local-fixture" },
          }),
        });
      });
      if (name === "narrow")
        await page.goto(base, { waitUntil: "domcontentloaded", timeout: 90000 });
      else if (mode === "empty" || mode === "error")
        await page.reload({ waitUntil: "domcontentloaded", timeout: 90000 });
      await page
        .getByTestId("public-home")
        .waitFor({ timeout: 60000 })
        .catch(async (error) => {
          console.error(
            "Startup diagnostic:",
            (await page.locator("body").innerText()).slice(0, 2000),
          );
          throw error;
        });
      await page.getByTestId("boot-splash").waitFor({ state: "hidden", timeout: 60000 });
      if (mode === "error") {
        await page.getByRole("button", { name: "Try again" }).first().waitFor();
        failed = false;
        // The first Retry belongs to the failed service read; capabilities remain unavailable.
        await page.getByRole("button", { name: "Try again" }).first().click();
      }
      if (mode === "empty")
        await page
          .getByText("No services are listed right now. Please check again later.")
          .waitFor();
      else
        await page
          .getByTestId("public-home")
          .getByText(fixture.name, { exact: true })
          .waitFor();
      await page.waitForFunction(() => document.fonts.check("22px NippoRegular"));
      if (mode === "large")
        await page.evaluate(() => {
          const texts = [...document.querySelectorAll("div,span")].filter((el) =>
            [...el.childNodes].some(
              (n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim(),
            ),
          );
          const sizes = texts.map((el) => [
            el,
            parseFloat(getComputedStyle(el).fontSize),
            parseFloat(getComputedStyle(el).lineHeight),
          ]);
          for (const [el, size, line] of sizes) {
            el.style.fontSize = size * 2 + "px";
            el.style.lineHeight = line * 2 + "px";
          }
        });
      assert.equal(await page.getByRole("tab").count(), 5);
      for (const title of [
        "What would you like to do?",
        "Our Services",
        "Explore Vehicles",
        "Make it yours.",
        "Need help with your vehicle?",
      ]) {
        assert.ok(await page.getByRole("heading", { name: title }).count());
      }
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      );
      assert.equal(
        await page.getByRole("button", { name: "Reserve", exact: true }).count(),
        0,
      );
      assert.equal(await page.getByText("Live Telemetry", { exact: true }).count(), 0);
      await page.getByRole("button", { name: "Book a Service", exact: true }).click();
      await page.getByText(/Booking requests are not available in the app yet/).waitFor();
      await page.getByRole("button", { name: "Close browsing notice" }).click();
      await page.getByRole("button", { name: "Find Parts", exact: true }).click();
      await page.getByText(/The parts catalogue is not available/).waitFor();
      await page.getByRole("button", { name: "Close browsing notice" }).click();
      await page
        .getByRole("button", { name: "Browse Vehicles", exact: true })
        .first()
        .click();
      await page.getByText(/Vehicle listings are not available/).waitFor();
      await page.getByRole("button", { name: "Close browsing notice" }).click();
      await page
        .getByRole("heading", { name: "Welcome to Allied AutoTech" })
        .scrollIntoViewIfNeeded();
      await page.screenshot({
        path: path.join(output, `public-home-fixture-${name}-web.png`),
        fullPage: true,
      });
      await page
        .getByRole("heading", { name: "Need help with your vehicle?" })
        .scrollIntoViewIfNeeded();
      await page.screenshot({
        path: path.join(output, `public-home-fixture-${name}-support-web.png`),
      });
      assert.equal(
        await page.evaluate(() =>
          localStorage.getItem("aat.companion.value.onboarding.v1"),
        ),
        "complete",
      );
      assert.ok(
        calls.every(
          (call) =>
            call.method === "GET" &&
            ["/api/v1/public/services", "/api/v1/public/capabilities"].includes(call.url),
        ),
      );
      assert.deepEqual(errors, []);
      if (name === "phone") {
        await page.getByRole("button", { name: "Explore Services →" }).click();
        await page.getByRole("heading", { name: "Services", exact: true }).waitFor();
        await page.getByRole("tab", { name: "Home", exact: true }).click();
        await page.getByTestId("public-home").waitFor();
      }
      results.push({
        name,
        width,
        height,
        mode,
        publicReads: calls.length,
        fiveTabs: true,
        onboardingPreserved: true,
        errors,
      });
      console.log(`Fixture-only case passed: ${name}`);
    }
    fs.writeFileSync(
      path.join(output, "public-home-fixture-web-results.json"),
      JSON.stringify(
        {
          platform:
            "Edge Expo web, synthetic public service fixtures, no native acceptance",
          evidenceType: "Fixture-only layout and state verification",
          backendVerified: false,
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
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
