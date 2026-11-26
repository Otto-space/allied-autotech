const { chromium } = require("../../../frontend/node_modules/playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const base = process.env.ONBOARDING_PREVIEW_URL || "http://localhost:8086";
const output = path.join(path.dirname(require.resolve("../package.json")), "evidence");
const key = "aat.companion.value.onboarding.v1";
const description =
  "Save your vehicles, keep their details organized and make future service bookings easier.";
(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const results = [];
  try {
    for (const [name, width, height, large] of [
      ["narrow", 320, 568, false],
      ["phone", 390, 844, false],
      ["large-phone", 430, 932, false],
      ["tablet", 768, 1024, false],
      ["landscape-tablet", 1366, 1024, false],
      ["landscape-phone", 844, 390, false],
      ["large-text", 390, 844, true],
    ]) {
      const context = await browser.newContext({ viewport: { width, height } });
      try {
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.route("**/api/v1/**", (route) => route.abort());
        await page.goto(base, { waitUntil: "commit", timeout: 90000 });
        const next = page.getByRole("button", { name: "Next →" });
        await next.waitFor({ timeout: 60000 });
        await next.click();
        const heading = page.getByRole("heading", { name: "Your Garage. Your Way." });
        await heading.waitFor();
        await page.waitForFunction(() => document.fonts.check("32px NippoRegular"));
        await next.click({ trial: true });
        assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), null);
        const dots = await page
          .getByLabel("Introduction, page 2 of 3")
          .evaluate((element) =>
            [...element.children].map((dot) => getComputedStyle(dot).backgroundColor),
          );
        assert.deepEqual(dots, [
          "rgb(170, 170, 170)",
          "rgb(215, 25, 32)",
          "rgb(170, 170, 170)",
        ]);
        if (large)
          await page.evaluate(() => {
            const texts = [...document.querySelectorAll("div,span")].filter(
              (element) =>
                element.matches('[role="heading"]') ||
                [...element.childNodes].some(
                  (node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim(),
                ),
            );
            const sizes = texts.map((element) => [
              element,
              parseFloat(getComputedStyle(element).fontSize),
              parseFloat(getComputedStyle(element).lineHeight),
            ]);
            for (const [element, size, line] of sizes) {
              element.style.fontSize = size * 2 + "px";
              element.style.lineHeight = line * 2 + "px";
            }
          });
        await page
          .getByTestId("onboarding-controls")
          .filter({ visible: true })
          .scrollIntoViewIfNeeded();
        await page
          .getByTestId("onboarding-scroll")
          .filter({ visible: true })
          .evaluate((element) => {
            element.scrollTop = element.scrollHeight;
          });
        const back = page.getByRole("button", { name: "Back", exact: true });
        const backBox = await back.boundingBox(),
          nextBox = await next.boundingBox(),
          bodyBox = await page.getByText(description, { exact: true }).boundingBox();
        assert.ok(backBox.width >= 44 && backBox.height >= 44);
        assert.ok(nextBox.width > backBox.width * 2);
        assert.ok(nextBox.y >= bodyBox.y + bodyBox.height);
        assert.equal(
          await heading.evaluate((element) => getComputedStyle(element).fontFamily),
          "NippoRegular",
        );
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          false,
        );
        assert.equal(await page.getByRole("tab").count(), 0);
        const bottom = await page
          .getByTestId("onboarding-bottom-continuation")
          .filter({ visible: true })
          .evaluate((element) => ({
            color: getComputedStyle(element).backgroundColor,
            bottom: element.getBoundingClientRect().bottom,
            height: innerHeight,
          }));
        assert.equal(bottom.color, "rgb(8, 12, 15)");
        assert.equal(bottom.bottom, bottom.height);
        await page.screenshot({
          path: path.join(output, `onboarding-02-${name}-web.png`),
        });
        await back.click();
        await page.getByLabel("Introduction, page 1 of 3").waitFor();
        await next.click();
        await heading.waitFor();
        assert.equal(
          await page.getByRole("button", { name: "Back to onboarding screen 1" }).count(),
          0,
        );
        assert.equal(
          await page.getByRole("button", { name: "Back", exact: true }).count(),
          1,
        );
        await next.click();
        await page
          .getByRole("heading", { name: "Stay Connected, Every Step." })
          .waitFor();
        await page
          .getByRole("button", { name: "Get Started →" })
          .scrollIntoViewIfNeeded();
        const pendingBack = await page
          .getByRole("button", { name: "Back", exact: true })
          .boundingBox();
        const pendingAction = await page
          .getByRole("button", { name: "Get Started →" })
          .boundingBox();
        assert.ok(pendingBack.x < pendingAction.x);
        assert.ok(Math.abs(pendingBack.y - pendingAction.y) < 1);
        assert.ok(pendingAction.width > pendingBack.width);
        assert.ok(pendingBack.y + pendingBack.height <= height);
        assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), null);
        if (name === "phone") {
          await page.getByRole("button", { name: "Back", exact: true }).click();
          await heading.waitFor();
          await page
            .getByRole("button", { name: "Skip introduction and explore" })
            .click();
          await page.getByRole("tab", { name: "Home", exact: true }).waitFor();
          assert.equal(
            await page.evaluate((key) => localStorage.getItem(key), key),
            "complete",
          );
        }
        assert.deepEqual(errors, []);
        results.push({
          name,
          width,
          height,
          syntheticDoubledText: large,
          dots,
          backWidth: backBox.width,
          nextWidth: nextBox.width,
          bottom,
          errors,
        });
      } finally {
        await context.close();
      }
    }
    fs.writeFileSync(
      path.join(output, "onboarding-02-web-results.json"),
      JSON.stringify(
        { platform: "Edge local Expo web; native Android/iOS unverified", results },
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
