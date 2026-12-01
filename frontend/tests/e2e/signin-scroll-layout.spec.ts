import { expect, test } from "@playwright/test";

for (const [width, height] of [
  [1280, 720],
  [1024, 481],
] as const) {
  test(`sign-in photo stays fixed while form scrolls at ${width}x${height}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height });
    await page.goto("/login");

    const photo = page.locator(".login-photo");
    const content = page.locator(".login-content");
    const footer = page.locator(".login-footer");
    await expect(photo).toBeVisible();
    await expect(photo).toHaveCSS("position", "fixed");
    await expect(photo).toHaveCSS("background-image", /workshop-editorial\.webp/);
    await expect(content).toHaveCSS("overflow-y", "auto");
    await expect(footer).toBeVisible();

    const formWidth = await page
      .locator(".login-form-area")
      .evaluate((node) => node.getBoundingClientRect().width);
    expect(formWidth).toBeLessThanOrEqual(440);

    const before = await page.evaluate(() => {
      const photo = document.querySelector(".login-photo")!;
      const content = document.querySelector(".login-content")!;
      const footer = document.querySelector(".login-footer")!;
      const p = photo.getBoundingClientRect();
      const f = footer.getBoundingClientRect();
      return {
        photo: { top: p.top, bottom: p.bottom },
        footerVisible: f.top >= 0 && f.bottom <= innerHeight,
        scrollTop: content.scrollTop,
        scrollRange: content.scrollHeight - content.clientHeight,
        pageOverflow: document.documentElement.scrollHeight > innerHeight + 1,
      };
    });
    expect(before.photo.top).toBe(0);
    expect(before.photo.bottom).toBeCloseTo(height, 0);
    expect(before.footerVisible).toBe(true);
    expect(before.pageOverflow).toBe(false);

    if (before.scrollRange > 1) {
      await content.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      const after = await page.evaluate(() => {
        const photo = document.querySelector(".login-photo")!;
        const content = document.querySelector(".login-content")!;
        const p = photo.getBoundingClientRect();
        return { top: p.top, bottom: p.bottom, scrollTop: content.scrollTop };
      });
      expect(after.scrollTop).toBeGreaterThan(before.scrollTop);
      expect(after.top).toBeCloseTo(before.photo.top, 0);
      expect(after.bottom).toBeCloseTo(before.photo.bottom, 0);
    }
    await page.screenshot({ path: testInfo.outputPath(`signin-${width}x${height}.png`) });
  });
}

test("sign-in remains usable at short tablet width 800x481", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 481 });
  await page.goto("/login");
  await expect(page.locator(".login-photo")).toBeHidden();
  await expect(page.getByRole("textbox", { name: "Email address" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
});

test("sign-in remains readable at a narrow 200% zoom equivalent", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 720 });
  await page.goto("/login");
  await expect(page.locator(".login-photo")).toBeHidden();
  await expect(page.getByRole("textbox", { name: "Email address" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
] as const) {
  test(`sign-in shows a compact mobile photograph at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/login");

    const photo = page.locator(".login-photo");
    await expect(photo).toBeVisible();
    await expect(photo).toHaveCSS("position", "relative");
    await expect(photo).toHaveCSS("background-image", /workshop-editorial\.webp/);
    const photoBox = await photo.boundingBox();
    expect(photoBox!.height).toBeLessThanOrEqual(116);
    await expect(page.getByRole("textbox", { name: "Email address" })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
  });
}
