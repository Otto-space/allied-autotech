import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const pages = [
  { path: "/terms-of-use", heading: "Terms of Use" },
  { path: "/terms-and-conditions", heading: "Terms & Conditions" },
] as const;

for (const { path, heading } of pages) {
  for (const width of [320, 375, 768, 1440]) {
    test(heading + " is readable and navigable at " + width + "px", async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(path);
      await expect(
        page.getByRole("main").getByRole("heading", { name: heading, exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText(
        "Home",
      );
      await expect(page.getByRole("navigation", { name: /contents/i })).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      ).toBe(true);
      expect(errors).toEqual([]);
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
            .analyze()
        ).violations,
      ).toEqual([]);
    });
  }
}

test("registration exposes both legal documents", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.goto("/register");
  await expect(
    page
      .getByRole("region", { name: "Create account", exact: true })
      .getByRole("link", { name: "Terms of Use", exact: true }),
  ).toHaveAttribute("href", "/terms-of-use");
  await expect(
    page
      .getByRole("region", { name: "Create account", exact: true })
      .getByRole("link", { name: "Terms & Conditions", exact: true }),
  ).toHaveAttribute("href", "/terms-and-conditions");
});
