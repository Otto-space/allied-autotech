import { test, expect } from "@playwright/test";
import { garageFixture } from "../fixtures/customer-garage";

test("garage suggestions preserve identity and keep pasted source out of drafts", async ({
  page,
}) => {
  const fixture = await garageFixture(page);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/dashboard/vehicles");
  await page.getByRole("button", { name: "Add a vehicle", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Paste vehicle details", { exact: true }).click();
  await dialog.getByLabel("Make (required)").fill("Honda");
  await dialog
    .getByLabel("Vehicle details to review")
    .fill("2018 Toyota Camry\nMileage: 35,000 km\nprivate source marker");
  await dialog.getByRole("button", { name: "Suggest vehicle details" }).click();
  await expect(dialog.getByRole("status")).toContainText("identity differs or conflicts");
  await expect(dialog.getByLabel("Model (required)")).toHaveValue("");
  await dialog.getByLabel("Make (required)").fill("");
  await dialog.getByRole("button", { name: "Suggest vehicle details" }).click();
  await expect(dialog.getByLabel("Make (required)")).toHaveValue("Toyota");
  await expect(dialog.getByLabel("Model (required)")).toHaveValue("Camry");
  await expect(dialog.getByLabel("Year (required)")).toHaveValue("2018");
  await expect(dialog.getByLabel("Mileage in km (optional)")).toHaveValue("35000");
  expect(
    await page.evaluate(() =>
      [...Object.values(sessionStorage), ...Object.values(localStorage)].some((value) =>
        value.includes("private source marker"),
      ),
    ),
  ).toBe(false);
  await dialog.getByRole("button", { name: "Save vehicle" }).click();
  await expect(dialog).toHaveCount(0);
  expect(fixture.writes).toHaveLength(1);
  expect(fixture.writes[0]!.body).toMatchObject({
    make: "Toyota",
    model: "Camry",
    year: 2018,
    mileageKm: 35000,
  });
});
