import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { workVehicleCreateFixture, bookingId } from "../fixtures/work-vehicle-create";

test("reviewed intake text preserves an existing source until explicitly selected", async ({
  page,
}) => {
  const fixture = await workVehicleCreateFixture(page);
  const id = bookingId(404);
  const item = { id, kind: "text", receivedAt: "2026-12-03T12:00:00.000Z" };
  await page.route("**/api/v1/staff/vehicles/intake/messages**", (route) =>
    route.fulfill({
      json: {
        success: true,
        message: "Synthetic inbox",
        meta: { requestId: "test" },
        data: route.request().url().includes(id)
          ? {
              ...item,
              content: {
                kind: "text",
                text: "Make: Toyota\nModel: Camry\nYear: 2021\nStock number: TEST-404",
              },
            }
          : { items: [item] },
      },
    }),
  );
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/admin/vehicles/new");
  await page.getByText("Import vehicle details and photos", { exact: true }).click();
  const source = page.getByLabel("Vehicle details", { exact: true });
  await source.fill("My existing text");
  await page.getByRole("button", { name: "Review stored messages" }).click();
  await page
    .getByRole("list", { name: "Stored vehicle messages" })
    .getByRole("button")
    .click();
  await expect(page.getByText("Message for review")).toBeVisible();
  await page.getByRole("button", { name: "Use these details" }).click();
  await expect(source).toHaveValue("My existing text");
  await page.getByRole("button", { name: "Use selected WhatsApp text" }).click();
  await expect(page.getByLabel("Make", { exact: true })).toHaveValue("Toyota");
  await expect(page.getByLabel("Model", { exact: true })).toHaveValue("Camry");
  expect(fixture.state.posts).toHaveLength(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("aat:session-changed")));
  await expect(page.getByText("Message for review")).toHaveCount(0);
});

test("an administrator can add a reviewed WhatsApp photo to the vehicle queue", async ({
  page,
}) => {
  const fixture = await workVehicleCreateFixture(page);
  const id = bookingId(405);
  const item = { id, kind: "image", receivedAt: "2026-12-03T12:00:00.000Z" };
  await page.route("**/api/v1/staff/vehicles/intake/messages**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/photo"))
      return route.fulfill({
        status: 200,
        headers: { "content-type": "image/webp", "x-vehicle-intake-id": id },
        body: readFileSync("public/brand/r2/built-on-trust-480.webp"),
      });
    return route.fulfill({
      json: {
        success: true,
        message: "Synthetic inbox",
        meta: { requestId: "test" },
        data: path.endsWith(id)
          ? {
              ...item,
              content: {
                kind: "image",
                caption: "Stock number: IMG-405\nMake: Toyota\nModel: Camry\nYear: 2021",
              },
            }
          : { items: [item] },
      },
    });
  });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/admin/vehicles/new");
  await page.getByText("Import vehicle details and photos", { exact: true }).click();
  await page.getByRole("button", { name: "Review stored messages" }).click();
  await page
    .getByRole("list", { name: "Stored vehicle messages" })
    .getByRole("button")
    .click();
  await page.getByRole("button", { name: "Use these details" }).click();
  await page.getByRole("button", { name: "Add photo for review" }).click();
  await expect(
    page.getByText("Photo added for review after saving. It has not been uploaded."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Add photo for review" }).click();
  await expect(
    page.getByText(
      "This photo is already selected or the 20-photo limit has been reached.",
    ),
  ).toBeVisible();
  expect(fixture.state.posts).toHaveLength(0);
  await page.getByLabel("Workshop branch", { exact: true }).selectOption(bookingId(101));
  await page.getByRole("button", { name: "Review new vehicle", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("1 to review after saving");
  await page.getByRole("dialog").getByRole("button", { name: "Confirm change" }).click();
  await expect(page).toHaveURL(
    new RegExp(`/admin/vehicles/${bookingId(9000)}#vehicle-photos$`),
    { timeout: 45000 },
  );
  await expect(
    page.getByRole("list", { name: "Photos waiting to be attached" }),
  ).toContainText(`whatsapp-${id}.webp`);
  expect(fixture.state.posts).toHaveLength(1);
});

test("bulk WhatsApp photos preserve failed selection and allow retry", async ({
  page,
}) => {
  const fixture = await workVehicleCreateFixture(page);
  const ids = [bookingId(410), bookingId(411), bookingId(412)];
  const items = ids.map((id) => ({
    id,
    kind: "image",
    receivedAt: "2026-12-03T12:00:00.000Z",
  }));
  let failed = false;
  await page.route("**/api/v1/staff/vehicles/intake/messages**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const id = ids.find((value) => path.includes(value));
    if (id && path.endsWith("/photo")) {
      if (id === ids[1] && !failed) {
        failed = true;
        return route.fulfill({ status: 503, json: { success: false } });
      }
      return route.fulfill({
        status: 200,
        headers: { "content-type": "image/webp", "x-vehicle-intake-id": id },
        body: readFileSync("public/brand/r2/built-on-trust-480.webp"),
      });
    }
    return route.fulfill({
      json: {
        success: true,
        message: "Synthetic inbox",
        meta: { requestId: "test" },
        data: id
          ? {
              ...items[ids.indexOf(id)],
              content: {
                kind: "image",
                caption: "Stock number: BULK-410\nMake: Toyota\nModel: Camry\nYear: 2021",
              },
            }
          : { items },
      },
    });
  });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/admin/vehicles/new");
  await page.getByText("Import vehicle details and photos", { exact: true }).click();
  await page.getByRole("button", { name: "Review stored messages" }).click();
  for (let index = 1; index <= 3; index++)
    await page
      .getByRole("checkbox", { name: `Select photo ${index}`, exact: false })
      .check();
  await page.getByRole("button", { name: "Add 3 selected photos" }).click();
  await expect(
    page.getByText(/2 photos added for review.*1 could not be retrieved/),
  ).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: "Select photo 2", exact: false }),
  ).toBeChecked();
  await page.getByRole("button", { name: "Add 1 selected photo" }).click();
  await expect(
    page.getByText(/1 photo added for review.*0 could not be retrieved/),
  ).toBeVisible();
  await page
    .getByRole("list", { name: "Stored vehicle messages" })
    .getByRole("button")
    .first()
    .click();
  await page.getByRole("button", { name: "Use these details" }).click();
  await page.getByLabel("Workshop branch", { exact: true }).selectOption(bookingId(101));
  await page.getByRole("button", { name: "Review new vehicle", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("3 to review after saving");
  expect(fixture.state.posts).toHaveLength(0);
});

