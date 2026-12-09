import { test, expect } from "@playwright/test";
import { workAuditFixture } from "../fixtures/work-audit";

test("isolate dashboard hydration", async ({ page }) => {
  const errors: string[] = [];

  page.on("pageerror", (error) => {
    console.log("PAGE ERROR:", error.stack ?? error.message);
    errors.push(error.message);
  });

  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") {
      console.log("BROWSER:", message.text());
    }
  });

  await workAuditFixture(page);
  await page.setViewportSize({ width: 430, height: 1050 });

  await page.goto("/admin/audit");

  await expect(page.getByText("3 on this page", { exact: false })).toBeVisible();

  await page
    .locator(".wa-event")
    .first()
    .getByText("Event details", { exact: true })
    .click();

  await page
    .locator(".wa-event")
    .first()
    .getByText("Recorded values", { exact: true })
    .click();

  await expect(page.getByRole("region", { name: "After", exact: true })).toContainText(
    '"active": true',
  );

  console.log("HYDRATION ERRORS:", JSON.stringify(errors));
  expect(errors).toEqual([]);
});
