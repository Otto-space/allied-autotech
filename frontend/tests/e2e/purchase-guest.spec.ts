import { test, expect } from "@playwright/test";
import { id } from "../fixtures/public-account-actions";
import { assertRetiredPurchaseRoutes } from "../fixtures/retired-purchase";

for (const width of [320, 390, 430, 768, 1024, 1366]) {
  test(`retired purchase access and saved guest cart cannot initiate an order at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript((productId) => {
      localStorage.setItem(
        "aat:purchase-cart:1",
        JSON.stringify([{ productId, quantity: 2 }]),
      );
    }, id(81));
    await assertRetiredPurchaseRoutes(page, [
      "/purchase",
      "/purchase/complete",
      `/purchase/orders/${id(81)}`,
    ]);
    await expect(page.getByRole("button", { name: "Create unpaid order" })).toHaveCount(
      0,
    );
  });
}

test("retired email proof does not become a guest session or stored proof", async ({
  page,
}) => {
  const token = "p".repeat(43);
  await assertRetiredPurchaseRoutes(page, [`/purchase/verify#token=${token}`]);
  const storage = await page.evaluate(() =>
    JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }),
  );
  expect(storage).not.toContain(token);
});
