import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { googleDrivePickerConfig } from "@/lib/google-drive-picker-config";

const config = {
  GOOGLE_DRIVE_PICKER_ENABLED: "true",
  GOOGLE_DRIVE_PICKER_CLIENT_ID: "12345-synthetic.apps.googleusercontent.com",
  GOOGLE_DRIVE_PICKER_API_KEY: "synthetic_browser_key_123456",
  GOOGLE_DRIVE_PICKER_APP_ID: "123456",
};
afterEach(() => vi.unstubAllEnvs());

describe("Google Drive picker policy", () => {
  it("fails closed for absent, disabled or malformed configuration", () => {
    expect(googleDrivePickerConfig({})).toBeNull();
    expect(
      googleDrivePickerConfig({ ...config, GOOGLE_DRIVE_PICKER_ENABLED: "false" }),
    ).toBeNull();
    expect(
      googleDrivePickerConfig({
        ...config,
        GOOGLE_DRIVE_PICKER_CLIENT_ID: "evil.example",
      }),
    ).toBeNull();
    expect(
      googleDrivePickerConfig({ ...config, GOOGLE_DRIVE_PICKER_API_KEY: "bad key" }),
    ).toBeNull();
    expect(
      googleDrivePickerConfig({ ...config, GOOGLE_DRIVE_PICKER_APP_ID: "abc" }),
    ).toBeNull();
  });
  it("opens only required Google destinations on the configured vehicle-creation page", () => {
    for (const [name, value] of Object.entries(config)) vi.stubEnv(name, value);
    const response = proxy(new NextRequest("https://allied.example/admin/vehicles/new"));
    const policy = response.headers.get("Content-Security-Policy")!;
    expect(policy).toContain("https://accounts.google.com/gsi/client");
    expect(policy).toContain("https://www.googleapis.com");
    expect(policy).toContain("frame-src 'self' https://docs.google.com");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("'strict-dynamic'");
    expect(policy).not.toContain(config.GOOGLE_DRIVE_PICKER_API_KEY);
    expect(response.headers.get("Cross-Origin-Opener-Policy")).toBe(
      "same-origin-allow-popups",
    );
  });
  it.each(["/", "/admin/vehicles", "/admin/vehicles/abc", "/dashboard", "/contact"])(
    "does not enable Drive endpoints or popup policy on %s",
    (path) => {
      for (const [name, value] of Object.entries(config)) vi.stubEnv(name, value);
      const response = proxy(new NextRequest(`https://allied.example${path}`));
      expect(response.headers.get("Content-Security-Policy")).not.toContain(
        "accounts.google.com/gsi/",
      );
      expect(response.headers.get("Cross-Origin-Opener-Policy")).toBeNull();
    },
  );
  it("keeps Drive policy disabled when the flag is off", () => {
    for (const [name, value] of Object.entries({
      ...config,
      GOOGLE_DRIVE_PICKER_ENABLED: "false",
    }))
      vi.stubEnv(name, value);
    const response = proxy(new NextRequest("https://allied.example/admin/vehicles/new"));
    expect(response.headers.get("Content-Security-Policy")).not.toContain(
      "accounts.google.com/gsi/",
    );
    expect(response.headers.get("Cross-Origin-Opener-Policy")).toBeNull();
  });
});
