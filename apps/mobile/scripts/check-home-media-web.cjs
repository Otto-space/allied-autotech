// Synthetic presentation/security evidence only. No live API or owner profile.
const { chromium } = require("../../../frontend/node_modules/playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { Buffer } = require("node:buffer");
const base = process.env.MOBILE_HOME_PREVIEW_URL || "http://127.0.0.1:8084";
const id = "00000000-0000-4000-8000-000000000001";
const mediaPath = `/api/v1/public/media/images/${id}`;
const output = path.join(path.dirname(require.resolve("../package.json")), "evidence");
// A one-pixel synthetic PNG, not automotive inventory photography.
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0i0AAAAASUVORK5CYII=",
  "base64",
);

(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const results = [];
  try {
    for (const [mode, width, height] of [
      ["image", 390, 844],
      ["image", 768, 1024],
      ["missing", 320, 720],
      ["invalid", 390, 844],
      ["unavailable", 390, 844],
      ["decode-error", 390, 844],
    ]) {
      const context = await browser.newContext({ viewport: { width, height } });
      try {
        await context.addInitScript(() =>
          localStorage.setItem("aat.companion.value.onboarding.v1", "complete"),
        );
        await context.addCookies([
          {
            name: "synthetic_session_cookie",
            value: "must-not-be-forwarded",
            domain: "127.0.0.1",
            path: "/",
          },
        ]);
        const page = await context.newPage();
        const errors = [],
          mediaCalls = [],
          blocked = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.route("**/*", (route) => {
          const host = new URL(route.request().url()).hostname;
          if (!["127.0.0.1", "localhost"].includes(host)) {
            blocked.push(host);
            return route.abort();
          }
          return route.continue();
        });
        await page.route("**/api/v1/**", async (route) => {
          const request = route.request();
          const pathname = new URL(request.url()).pathname;
          const headers = await request.allHeaders();
          assert.equal(headers.authorization, undefined);
          assert.equal(headers.cookie, undefined);
          if (pathname === mediaPath) {
            mediaCalls.push(pathname);
            return route.fulfill({
              status: mode === "unavailable" ? 404 : 200,
              contentType: "image/png",
              body: mode === "decode-error" ? Buffer.from("invalid PNG") : png,
            });
          }
          if (pathname !== "/api/v1/public/services") return route.abort();
          return route.fulfill({
            contentType: "application/json",
            body: JSON.stringify({
              success: true,
              message: "Synthetic fixture only",
              meta: { requestId: "home-media-fixture" },
              data: {
                items: [
                  {
                    id,
                    name: "Synthetic media fixture service",
                    shortDescription: " ",
                    description: "Synthetic full description fallback.",
                    pricingType: "QUOTE_REQUIRED",
                    priceKobo: null,
                    currency: "NGN",
                    durationMinutes: null,
                    isActive: true,
                    category: { id, name: "Synthetic category", slug: "synthetic" },
                    image:
                      mode === "missing"
                        ? null
                        : {
                            id,
                            url:
                              mode === "invalid"
                                ? "https://unapproved.invalid/image.png"
                                : mediaPath,
                            altText: "Synthetic image fixture",
                            width: 1,
                            height: 1,
                            sortOrder: 0,
                            isPrimary: true,
                          },
                  },
                ],
              },
            }),
          });
        });
        await page.goto(base, { waitUntil: "domcontentloaded", timeout: 90000 });
        await page.getByTestId("public-home").waitFor({ timeout: 60000 });
        await page
          .getByTestId("boot-splash")
          .waitFor({ state: "hidden", timeout: 60000 });
        await page.getByText("Synthetic category", { exact: true }).waitFor();
        await page
          .getByText("Synthetic full description fallback.", { exact: true })
          .waitFor();
        if (mode === "image") {
          const image = page.getByLabel("Synthetic image fixture");
          await image.waitFor();
          const decodedImage = image.locator("img");
          await decodedImage.waitFor({ state: "attached" });
          assert.match(
            await decodedImage.getAttribute("src"),
            /^data:image\/png;base64,/,
          );
          await page.waitForFunction(() =>
            Array.from(document.images).some(
              (element) =>
                element.src.startsWith("data:image/png;base64,") &&
                element.complete &&
                element.naturalWidth > 0,
            ),
          );
          assert.equal(mediaCalls.length, 1);
        } else {
          await page.getByText("Service image unavailable", { exact: true }).waitFor();
          await page.getByLabel("Synthetic image fixture").waitFor({ state: "hidden" });
          if (["missing", "invalid"].includes(mode)) assert.equal(mediaCalls.length, 0);
        }
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          false,
        );
        assert.deepEqual(errors, []);
        assert.deepEqual(blocked, []);
        if (mode === "image") {
          await page
            .getByText("Synthetic category", { exact: true })
            .scrollIntoViewIfNeeded();
          await page.screenshot({
            path: path.join(output, `public-home-media-fixture-${width}-web.png`),
          });
        }
        results.push({
          mode,
          width,
          passed: true,
          mediaRequests: mediaCalls.length,
          credentialsOmitted: true,
        });
        console.log(`Fixture-only media case passed: ${mode} ${width}`);
      } finally {
        await context.close();
      }
    }
    fs.writeFileSync(
      path.join(output, "public-home-media-fixture-web-results.json"),
      JSON.stringify(
        {
          backendVerified: false,
          evidenceType: "Synthetic intercepted Expo Web responses only",
          results,
        },
        null,
        2,
      ) + "\n",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
