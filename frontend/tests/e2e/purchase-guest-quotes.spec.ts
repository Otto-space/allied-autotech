import { test, expect } from "@playwright/test";
import { assertRetiredPurchaseRoutes } from "../fixtures/retired-purchase";

for (const width of [390, 1440]) {
  test(`retired quotation access cannot list, accept or decline guest quotations at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await assertRetiredPurchaseRoutes(page, ["/purchase"]);
    await expect(page.getByRole("heading", { name: "Your quotations" })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /accept quotation|decline quotation/i }),
    ).toHaveCount(0);
  });
}
