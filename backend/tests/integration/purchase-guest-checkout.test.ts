import {
  readOrderMoneyAllocation,
  allocatedUnitRange,
} from "../../src/modules/orders/order-money-allocation.js";
import { randomUUID } from "node:crypto";
import { reviewFixtureOrderForPayment } from "../helpers/purchase-review.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/config/database.js";
import { env } from "../../src/config/env.js";
import { OrdersService } from "../../src/modules/orders/orders.service.js";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { account, app, fixture, get, post } from "../helpers/aftercare.js";
import { assertIsolatedLoopbackDatabase } from "../helpers/isolated-database.js";
import { purchaseGuest } from "../helpers/purchase-guest.js";

const orders = new OrdersService();
const context = () => ({ requestId: randomUUID(), ipAddress: null, userAgent: null });
const setup = fixture;
type Fixture = Awaited<ReturnType<typeof fixture>>;
type Buyer = Awaited<ReturnType<typeof account>>;
const body = (f: Fixture) => ({
  branchId: f.branch.id,
  fulfillmentMethod: "COLLECTION" as const,
});
const checkout = (buyer: Buyer, input: object, key = randomUUID()) =>
  request(app)
    .post("/api/v1/customers/orders/checkout")
    .set(buyer.headers)
    .set("Idempotency-Key", key)
    .send(input);
