import { expect, test } from "@playwright/test";

const controlOrigin = "http://127.0.0.1:5024";
test.beforeEach(async ({ request }) => {
  const result = await request.post(`${controlOrigin}/__capabilities`, {
    data: { mode: "full" },
  });
  expect(result.ok()).toBe(true);
});
test.afterEach(async ({ request }) => {
  await request.post(`${controlOrigin}/__capabilities`, {
    data: { mode: "browse_enquiries" },
  });
});

const record = "00000000-0000-4000-8000-000000000001";
for (const path of [
  "/purchase",
  "/purchase/complete",
  "/purchase/verify",
  `/purchase/orders/${record}`,
  `/purchase/orders/${record}/aftercare`,
  `/purchase/invoices/${record}`,
  `/purchase/payments/${record}`,
]) {
  test(`retired guest page ${path} redirects without a purchase write`, async ({
    request,
  }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(new URL(response.headers().location!, response.url()).pathname).toBe("/login");
  });
}

test("anonymous cart requires an account", async ({ request }) => {
  const response = await request.get("/cart", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(new URL(response.headers().location!, response.url()).pathname).toBe("/login");
});

test("account cart retains its authenticated destination (routing only)", async ({
  request,
}) => {
  const response = await request.get("/cart", {
    headers: { Cookie: "aat_session=synthetic-routing-only" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(307);
  expect(response.headers().location).toBe("/dashboard/cart");
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`legacy buyer links and saved cart cannot initiate a purchase at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript((productId) => {
      localStorage.setItem(
        "aat:purchase-cart:1",
        JSON.stringify([{ productId, quantity: 2 }]),
      );
    }, record);
    const purchaseCalls: string[] = [];
    page.on("request", (entry) => {
      if (new URL(entry.url()).pathname.startsWith("/api/v1/purchase/"))
        purchaseCalls.push(entry.method());
    });
    for (const route of [
      "/cart",
      "/purchase/verify#token=synthetic-retired-proof",
      `/purchase/orders/${record}`,
      `/purchase/payments/${record}`,
    ]) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login(?:[/?#]|$)/);
      await expect(
        page.getByRole("button", { name: "Review payment", exact: true }),
      ).toHaveCount(0);
    }
    expect(purchaseCalls).toEqual([]);
  });
}
