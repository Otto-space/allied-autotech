import { mkdtempSync, mkdirSync, writeFileSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { bookingId, workVehicleCreateFixture } from "../fixtures/work-vehicle-create";

test.setTimeout(120000);
function folders(count: number) {
  const root = mkdtempSync(join(tmpdir(), "aat-batch-flow-"));
  const directories: string[] = [],
    files: string[] = [];
  for (let i = 1; i <= count; i++) {
    const dir = join(root, `vehicle-${i}`);
    mkdirSync(dir);
    directories.push(dir);
    const details = join(dir, "details.txt"),
      photo = join(dir, `photo-${i}.jpg`);
    writeFileSync(
      details,
      `Stock number: BATCH-${i}\nMake: Toyota\nModel: Camry\nYear: 2022`,
    );
    writeFileSync(photo, `synthetic photo ${i}`);
    files.push(details, photo);
  }
  return {
    root,
    cleanup() {
      for (const path of files) unlinkSync(path);
      for (const path of directories) rmdirSync(path);
      rmdirSync(root);
    },
  };
}
async function review(page: Page, root: string, count: number) {
  await page.goto("/admin/vehicles/new");
  await page.getByLabel("Workshop branch", { exact: true }).selectOption(bookingId(101));
  await page.getByText("Import vehicle details and photos", { exact: true }).click();
  await page.getByLabel("Choose a vehicle folder").setInputFiles(root);
  await expect(
    page.getByRole("heading", { name: "Review vehicle folders" }),
  ).toBeVisible();
  const lots: string[] = [];
  for (let i = 1; i <= count; i++) {
    const card = page.getByRole("group", { name: `vehicle-${i} · 1 photo` });
    const lot = card.getByLabel(`Lot number for vehicle-${i}`);
    await expect(lot).toHaveValue(/^LOT-[0-9A-F-]{36}$/);
    lots.push(await lot.inputValue());
    await card.getByLabel(`Condition for vehicle-${i}`).selectOption("USED");
    await card
      .getByRole("checkbox", {
        name: "I reviewed this vehicle and the suggested details.",
      })
      .check();
  }
  await page.getByRole("button", { name: "Check batch details" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: `${count} vehicles passed validation` }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Review batch for creation" }).click();
  await expect(page.getByRole("dialog")).toContainText("Photos are not uploaded");
  expect(new Set(lots).size).toBe(count);
  return lots;
}
test("creates reviewed vehicles sequentially and hands the correct photos to each record", async ({
  page,
}) => {
  const input = folders(2);
  try {
    const fixture = await workVehicleCreateFixture(page);
    await page.setViewportSize({ width: 375, height: 900 });
    const lots = await review(page, input.root, 2);
    expect(fixture.state.posts).toHaveLength(0);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm change" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Vehicle batch progress" }),
    ).toBeVisible();
    await expect(
      page.getByRole("status").filter({ hasText: "2 vehicle records created" }),
    ).toBeVisible();
    if (process.env.VEHICLE_BATCH_PROGRESS_SCREENSHOT) {
      await page
        .getByRole("heading", { name: "Vehicle batch progress" })
        .scrollIntoViewIfNeeded();
      await page.screenshot({ path: process.env.VEHICLE_BATCH_PROGRESS_SCREENSHOT });
    }
    expect(fixture.state.posts).toHaveLength(2);
    expect(new Set(fixture.state.idempotencyKeys).size).toBe(2);
    const second = page.getByRole("listitem").filter({ hasText: lots[1]! });
    await second.getByRole("button", { name: "Open vehicle and review photos" }).click();
    await expect(
      page.getByRole("list", { name: "Photos waiting to be attached" }),
    ).toContainText("photo-2.jpg");
  } finally {
    input.cleanup();
  }
});
test("stops after a lost response without sending the remaining vehicle", async ({
  page,
}) => {
  const input = folders(3);
  try {
    const fixture = await workVehicleCreateFixture(page);
    fixture.state.mode = "lost-second";
    const lots = await review(page, input.root, 3);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm change" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Vehicle creation needs reconciliation" }),
    ).toBeVisible();
    await expect(
      page.getByRole("status").filter({ hasText: "Batch stopped at vehicle 2" }),
    ).toBeVisible();
    expect(fixture.state.posts).toHaveLength(2);
    const sent = fixture.state.posts.map((body) => body.stockNumber);
    const unsent = lots.filter((stock) => !sent.includes(stock));
    expect(unsent).toHaveLength(1);
    await expect(page.getByRole("listitem").filter({ hasText: unsent[0] })).toContainText(
      "Not confirmed",
    );
    await expect(
      page.getByRole("button", { name: "Finish batch recovery" }),
    ).toBeDisabled();
    await page.getByRole("checkbox", { name: /I checked the batch outcomes/ }).check();
    await expect(
      page.getByRole("button", { name: "Finish batch recovery" }),
    ).toBeDisabled();
    await page.getByRole("checkbox", { name: /I checked vehicle stock/ }).check();
    await page.getByRole("button", { name: "Resolve vehicle recovery" }).click();
    await expect(
      page.getByRole("heading", { name: "Vehicle creation needs reconciliation" }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Finish batch recovery" }).click();
    await expect(
      page.getByText("Import vehicle details and photos", { exact: true }),
    ).toBeVisible();
    expect(fixture.state.posts).toHaveLength(2);
  } finally {
    input.cleanup();
  }
});

