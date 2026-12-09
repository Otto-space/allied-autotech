import {
  readFileSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  unlinkSync,
  rmdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { bookingId, workVehicleDetailFixture } from "../fixtures/work-vehicle-detail";

test("selects, previews, reorders and removes photos without attaching them", async ({
  page,
}) => {
  const fixture = await workVehicleDetailFixture(page);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`/admin/vehicles/${bookingId(7000)}`);
  await page.getByText("Add several vehicle photos", { exact: true }).click();
  await page.getByLabel("Choose vehicle photos").setInputFiles([
    {
      name: "front.jpg",
      mimeType: "image/jpeg",
      buffer: readFileSync("public/images/workshop/workshop-hero-05.jpg"),
    },
    { name: "rear.png", mimeType: "image/png", buffer: Buffer.from("rear") },
  ]);
  await expect(page.getByText("2 photos waiting.")).toBeVisible();
  if (process.env.PHOTO_QUEUE_SCREENSHOT) {
    await page.getByLabel("Description for front.jpg").scrollIntoViewIfNeeded();
    await page.screenshot({ path: process.env.PHOTO_QUEUE_SCREENSHOT });
  }
  await expect(page.getByRole("button", { name: "Edit photo 1" })).toBeDisabled();
  await expect(
    page.getByRole("img", { name: "Selected photo: front.jpg" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Move rear.png earlier" }).click();
  await expect(
    page
      .getByRole("list", { name: "Photos waiting to be attached" })
      .locator("li")
      .first(),
  ).toContainText("rear.png");
  await expect(page.getByLabel("Description for rear.png")).toBeVisible();
  await page.getByRole("button", { name: "Remove rear.png from photo queue" }).click();
  await page.getByRole("button", { name: "Remove front.jpg from photo queue" }).click();
  await expect(page.getByRole("button", { name: "Edit photo 1" })).toBeEnabled();
  expect(fixture.detail.writes).toHaveLength(0);
});

test("rejects unsupported files without changing the queue", async ({ page }) => {
  const fixture = await workVehicleDetailFixture(page);
  await page.goto(`/admin/vehicles/${bookingId(7000)}`);
  await page.getByText("Add several vehicle photos", { exact: true }).click();
  await page.getByLabel("Choose vehicle photos").setInputFiles([
    {
      name: "notes.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("not image"),
    },
  ]);
  await expect(
    page.getByRole("alert").filter({ hasText: "Choose a JPEG, PNG or WebP image." }),
  ).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Photos waiting to be attached" }),
  ).toHaveCount(0);
  expect(fixture.detail.writes).toHaveLength(0);
});

test("selects a mixed folder and keeps same-named photos from separate subfolders distinct", async ({
  page,
}) => {
  const folder = mkdtempSync(join(tmpdir(), "aat-photo-folder-"));
  const nested = join(folder, "interior");
  mkdirSync(nested);
  const rootPhoto = join(folder, "same.jpg");
  const nestedPhoto = join(nested, "same.jpg");
  const notes = join(folder, "notes.txt");
  writeFileSync(rootPhoto, "front");
  writeFileSync(nestedPhoto, "inside");
  writeFileSync(notes, "do not import");
  try {
    const { fixture, attempts, receipts, uploads } = await mockPhotoStorage(page, false);
    await page.goto(`/admin/vehicles/${bookingId(7000)}`);
    await page.getByText("Add several vehicle photos", { exact: true }).click();
    const picker = page.getByLabel("Choose a photo folder");
    await expect(picker).toHaveJSProperty("webkitdirectory", true);
    await picker.setInputFiles(folder);
    await expect(page.getByText("2 photos waiting.")).toBeVisible();
    await expect(
      page.getByText("1 unsupported file was skipped.", { exact: false }),
    ).toBeVisible();
    await expect(page.getByLabel(/Description for .*same\.jpg/)).toHaveCount(2);
    await expect(page.getByLabel(/Description for .*interior\/same\.jpg/)).toBeVisible();
    expect(fixture.detail.writes).toHaveLength(0);
    expect(attempts).toHaveLength(0);
    await page.getByRole("button", { name: "Prepare photos" }).click();
    await expect(
      page.getByText("Photos prepared. Review the details before attaching them."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Review all photos" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm change" })
      .click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    expect(receipts.size).toBe(2);
    expect(JSON.stringify([...uploads, ...attempts])).not.toContain(basename(folder));
    expect(JSON.stringify([...uploads, ...attempts])).not.toContain("interior/same.jpg");
  } finally {
    unlinkSync(notes);
    unlinkSync(nestedPhoto);
    unlinkSync(rootPhoto);
    rmdirSync(nested);
    rmdirSync(folder);
  }
});
async function mockPhotoStorage(
  page: Page,
  loseSecondResponse: boolean,
  rejectFirst = false,
  changeSessionAfterFirst = false,
) {
  const fixture = await workVehicleDetailFixture(page);
  const attempts: Record<string, unknown>[] = [];
  const uploads: Record<string, unknown>[] = [];
  const receipts = new Map<string, { version: number }>();
  let issued = 0;
  let lost = false;
  const ok = (data: unknown) => ({
    json: {
      success: true,
      message: "Synthetic",
      data,
      meta: { requestId: "queue-test" },
    },
  });
  await page.route("https://storage.invalid/**", async (route) => {
    await route.fulfill({
      status: 200,
      body: "",
      headers: {
        "access-control-allow-origin": "http://localhost:3101",
        "access-control-allow-methods": "PUT, OPTIONS",
        "access-control-allow-headers": "*",
      },
    });
  });
  await page.route("**/api/v1/staff/vehicles/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "POST" && url.pathname.endsWith("/assets/upload")) {
      const body = request.postDataJSON();
      uploads.push(body);
      return route.fulfill(
        ok({
          assetToken: String(++issued).padStart(43, "x"),
          upload: {
            method: "PUT",
            url: "https://storage.invalid/photo",
            expiresAt: new Date(Date.now() + 300000).toISOString(),
            headers: {
              "content-type": body.mimeType,
              "x-amz-checksum-sha256": Buffer.from(body.checksumSha256, "hex").toString(
                "base64",
              ),
              "x-amz-server-side-encryption": "AES256",
            },
          },
        }),
      );
    }
    if (request.method() === "POST" && url.pathname.endsWith("/images")) {
      const body = request.postDataJSON();
      attempts.push(body);
      if (rejectFirst && attempts.length === 1)
        return route.fulfill({
          status: 409,
          json: { success: false, error: { code: "STALE_VERSION" } },
        });
      const existing = receipts.get(body.assetToken);
      if (existing) return route.fulfill(ok(existing));
      expect(body.expectedVersion).toBe(fixture.detail.record.version);
      fixture.detail.record.version++;
      const receipt = { version: fixture.detail.record.version };
      receipts.set(body.assetToken, receipt);
      const imageId = bookingId(8800 + receipts.size);
      if (body.isPrimary)
        fixture.detail.record.images.forEach((image) => {
          image.isPrimary = false;
        });
      fixture.detail.record.images.push({
        id: imageId,
        url: `/api/v1/staff/vehicles/${bookingId(7000)}/images/${imageId}/content`,
        altText: body.altText,
        sortOrder: body.sortOrder,
        isPrimary: body.isPrimary,
      });
      if (changeSessionAfterFirst && receipts.size === 1) {
        await page.evaluate(() => window.dispatchEvent(new Event("aat:session-changed")));
        await route.fulfill(ok(receipt)).catch(() => undefined);
        return;
      }
      if (loseSecondResponse && receipts.size === 2 && !lost) {
        lost = true;
        return route.abort("failed");
      }
      return route.fulfill(ok(receipt));
    }
    return route.fallback();
  });
  return { fixture, attempts, receipts, uploads };
}

