import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import os from "node:os";
import path from "node:path";
import { overviewFixture } from "../fixtures/overview";
import { publicCapabilitiesFixture } from "../fixtures/public-capabilities";

async function session(page: Page, role: string) {
  const reads: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const endpoint = new URL(route.request().url()).pathname.replace("/api/v1", "");
    reads.push(endpoint);
    const data =
      endpoint === "/public/capabilities"
        ? publicCapabilitiesFixture("browse_enquiries")
        : endpoint === "/auth/session"
          ? {
              id: "b0000000-0000-4000-8000-000000000001",
              user: {
                id: "b0000000-0000-4000-8000-000000000002",
                email: "dashboard@example.test",
                role,
              },
              mfaRequired: role !== "CUSTOMER",
              mfaVerifiedAt: role === "CUSTOMER" ? null : "2026-09-17T10:00:00Z",
              expiresAt: "2027-01-01T00:00:00Z",
              idleExpiresAt: "2027-01-01T00:00:00Z",
            }
          : endpoint === "/staff/profile"
            ? {
                id: "b0000000-0000-4000-8000-000000000002",
                email: "dashboard@example.test",
                role,
                status: "ACTIVE",
                capabilities: [],
                staffProfile: null,
              }
            : endpoint.endsWith("/overview")
              ? overviewFixture(role)
              : endpoint === "/admin/operations/status"
                ? { queues: [], openPaymentAnomalies: 0, lastReconciliation: null }
                : { items: [] };
    await route.fulfill({
      json: {
        success: true,
        message: "Isolated navigation fixture",
        data,
        meta: { requestId: "isolated-navigation" },
      },
    });
  });
  return reads;
}

for (const role of ["CUSTOMER", "STAFF", "ADMIN", "SUPER_ADMIN"]) {
  test(`${role} sees compact permitted groups and searches only permitted destinations`, async ({
    page,
  }) => {
    const reads = await session(page, role);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(role === "CUSTOMER" ? "/dashboard" : "/admin");
    const nav = page.getByRole("navigation", {
      name: role === "CUSTOMER" ? "Customer dashboard" : "Administration",
      exact: true,
    });
    await expect(nav).toBeVisible();
    expect(await nav.locator(":scope > a, :scope > button").count()).toBe(
      role === "CUSTOMER" || role === "STAFF" ? 7 : 9,
    );
    await expect(nav.locator("details[open]")).toHaveCount(0);
    const search = page.getByRole("searchbox", { name: "Search dashboard pages" });
    await search.fill("refund");
    if (["CUSTOMER", "STAFF"].includes(role)) {
      await expect(page.getByText("No matching pages", { exact: true })).toBeVisible();
      expect(reads).not.toContain("/staff/payments");
      expect(reads).not.toContain("/staff/invoices");
      if (role === "STAFF") expect(reads).not.toContain("/admin/operations/status");
    } else {
      await expect(
        page
          .locator(".dashboard-search-results")
          .getByRole("link", { name: /Refund requests/ }),
      ).toHaveAttribute("href", "/admin/refunds");
    }
    await search.press("Escape");
    await expect(search).toHaveValue("");
    await expect(page.locator(".dashboard-search-results")).toHaveCount(0);
    await search.fill(role === "CUSTOMER" ? "Bookings" : "Workshop bookings");
    await page.locator(".dashboard-search-results").getByRole("link").click();
    await expect(page).toHaveURL(
      role === "CUSTOMER" ? /\/dashboard\/bookings$/ : /\/admin\/bookings$/,
    );
    if (role !== "CUSTOMER") {
      const workshop = nav.getByRole("button", {
        name: /Open Service Centre navigation/,
      });
      await expect(workshop).toHaveAttribute("data-active", "true");
      await workshop.click();
    }
    await expect(
      nav.getByRole("link", {
        name: role === "CUSTOMER" ? "My bookings" : "Workshop bookings",
        exact: true,
      }),
    ).toHaveAttribute("aria-current", "page");
  });
}

for (const destination of [
  "/admin/payments",
  "/admin/invoices",
  "/admin/invoices/b0000000-0000-4000-8000-000000000003",
]) {
  test(`STAFF direct finance link fetches no financial data: ${destination}`, async ({
    page,
  }) => {
    const reads = await session(page, "STAFF");
    await page.goto(destination);
    await expect(
      page.getByText("Administrator access is required for finance.", { exact: true }),
    ).toBeVisible();
    expect(
      reads.filter(
        (endpoint) =>
          endpoint.startsWith("/staff/payments") ||
          endpoint.startsWith("/staff/invoices"),
      ),
    ).toEqual([]);
  });
}