test("retains confirmed record references after reload while asking staff to reselect photos", async ({
  page,
}) => {
  const input = folders(2);
  try {
    const fixture = await workVehicleCreateFixture(page);
    const lots = await review(page, input.root, 2);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm change" })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: "2 vehicle records created" }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Vehicle batch progress" }),
    ).toBeVisible();
    await expect(
      page.getByText("all photos after a reload or tab closure must be reselected", {
        exact: false,
      }),
    ).toBeVisible();
    expect(fixture.state.posts).toHaveLength(2);
    const second = page.getByRole("listitem").filter({ hasText: lots[1]! });
    await second.getByRole("button", { name: "Open vehicle and review photos" }).click();
    await expect(page.getByRole("heading", { name: "Vehicle photos" })).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Photos waiting to be attached" }),
    ).toHaveCount(0);
    expect(fixture.state.posts).toHaveLength(2);
  } finally {
    input.cleanup();
  }
});
test("retains confirmed batch references after the original tab closes", async ({
  page,
  context,
}) => {
  const input = folders(2);
  try {
    const fixture = await workVehicleCreateFixture(page);
    const lots = await review(page, input.root, 2);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm change" })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: "2 vehicle records created" }),
    ).toBeVisible();
    expect(fixture.state.posts).toHaveLength(2);
    const next = await context.newPage();
    const nextFixture = await workVehicleCreateFixture(next);
    await page.close();
    await next.goto("/admin/vehicles/new");
    await expect(
      next.getByRole("heading", { name: "Vehicle batch progress" }),
    ).toBeVisible();
    await expect(next.getByRole("listitem").filter({ hasText: lots[0]! })).toContainText(
      "Record confirmed",
    );
    await expect(next.getByRole("listitem").filter({ hasText: lots[1]! })).toContainText(
      "Record confirmed",
    );
    expect(nextFixture.state.posts).toHaveLength(0);
    await next.close();
  } finally {
    input.cleanup();
  }
});
test("another tab cannot clear an active batch", async ({ page, context }) => {
  const input = folders(2);
  try {
    const fixture = await workVehicleCreateFixture(page);
    fixture.state.mode = "hold";
    const lots = await review(page, input.root, 2);
    const other = await context.newPage();
    const otherFixture = await workVehicleCreateFixture(other);
    await other.goto("/admin/vehicles/new");
    await other
      .getByLabel("Workshop branch", { exact: true })
      .selectOption(bookingId(101));
    await expect(other.getByLabel("Lot number", { exact: true })).toHaveValue(
      /^LOT-[0-9A-F-]{36}$/,
    );
    await other.getByLabel("Make", { exact: true }).fill("Toyota");
    await other.getByLabel("Model", { exact: true }).fill("Camry");
    await other.getByLabel("Model year", { exact: true }).fill("2022");
    await other.getByRole("button", { name: "Review new vehicle" }).click();
    await expect(other.getByRole("dialog")).toBeVisible();
    await page.bringToFront();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm change" })
      .click();
    await expect.poll(() => fixture.state.posts.length).toBe(1);
    await other
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm change" })
      .click();
    await expect(other.getByRole("dialog")).toContainText(
      "Vehicle creation is already active in another tab.",
    );
    expect(otherFixture.state.posts).toHaveLength(0);
    await other.getByRole("dialog").getByRole("button", { name: "Go back" }).click();
    await expect(
      other.getByRole("heading", { name: "Vehicle batch progress" }),
    ).toBeVisible();
    await other.getByRole("checkbox", { name: /I checked the batch outcomes/ }).check();
    await other.getByRole("button", { name: "Finish batch recovery" }).click();
    await expect(
      other.getByText("Vehicle creation is already active in another tab.", {
        exact: false,
      }),
    ).toBeVisible();
    expect(otherFixture.state.posts).toHaveLength(0);
    fixture.state.mode = "normal";
    fixture.state.held?.();
    await expect(
      page.getByRole("status").filter({ hasText: "2 vehicle records created" }),
    ).toBeVisible();
    await expect(other.getByRole("listitem").filter({ hasText: lots[0]! })).toContainText(
      "Record confirmed",
    );
    expect(fixture.state.posts).toHaveLength(2);
    await other.getByRole("checkbox", { name: /I checked the batch outcomes/ }).check();
    await other.getByRole("button", { name: "Finish batch recovery" }).click();
    await expect(
      page.getByRole("heading", { name: "Vehicle batch progress" }),
    ).toHaveCount(0);
    expect(fixture.state.posts).toHaveLength(2);
    await other.close();
  } finally {
    input.cleanup();
  }
});
test("a role change keeps the same account blocked until earlier batch progress is reconciled", async ({
  page,
  context,
}) => {
  const input = folders(2);
  try {
    const fixture = await workVehicleCreateFixture(page, "ADMIN");
    await review(page, input.root, 2);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm change" })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: "2 vehicle records created" }),
    ).toBeVisible();
    expect(fixture.state.posts).toHaveLength(2);
    const changed = await context.newPage();
    const changedFixture = await workVehicleCreateFixture(changed, "STAFF");
    await changed.goto("/admin/vehicles/new");
    await expect(
      changed.getByRole("heading", { name: "Vehicle batch progress" }),
    ).toBeVisible();
    await expect(
      changed.getByText("Batch details are unavailable or belong to an earlier role", {
        exact: false,
      }),
    ).toBeVisible();
    await expect(
      changed.getByText("Import vehicle details and photos", { exact: true }),
    ).toHaveCount(0);
    expect(changedFixture.state.posts).toHaveLength(0);
    await changed.getByRole("checkbox", { name: /I checked the batch outcomes/ }).check();
    await changed.getByRole("button", { name: "Finish batch recovery" }).click();
    await expect(
      changed.getByText("Import vehicle details and photos", { exact: true }),
    ).toBeVisible();
    expect(changedFixture.state.posts).toHaveLength(0);
    await changed.close();
  } finally {
    input.cleanup();
  }
});
