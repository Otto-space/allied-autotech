import { test, expect } from "@playwright/test";
import { id } from "../fixtures/public-account-actions";
import { assertRetiredPurchaseRoutes } from "../fixtures/retired-purchase";

test("account cookies retain the existing guarded cart and checkout destinations", async ({
  request,
}) => {
  const control = process.env.CAPABILITY_TEST_CONTROL_ORIGIN;
  if (control) {
    expect(
      (await request.post(`${control}/__capabilities`, { data: { mode: "full" } })).ok(),
    ).toBe(true);
  }
  try {
    for (const name of ["aat_session", "__Host-aat_session"]) {
      const headers = { Cookie: `${name}=synthetic-route-selection-only` };
      const cart = await request.get("/cart", { headers, maxRedirects: 0 });
      expect(cart.status()).toBe(307);
      expect(cart.headers().location).toBe("/dashboard/cart");
      const checkout = await request.get("/checkout", { headers, maxRedirects: 0 });
      expect(checkout.status()).toBe(307);
      expect(checkout.headers().location).toBe("/dashboard/cart#cart-checkout-form");
    }
  } finally {
    if (control) {
      await request.post(`${control}/__capabilities`, {
        data: { mode: "browse_enquiries" },
      });
    }
  }
});

test("retired payment links cannot initialize or navigate to a gateway, including after expiry", async ({
  page,
}) => {
  const target = `/purchase/payments/${id(83)}`;
  const calls = await assertRetiredPurchaseRoutes(page, [target]);
  await page.clock.install();
  await page.clock.fastForward(601_000);
  await expect(page).toHaveURL(/\/login(?:[/?#]|$)/);
  await expect(page.getByRole("link", { name: "Continue to Paystack" })).toHaveCount(0);
  expect(calls).toEqual([]);
});