test("combined WhatsApp messages require review and skip conflicting vehicle fields", async ({
  page,
}) => {
  const fixture = await workVehicleCreateFixture(page);
  const ids = [bookingId(420), bookingId(421), bookingId(422)];
  const contents = [
    "Make: Toyota\nModel: Camry",
    "Make: Honda\nYear: 2021",
    "Stock number: COMBINED-420",
  ];
  const items = ids.map((id, index) => ({
    id,
    kind: "text",
    receivedAt: `2026-12-03T12:0${index}:00.000Z`,
  }));
  await page.route("**/api/v1/staff/vehicles/intake/messages**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const index = ids.findIndex((id) => path.endsWith(id));
    return route.fulfill({
      json: {
        success: true,
        message: "Synthetic inbox",
        meta: { requestId: "test" },
        data:
          index >= 0
            ? { ...items[index], content: { kind: "text", text: contents[index] } }
            : { items },
      },
    });
  });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/admin/vehicles/new");
  await page.getByText("Import vehicle details and photos", { exact: true }).click();
  await page.getByLabel("Vehicle details", { exact: true }).fill("Existing source");
  await page.getByRole("button", { name: "Review stored messages" }).click();
  for (let index = 1; index <= 3; index++)
    await page
      .getByRole("checkbox", { name: `Select details ${index}`, exact: false })
      .check();
  await page.getByRole("button", { name: "Review 3 selected messages" }).click();
  await expect(page.getByText("Selected details for review")).toBeVisible();
  await expect(page.getByLabel("Model", { exact: true })).toHaveValue("");
  await page.getByRole("button", { name: "Use selected details" }).click();
  await expect(page.getByLabel("Vehicle details", { exact: true })).toHaveValue(
    "Existing source",
  );
  await page.getByRole("button", { name: "Use selected WhatsApp text" }).click();
  await expect(page.getByLabel("Make", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Model", { exact: true })).toHaveValue("Camry");
  await expect(page.getByText(/Conflicting details were skipped/)).toBeVisible();
  expect(fixture.state.posts).toHaveLength(0);
});

test("vehicle stock links directly to the import tools", async ({ page }) => {
  await workVehicleCreateFixture(page);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/admin/vehicles");
  await page.getByRole("link", { name: "Import vehicles", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/vehicles\/new#vehicle-import$/);
  await expect(page.getByLabel("Vehicle details", { exact: true })).toBeVisible();
  await expect(page.locator("#vehicle-import")).toHaveAttribute("open", "");
});

test("staff suggestions do not mix source details with a different vehicle", async ({
  page,
}) => {
  const fixture = await workVehicleCreateFixture(page);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/admin/vehicles/new");
  await page.getByLabel("Make", { exact: true }).fill("Honda");
  await page.getByText("Import vehicle details and photos", { exact: true }).click();
  await page
    .getByLabel("Vehicle details", { exact: true })
    .fill("2018 Toyota Camry\nStock number: MIX-1");
  await page.getByRole("button", { name: "Fill empty fields" }).click();
  await expect(page.getByLabel("Make", { exact: true })).toHaveValue("Honda");
  await expect(page.getByLabel("Model", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Lot number", { exact: true })).toHaveValue(
    /^LOT-[0-9A-F-]{36}$/,
  );
  await expect(
    page.getByRole("status").filter({ hasText: "Conflicting details were skipped" }),
  ).toBeVisible();
  expect(fixture.state.posts).toHaveLength(0);
});
