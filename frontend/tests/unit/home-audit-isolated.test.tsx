import { capabilityView } from "@/lib/public-capabilities";
import { publicCapabilitiesFixture } from "../fixtures/public-capabilities";
vi.mock("@/lib/api/public-capabilities-server", () => ({
  getPublicCapabilities: async () =>
    capabilityView(publicCapabilitiesFixture("browse_enquiries")),
}));
import { chromium, expect, type Browser } from "@playwright/test";
import { describe, test, beforeAll, afterAll, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { product, service } from "../fixtures/public-account-actions";
import { PublicHome } from "../../app/components/public-home";
import heroStyles from "../../app/components/home-hero.module.css";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/lib/api/public-seed-server", () => ({
  loadPublicSeed: async (endpoint: string, parse: (value: unknown) => unknown) => ({
    data: parse({
      items: endpoint.includes("products")
        ? [{ ...product, availability: [], priceKobo: "1250000" }]
        : endpoint.includes("services")
          ? [
              {
                ...service,
                name: "Comprehensive Vehicle Diagnostics",
                slug: "comprehensive-vehicle-diagnostics",
              },
            ]
          : [],
    }),
  }),
}));

// Real server-rendered Home components and source styles with fictional seed data.
// No app server, live account, API connection, hydration or business write.
describe.skipIf(process.env.RUN_VISUAL_AUDIT_COMPONENTS !== "true")(
  "isolated sparse homepage layout",
  () => {
    let browser: Browser;
    let html: string;
    const evidence = path.join(os.tmpdir(), "allied-visual-audit-20261027");
    const read = (name: string) => fs.readFileSync(path.resolve(name), "utf8");
    // Include the existing build's generated Tailwind utilities/preflight, then
    // override with current source CSS. Raw @import "tailwindcss" is not browser CSS.
    const compiledBase = fs.existsSync(".next/static/css")
      ? fs
          .readdirSync(".next/static/css")
          .map((file) => read(`.next/static/css/${file}`))
          .find(
            (css) =>
              css.includes("@layer utilities") && css.includes(".site-header__brand"),
          )
      : undefined;
    const styles =
      (compiledBase ?? "") +
      [
        "app/colour-tokens.css",
        "app/globals.css",
        "app/overview.css",
        "app/feedback.css",
        "app/dashboard-forms.css",
        "app/status-progress.css",
        "app/dashboard-spacing.css",
        "app/learning.css",
        "app/public-site.css",
        "app/brand-system.css",
        "app/home.css",
        "app/components/home-feedback.css",
        "app/components/campaign-artwork.css",
        "app/components/site-footer.css",
        "app/components/service-journey.css",
      ]
        .map(read)
        .join("\n")
        .replace(/@import[^;]+;/g, "");
    const heroModuleCss = read("app/components/home-hero.module.css").replace(
      /\.([A-Za-z_][A-Za-z0-9_-]*)/g,
      (selector, name: string) => {
        const mapped = heroStyles[name];
        return typeof mapped === "string" ? `.${mapped}` : selector;
      },
    );

    const font = fs
      .readFileSync("public/fonts/quicksand-variable.ttf")
      .toString("base64");
    const displayFont = fs
      .readFileSync("app/fonts/Nippo-Variable.woff2")
      .toString("base64");

    beforeAll(async () => {
      if (!compiledBase)
        throw new Error("Build CSS is required for isolated Home layout acceptance.");
      browser = await chromium.launch({ channel: "msedge", headless: true });
      html = renderToStaticMarkup(await PublicHome());
    });
    afterAll(async () => {
      await browser?.close();
    }, 30000);

    for (const width of [360, 390, 768, 1440]) {
      test(`one product, one service and no reviews at ${width}px`, async () => {
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        try {
          await page.route("**/*", async (route) => {
            const url = new URL(route.request().url());
            const requested =
              url.pathname === "/_next/image"
                ? url.searchParams.get("url")
                : url.pathname;
            if (
              url.origin === "http://fixture.invalid" &&
              requested &&
              /^\/(brand\/r2|images)\/[a-zA-Z0-9/_.-]+$/.test(requested) &&
              !requested.includes("..")
            ) {
              const file = path.resolve("public", requested.slice(1));
              if (fs.existsSync(file)) {
                await route.fulfill({ path: file });
                return;
              }
            }
            await route.abort();
          });
          await page.setContent(`<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"><title>Isolated sparse Home</title>
            <style>@font-face {font-family:Quicksand;src:url(data:font/ttf;base64,${font});font-weight:300 700;}
            @font-face {font-family:Nippo;src:url(data:font/woff2;base64,${displayFont});font-weight:200 700;}
            :root{--font-quicksand:Quicksand;--font-nippo:Nippo;} ${styles}${heroModuleCss}</style></head><body>${html}</body></html>`);
          await page.evaluate(() => document.fonts.ready);
          const services = page.locator(".home-services");
          const serviceCards = services.locator(".home-feature-card");

          await expect(serviceCards).toHaveCount(3);

          const diagnostics = serviceCards.filter({
            has: page.getByRole("heading", {
              name: "Comprehensive Vehicle Diagnostics",
              exact: true,
            }),
          });

          await expect(diagnostics).toHaveCount(1);
          await expect(diagnostics).toBeVisible();

          await expect(
            diagnostics.getByRole("link", {
              name: "View Comprehensive Vehicle Diagnostics",
            }),
          ).toHaveAttribute("href", `/services/${service.id}`);

          await expect(diagnostics).toContainText("Estimated job time: 60 min");

          const alignment = serviceCards.filter({
            has: page.getByRole("heading", {
              name: "Wheel Alignment",
              exact: true,
            }),
          });

          await expect(alignment).toHaveCount(1);

          await expect(
            alignment.getByRole("link", {
              name: "Ask about Wheel Alignment",
            }),
          ).toHaveAttribute("href", "/contact?serviceInterest=alignment#enquiry");

          await expect(alignment).toContainText(
            "Discuss scope and pricing with the team",
          );

          const oilService = serviceCards.filter({
            has: page.getByRole("heading", {
              name: "Generic Lube Oil Service",
              exact: true,
            }),
          });

          await expect(oilService).toHaveCount(1);

          await expect(
            oilService.getByRole("link", {
              name: "Ask about Generic Lube Oil Service",
            }),
          ).toHaveAttribute("href", "/contact?serviceInterest=oil-service#enquiry");

          await expect(oilService).toContainText("Illustrative oil-service image.");

          await expect(
            services.locator('.home-feature-card a[href^="/services/"]'),
          ).toHaveCount(1);

          const shop = page.locator(".home-shop");

          await expect(shop.locator(".home-product-card")).toHaveCount(0);

          const discovery = shop.locator(".home-shop-discovery");

          await expect(discovery).toBeVisible();
          await expect(discovery.locator(".home-feature-card")).toHaveCount(3);

          await expect(
            discovery.getByRole("heading", {
              name: "Engine oils",
              exact: true,
            }),
          ).toBeVisible();

          await expect(
            discovery.getByRole("heading", {
              name: "Filters",
              exact: true,
            }),
          ).toBeVisible();

          await expect(
            discovery.getByRole("heading", {
              name: "Replacement parts",
              exact: true,
            }),
          ).toBeVisible();

          await expect(
            discovery.getByRole("link", {
              name: "Browse engine oils",
            }),
          ).toHaveAttribute("href", "/parts?family=ENGINE_OIL");

          await expect(
            discovery.getByRole("link", {
              name: "Ask about filters",
            }),
          ).toHaveAttribute("href", "/contact?parts=1&part_search=Filters#enquiry");

          await expect(
            discovery.getByRole("link", {
              name: "Ask about replacement parts",
            }),
          ).toHaveAttribute(
            "href",
            "/contact?parts=1&part_search=Replacement+parts#enquiry",
          );

          await expect(discovery.locator(".home-discovery-note")).toBeVisible();

          await expect(discovery.locator(".home-discovery-note")).toContainText(
            "confirm product specifications",
          );
          await expect(page.locator(".home-feedback")).toHaveCount(0);
          const vehicleBand = page.locator(".home-vehicles");
          await expect(vehicleBand).toHaveAttribute("data-state", "empty");
          await expect(vehicleBand).toHaveCSS("background-image", "none");
          const link = vehicleBand.getByRole("link", { name: "Discuss a vehicle" });
          await expect(link).toHaveAttribute("href", "/contact?vehicle=1#enquiry");
          await link.focus();
          await expect(link).toBeFocused();
          expect(
            await link.evaluate((node) =>
              parseFloat(getComputedStyle(node).outlineWidth),
            ),
          ).toBeGreaterThanOrEqual(2);
          fs.mkdirSync(evidence, { recursive: true });

          await page.screenshot({
            path: path.join(evidence, `home-full-${width}.png`),
            fullPage: true,
            animations: "disabled",
          });

          const overflow = await page.evaluate(() => ({
            body: document.body.scrollWidth,
            scrollX: window.scrollX,
            rootClientWidth: document.documentElement.clientWidth,
            rootOverflowX: getComputedStyle(document.documentElement).overflowX,
            bodyOverflowX: getComputedStyle(document.body).overflowX,
            containers: Array.from(
              document.querySelectorAll<HTMLElement>(
                "header, main, footer, main > section",
              ),
            ).map((node) => ({
              tag: node.tagName,
              class: node.className,
              clientWidth: node.clientWidth,
              scrollWidth: node.scrollWidth,
              position: getComputedStyle(node).position,
              overflowX: getComputedStyle(node).overflowX,
              left: node.getBoundingClientRect().left,
              right: node.getBoundingClientRect().right,
            })),
            width: innerWidth,
            document: document.documentElement.scrollWidth,
            nodes: [...document.querySelectorAll("body *")]
              .filter((node) => {
                const rect = node.getBoundingClientRect();
                return (
                  rect.width > 0 &&
                  (rect.right > innerWidth + 1 ||
                    rect.left < -1 ||
                    node.scrollWidth > node.clientWidth + 1)
                );
              })
              .slice(0, 16)
              .map((node) => ({
                tag: node.tagName,
                class: node.className,
                width: node.getBoundingClientRect().width,
                left: node.getBoundingClientRect().left,
                right: node.getBoundingClientRect().right,
                clientWidth: node.clientWidth,
                scrollWidth: node.scrollWidth,
                position: getComputedStyle(node).position,
                overflowX: getComputedStyle(node).overflowX,
              })),
          }));
          expect(overflow.document, JSON.stringify(overflow)).toBeLessThanOrEqual(width);
          fs.mkdirSync(evidence, { recursive: true });
          await page
            .locator(".home-services")
            .screenshot({ path: path.join(evidence, `home-services-${width}.png`) });
          await page
            .locator(".home-shop")
            .screenshot({ path: path.join(evidence, `home-shop-${width}.png`) });
          await vehicleBand.screenshot({
            path: path.join(evidence, `home-vehicles-empty-${width}.png`),
          });
        } finally {
          await page.close();
        }
      }, 30000);
    }
  },
);
