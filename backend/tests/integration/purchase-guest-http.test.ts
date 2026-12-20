import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import {
  purchaseBrowserCookieName,
  purchaseCookieName,
  sessionCookieName,
  setSessionCookie,
} from "../../src/common/security/cookies.js";
import { prisma } from "../../src/config/database.js";
import { env } from "../../src/config/env.js";
import { account, fixture } from "../helpers/aftercare.js";
import { purchaseGuest } from "../helpers/purchase-guest.js";
import { assertIsolatedLoopbackDatabase } from "../helpers/isolated-database.js";

const origin = "http://localhost:3000";
const freshApp = () => createApp({ checkReadiness: async () => undefined });

async function counts() {
  return {
    users: await prisma.user.count(),
    challenges: await prisma.purchaseGuestChallenge.count(),
    sessions: await prisma.purchaseGuestSession.count(),
    outbox: await prisma.outboxEvent.count(),
    orders: await prisma.order.count(),
    payments: await prisma.payment.count(),
    ledger: await prisma.paymentLedgerEntry.count(),
  };
}

describe.skipIf(process.env.RUN_DATABASE_TESTS !== "true")(
  "retired purchasing HTTP boundary against isolated PostgreSQL",
  () => {
    beforeAll(() => assertIsolatedLoopbackDatabase());
    afterAll(() => prisma.$disconnect());

    it.each(["full", "browse_enquiries", "catalogue"] as const)(
      "returns 410 without financial or access writes in %s mode",
      async (mode) => {
        const f = await fixture();
        // Test-only representation of a pre-retirement authenticated buyer.
        const guest = await purchaseGuest(f.customer.user.email);
        const cookie = `${purchaseCookieName}=${guest.sessionToken}`;
        const inventory = await prisma.inventory.findUniqueOrThrow({
          where: { id: f.inventory.id },
        });
        const before = await counts();
        const previous = env.PUBLIC_LAUNCH_MODE;
        env.PUBLIC_LAUNCH_MODE = mode;
        try {
          const app = freshApp();
          const headers = {
            Origin: origin,
            Cookie: cookie,
            "X-CSRF-Token": guest.csrfToken,
            "Idempotency-Key": randomUUID(),
          };
          const order = {
            branchId: f.branch.id,
            fulfillmentMethod: "COLLECTION",
            contact: { name: "Synthetic retired buyer", phone: "+2348000000000" },
            items: [{ productId: f.inventory.productId, quantity: 2 }],
          };
          const id = f.order.id;
          const responses = [
            await request(app)
              .post("/api/v1/purchase/access/request")
              .set(headers)
              .send({ email: f.customer.user.email }),
            await request(app)
              .post("/api/v1/purchase/access/verify")
              .set(headers)
              .send({ token: "synthetic-retired-proof" }),
            await request(app).get("/api/v1/purchase/access").set(headers),
            await request(app).post("/api/v1/purchase/access/csrf").set(headers).send({}),
            await request(app).delete("/api/v1/purchase/access").set(headers),
            await request(app).post("/api/v1/purchase/orders").set(headers).send(order),
            await request(app).get(`/api/v1/purchase/orders/${id}`).set(headers),
            await request(app)
              .post("/api/v1/purchase/payments")
              .set(headers)
              .send({ orderId: id }),
            await request(app)
              .post(`/api/v1/purchase/orders/${id}/cancel`)
              .set(headers)
              .send({}),
          ];
          for (const response of responses) expect(response.status).toBe(410);
          expect(await counts()).toEqual(before);
          expect(
            await prisma.inventory.findUniqueOrThrow({
              where: { id: inventory.id },
            }),
          ).toEqual(inventory);
        } finally {
          env.PUBLIC_LAUNCH_MODE = previous;
        }
      },
    );

    it("clears legacy cookies on account issuance and refuses a combined account/guest cookie", async () => {
      const user = await account("CUSTOMER");
      const guest = await purchaseGuest(user.user.email);
      const writes: string[] = [];
      const fakeResponse = {
        cookie(name: string) {
          writes.push(`set:${name}`);
        },
        clearCookie(name: string) {
          writes.push(`clear:${name}`);
        },
      };
      setSessionCookie(
        fakeResponse as never,
        "synthetic-account-token",
        new Date(Date.now() + 1000),
      );
      expect(writes).toEqual([
        `set:${sessionCookieName}`,
        `clear:${purchaseCookieName}`,
        `clear:${purchaseBrowserCookieName}`,
      ]);
      const response = await request(freshApp())
        .get("/api/v1/purchase/access")
        .set(
          "Cookie",
          `${purchaseCookieName}=${guest.sessionToken}; ${user.headers.Cookie}`,
        );
      expect(response.status).toBe(410);
    });
  },
);
