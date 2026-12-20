import { defineConfig } from "@playwright/test";
import runtime from "./playwright.runtime.config";

// Focused loopback HTTP acceptance. The full runtime config retains its HTTPS
// and cross-browser gates; this suite makes no TLS acceptance claim.
const servers = Array.isArray(runtime.webServer) ? runtime.webServer : [];
export default defineConfig({
  ...runtime,
  projects: [
    {
      name: "purchase-retirement",
      testMatch: [
        "purchase-retirement.spec.ts",
        "purchase-guest.spec.ts",
        "purchase-guest-aftercare.spec.ts",
        "purchase-guest-documents.spec.ts",
        "purchase-guest-quotes.spec.ts",
        "purchase-guest-expiry.spec.ts",
      ],
      use: { channel: process.platform === "win32" ? "msedge" : undefined },
    },
    {
      name: "account-financial-regression",
      testMatch: [
        "invoice-detail-quality.spec.ts",
        "order-aftercare.spec.ts",
        "order-pickup.spec.ts",
        "order-supply-concerns.spec.ts",
        "runtime-capabilities.spec.ts",
      ],
      use: { channel: "chrome" },
    },
  ],
  outputDir: "./test-results/purchase-retirement",
  reporter: [
    ["list"],
    ["json", { outputFile: "./test-results/purchase-retirement/results.json" }],
  ],
  webServer: servers.filter((server) => server.url?.startsWith("http://")),
});