for (const width of [
  320, 360, 390, 768, 850, 900, 901, 1023, 1024, 1280, 1366, 1440, 1655,
]) {
  test(`shared navigation is accessible at ${width}px`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await session(page, "ADMIN");
    await page.setViewportSize({ width, height: width === 1655 ? 1133 : 960 });
    await page.goto("/admin");
    await expect(
      page.getByRole("heading", { name: "Workshop overview", exact: true }),
    ).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Administration", exact: true });
    if (width < 1024) {
      await expect(nav).toBeHidden();
      await page.getByRole("button", { name: "Open dashboard navigation" }).click();
      await expect(nav).toBeVisible();
      const drawer = page.locator("dialog.dashboard-drawer");
      await expect(drawer).toHaveCSS("margin-left", "0px");
      await expect(drawer).toHaveCSS("top", "0px");
      await expect(drawer).toHaveCSS("left", "0px");
      await expect(drawer).toHaveCSS("height", `${960}px`);
      await expect
        .poll(async () =>
          drawer.evaluate((element) => element.getBoundingClientRect().left),
        )
        .toBe(0);
      const bounds = await drawer.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.width).toBeLessThanOrEqual(336);
      expect(bounds!.width).toBeLessThanOrEqual(width - 16);
    } else {
      await expect(nav).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Collapse sidebar", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Open dashboard navigation" }),
      ).toBeHidden();
      await expect(page.locator(".sidebar")).toHaveCSS(
        "width",
        width < 1200 ? "220px" : "256px",
      );
    }
    const shop =
      width < 1024
        ? nav.locator("summary").filter({ hasText: /^Shop$/ })
        : nav.getByRole("button", { name: /Open Shop navigation/ });
    await shop.focus();
    await page.keyboard.press("Enter");
    await expect(
      nav.getByRole("link", { name: "Product inventory", exact: true }),
    ).toBeVisible();
    await expect(
      nav.getByRole("link", { name: "Payment records", exact: true }),
    ).toBeHidden();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
    await page.screenshot({
      path: path.join(os.tmpdir(), `allied-dashboard-shell-${width}.png`),
    });
    if (width < 1024) {
      await page.keyboard.press("Escape");
      await expect(nav).toBeHidden();
      await expect(
        page.getByRole("button", { name: "Open dashboard navigation" }),
      ).toBeFocused();
    } else {
      const signOut = await page
        .getByRole("button", { name: "Sign out", exact: true })
        .boundingBox();
      expect((signOut?.y ?? 1000) + (signOut?.height ?? 0)).toBeLessThanOrEqual(
        width === 1655 ? 1133 : 960,
      );
    }
    expect(errors).toEqual([]);
  });
}

for (const width of [390, 768, 1023, 1024, 1280, 1366, 1440]) {
  test(`navigation preserves content geometry at ${width}px`, async ({ page }) => {
    await session(page, "ADMIN");
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/admin");
    const desktop = width >= 1024;
    const opener = desktop
      ? page.getByRole("button", { name: /Open Shop navigation/ })
      : page.getByRole("button", { name: "Open dashboard navigation" });
    await expect(opener).toBeVisible();
    const main = page.locator("#main");
    const closed = await main.boundingBox();
    await opener.press("Enter");
    const panel = desktop
      ? page.locator(".dashboard-secondary-nav")
      : page.getByRole("dialog", { name: "Dashboard navigation" });
    await expect(panel).toBeVisible();
    expect(await panel.boundingBox()).toMatchObject(
      desktop ? { x: 80, y: 60 } : { x: 0, y: 0 },
    );
    if (desktop) {
      await expect(panel).toHaveCSS("animation-name", "none");
      await expect(panel.getByRole("link").first()).toBeFocused();
    }
    expect(await main.boundingBox()).toEqual(closed);
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(opener).toBeFocused();
    expect(await main.boundingBox()).toEqual(closed);
  });
}

test("sidebar breakpoint transfers focus between the rail and drawer", async ({
  page,
}) => {
  await session(page, "ADMIN");
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/admin");
  await page.getByRole("button", { name: /Open Shop navigation/ }).click();
  await expect(page.locator(".dashboard-secondary-nav")).toBeVisible();
  await page.setViewportSize({ width: 1023, height: 768 });
  const menu = page.getByRole("button", { name: "Open dashboard navigation" });
  await expect(menu).toBeFocused();
  await expect(page.locator(".dashboard-secondary-nav")).toBeHidden();
  await menu.press("Enter");
  await expect(page.getByRole("dialog", { name: "Dashboard navigation" })).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(
    page.locator(".sidebar").getByRole("link", { name: "Allied AutoTech home" }),
  ).toBeFocused();
  await expect(page.getByRole("dialog", { name: "Dashboard navigation" })).toBeHidden();
});
