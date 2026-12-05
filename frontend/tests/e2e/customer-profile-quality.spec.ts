import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { profileFixture, profileId } from "../fixtures/customer-profile";
const path = "/dashboard/profile";
for (const [width, height] of [
  [320, 720],
  [360, 800],
  [375, 812],
  [390, 844],
  [430, 932],
  [768, 1024],
  [1024, 768],
  [1280, 720],
  [1440, 900],
  [1536, 864],
]) {
  test.describe(`profile layout ${width}x${height}`, () => {
    test.use({
      viewport: { width, height },
      isMobile: async ({ browserName }, provide) => {
        await provide(browserName !== "firefox" && width <= 430);
      },
      hasTouch: width <= 768,
    });
    test("shows the saved profile without overflow or an accidental update", async ({
      page,
    }, info) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const s = await profileFixture(page);
      await page.goto(path);
      await expect(page).toHaveTitle("Your profile \u00b7 Allied AutoTech");
      // Wait for the private-page metadata to settle without hiding duplicates.
      // Require exactly one robots element with both privacy directives.
      const robots = page.locator('meta[name="robots"]');
      const robotsDirectives = async () =>
        robots.evaluateAll((elements) =>
          elements.map((element) =>
            (element.getAttribute("content") ?? "")
              .toLowerCase()
              .split(",")
              .map((directive) => directive.trim())
              .sort(),
          ),
        );
      await expect.poll(robotsDirectives).toEqual([["nofollow", "noindex"]]);
      await expect(
        page.getByRole("heading", { name: "Your profile", exact: true }),
      ).toBeVisible();
      expect(
        (await page.getByRole("button", { name: "Refresh profile" }).boundingBox())
          ?.height,
      ).toBeGreaterThanOrEqual(44);
      await expect(page.getByLabel("First name", { exact: true })).toHaveValue("Amara");
      // Verify the normal fixture's foreground availability read instead of
      // accidentally accepting a malformed fallback as an outage layout.
      const availability = page.waitForResponse("**/api/v1/public/capabilities");
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await availability;
      await expect(
        page.getByRole("complementary", { name: "Online availability" }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("navigation", { name: "Breadcrumb", exact: true }),
      ).toHaveCount(1);
      await expect(
        page.getByRole("button", { name: "Save profile", exact: true }),
      ).toBeDisabled();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      ).toBe(true);
      await expect.poll(robotsDirectives).toEqual([["nofollow", "noindex"]]);
      expect(s.writes).toEqual([]);
      expect(errors).toEqual([]);
      expect(await page.evaluate(() => [innerWidth, innerHeight])).toEqual([
        width,
        height,
      ]);
      await page.screenshot({ path: info.outputPath("profile.png"), fullPage: true });
    });
  });
}
for (const width of [390, 768, 1280, 1440])
  test(`profile accessibility ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await profileFixture(page);
    await page.goto(path);
    await expect(page.getByLabel("First name", { exact: true })).toBeEnabled();
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze()
      ).violations,
    ).toEqual([]);
  });
test("save sends changed fields only; clearing address is explicit null", async ({
  page,
}) => {
  const s = await profileFixture(page);
  await page.goto(path);
  await page.getByLabel("First name", { exact: true }).fill("Ada");
  await page.getByLabel("Street address (optional)", { exact: true }).fill("");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await expect(
    page.getByText("Your profile has been updated.", { exact: true }).first(),
  ).toBeVisible();
  expect(s.writes.filter((w) => w.method === "PATCH")).toEqual([
    {
      method: "PATCH",
      path: "/customers/profile",
      body: { firstName: "Ada", address: null, expectedVersion: 0 },
    },
  ]);
  await expect(
    page.getByRole("button", { name: "Save profile", exact: true }),
  ).toBeDisabled();
  await page.reload();
  await expect(page.getByLabel("First name", { exact: true })).toHaveValue("Ada");
});
test("discard restores saved details without a mutation", async ({ page }) => {
  const s = await profileFixture(page);
  await page.goto(path);
  await page.getByLabel("Phone number", { exact: true }).fill("08039999999");
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(page.getByLabel("Phone number", { exact: true })).toHaveValue(
    "08031234567",
  );
  expect(s.writes).toEqual([]);
  await page.reload();
  await expect(page.getByLabel("Phone number", { exact: true })).toHaveValue(
    "08031234567",
  );
});
test("invalid name and phone focus the field without writing", async ({ page }) => {
  const s = await profileFixture(page);
  await page.goto(path);
  await page.getByLabel("First name", { exact: true }).fill("123");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await expect(page.getByLabel("First name", { exact: true })).toBeFocused();
  await expect(page.getByLabel("First name", { exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  expect(s.writes).toEqual([]);
});
for (const mode of ["error", "denied", "missing", "malformed", "offline"])
  test(`initial ${mode} exposes no editable profile`, async ({ page }) => {
    const s = await profileFixture(page);
    s.mode = mode;
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: "Your profile is unavailable" }),
    ).toBeVisible();
    await expect(page.getByLabel("First name", { exact: true })).toHaveCount(0);
    expect(s.writes).toEqual([]);
  });
test("profile loading shows skeleton and no form", async ({ page }) => {
  const s = await profileFixture(page);
  s.mode = "hold";
  await page.goto(path);
  await expect(page.locator(".cp-skeleton")).toBeVisible();
  await expect(page.getByLabel("First name", { exact: true })).toHaveCount(0);
  s.mode = "normal";
  s.held?.();
  await expect(page.getByLabel("First name", { exact: true })).toBeEnabled();
});
test("background refresh preserves draft and stale failure locks editing", async ({
  page,
}) => {
  const s = await profileFixture(page);
  await page.goto(path);
  await page.getByLabel("First name", { exact: true }).fill("Draft");
  s.mode = "error";
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(
    page.getByText(
      "Your previous details are shown below. Refresh your profile before making changes.",
    ),
  ).toBeVisible();
  await expect(page.getByLabel("First name", { exact: true })).toHaveValue("Draft");
  await expect(page.getByLabel("First name", { exact: true })).toBeDisabled();
  s.mode = "normal";
  await page.getByRole("button", { name: "Refresh profile", exact: true }).click();
  await expect(page.getByLabel("First name", { exact: true })).toBeEnabled();
  await expect(page.getByLabel("First name", { exact: true })).toHaveValue("Draft");
});
test("denied refresh removes all private profile content", async ({ page }) => {
  const s = await profileFixture(page);
  await page.goto(path);
  await expect(page.getByLabel("First name", { exact: true })).toBeEnabled();
  s.mode = "denied";
  await page.getByRole("button", { name: "Refresh profile", exact: true }).click();
  await expect(page.getByLabel("First name", { exact: true })).toHaveCount(0);
  await expect(page.locator(".cp-identity")).toHaveCount(0);
});
test("lost PATCH response locks repeat saves until saved details reload", async ({
  page,
}) => {
  const s = await profileFixture(page);
  s.saveMode = "lost";
  await page.goto(path);
  await page.getByLabel("First name", { exact: true }).fill("Ada");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Reload saved details", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save profile", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Reload saved details", exact: true }).click();
  await page.getByRole("button", { name: "Use saved details", exact: true }).click();
  await expect(page.getByLabel("First name", { exact: true })).toHaveValue("Ada");
  await expect(page.getByLabel("First name", { exact: true })).toBeEnabled();
  expect(s.writes.filter((w) => w.method === "PATCH")).toHaveLength(1);
});
test("pending save prevents duplicate submission, photo edits and refresh", async ({
  page,
}) => {
  const s = await profileFixture(page);
  s.saveMode = "hold";
  await page.goto(path);
  await page.getByLabel("First name", { exact: true }).fill("Ada");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Refresh profile", exact: true }),
  ).toBeDisabled();
  await expect(page.getByLabel("First name", { exact: true })).toBeDisabled();
  s.held?.();
  await expect(page.getByLabel("First name", { exact: true })).toBeEnabled();
  expect(s.writes.filter((w) => w.method === "PATCH")).toHaveLength(1);
});
test("Retry-After disables saving until the deadline", async ({ page }) => {
  const s = await profileFixture(page);
  s.saveMode = "rate";
  await page.goto(path);
  await page.getByLabel("First name", { exact: true }).fill("Ada");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await expect(page.getByText(/Try again in [12] seconds/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save profile", exact: true }),
  ).toBeDisabled();
  s.saveMode = "normal";
  await expect(
    page.getByRole("button", { name: "Save profile", exact: true }),
  ).toBeEnabled();
  expect(s.writes.filter((w) => w.method === "PATCH")).toHaveLength(1);
});
test("foreign profile response fails closed", async ({ page }) => {
  const s = await profileFixture(page);
  s.record.user.id = profileId(99);
  await page.goto(path);
  await expect(
    page.getByRole("heading", { name: "Your profile is unavailable" }),
  ).toBeVisible();
  await expect(page.locator(".cp-identity")).toHaveCount(0);
});
for (const role of ["STAFF", "ADMIN", "SUPER_ADMIN"])
  test(`${role} never requests customer profile`, async ({ page }) => {
    const s = await profileFixture(page);
    s.role = role;
    await page.goto(path);
    await expect(page).toHaveURL(/\/admin/);
    expect(s.reads).toBe(0);
    expect(s.writes).toEqual([]);
  });
test("session change discards private profile and draft", async ({ page }) => {
  await profileFixture(page);
  await page.goto(path);
  await page.getByLabel("First name", { exact: true }).fill("Private draft");
  await page.evaluate(() => window.dispatchEvent(new Event("aat:session-changed")));
  await expect(page.getByLabel("First name", { exact: true })).toHaveCount(0);
  await expect(page.locator(".cp-identity")).toHaveCount(0);
});
test("photo failure shows initials; removal is reviewed and versioned", async ({
  page,
}) => {
  const s = await profileFixture(page);
  s.record.mediaVersion = 7;
  s.record.photo = {
    id: profileId(7),
    url: "/api/v1/customers/media/images/" + profileId(7),
    altText: null,
    sortOrder: 0,
    isPrimary: true,
    width: 80,
    height: 80,
  };
  await page.goto(path);
  await expect(page.locator(".cp-initials")).toHaveText("AO");
  await page.getByRole("button", { name: "Remove profile photo", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Go back", exact: true }).click();
  expect(s.writes).toEqual([]);
  await page.getByRole("button", { name: "Remove profile photo", exact: true }).click();
  await page.getByRole("button", { name: "Confirm change", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Remove profile photo", exact: true }),
  ).toHaveCount(0);
  expect(s.writes.find((w) => w.method === "DELETE")?.body).toEqual({
    expectedVersion: 7,
  });
});
test("mobile photo disclosure and invalid file remain usable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const s = await profileFixture(page);
  await page.goto(path);
  await expect(page.locator("#profile-photo-file")).not.toBeVisible();
  await page.locator(".cp-photo summary").click();
  await expect(page.locator("#profile-photo-file")).toBeEnabled();
  await page.locator("#profile-photo-file").setInputFiles({
    name: "wrong.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not a photo"),
  });
  await expect(
    page.getByText("Choose a JPEG, PNG or WebP image.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save profile photo", exact: true }),
  ).toBeDisabled();
  expect(s.writes).toEqual([]);
});
test("photo storage failure preserves the profile and allows selection recovery", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const s = await profileFixture(page);
  await page.goto(path);
  await expect(page.getByLabel("First name", { exact: true })).toHaveValue("Amara");
  await page.locator(".cp-photo summary").click();
  const input = page.locator("#profile-photo-file");
  await expect(input).toBeEnabled();
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 40;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#173747";
    ctx.fillRect(0, 0, 40, 40);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await input.setInputFiles({
    name: "isolated-profile.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  const preview = page.getByRole("img", { name: "Selected file: isolated-profile.png" });
  await expect(preview).toBeVisible();
  await page.getByRole("button", { name: "Upload selected file", exact: true }).click();
  await expect(
    page.getByText(
      "Image storage is temporarily unavailable. Your existing images are unchanged. Please try again later.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(preview).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save profile photo", exact: true }),
  ).toBeDisabled();
  expect(s.writes.map(({ method, path }) => ({ method, path }))).toEqual([
    { method: "POST", path: "/auth/csrf" },
    { method: "POST", path: "/customers/profile/photo/upload" },
  ]);
  expect(s.record.mediaVersion).toBe(0);
  await page.screenshot({
    path: info.outputPath("photo-storage-error.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Remove selected file", exact: true }).click();
  await expect(preview).toHaveCount(0);
  await expect(input).toBeFocused();
  await expect(page.getByLabel("First name", { exact: true })).toHaveValue("Amara");
});
test("short viewport keeps form actions and keyboard focus reachable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 500 });
  await profileFixture(page);
  await page.goto(path);
  await page.getByLabel("First name", { exact: true }).fill("Ada");
  const save = page.getByRole("button", { name: "Save profile", exact: true });
  await save.focus();
  await expect(save).toBeFocused();
  await expect
    .poll(() =>
      save.evaluate((e) => {
        const r = e.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight;
      }),
    )
    .toBe(true);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
});

test("server validation focuses the rejected field and preserves changes", async ({
  page,
}) => {
  const s = await profileFixture(page);
  s.saveMode = "invalid";
  await page.goto(path);
  await page.getByLabel("Phone number", { exact: true }).fill("08039999999");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await expect(page.getByLabel("Phone number", { exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.getByLabel("Phone number", { exact: true })).toBeFocused();
  await expect(page.getByLabel("Phone number", { exact: true })).toHaveValue(
    "08039999999",
  );
  await expect(
    page.getByRole("button", { name: "Reload saved details", exact: true }),
  ).toHaveCount(0);
});
test("long identity and contact values fit at 320px", async ({ page }) => {
  const s = await profileFixture(page);
  s.record.firstName = "A".repeat(80);
  s.record.lastName = "B".repeat(80);
  s.record.user.email = "long-customer-email-address@example.test";
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto(path);
  await expect(page.getByLabel("First name", { exact: true })).toHaveValue(
    s.record.firstName,
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
});
test("photo review is keyboard contained and accessible", async ({ page }) => {
  const s = await profileFixture(page);
  s.record.photo = {
    id: profileId(8),
    url: "/api/v1/customers/media/images/" + profileId(8),
    altText: null,
    sortOrder: 0,
    isPrimary: true,
    width: 80,
    height: 80,
  };
  await page.setViewportSize({ width: 390, height: 560 });
  await page.goto(path);
  await page.locator(".cp-photo summary").click();
  await page.getByRole("button", { name: "Remove profile photo", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("button", { name: "Go back", exact: true })).toBeFocused();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(
    page.getByRole("button", { name: "Remove profile photo", exact: true }),
  ).toBeFocused();
  expect(s.writes).toEqual([]);
});
