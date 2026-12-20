import { test, expect } from "@playwright/test";
import { id } from "../fixtures/public-account-actions";
import { assertRetiredPurchaseRoutes } from "../fixtures/retired-purchase";

for (const width of [390, 1440]) {
  test(`retired aftercare cannot read or change a historical guest order at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await assertRetiredPurchaseRoutes(page, [
      `/purchase/orders/${id(81)}/aftercare`,
      `/purchase/orders/${id(81)}`,
    ]);
    await expect(page.getByRole("button", { name: "Request return" })).toHaveCount(0);
  });
}