for (const lost of [false, true]) {
  test(
    lost
      ? "retries an interrupted batch without duplicating photos"
      : "attaches a reviewed batch with individual details",
    async ({ page }) => {
      const { attempts, receipts } = await mockPhotoStorage(page, lost);
      await page.goto(`/admin/vehicles/${bookingId(7000)}`);
      await page.getByText("Add several vehicle photos", { exact: true }).click();
      await page.getByLabel("Choose vehicle photos").setInputFiles([
        { name: "front.jpg", mimeType: "image/jpeg", buffer: Buffer.from("front") },
        { name: "rear.jpg", mimeType: "image/jpeg", buffer: Buffer.from("rear") },
      ]);
      await page.getByLabel("Description for front.jpg").fill("Front view");
      await page.getByLabel("Description for rear.jpg").fill("Rear view");
      await page.getByLabel("Use rear.jpg as primary").check();
      await page.getByRole("button", { name: "Prepare photos" }).click();
      await expect(
        page.getByText("Photos prepared. Review the details before attaching them."),
      ).toBeVisible();
      await page.getByRole("button", { name: "Review all photos" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText("Front view");
      await expect(dialog).toContainText("Rear view");
      expect(attempts).toHaveLength(0);
      await dialog.getByRole("button", { name: "Confirm change" }).click();
      if (lost) {
        await expect(
          dialog.getByRole("button", { name: "Retry same request" }),
        ).toBeVisible();
        expect(receipts.size).toBe(2);
        await dialog.getByRole("button", { name: "Retry same request" }).click();
      }
      await expect(dialog).not.toBeVisible();
      await expect(
        page.getByRole("list", { name: "Photos waiting to be attached" }),
      ).toHaveCount(0);
      expect(receipts.size).toBe(2);
      expect(attempts.map((item) => item.expectedVersion)).toEqual(
        lost ? [0, 1, 1] : [0, 1],
      );
      expect(attempts[0]).toMatchObject({ altText: "Front view", isPrimary: false });
      expect(attempts[1]).toMatchObject({ altText: "Rear view", isPrimary: true });
      if (lost) expect(attempts[2]).toEqual(attempts[1]);
    },
  );
}

test("a definite first-photo rejection requires fresh preparation", async ({ page }) => {
  const { attempts, receipts } = await mockPhotoStorage(page, false, true);
  await page.goto(`/admin/vehicles/${bookingId(7000)}`);
  await page.getByText("Add several vehicle photos", { exact: true }).click();
  await page
    .getByLabel("Choose vehicle photos")
    .setInputFiles([
      { name: "front.jpg", mimeType: "image/jpeg", buffer: Buffer.from("front") },
    ]);
  await page.getByRole("button", { name: "Prepare photos" }).click();
  await expect(
    page.getByText("Photos prepared. Review the details before attaching them."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Review all photos" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm change" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Go back" }).click();
  await expect(
    page.getByText("Preparation must be repeated before reviewing again."),
  ).toBeVisible();
  expect(receipts.size).toBe(0);
  await page.getByRole("button", { name: "Prepare photos" }).click();
  await expect(
    page.getByText("Photos prepared. Review the details before attaching them."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Review all photos" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm change" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect(receipts.size).toBe(1);
  expect(attempts).toHaveLength(2);
  expect(attempts[1].assetToken).not.toBe(attempts[0].assetToken);
});

test("stops sending photos when the signed-in session changes", async ({ page }) => {
  const { attempts, receipts } = await mockPhotoStorage(page, false, false, true);
  await page.goto(`/admin/vehicles/${bookingId(7000)}`);
  await page.getByText("Add several vehicle photos", { exact: true }).click();
  await page.getByLabel("Choose vehicle photos").setInputFiles([
    { name: "front.jpg", mimeType: "image/jpeg", buffer: Buffer.from("front") },
    { name: "rear.jpg", mimeType: "image/jpeg", buffer: Buffer.from("rear") },
  ]);
  await page.getByRole("button", { name: "Prepare photos" }).click();
  await expect(
    page.getByText("Photos prepared. Review the details before attaching them."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Review all photos" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm change" }).click();
  await expect.poll(() => receipts.size).toBe(1);
  await page.waitForTimeout(500);
  expect(attempts).toHaveLength(1);
});
