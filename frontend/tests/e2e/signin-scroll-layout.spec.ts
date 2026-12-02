import { expect, test } from "@playwright/test";

for (const [width, height] of [
  [1440, 900],
  [1280, 720],
  [1024, 481],
  [800, 481],
  [768, 1024],
  [640, 720],
  [375, 812],
  [320, 420],
] as const) {
  test(`sign-in editorial layout reflows at ${width}x${height}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height });
    await page.goto("/login");
    const photo = page.locator(".access-visual-image");
    await expect(photo).toBeVisible();
    await expect(photo).toHaveCSS("background-image", /workshop-editorial\.webp/);
    await expect(page.locator(".login-content")).toHaveCSS("overflow-y", "visible");
    await expect(page.getByRole("textbox", { name: "Email address" })).toBeVisible();
    const submit = page.getByRole("button", { name: "Sign in", exact: true });
    await submit.scrollIntoViewIfNeeded();
    await expect(submit).toBeInViewport();
    const footer = page.getByRole("navigation", { name: "Account footer links" });
    await footer.scrollIntoViewIfNeeded();
    await expect(footer).toBeInViewport();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: testInfo.outputPath(`signin-${width}x${height}.png`),
      fullPage: true,
    });
  });
}

for (const route of [
  "register",
  "forgot-password",
  "reset-password",
  "verify-email",
  "staff/accept-invitation",
]) {
  for (const width of [1440, 768, 375, 320]) {
    test(`${route} shares the editorial composition at ${width}px`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/${route}`);
      const photo = page.locator(".access-visual-image");
      const content = page.locator(".login-content");
      await expect(photo).toBeVisible();
      await expect(content).toBeVisible();
      if (width < 900) {
        const contentBox = (await content.boundingBox())!;
        const photoBox = (await photo.boundingBox())!;
        expect(photoBox.y).toBeGreaterThanOrEqual(contentBox.y + contentBox.height);
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      ).toBe(true);
      await page.screenshot({
        path: testInfo.outputPath(`${route.replaceAll("/", "-")}-${width}.png`),
        fullPage: true,
      });
    });
  }
}
