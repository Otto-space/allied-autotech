import { expect, test } from "@playwright/test";
import { workforceFinanceFixture } from "../fixtures/workforce-finance";

for (const width of [320, 1280]) {
  test(`Accounts registers and CSV download at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await workforceFinanceFixture(page);
    await page.route("**/api/v1/staff/workforce/finance/accounts**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith("/csv")) {
        await route.fulfill({
          contentType: "text/csv; charset=utf-8",
          body: "Reference,Amount\r\nINV-QA,10.75\r\n",
        });
        return;
      }
      await route.fulfill({
        json: {
          success: true,
          message: "Synthetic fixture",
          meta: {
            requestId: "workforce-accounts-e2e",
            serverTime: "2026-12-17T10:00:00.000Z",
          },
          data: {
            title: "Invoice register",
            generatedAt: "2026-12-17T10:00:00Z",
            columns: [
              { key: "reference", label: "Reference" },
              { key: "grossKobo", label: "Gross", money: true },
            ],
            rows: [{ reference: "INV-QA", grossKobo: "1075" }],
            totals: [],
            exclusions: [],
            count: 1,
          },
        },
      });
    });
    await page.goto("/admin/workforce/finance?view=accounts");
    await expect(
      page.getByRole("heading", { name: "Accounts", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Invoices", exact: true }).click();
    await expect(page.getByRole("cell", { name: "10.75" })).toBeVisible();
    await page.getByText("View INV-QA", { exact: true }).click();
    await expect(
      page.getByRole("definition").filter({ hasText: "INV-QA" }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBeTruthy();
    await page.getByRole("button", { name: "Reports", exact: true }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download CSV" }).click();
    expect((await download).suggestedFilename()).toMatch(/^allied-transactions-.*\.csv$/);
  });
}
