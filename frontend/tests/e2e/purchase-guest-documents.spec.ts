import { test, expect } from "@playwright/test";
import { id } from "../fixtures/public-account-actions";
import { assertRetiredPurchaseRoutes } from "../fixtures/retired-purchase";

for (const width of [390, 1440]) {
  test(`retired invoice and payment links cannot read or download guest documents at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await assertRetiredPurchaseRoutes(page, [
      `/purchase/invoices/${id(91)}`,
      `/purchase/payments/${id(83)}`,
    ]);
    await expect(
      page.getByRole("button", { name: /download.*(?:invoice|receipt)/i }),
    ).toHaveCount(0);
  });
}
