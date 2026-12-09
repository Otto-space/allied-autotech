import {
  readFileSync,
  mkdtempSync,
  writeFileSync,
  unlinkSync,
  rmdirSync,
  mkdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { workVehicleCreateFixture, bookingId } from "../fixtures/work-vehicle-create";
import { workVehicleDetailFixture } from "../fixtures/work-vehicle-detail";
test.setTimeout(120000);

test("pasted owner details enter review without unknown-value inventions or an implicit write", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const fixture = await workVehicleCreateFixture(page);
  await page.goto("/admin/vehicles/new");
  await page.getByLabel("Workshop branch", { exact: true }).selectOption(bookingId(101));
  await page.getByText("Import vehicle details and photos", { exact: true }).click();
  await page
    .getByLabel("Vehicle details", { exact: true })
    .fill(
      "Stock number: OWNER-BMW120I-2007-01\nMake: BMW\nModel: 120i\nYear: 2007\nEngine code: N46\nCylinders: 4\nKnown issues: AC not working. Owner reports a leak. Diagnosis and repair required.",
    );
  await page.getByRole("button", { name: "Fill empty fields" }).click();
  const lot = page.getByLabel("Lot number", { exact: true });
  await expect(lot).toHaveValue(/^LOT-[0-9A-F-]{36}$/);
  await expect(lot).toHaveAttribute("readonly", "");
  const generatedLot = await lot.inputValue();
  await expect(page.getByLabel("Engine code (optional)")).toHaveValue("N46");
  await expect(page.getByLabel("Cylinders (optional)")).toHaveValue("4");
  await expect(page.getByLabel("Mileage (optional, km)")).toHaveValue("");
  await expect(page.getByLabel("Transmission (optional)", { exact: true })).toHaveValue(
    "",
  );
  await expect(page.getByLabel("Owner-reported known issues (optional)")).toHaveValue(
    /AC not working/,
  );
  expect(fixture.state.posts).toHaveLength(0);
  await page.getByRole("button", { name: "Review new vehicle", exact: true }).click();
  const review = page.getByRole("dialog");
  await expect(review).toContainText("AC not working");
  await expect(review).toContainText("Not recorded");
  await page.getByRole("button", { name: "Confirm change", exact: true }).click();
  await expect(page).toHaveURL(
    new RegExp(`/admin/vehicles/${bookingId(9000)}#vehicle-photos$`),
    { timeout: 45000 },
  );
  expect(fixture.state.posts).toHaveLength(1);
  expect(fixture.state.posts[0]!.stockNumber).toBe(generatedLot);
  expect(fixture.state.posts[0]).toMatchObject({
    cylinders: 4,
    engineCode: "N46",
    mileageKm: null,
    transmission: null,
    fuelType: null,
    ownerReportedIssues:
      "AC not working. Owner reports a leak. Diagnosis and repair required.",
  });
  expect(fixture.state.posts[0]).not.toHaveProperty("priceKobo");
});

