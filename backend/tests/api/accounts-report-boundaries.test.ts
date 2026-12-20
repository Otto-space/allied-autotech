import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";

describe("Accounts HTTP authorization", () => {
  const app = createApp({ checkReadiness: async () => undefined });
  const query = "?section=invoices&from=2026-12-01&to=2026-12-17";
  it.each(["", "/csv", "/pdf"])(
    "requires a session before serving Accounts %s",
    async (suffix) => {
      const result = await request(app).get(
        "/api/v1/staff/workforce/finance/accounts" + suffix + query,
      );
      expect(result.status).toBe(401);
      expect(result.headers["content-disposition"]).toBeUndefined();
    },
  );
  it("requires a session before serving an invoice by business reference", async () => {
    const result = await request(app).get(
      "/api/v1/staff/workforce/finance/accounts/pdf" + query + "&invoice=INV-TEST",
    );
    expect(result.status).toBe(401);
    expect(result.headers["content-disposition"]).toBeUndefined();
  });
});
