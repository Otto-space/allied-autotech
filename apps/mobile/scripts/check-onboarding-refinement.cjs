// Rendered checks for the screen-1 styling batch, using existing browser tooling.
const { chromium } = require("../../../frontend/node_modules/playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const output = path.join(path.dirname(require.resolve("../package.json")), "evidence");
const base = process.env.ONBOARDING_PREVIEW_URL || "http://localhost:8086";
(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const results = [];
  try {
    for (const [name, width, height] of [
      ["narrow", 320, 568],
      ["phone", 390, 844],
      ["large-phone", 430, 932],
      ["tablet", 768, 1024],
      ["landscape", 1366, 1024],
    ]) {
      const context = await browser.newContext({ viewport: { width, height } });
      try {
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.route("**/api/v1/**", (route) => route.abort());
        await page.goto(`${base}/onboarding`, { waitUntil: "commit", timeout: 90000 });
        const next = page.getByRole("button", { name: "Next →" });
        await next.waitFor({ timeout: 60000 });
        await page.waitForFunction(() => document.fonts.check("24px NippoRegular"));
        await page
          .getByTestId("boot-splash")
          .waitFor({ state: "hidden", timeout: 60000 });
        const title = await page
          .getByText("Everything Automotive,", { exact: true })
          .evaluate((element) => {
            const range = document.createRange();
            range.selectNodeContents(element);
            return {
              lines: new Set(
                [...range.getClientRects()].map((rect) => Math.round(rect.top)),
              ).size,
              fits:
                range.getBoundingClientRect().width <=
                element.getBoundingClientRect().width + 1,
              font: getComputedStyle(element).fontFamily,
              size: getComputedStyle(element).fontSize,
            };
          });
        assert.equal(title.lines, 1);
        assert.equal(title.fits, true);
        assert.equal(title.font, "NippoRegular");
        const skip = page.getByRole("button", { name: "Skip introduction and explore" });
        const style = await skip.evaluate((element) => {
          const css = getComputedStyle(element);
          return {
            fill: css.backgroundColor,
            border: css.borderTopWidth,
            shadow: css.boxShadow,
          };
        });
        assert.equal(style.fill, "rgba(0, 0, 0, 0)");
        assert.equal(style.border, "0px");
        assert.equal(style.shadow, "none");
        await skip.focus();
        assert.equal(
          await skip.evaluate((element) => getComputedStyle(element).backgroundColor),
          "rgba(0, 0, 0, 0)",
        );
        await skip.blur();
        await next.scrollIntoViewIfNeeded();
        const bottom = await page
          .getByTestId("onboarding-bottom-continuation")
          .evaluate((element) => {
            const rect = element.getBoundingClientRect();
            return {
              color: getComputedStyle(element).backgroundColor,
              bottom: rect.bottom,
              height: innerHeight,
            };
          });
        assert.equal(bottom.color, "rgb(8, 12, 15)");
        assert.equal(bottom.bottom, bottom.height);
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          false,
        );
        assert.equal(await page.getByRole("tab").count(), 0);
        await page.screenshot({
          path: path.join(output, `onboarding-refined-${name}-web.png`),
        });
        await next.click();
        await page.getByRole("heading", { name: "Your Garage. Your Way." }).waitFor();
        assert.deepEqual(errors, []);
        results.push({ name, width, height, title, skip: style, bottom, errors });
      } finally {
        await context.close();
      }
    }
    fs.writeFileSync(
      path.join(output, "onboarding-refinement-web-results.json"),
      JSON.stringify(
        { platform: "Edge / local Expo web; Android system bar unverified", results },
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
