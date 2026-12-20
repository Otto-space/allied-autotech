import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { PaymentsService } from "../../src/modules/payments/payments.service.js";
import type { PrismaClient } from "../../src/generated/prisma/client.js";

const app = createApp({
  checkReadiness: async () => undefined,
  rateLimit: 1000,
});

const id = "00000000-0000-4000-8000-000000000001";

it.each(["intent", "initialize", "verify"] as const)(
  "rejects direct guest payment %s before persistence or providers",
  async (operation) => {
    const database = new Proxy(
      {},
      {
        get() {
          throw new Error("Retired guest calls must not access the database");
        },
      },
    ) as PrismaClient;
    const payments = new PaymentsService(database);
    const credentials = { sessionToken: "retired", csrfToken: "retired" };
    const context = { requestId: id, ipAddress: null, userAgent: null };
    const call =
      operation === "intent"
        ? payments.guestCreateIntent(credentials, id, id, context)
        : operation === "initialize"
          ? payments.guestInitialize(credentials, id, id, context, "PAYSTACK")
          : payments.guestVerifyAttempt(credentials, id, id, context);
    await expect(call).rejects.toMatchObject({ statusCode: 410 });
  },
);

const retiredRoutes = [
  ["post", "/access/request"],
  ["post", "/access/verify"],
  ["get", "/access"],
  ["post", "/access/csrf"],
  ["delete", "/access"],

  ["get", "/orders/original-request"],
  ["get", "/orders"],
  ["get", `/orders/${id}`],
  ["post", "/orders"],
  ["post", `/orders/${id}/purchase-review`],

  ["post", "/payments"],
  ["get", `/payments/${id}`],
  ["post", `/payments/${id}/checkout`],
  ["post", `/payments/${id}/attempts/${id}/verify`],

  ["get", "/parts-quotes"],
  ["post", `/parts-quotes/${id}/decline`],
  ["post", `/parts-quotes/${id}/accept`],

  ["get", `/orders/${id}/aftercare/original-request`],
  ["get", `/orders/${id}/aftercare`],
  ["post", `/orders/${id}/aftercare`],
  ["post", `/orders/${id}/cancel`],

  ["get", `/invoices/${id}/document`],
  ["get", `/invoices/${id}/download`],
  ["get", `/payments/${id}/receipt/document`],
  ["get", `/payments/${id}/receipt/download`],

  ["get", `/orders/${id}/pickup`],
  ["post", `/orders/${id}/pickup`],
  ["post", `/orders/${id}/pickup/revoke`],

  ["get", `/orders/${id}/supply-exceptions`],
  ["post", `/orders/${id}/supply-exceptions/choice`],
] as const;

describe("Retired guest purchasing API", () => {
  it.each(retiredRoutes)(
    "rejects %s %s through the application router",
    async (method, path) => {
      const response = await request(app)[method](`/api/v1/purchase${path}`);

      expect(response.status).toBe(410);
      expect(response.headers["cache-control"]).toBe("private, no-store");
      expect(response.body.success).toBe(false);
      expect(response.headers["content-disposition"]).toBeUndefined();
    },
  );
});
