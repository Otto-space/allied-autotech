import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import {
  photoFixture,
  photoFile,
  photoRoute,
  photoVehicleId,
} from "../fixtures/garage-photos";

test("private garage batch retries an interrupted confirmation without duplicate photos", async ({
  page,
}) => {
  const state = await photoFixture(page);
  let issued = 0;
  await page.route(
    `**/api/v1/customers/vehicles/${photoVehicleId}/assets/upload`,
    (route) => {
      const body = route.request().postDataJSON();
      return route.fulfill({
        json: {
          success: true,
          message: "Synthetic upload",
          meta: { requestId: "test" },
          data: {
            assetToken: String(++issued).padStart(43, "x"),
            upload: {
              method: "PUT",
              url: `https://media.example.test/photo-${issued}`,
              expiresAt: new Date(Date.now() + 300000).toISOString(),
              headers: {
                "content-type": body.mimeType,
                "x-amz-checksum-sha256": Buffer.from(body.checksumSha256, "hex").toString(
                  "base64",
                ),
                "x-amz-server-side-encryption": "AES256",
              },
            },
          },
        },
      });
    },
  );
  await page.route("https://media.example.test/**", (route) =>
    route.fulfill({
      status: route.request().method() === "OPTIONS" ? 204 : 200,
      headers: {
        "access-control-allow-origin": "http://localhost:3101",
        "access-control-allow-methods": "PUT, OPTIONS",
        "access-control-allow-headers": "*",
      },
      body: "",
    }),
  );
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(photoRoute);
  await page.getByLabel("Choose vehicle photos", { exact: true }).setInputFiles([
    { name: "front.webp", mimeType: "image/webp", buffer: readFileSync(photoFile) },
    { name: "rear.webp", mimeType: "image/webp", buffer: readFileSync(photoFile) },
  ]);
  await expect(page.getByRole("list", { name: "Selected garage photos" })).toContainText(
    "rear.webp",
  );
  await expect(
    page.getByRole("button", { name: "Prepare another photo" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Prepare selected photos" }).click();
  await expect(
    page.getByText("Photos prepared. Review before adding them to your private garage."),
  ).toBeVisible();
  expect(state.images).toHaveLength(2);
  await page.getByRole("button", { name: "Review selected photos" }).click();
  await expect(page.getByRole("dialog")).toContainText("These photos are private");
  state.mutation = "lost-response";
  await page.getByRole("dialog").getByRole("button", { name: "Confirm change" }).click();
  await expect(
    page.getByRole("dialog").getByRole("button", { name: "Retry same request" }),
  ).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Retry same request" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => state.images.length).toBe(4);
  const writes = state.writes.filter(
    (write) => write.path.endsWith("/images") && write.method === "POST",
  );
  expect(writes).toHaveLength(3);
  expect(writes[0]!.body).toEqual(writes[1]!.body);
  expect(writes.map((write) => write.body.expectedVersion)).toEqual([2, 2, 3]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
});

test("a changed gallery or session cannot submit an old photo selection", async ({
  page,
}) => {
  const state = await photoFixture(page);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(photoRoute);
  const pick = page.getByLabel("Choose vehicle photos", { exact: true });
  await pick.setInputFiles({
    name: "front.webp",
    mimeType: "image/webp",
    buffer: readFileSync(photoFile),
  });
  if (process.env.GARAGE_BULK_SCREENSHOT) {
    await page
      .getByRole("heading", { name: "Add several photos" })
      .scrollIntoViewIfNeeded();
    await page.screenshot({ path: process.env.GARAGE_BULK_SCREENSHOT });
  }
  state.version++;
  await page.getByRole("button", { name: "Refresh photos" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Your gallery changed" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Prepare selected photos" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Clear selected photos" }).click();
  await pick.setInputFiles({
    name: "front.webp",
    mimeType: "image/webp",
    buffer: readFileSync(photoFile),
  });
  await page.evaluate(() => window.dispatchEvent(new Event("aat:session-changed")));
  await expect(page.getByRole("list", { name: "Selected garage photos" })).toHaveCount(0);
  expect(state.writes).toHaveLength(0);
});
