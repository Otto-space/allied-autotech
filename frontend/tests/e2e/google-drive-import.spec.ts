import { test, expect } from "@playwright/test";
import { workVehicleCreateFixture, bookingId } from "../fixtures/work-vehicle-create";

test("Drive intake preserves draft text until staff explicitly replace it", async ({
  page,
}) => {
  const fixture = await workVehicleCreateFixture(page);
  const downloads: string[] = [];
  await page.route("https://apis.google.com/js/api.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.gapi={load:(_,options)=>{window.google.picker={DocsView:class{setMimeTypes(){return this}setIncludeFolders(){return this}},PickerBuilder:class{addView(){return this}enableFeature(){return this}setOAuthToken(){return this}setDeveloperKey(){return this}setAppId(){return this}setCallback(callback){this.callback=callback;return this}build(){const callback=this.callback;return{setVisible(show){if(show)setTimeout(()=>callback({action:'picked',docs:[{id:'text1',name:'details.txt',mimeType:'text/plain'},{id:'photo1',name:'front.jpg',mimeType:'image/jpeg'}]}),0)},dispose(){}}}},Feature:{MULTISELECT_ENABLED:'multi'},Action:{PICKED:'picked',CANCEL:'cancel'}};options.callback()}}`,
    }),
  );
  await page.route("https://accounts.google.com/gsi/client", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.google={accounts:{oauth2:{initTokenClient(){return {callback(){},requestAccessToken(){this.callback({access_token:'synthetic-token'})}}}}}}`,
    }),
  );
  await page.route("https://www.googleapis.com/drive/v3/files/**", async (route) => {
    if (route.request().method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "http://localhost:3101",
          "access-control-allow-methods": "GET,OPTIONS",
          "access-control-allow-headers": "authorization",
        },
      });
    downloads.push(route.request().headers().authorization ?? "");
    await route.fulfill({
      status: 200,
      headers: { "access-control-allow-origin": "http://localhost:3101" },
      body: route.request().url().includes("text1")
        ? "Stock number: DRIVE-001\nMake: Genesis\nModel: G70\nYear: 2019\nprivate-drive-source"
        : "synthetic photo",
    });
  });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/admin/vehicles");
  await page.getByRole("link", { name: "Add vehicle record" }).click();
  await expect(page).toHaveURL(/\/admin\/vehicles\/new$/);
  await page.getByText("Import vehicle details and photos", { exact: true }).click();
  const source = page.getByLabel("Vehicle details", { exact: true });
  await source.fill("Existing source text");
  await page.getByLabel("Make", { exact: true }).fill("Honda");
  await page.getByRole("button", { name: "Connect to Google Drive" }).click();
  await page.getByRole("button", { name: "Choose from Google Drive" }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "The Drive selection describes a different vehicle" }),
  ).toBeVisible();
  await expect(source).toHaveValue("Existing source text");
  await page.getByLabel("Make", { exact: true }).fill("");
  await page.getByRole("button", { name: "Choose from Google Drive" }).click();
  await expect(
    page.getByRole("button", { name: "Use selected Drive text" }),
  ).toBeVisible();
  await expect(source).toHaveValue("Existing source text");
  await page.getByRole("button", { name: "Use selected Drive text" }).click();
  await expect(page.getByLabel("Make", { exact: true })).toHaveValue("Genesis");
  await expect(page.getByLabel("Model", { exact: true })).toHaveValue("G70");
  expect(downloads).toEqual(Array(4).fill("Bearer synthetic-token"));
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
  ).toContainText("front.jpg");
  expect(fixture.state.posts).toHaveLength(1);
  expect(
    await page.evaluate(() =>
      Object.values(sessionStorage).some(
        (value) =>
          value.includes("private-drive-source") || value.includes("synthetic-token"),
      ),
    ),
  ).toBe(false);
});

test("Drive folder selection creates reviewed vehicles and hands off the right photos", async ({
  page,
}) => {
  const fixture = await workVehicleCreateFixture(page);
  await page.route("https://apis.google.com/js/api.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.gapi={load:(_,options)=>{window.google.picker={DocsView:class{setMimeTypes(){return this}setIncludeFolders(){return this}setSelectFolderEnabled(){return this}},PickerBuilder:class{addView(){return this}enableFeature(){return this}setOAuthToken(){return this}setDeveloperKey(){return this}setAppId(){return this}setCallback(callback){this.callback=callback;return this}build(){const callback=this.callback;return{setVisible(show){if(show)setTimeout(()=>callback({action:'picked',docs:[{id:'root',name:'Cars',mimeType:'application/vnd.google-apps.folder'}]}),0)},dispose(){}}}},Feature:{MULTISELECT_ENABLED:'multi'},Action:{PICKED:'picked',CANCEL:'cancel'}};options.callback()}}`,
    }),
  );
  await page.route("https://accounts.google.com/gsi/client", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.google={accounts:{oauth2:{initTokenClient(options){window.testDriveScope=options.scope;return {callback(){},requestAccessToken(){this.callback({access_token:'synthetic-token'})}}}}}}`,
    }),
  );
  const entries: Record<string, unknown[]> = {
    root: [
      { id: "a", name: "Car A", mimeType: "application/vnd.google-apps.folder" },
      { id: "b", name: "Car B", mimeType: "application/vnd.google-apps.folder" },
    ],
    a: [
      { id: "text_a", name: "details.txt", mimeType: "text/plain", size: "80" },
      { id: "photo_a", name: "front.jpg", mimeType: "image/jpeg", size: "10" },
    ],
    b: [
      { id: "text_b", name: "details.txt", mimeType: "text/plain", size: "80" },
      { id: "photo_b", name: "rear-b.jpg", mimeType: "image/jpeg", size: "10" },
    ],
  };
  await page.route("https://www.googleapis.com/drive/v3/files**", (route) => {
    if (route.request().method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "http://localhost:3101",
          "access-control-allow-methods": "GET,OPTIONS",
          "access-control-allow-headers": "authorization",
        },
      });
    const url = new URL(route.request().url()),
      query = url.searchParams.get("q"),
      id = query?.match(/^'([^']+)'/)?.[1];
    const body = id
      ? JSON.stringify({ files: entries[id] ?? [] })
      : url.pathname.endsWith("text_a")
        ? "Stock number: DRIVE-A\nMake: Toyota\nModel: Camry\nYear: 2022"
        : url.pathname.endsWith("text_b")
          ? "Stock number: DRIVE-B\nMake: Honda\nModel: Civic\nYear: 2020"
          : "photo";
    return route.fulfill({
      status: 200,
      headers: { "access-control-allow-origin": "http://localhost:3101" },
      body,
    });
  });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/admin/vehicles/new");
  await page.getByLabel("Workshop branch", { exact: true }).selectOption(bookingId(101));
  await page.getByText("Import vehicle details and photos", { exact: true }).click();
  await page.getByRole("button", { name: "Connect to Google Drive" }).click();
  await expect(
    page.getByText(/Folder import asks Google for read-only access/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Choose a Google Drive folder" }).click();
  await expect(
    page.getByRole("heading", { name: "Review vehicle folders" }),
  ).toBeVisible();
  await expect(page.getByRole("list", { name: "Vehicle folder previews" })).toContainText(
    "Car A",
  );
  await expect(page.getByRole("list", { name: "Vehicle folder previews" })).toContainText(
    "Car B",
  );
  expect(
    await page.evaluate(
      () => (window as unknown as { testDriveScope: string }).testDriveScope,
    ),
  ).toBe("https://www.googleapis.com/auth/drive.readonly");
  expect(fixture.state.posts).toHaveLength(0);
  const lots: string[] = [];
  for (const name of ["Car A", "Car B"]) {
    const card = page.getByRole("group", { name: `${name} · 1 photo` });
    const lot = card.getByLabel(`Lot number for ${name}`);
    await expect(lot).toHaveValue(/^LOT-[0-9A-F-]{36}$/);
    lots.push(await lot.inputValue());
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
  await page.getByRole("button", { name: "Review batch for creation" }).click();
  await expect(page.getByRole("dialog")).toContainText("Photos are not uploaded");
  await page.getByRole("dialog").getByRole("button", { name: "Confirm change" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "2 vehicle records created" }),
  ).toBeVisible();
  expect(new Set(lots).size).toBe(2);
  expect(fixture.state.posts.map((row) => row.stockNumber)).toEqual(lots);
  await page
    .getByRole("listitem")
    .filter({ hasText: lots[1]! })
    .getByRole("button", { name: "Open vehicle and review photos" })
    .click();
  await expect(
    page.getByRole("list", { name: "Photos waiting to be attached" }),
  ).toContainText("rear-b.jpg");
  await expect(
    page.getByRole("list", { name: "Photos waiting to be attached" }),
  ).not.toContainText("front.jpg");
});
