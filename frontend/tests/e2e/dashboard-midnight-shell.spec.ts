import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { overviewFixture } from "../fixtures/overview";
import { publicCapabilitiesFixture } from "../fixtures/public-capabilities";

for (const width of [390, 768, 1023, 1024, 1280, 1366, 1440]) {
  test(`dashboard shell preserves layout and focus at ${width}px`, async ({ page }) => {
    await page.route("**/api/v1/**", async (route) => {
      const endpoint = new URL(route.request().url()).pathname.replace("/api/v1", "");
      const data =
        endpoint === "/public/capabilities"
          ? publicCapabilitiesFixture("browse_enquiries")
          : endpoint === "/auth/session"
            ? {
                id: "b0000000-0000-4000-8000-000000000001",
                user: {
                  id: "b0000000-0000-4000-8000-000000000002",
                  email: "dashboard@example.test",
                  role: "ADMIN",
                },
                mfaRequired: true,
                mfaVerifiedAt: "2026-09-17T10:00:00Z",
                expiresAt: "2027-01-01T00:00:00Z",
                idleExpiresAt: "2027-01-01T00:00:00Z",
              }
            : endpoint === "/staff/profile"
              ? {
                  id: "b0000000-0000-4000-8000-000000000002",
                  role: "ADMIN",
                  status: "ACTIVE",
                  capabilities: [],
                  staffProfile: null,
                }
              : endpoint.endsWith("/overview")
                ? overviewFixture("ADMIN")
                : endpoint === "/admin/operations/status"
                  ? { queues: [], openPaymentAnomalies: 0, lastReconciliation: null }
                  : { items: [] };
      await route.fulfill({
        json: {
          success: true,
          message: "Synthetic shell fixture",
          data,
          meta: { requestId: "shell-evidence" },
        },
      });
    });
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/admin");
    await expect(
      page.getByRole("heading", { name: "Workshop overview", exact: true }),
    ).toBeVisible();
    await expect(page.locator(".overview-metric")).toHaveCount(5);
    await expect(page.locator(".overview-money")).toContainText("2,489,500");
    const main = page.locator("#main");
    const before = await main.boundingBox();
    const desktop = width >= 1024;
    const opener = desktop
      ? page.getByRole("button", { name: /Open Shop navigation/ })
      : page.getByRole("button", { name: "Open dashboard navigation" });
    const directory = process.env.AAT_SHELL_EVIDENCE_DIR;
    if (directory) {
      await mkdir(directory, { recursive: true });
      await page.screenshot({
        path: path.join(directory, `${width}-closed.png`),
        animations: "disabled",
      });
    }
    await opener.click();
    const panel = desktop
      ? page.locator(".dashboard-secondary-nav")
      : page.getByRole("dialog", { name: "Dashboard navigation" });
    await expect(panel).toBeVisible();
    await expect(page.locator(".dashboard-top")).toHaveCSS(
      "background-color",
      "rgb(8, 15, 28)",
    );
    await expect(panel).toHaveCSS(
      "background-color",
      desktop ? "rgb(8, 15, 28)" : "rgb(18, 20, 23)",
    );
    const open = await main.boundingBox();
    expect(open).toEqual(before);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
    if (width === 390 || width === 1440) {
      const accessibility = new AxeBuilder({ page })
        .include(".dashboard-top")
        .include(desktop ? ".dashboard-secondary-nav" : ".dashboard-drawer");
      if (desktop) accessibility.include(".sidebar");
      expect((await accessibility.analyze()).violations).toEqual([]);
    }
    if (directory) {
      await page.screenshot({
        path: path.join(directory, `${width}-open.png`),
        animations: "disabled",
      });
      await writeFile(
        path.join(directory, `${width}-geometry.json`),
        JSON.stringify({ width, before, open }, null, 2),
      );
    }
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(opener).toBeFocused();
    expect(await main.boundingBox()).toEqual(before);
  });
}
