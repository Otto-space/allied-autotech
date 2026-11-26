const { chromium } = require("../../../frontend/node_modules/playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const base = process.env.ONBOARDING_PREVIEW_URL || "http://localhost:8086";
const preview = process.env.ONBOARDING_PREVIEW_ONLY === "1";
const key = "aat.companion.value.onboarding.v1";
const output = path.join(path.dirname(require.resolve("../package.json")), "evidence");
(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const results = [];
  try {
    const cases = preview
      ? [
          ["preview-fresh", 390, 844, false, null],
          ["preview-complete", 390, 844, false, "complete"],
        ]
      : [
          ["narrow", 320, 568],
          ["phone", 390, 844],
          ["large-phone", 430, 932],
          ["tablet", 768, 1024],
          ["landscape-tablet", 1366, 1024],
          ["landscape-phone", 844, 390],
          ["large-text", 390, 844, true],
        ];
    for (const [name, width, height, large, saved = null] of cases) {
      const context = await browser.newContext({ viewport: { width, height } });
      try {
        await context.addInitScript(
          ({ key, saved }) => {
            if (saved) localStorage.setItem(key, saved);
          },
          { key, saved },
        );
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.route("**/api/v1/**", (route) => route.abort());
        await page.goto(preview ? base : `${base}/onboarding/2`, {
          waitUntil: "commit",
          timeout: 90000,
        });
        await page
          .getByRole("button", { name: "Skip introduction and explore" })
          .waitFor({ timeout: 60000 });
        await page
          .getByTestId("boot-splash")
          .waitFor({ state: "hidden", timeout: 60000 });
        const heading = page.getByRole("heading", {
          name: "Stay Connected, Every Step.",
        });
        if (!(await heading.count()))
          await page.getByRole("button", { name: "Next →" }).click();
        await heading.waitFor();
        const back = page.getByRole("button", { name: "Back", exact: true });
        const start = page.getByRole("button", { name: "Get Started →" });
        assert.equal(await back.count(), 1);
        const dots = await page
          .getByLabel("Introduction, page 3 of 3")
          .evaluate((el) =>
            [...el.children].map((dot) => getComputedStyle(dot).backgroundColor),
          );
        assert.deepEqual(dots, [
          "rgb(170, 170, 170)",
          "rgb(170, 170, 170)",
          "rgb(215, 25, 32)",
        ]);
        assert.equal(
          await heading.evaluate((el) => getComputedStyle(el).fontFamily),
          "NippoRegular",
        );
        await page
          .getByText(
            "Request appointments, follow booking updates, review invoices and make secure payments.",
            { exact: true },
          )
          .waitFor();
        if (large)
          await page.evaluate(() => {
            const nodes = [...document.querySelectorAll("div,span")].filter((el) =>
              [...el.childNodes].some(
                (n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim(),
              ),
            );
            const sizes = nodes.map((el) => [
              el,
              parseFloat(getComputedStyle(el).fontSize),
              parseFloat(getComputedStyle(el).lineHeight),
            ]);
            for (const [el, size, line] of sizes) {
              el.style.fontSize = size * 2 + "px";
              el.style.lineHeight = line * 2 + "px";
            }
          });
        await start.scrollIntoViewIfNeeded();
        const b = await back.boundingBox(),
          s = await start.boundingBox();
        assert.ok(b.width >= 44 && b.height >= 44 && s.width > b.width * 1.5);
        assert.ok(b.x + b.width <= s.x && Math.abs(b.y - s.y) < 1);
        const fitting = await heading.evaluate((el) => {
          const r = document.createRange();
          r.selectNodeContents(el);
          return r.getBoundingClientRect().width <= el.getBoundingClientRect().width + 1;
        });
        assert.ok(fitting);
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          false,
        );
        const bottom = await page
          .getByTestId("onboarding-bottom-continuation")
          .filter({ visible: true })
          .evaluate((el) => ({
            color: getComputedStyle(el).backgroundColor,
            bottom: el.getBoundingClientRect().bottom,
          }));
        assert.equal(bottom.color, "rgb(8, 12, 15)");
        assert.equal(bottom.bottom, height);
        assert.equal(await page.getByRole("tab").count(), 0);
        await page.screenshot({
          path: path.join(output, `onboarding-03-${name}-web.png`),
        });
        await back.click();
        await page.getByRole("heading", { name: "Your Garage. Your Way." }).waitFor();
        assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), saved);
        await page.getByRole("button", { name: "Next →" }).click();
        await heading.waitFor();
        await start.click();
        if (preview) {
          assert.equal(
            await page.evaluate((key) => localStorage.getItem(key), key),
            saved,
          );
          await page
            .getByRole("button", { name: "Skip introduction and explore" })
            .click();
          assert.equal(
            await page.evaluate((key) => localStorage.getItem(key), key),
            saved,
          );
          assert.equal(await page.getByRole("tab").count(), 0);
        } else {
          await page.getByRole("tab", { name: "Home", exact: true }).waitFor();
          assert.equal(
            await page.evaluate((key) => localStorage.getItem(key), key),
            "complete",
          );
          if (name === "phone") {
            await page.goto(`${base}/onboarding/3`);
            await page
              .getByTestId("boot-splash")
              .waitFor({ state: "hidden", timeout: 60000 });
            await page
              .getByRole("button", { name: "Skip introduction and explore" })
              .click();
            await page.getByRole("tab", { name: "Home", exact: true }).waitFor();
          }
        }
        assert.deepEqual(errors, []);
        results.push({
          name,
          width,
          height,
          large: !!large,
          dots,
          bottom,
          headingFits: fitting,
          preview,
          errors,
        });
      } finally {
        await context.close();
      }
    }
    fs.writeFileSync(
      path.join(output, `onboarding-03-${preview ? "preview" : "web"}-results.json`),
      JSON.stringify(
        { platform: "Edge local web; physical Android/iOS unverified", results },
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