test("text file intake preserves existing fields and imports explicit features", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const fixture = await workVehicleCreateFixture(page);
  await page.goto("/admin/vehicles/new");
  await page.getByLabel("Make", { exact: true }).fill("Existing make");
  await page.getByText("Import vehicle details and photos", { exact: true }).click();
  await page.getByLabel("Choose a text file (replaces the text below)").setInputFiles({
    name: "vehicle.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "Make: Genesis\nModel: G70\nYear: 2019\nFeatures:\n- Sunroof\n- Audio, navigation\nprivate-source-only",
    ),
  });
  await expect(page.getByLabel("Vehicle details", { exact: true })).toHaveValue(
    /Genesis/,
  );
  await page
    .getByLabel("Vehicle details", { exact: true })
    .fill(
      (await page.getByLabel("Vehicle details", { exact: true }).inputValue()) +
        "\nprivate-typed-source",
    );
  await page.getByRole("button", { name: "Fill empty fields" }).click();
  await expect(page.getByLabel("Make", { exact: true })).toHaveValue("Existing make");
  await expect(page.getByLabel("Model", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Model year", { exact: true })).toHaveValue("");
  await expect(
    page.getByRole("status").filter({ hasText: "Conflicting details were skipped" }),
  ).toBeVisible();
  await page.getByLabel("Make", { exact: true }).fill("Genesis");
  await page.getByRole("button", { name: "Fill empty fields" }).click();
  await expect(page.getByLabel("Model", { exact: true })).toHaveValue("G70");
  await expect(page.getByLabel("Model year", { exact: true })).toHaveValue("2019");
  await expect(
    page.getByRole("group", { name: "Additional features (optional)" }),
  ).toContainText("2 of 40 features");
  await expect(page.getByLabel("Feature 2", { exact: true })).toHaveValue(
    "Audio, navigation",
  );
  expect(fixture.state.posts).toHaveLength(0);
  expect(
    await page.evaluate(() =>
      Object.values(sessionStorage).some(
        (value) =>
          value.includes("private-source-only") || value.includes("private-typed-source"),
      ),
    ),
  ).toBe(false);
});
test("unstructured owner description suggests only recognisable supplied details", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const fixture = await workVehicleCreateFixture(page);
  await page.goto("/admin/vehicles/new");
  await page.getByText("Import vehicle details and photos", { exact: true }).click();
  await page
    .getByLabel("Vehicle details", { exact: true })
    .fill("Genesis Advance 2019\nHatchback\nLane assist\n360 camera");
  await page.getByRole("button", { name: "Fill empty fields" }).click();
  await expect(page.getByLabel("Make", { exact: true })).toHaveValue("Genesis");
  await expect(page.getByLabel("Model year", { exact: true })).toHaveValue("2019");
  await expect(page.getByLabel("Model", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Body type (optional)")).toHaveValue("HATCHBACK");
  await expect(page.getByLabel("Feature 1", { exact: true })).toHaveValue("Lane assist");
  await expect(page.getByLabel("Feature 2", { exact: true })).toHaveValue("360 camera");
  expect(fixture.state.posts).toHaveLength(0);
});
test("a WhatsApp text export suggests one vehicle without saving sender information", async ({
  page,
}) => {
  const fixture = await workVehicleCreateFixture(page);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/admin/vehicles/new");
  await page.getByText("Import vehicle details and photos", { exact: true }).click();
  await page.getByLabel("Choose a text file (replaces the text below)").setInputFiles({
    name: "vehicle-message.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "[02/12/2026, 10:22:33] Synthetic Sender: Genesis Advance 2019\n02/12/26, 10:23 AM - Synthetic Sender: Model: G70\n02/12/26, 10:24 AM - Synthetic Sender: Lane assist\n02/12/26, 10:25 AM - Synthetic Sender: Mileage: 35,000 km\n02/12/26, 10:26 AM - Synthetic Sender: VIN: 1HGCM82633A004352",
    ),
  });
  await expect(page.getByLabel("Vehicle details", { exact: true })).toHaveValue(
    /Synthetic Sender/,
  );
  await page.getByRole("button", { name: "Fill empty fields" }).click();
  await expect(page.getByLabel("Make", { exact: true })).toHaveValue("Genesis");
  await expect(page.getByLabel("Model", { exact: true })).toHaveValue("G70");
  await expect(page.getByLabel("Model year", { exact: true })).toHaveValue("2019");
  await expect(page.getByLabel("Feature 1", { exact: true })).toHaveValue("Lane assist");
  await expect(page.getByLabel("Mileage (optional, km)")).toHaveValue("35000");
  await expect(page.getByLabel("VIN (optional)")).toHaveValue("1HGCM82633A004352");
  expect(
    await page.evaluate(() =>
      Object.values(sessionStorage).some((value) => value.includes("Synthetic Sender")),
    ),
  ).toBe(false);
  expect(fixture.state.posts).toHaveLength(0);
});
test("a vehicle folder carries selected photos to the confirmed stock record", async ({
  page,
}) => {
  const folder = mkdtempSync(join(tmpdir(), "aat-vehicle-intake-"));
  const message = join(folder, "details.txt");
  const photo = join(folder, "front.jpg");
  writeFileSync(
    message,
    "Stock number: FOLDER-001\nMake: Genesis\nModel: G70\nYear: 2019",
  );
  writeFileSync(photo, readFileSync("public/images/workshop/workshop-hero-05.jpg"));
  try {
    const fixture = await workVehicleCreateFixture(page);
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto("/admin/vehicles/new");
    await page
      .getByLabel("Workshop branch", { exact: true })
      .selectOption(bookingId(101));
    await page.getByText("Import vehicle details and photos", { exact: true }).click();
    const source = page.getByLabel("Vehicle details", { exact: true });
    await source.fill("Existing notes");
    const picker = page.getByLabel("Choose a vehicle folder");
    await expect(picker).toHaveJSProperty("webkitdirectory", true);
    await picker.setInputFiles(folder);
    await expect(page.getByText("1 photo selected.", { exact: false })).toBeVisible();
    const selectedPhotos = page.getByRole("list", {
      name: "Photos selected for this vehicle",
    });
    await expect(selectedPhotos).toContainText("front.jpg");
    const preview = selectedPhotos.getByRole("img", { name: "Preview of front.jpg" });
    await expect(preview).toBeVisible();
    await expect
      .poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
    await selectedPhotos
      .getByRole("button", { name: "Remove front.jpg from selected photos" })
      .click();
    await expect(selectedPhotos).toHaveCount(0);
    await picker.setInputFiles(folder);
    await expect(selectedPhotos).toContainText("front.jpg");
    await expect(source).toHaveValue("Existing notes");
    await page.getByRole("button", { name: "Use selected folder text" }).click();
    if (process.env.VEHICLE_IMPORT_SCREENSHOT) {
      await page.getByLabel("Vehicle details", { exact: true }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: process.env.VEHICLE_IMPORT_SCREENSHOT });
    }
    await expect(page.getByLabel("Vehicle details", { exact: true })).toHaveValue(
      /FOLDER-001/,
    );
    await expect(page.getByLabel("Make", { exact: true })).toHaveValue("Genesis");
    await page.getByRole("button", { name: "Fill empty fields" }).click();
    await page.getByRole("button", { name: "Review new vehicle", exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText("1 to review after saving");
    expect(fixture.state.posts).toHaveLength(0);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm change" })
      .click();
    await expect(page).toHaveURL(
      new RegExp(`/admin/vehicles/${bookingId(9000)}#vehicle-photos$`),
      { timeout: 45000 },
    );
    await expect(
      page.getByText("Photos selected during creation are ready to review.", {
        exact: false,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Photos waiting to be attached" }),
    ).toContainText("front.jpg");
    expect(fixture.state.posts).toHaveLength(1);
  } finally {
    unlinkSync(photo);
    unlinkSync(message);
    rmdirSync(folder);
  }
});
test("a conflicting vehicle folder keeps the original photo selection", async ({
  page,
}) => {
  const root = mkdtempSync(join(tmpdir(), "aat-folder-conflict-"));
  const first = join(root, "first"),
    second = join(root, "second");
  mkdirSync(first);
  mkdirSync(second);
  const paths = [
    join(first, "details.txt"),
    join(first, "first.jpg"),
    join(second, "details.txt"),
    join(second, "second.jpg"),
  ];
  writeFileSync(
    paths[0],
    "Stock number: SAME-001\nMake: Toyota\nModel: Camry\nYear: 2022",
  );
  writeFileSync(paths[1], "first image");
  writeFileSync(paths[2], "Make: Honda\nModel: Civic\nYear: 2020");
  writeFileSync(paths[3], "second image");
  try {
    const fixture = await workVehicleCreateFixture(page);
    await page.goto("/admin/vehicles/new");
    await page
      .getByLabel("Workshop branch", { exact: true })
      .selectOption(bookingId(101));
    await page.getByText("Import vehicle details and photos", { exact: true }).click();
    const picker = page.getByLabel("Choose a vehicle folder");
    await picker.setInputFiles(first);
    await expect(page.getByLabel("Make", { exact: true })).toHaveValue("Toyota");
    await picker.setInputFiles(second);
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: "The folder describes a different vehicle" }),
    ).toBeVisible();
    await expect(page.getByLabel("Make", { exact: true })).toHaveValue("Toyota");
    await page.getByRole("button", { name: "Review new vehicle", exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText("1 to review after saving");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm change" })
      .click();
    await expect(
      page.getByRole("list", { name: "Photos waiting to be attached" }),
    ).toContainText("first.jpg", { timeout: 45000 });
    await expect(
      page.getByRole("list", { name: "Photos waiting to be attached" }),
    ).not.toContainText("second.jpg");
    expect(fixture.state.posts).toHaveLength(1);
  } finally {
    for (const file of paths) unlinkSync(file);
    rmdirSync(first);
    rmdirSync(second);
    rmdirSync(root);
  }
});

test("a folder containing several vehicles requires a single folder choice", async ({
  page,
}) => {
  const root = mkdtempSync(join(tmpdir(), "aat-multiple-vehicles-"));
  const first = join(root, "first-car"),
    second = join(root, "second-car");
  mkdirSync(first);
  mkdirSync(second);
  const firstText = join(first, "details.txt"),
    secondText = join(second, "details.txt");
  const firstPhoto = join(first, "first.jpg"),
    secondPhoto = join(second, "second.jpg");
  writeFileSync(firstText, "Make: Genesis\nModel: G70\nYear: 2019");
  writeFileSync(secondText, "Make: Toyota\nModel: Camry\nYear: 2020");
  writeFileSync(firstPhoto, "photo 1");
  writeFileSync(secondPhoto, "photo 2");
  try {
    await page.setViewportSize({ width: 375, height: 900 });
    const fixture = await workVehicleCreateFixture(page);
    await page.goto("/admin/vehicles/new");
    await page.getByText("Import vehicle details and photos", { exact: true }).click();
    await page.getByLabel("Choose a vehicle folder").setInputFiles(root);
    await expect(
      page.getByRole("list", { name: "Vehicle folder previews" }),
    ).toContainText("2019 Genesis G70");
    await expect(
      page.getByRole("list", { name: "Vehicle folder previews" }),
    ).toContainText("2020 Toyota Camry");
    await page
      .getByLabel("Workshop branch", { exact: true })
      .selectOption(bookingId(101));
    for (const name of ["first-car", "second-car"]) {
      const card = page.getByRole("group", { name: `${name} · 1 photo` });
      await expect(card.getByLabel(`Lot number for ${name}`)).toHaveValue(
        /^LOT-[0-9A-F-]{36}$/,
      );
      await card.getByLabel(`Condition for ${name}`).selectOption("USED");
      await card
        .getByRole("checkbox", {
          name: "I reviewed this vehicle and the suggested details.",
        })
        .check();
    }
    await page.getByRole("button", { name: "Check batch details" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "2 vehicles passed validation" }),
    ).toBeVisible();
    if (process.env.VEHICLE_BATCH_SCREENSHOT) {
      await page
        .getByRole("heading", { name: "Review vehicle folders" })
        .scrollIntoViewIfNeeded();
      await page.screenshot({ path: process.env.VEHICLE_BATCH_SCREENSHOT });
    }
    expect(fixture.state.posts).toHaveLength(0);
    await expect(page.getByLabel("Make", { exact: true })).toHaveValue("");
    await expect(
      page.getByRole("button", { name: "Use this vehicle folder" }),
    ).toBeDisabled();
    await page
      .getByLabel("Choose one vehicle folder")
      .selectOption({ label: "second-car (2 files)" });
    await page.getByRole("button", { name: "Use this vehicle folder" }).click();
    await expect(page.getByLabel("Make", { exact: true })).toHaveValue("Toyota");
    await expect(page.getByLabel("Model", { exact: true })).toHaveValue("Camry");
    await expect(page.getByText("1 photo selected.", { exact: false })).toBeVisible();
    await page.getByLabel("Choose a vehicle folder").setInputFiles(root);
    await expect(
      page.getByRole("list", { name: "Vehicle folder previews" }),
    ).toContainText("2019 Genesis G70");
    await expect(
      page.getByRole("list", { name: "Vehicle folder previews" }),
    ).toContainText("2020 Toyota Camry");
    await page.getByLabel("Choose one vehicle folder").selectOption("all");
    await page.getByRole("button", { name: "Use this vehicle folder" }).click();
    await expect(page.getByText("2 photos selected.", { exact: false })).toBeVisible();
    await expect(page.getByLabel("Make", { exact: true })).toHaveValue("Toyota");
    expect(fixture.state.posts).toHaveLength(0);
  } finally {
    for (const path of [firstText, secondText, firstPhoto, secondPhoto]) unlinkSync(path);
    rmdirSync(first);
    rmdirSync(second);
    rmdirSync(root);
  }
});
test("an uncertain vehicle save does not hand off photos to a record", async ({
  page,
}) => {
  const folder = mkdtempSync(join(tmpdir(), "aat-vehicle-uncertain-"));
  const message = join(folder, "details.txt");
  const photo = join(folder, "front.jpg");
  writeFileSync(
    message,
    "Stock number: FOLDER-LOST\nMake: Genesis\nModel: G70\nYear: 2019",
  );
  writeFileSync(photo, "synthetic photo");
  try {
    const fixture = await workVehicleCreateFixture(page);
    fixture.state.mode = "lost";
    await page.goto("/admin/vehicles/new");
    await page
      .getByLabel("Workshop branch", { exact: true })
      .selectOption(bookingId(101));
    await page.getByText("Import vehicle details and photos", { exact: true }).click();
    await page.getByLabel("Choose a vehicle folder").setInputFiles(folder);
    await expect(page.getByLabel("Make", { exact: true })).toHaveValue("Genesis");
    await page.getByRole("button", { name: "Review new vehicle", exact: true }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm change" })
      .click();
    const pending = await page.evaluate(() => {
      const key = Object.keys(sessionStorage).find((item) =>
        item.startsWith("aat:stock-create:v1:"),
      );
      return key ? JSON.parse(sessionStorage.getItem(key) ?? "null") : null;
    });
    expect(pending.kind).toBe("pending");
    expect(fixture.state.idempotencyKeys).toEqual([pending.token]);
    await expect(
      page.getByRole("dialog").getByRole("button", { name: "Close & review record" }),
    ).toBeVisible();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Close & review record" })
      .click();
    await page.goto(`/admin/vehicles/${bookingId(9000)}#vehicle-photos`);
    await expect(page.getByRole("heading", { name: "Vehicle photos" })).toBeVisible();
    await expect(
      page.getByText("Photos selected during creation are ready to review.", {
        exact: false,
      }),
    ).toHaveCount(0);
    expect(fixture.state.posts).toHaveLength(1);
  } finally {
    unlinkSync(photo);
    unlinkSync(message);
    rmdirSync(folder);
  }
});
for (const width of [390, 1440])
  test(`saved draft preview and owner-note correction at ${width}px`, async ({
    page,
  }) => {
    const fixture = await workVehicleDetailFixture(page);
    fixture.detail.record.ownerReportedCondition =
      "Owner describes the cabin as excellent.";
    fixture.detail.record.ownerReportedIssues =
      "AC not working. Owner reports a leak. Diagnosis and repair required.";
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(`/admin/vehicles/${bookingId(7000)}`);
    await page.getByText("Preview listing content", { exact: true }).first().click();
    const preview = page
      .locator("details")
      .filter({ has: page.locator("summary", { hasText: "Preview listing content" }) })
      .first();
    await expect(preview).toContainText("AC not working");
    await expect(preview.locator("img").first()).toHaveAttribute(
      "src",
      /\/staff\/vehicles\/.*\/content/,
    );
    await page.getByText("Edit vehicle specifications", { exact: true }).click();
    await page
      .getByLabel("Owner-reported known issues (optional)")
      .fill("Owner correction: AC still not working; diagnosis pending.");
    await page
      .getByRole("button", { name: "Review vehicle changes", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toContainText(
      "Owner correction: AC still not working",
    );
    await page.getByRole("button", { name: "Confirm change", exact: true }).click();
    await expect.poll(() => fixture.detail.writes.length).toBe(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    ).toBe(true);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