async function accountCart(
  f: Fixture,
  quantity = 2,
  buyer = f.customer,
  productId = f.inventory.productId,
) {
  return prisma.cart.upsert({
    where: { customerId: buyer.user.profile!.id },
    create: {
      customerId: buyer.user.profile!.id,
      items: { create: { productId, quantity } },
    },
    update: { items: { create: { productId, quantity } } },
    include: { items: true },
  });
}
async function promotion() {
  return prisma.promotion.create({
    data: {
      name: "Synthetic one-use discount",
      code: `GUEST-${randomUUID().slice(0, 8)}`,
      discountType: "PERCENTAGE",
      percentageBasisPoints: 1000,
      usageLimit: 20,
      perCustomerLimit: 1,
      startsAt: new Date(Date.now() - 60_000),
      endsAt: new Date(Date.now() + 86_400_000),
    },
  });
}
describe.skipIf(process.env.RUN_DATABASE_TESTS !== "true")(
  "authoritative customer checkout and historical promotion isolation",
  () => {
    beforeAll(() => assertIsolatedLoopbackDatabase());
    afterAll(() => prisma.$disconnect());
    it("freezes account order/invoice allocation and partial-review basis without repricing saved amounts", async () => {
      const f = await setup();
      await prisma.product.update({
        where: { id: f.inventory.productId },
        data: { priceKobo: 10001n },
      });
      const offer = await promotion();
      await prisma.promotion.update({
        where: { id: offer.id },
        data: { percentageBasisPoints: 5000 },
      });
      await accountCart(f, 3);
      const response = await checkout(f.customer, {
        ...body(f),
        promotionCode: offer.code,
      });
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      const orderId = response.body.data.order.id as string;
      const saved = await prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { invoice: true, items: { orderBy: { id: "asc" } } },
      });
      expect(saved).toMatchObject({
        subtotalKobo: 30003n,
        discountAmountKobo: 15002n,
        taxKobo: 1125n,
        totalKobo: 16126n,
        paidAt: null,
      });
      const allocation = readOrderMoneyAllocation(saved.policySnapshot)!;
      expect(allocation.lines.map((line) => line.orderItemId)).toEqual(
        saved.items.map((line) => line.id),
      );
      expect(allocation.lines[0]).toMatchObject({
        quantity: 3,
        subtotalKobo: "30003",
        discountKobo: "15002",
        taxKobo: "1125",
        totalKobo: "16126",
      });
      expect(readOrderMoneyAllocation(saved.invoice!.policySnapshot)).toEqual(allocation);
      expect(saved.invoice!.documentSnapshot).toMatchObject({
        lines: [{ quantity: 3, unitPriceKobo: "10001", subtotalKobo: "30003" }],
        discountKobo: "15002",
      });
      expect(
        [0, 1, 2].map(
          (offset) => allocatedUnitRange(allocation.lines[0]!, offset, 1).totalKobo,
        ),
      ).toEqual([5376n, 5375n, 5375n]);
      await prisma.product.update({
        where: { id: f.inventory.productId },
        data: { priceKobo: 20001n },
      });
      const reviewBody = {
        kind: "CANCELLATION",
        reason: "Synthetic request to review one saved quantity",
        items: [{ orderItemId: saved.items[0]!.id, quantity: 1 }],
      };
      const submitted = await post(
        f.customer,
        `/customers/orders/${orderId}/aftercare`,
        reviewBody,
      );
      expect(submitted.status, JSON.stringify(submitted.body)).toBe(201);
      const review = await prisma.orderAftercareRequest.findFirstOrThrow({
        where: { orderId },
      });
      expect(readOrderMoneyAllocation(review.policySnapshot)).toEqual(allocation);
      expect(review.items).toEqual(reviewBody.items);
      expect(review.status).toBe("REQUESTED");
      expect(await prisma.payment.count({ where: { orderId } })).toBe(0);
      const current = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
      expect(current.totalKobo).toBe(saved.totalKobo);
      expect(current.policySnapshot).toEqual(saved.policySnapshot);
      expect(current.paidAt).toBeNull();
    });

    it("saves unpaid account order and only holds stock after reviewed availability", async () => {
      const f = await setup(),
        other = await account("CUSTOMER");
      const cart = await accountCart(f);
      const otherCart = await accountCart(f, 1, other);
      const created = await checkout(f.customer, body(f));
      expect(created.status).toBe(201);
      const id = created.body.data.order.id as string;
      const order = await prisma.order.findUniqueOrThrow({
        where: { id },
        include: { invoice: true },
      });
      expect(order).toMatchObject({
        customerId: f.customer.user.profile!.id,
        guestId: null,
        subtotalKobo: 20000n,
        taxKobo: 1500n,
        totalKobo: 21500n,
        paidAt: null,
        paymentDueAt: null,
        status: "PENDING",
      });
      expect(order.invoice).toMatchObject({
        status: "DRAFT",
        totalKobo: 21500n,
        guestId: null,
        customerId: f.customer.user.profile!.id,
      });
      expect(await prisma.cartItem.count({ where: { cartId: cart.id } })).toBe(0);
      expect(await prisma.cartItem.findMany({ where: { cartId: otherCart.id } })).toEqual(
        otherCart.items,
      );
      expect(
        await prisma.inventoryReservation.count({ where: { referenceId: id } }),
      ).toBe(0);
      expect(
        await prisma.inventoryTransaction.count({ where: { referenceId: id } }),
      ).toBe(0);
      expect(
        await prisma.inventory.findUnique({ where: { id: f.inventory.id } }),
      ).toMatchObject({ quantity: 12, reserved: 2 });
      await reviewFixtureOrderForPayment(id);
      expect(
        await prisma.inventory.findUnique({ where: { id: f.inventory.id } }),
      ).toMatchObject({ quantity: 12, reserved: 4 });
      expect(
        await prisma.inventoryReservation.findFirst({
          where: { referenceId: id, status: "ACTIVE" },
        }),
      ).toMatchObject({ customerId: f.customer.user.profile!.id, quantity: 2 });
      expect((await get(f.customer, `/customers/orders/${id}`)).status).toBe(200);
      expect((await get(other, `/customers/orders/${id}`)).status).toBe(404);
    });

    it("replays concurrent authenticated checkout without a second order or stock hold", async () => {
      const f = await setup(),
        key = randomUUID();
      await accountCart(f);
      const results = await Promise.all([
        checkout(f.customer, body(f), key),
        checkout(f.customer, body(f), key),
      ]);
      expect(results.map((r) => r.status)).toEqual([201, 201]);
      const replies = results.map((r) => r.body.data);
      expect(replies[0].order.id).toBe(replies[1].order.id);
      expect(replies.map((r) => r.replayed).sort()).toEqual([false, true]);
      expect((await checkout(f.customer, body(f), key)).body.data.replayed).toBe(true);
      expect(
        (await checkout(f.customer, { ...body(f), promotionCode: "DIFFERENT" }, key))
          .status,
      ).toBe(409);
      expect(
        await prisma.inventoryReservation.count({
          where: { referenceId: replies[0].order.id },
        }),
      ).toBe(0);
      expect(
        await prisma.inventory.findUnique({ where: { id: f.inventory.id } }),
      ).toMatchObject({ reserved: 2 });
      await prisma.session.updateMany({
        where: { userId: f.customer.user.id },
        data: { revokedAt: new Date() },
      });
      expect((await checkout(f.customer, body(f), key)).status).toBe(401);
    });

    it("revalidates current catalogue prices at checkout", async () => {
      const f = await setup();
      await accountCart(f);
      await prisma.product.update({
        where: { id: f.inventory.productId },
        data: { priceKobo: 12000n },
      });
      const response = await checkout(f.customer, body(f));
      expect(response.status).toBe(201);
      expect(response.body.data.order).toMatchObject({
        subtotalKobo: "24000",
        taxKobo: "1800",
        totalKobo: "25800",
      });
    });

    it("rejects missing CSRF and revoked session without writes", async () => {
      const f = await setup();
      await accountCart(f);
      const before = await prisma.order.count();
      const missing = await request(app)
        .post("/api/v1/customers/orders/checkout")
        .set("Cookie", f.customer.headers.Cookie)
        .set("Origin", f.customer.headers.Origin)
        .set("Idempotency-Key", randomUUID())
        .send(body(f));
      expect(missing.status).toBe(403);
      await prisma.session.updateMany({
        where: { userId: f.customer.user.id },
        data: { revokedAt: new Date() },
      });
      expect((await checkout(f.customer, body(f))).status).toBe(401);
      expect(await prisma.order.count()).toBe(before);
      expect(
        await prisma.inventory.findUnique({ where: { id: f.inventory.id } }),
      ).toMatchObject({ reserved: 2 });
    });

    it.each(["email", "customerId", "guestId", "totalKobo", "items", "deliveryAddress"])(
      "rejects body-supplied %s authority",
      async (field) => {
        const f = await setup();
        await accountCart(f);
        const before = await prisma.order.count();
        expect(
          (await checkout(f.customer, { ...body(f), [field]: randomUUID() })).status,
        ).toBe(422);
        expect(await prisma.order.count()).toBe(before);
      },
    );

    it("rejects forged cart lines, duplicate lines, unsupported quantities and delivery", async () => {
      const f = await setup();
      await accountCart(f);
      const before = await prisma.order.count();
      for (const value of [
        {
          ...body(f),
          items: [
            { productId: f.inventory.productId, quantity: 2 },
            { productId: f.inventory.productId.toUpperCase(), quantity: 2 },
          ],
        },
        {
          ...body(f),
          items: [{ productId: f.inventory.productId, quantity: 1, unitPriceKobo: "1" }],
        },
        { ...body(f), fulfillmentMethod: "DELIVERY" },
        { ...body(f), items: [{ productId: f.inventory.productId, quantity: 1001 }] },
      ])
        expect((await checkout(f.customer, value)).status).toBe(422);
      expect(await prisma.order.count()).toBe(before);
    });

    it("keeps customer checkout writes closed in disabled releases and guest checkout retired", async () => {
      const f = await setup();
      await accountCart(f);
      const guest = await purchaseGuest(f.customer.user.email);
      const original = env.PUBLIC_LAUNCH_MODE,
        before = await prisma.order.count();
      try {
        for (const mode of ["browse_enquiries", "catalogue"] as const) {
          env.PUBLIC_LAUNCH_MODE = mode;
          const limited = createApp({ checkReadiness: async () => undefined });
          const response = await request(limited)
            .post("/api/v1/customers/orders/checkout")
            .set(f.customer.headers)
            .set("Idempotency-Key", randomUUID())
            .send(body(f));
          expect(response.status).toBe(403);
          await expect(
            orders.guestCheckout(
              { sessionToken: guest.sessionToken, csrfToken: guest.csrfToken },
              {
                ...body(f),
                contact: { name: "Synthetic guest", phone: "+2348000000000" },
                items: [{ productId: f.inventory.productId, quantity: 2 }],
              },
              randomUUID(),
              context(),
            ),
          ).rejects.toMatchObject({ statusCode: 410 });
        }
      } finally {
        env.PUBLIC_LAUNCH_MODE = original;
      }
      expect(await prisma.order.count()).toBe(before);
    });

    it("allows unpaid requests but only one review may hold the final unit", async () => {
      const f = await setup(),
        other = await account("CUSTOMER");
      await prisma.inventory.update({
        where: { id: f.inventory.id },
        data: { quantity: 3 },
      });
      await accountCart(f, 1);
      await accountCart(f, 1, other);
      const pending = await Promise.all([
        checkout(f.customer, body(f)),
        checkout(other, body(f)),
      ]);
      expect(pending.map((r) => r.status)).toEqual([201, 201]);
      expect(
        await prisma.inventory.findUnique({ where: { id: f.inventory.id } }),
      ).toMatchObject({ quantity: 3, reserved: 2 });
      const reviews = await Promise.allSettled(
        pending.map((r) => reviewFixtureOrderForPayment(r.body.data.order.id)),
      );
      expect(reviews.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const denied = reviews.filter((r) => r.status === "rejected");
      expect(denied).toHaveLength(1);
      expect(denied[0]?.reason).toMatchObject({ statusCode: 409 });
      expect(
        await prisma.inventory.findUnique({ where: { id: f.inventory.id } }),
      ).toMatchObject({ quantity: 3, reserved: 3 });
    });

    it("enforces the per-customer promotion limit across separate carts", async () => {
      const f = await setup(),
        offer = await promotion();
      await accountCart(f);
      const created = await checkout(f.customer, {
        ...body(f),
        promotionCode: offer.code,
      });
      expect(created.status).toBe(201);
      expect(created.body.data.order).toMatchObject({
        discountAmountKobo: "2000",
        taxKobo: "1350",
        totalKobo: "19350",
      });
      await accountCart(f);
      expect(
        (await checkout(f.customer, { ...body(f), promotionCode: offer.code })).status,
      ).toBe(409);
      expect(
        await prisma.promotionUsage.count({ where: { promotionId: offer.id } }),
      ).toBe(1);
    });

    it("retains prior synthetic historical guest promotion use for the matching account", async () => {
      const f = await setup(),
        offer = await promotion();
      const guest = await purchaseGuest(f.customer.user.email);
      const historic = await prisma.order.create({
        data: {
          guestId: guest.access.guestId,
          customerId: null,
          branchId: f.branch.id,
          orderNumber: randomUUID(),
          customerName: "Synthetic historical guest",
          customerEmail: guest.access.email,
          customerPhone: "+2348000000000",
          subtotalKobo: 20000n,
          discountAmountKobo: 2000n,
          taxKobo: 1350n,
          totalKobo: 19350n,
        },
      });
      await prisma.promotionUsage.create({
        data: {
          promotionId: offer.id,
          orderId: historic.id,
          promotionCodeSnapshot: offer.code,
          discountTypeSnapshot: offer.discountType,
          percentageBasisPointsSnapshot: offer.percentageBasisPoints,
          fixedAmountKoboSnapshot: offer.fixedAmountKobo,
          discountAmountKobo: 2000n,
        },
      });
      await accountCart(f);
      expect(
        (await checkout(f.customer, { ...body(f), promotionCode: offer.code })).status,
      ).toBe(409);
      expect(
        await prisma.promotionUsage.count({ where: { promotionId: offer.id } }),
      ).toBe(1);
      expect(await prisma.order.findUnique({ where: { id: historic.id } })).toEqual(
        historic,
      );
    });

    it("serializes two accounts competing for a single global promotion use on disjoint stock", async () => {
      const f = await setup(),
        other = await account("CUSTOMER"),
        offer = await promotion();
      await prisma.promotion.update({ where: { id: offer.id }, data: { usageLimit: 1 } });
      const original = await prisma.product.findUniqueOrThrow({
        where: { id: f.inventory.productId },
      });
      const parallel = await prisma.product.create({
        data: {
          categoryId: original.categoryId,
          name: "Synthetic parallel coupon part",
          slug: randomUUID(),
          sku: randomUUID(),
          priceKobo: 10000n,
          taxCategory: "STANDARD_7_5",
          taxReviewedAt: new Date(),
        },
      });
      await prisma.inventory.create({
        data: { branchId: f.branch.id, productId: parallel.id, quantity: 10 },
      });
      await accountCart(f);
      await accountCart(f, 2, other, parallel.id);
      const results = await Promise.all([
        checkout(f.customer, { ...body(f), promotionCode: offer.code }),
        checkout(other, { ...body(f), promotionCode: offer.code }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(
        await prisma.promotionUsage.count({ where: { promotionId: offer.id } }),
      ).toBe(1);
    });
  },
);
