import { describe, expect, it } from "vitest";
import { createOpenApiDocument } from "../../src/openapi/document.js";

describe("account-only purchase API contract", () => {
  it("does not advertise retired guest operations or guest account authority", () => {
    const doc = createOpenApiDocument({ sessionCookieName: "__Host-aat_session" });
    const paths = Object.keys(doc.paths ?? {});
    expect(
      paths.filter((path) => /^\/(?:api\/v1\/)?purchase(?:\/|$)/.test(path)),
    ).toEqual([]);
    for (const path of Object.values(doc.paths ?? {})) {
      expect(JSON.stringify(path)).not.toContain('"PURCHASE_GUEST"');
      expect(JSON.stringify(path)).not.toContain('"purchaseGuestCookie"');
    }
    const checkout = paths.find((path) => path.endsWith("/customers/orders/checkout"));
    expect(checkout).toBeDefined();
    expect(doc.paths?.[checkout!]?.post).toBeDefined();
    expect(doc.components?.securitySchemes?.sessionCookie).toBeDefined();
  });
});
