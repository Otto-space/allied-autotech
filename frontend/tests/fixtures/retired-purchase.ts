import { expect, type Page } from "@playwright/test";

// Never allow an obsolete guest UI to reach a financial API, even if it
// accidentally regresses. Assert that it did not even attempt a request.
export async function assertRetiredPurchaseRoutes(page: Page, paths: readonly string[]) {
  const calls: string[] = [];
  await page.route("**/api/v1/purchase/**", async (route) => {
    calls.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
    await route.abort();
  });
  for (const path of paths) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login(?:[/?#]|$)/);
  }
  expect(calls).toEqual([]);
  return calls;
}
