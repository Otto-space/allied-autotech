import { test, expect } from "@playwright/test";
import { notificationsFixture } from "../fixtures/customer-notifications";

test("notification filters stay clear of support dock at 800x481", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 481 });
  await notificationsFixture(page);
  await page.goto("/dashboard/notifications");

  const filter = page.locator(".cn-filter-details > summary");
  const dock = page.locator(".support-controls");
  await expect(filter).toBeVisible();
  await expect(dock).toBeVisible();

  const filterBox = await filter.boundingBox();
  const dockBox = await dock.boundingBox();
  expect(filterBox).not.toBeNull();
  expect(dockBox).not.toBeNull();

  const overlaps =
    filterBox!.x < dockBox!.x + dockBox!.width &&
    filterBox!.x + filterBox!.width > dockBox!.x &&
    filterBox!.y < dockBox!.y + dockBox!.height &&
    filterBox!.y + filterBox!.height > dockBox!.y;
  expect(overlaps).toBe(false);

  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
});
