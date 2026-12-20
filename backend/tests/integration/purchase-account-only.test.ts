import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/config/database.js";
import type { AuthenticatedActor } from "../../src/common/contracts/actor.js";
import { OrdersService } from "../../src/modules/orders/orders.service.js";
import { PartsQuotesService } from "../../src/modules/orders/parts-quotes.service.js";
import {
  allocatedUnitRange,
  readOrderMoneyAllocation,
} from "../../src/modules/orders/order-money-allocation.js";
import { fixture, get, post } from "../helpers/aftercare.js";
import { purchaseGuest } from "../helpers/purchase-guest.js";
import { assertIsolatedLoopbackDatabase } from "../helpers/isolated-database.js";

const orders = new OrdersService();
const quotes = new PartsQuotesService();

const context = () => ({
  requestId: randomUUID(),
  ipAddress: null,
  userAgent: null,
});

type Fixture = Awaited<ReturnType<typeof fixture>>;

async function classify(f: Fixture, priceKobo = 10000n) {
  await prisma.product.update({
    where: { id: f.inventory.productId },
    data: {
      priceKobo,
      // Synthetic Accounts classification for isolated tests only.
      taxCategory: "STANDARD_7_5",
      taxReviewedAt: new Date(),
    },
  });
}

async function adminActor(f: Fixture): Promise<AuthenticatedActor> {
  const session = await prisma.session.findFirstOrThrow({
    where: {
      userId: f.admin.user.id,
      revokedAt: null,
    },
  });

  return {
    userId: f.admin.user.id,
    email: f.admin.user.email,
    role: "ADMIN",
    sessionId: session.id,
    mfaRequired: true,
    mfaVerifiedAt: session.mfaVerifiedAt,
  };
}

async function enquiry(f: Fixture, owned: boolean) {
  return prisma.enquiry.create({
    data: {
      type: "PRODUCT",
      customerId: owned ? f.customer.user.profile!.id : null,
      branchId: f.branch.id,
      name: "Synthetic quotation recipient",
      email: f.customer.user.email,
      phone: "+2348000000000",
      subject: "Synthetic parts enquiry",
      message: "Please assess this synthetic replacement part.",
    },
  });
}

function quotationInput(f: Fixture) {
  return {
    expectedRevision: 0,
    productId: f.inventory.productId,
    quantity: 2,
    unitPriceKobo: "10000",
    notes:
      "Collection only. Suitability and availability must be reviewed before payment.",
  };
}

async function cart(f: Fixture, quantity: number) {
  return prisma.cart.create({
    data: {
      customerId: f.customer.user.profile!.id,
      items: {
        create: {
          productId: f.inventory.productId,
          quantity,
        },
      },
    },
  });
}

describe.skipIf(process.env.RUN_DATABASE_TESTS !== "true")(
  "customer-only purchasing and retained financial controls",
  () => {
    beforeAll(() => assertIsolatedLoopbackDatabase());
    afterAll(() => prisma.$disconnect());

    it("rejects guest order creation without changing orders or inventory", async () => {
      const f = await fixture();
      await classify(f);

      const guest = await purchaseGuest(f.customer.user.email);

      const before = await prisma.inventory.findUniqueOrThrow({
        where: { id: f.inventory.id },
      });

      const orderCount = await prisma.order.count({
        where: { guestId: guest.access.guestId },
      });

      await expect(
        orders.guestCheckout(
          {
            sessionToken: guest.sessionToken,
            csrfToken: guest.csrfToken,
          },
          {
            branchId: f.branch.id,
            fulfillmentMethod: "COLLECTION",
            contact: {
              name: "Synthetic retired buyer",
              phone: "+2348000000000",
            },
            items: [
              {
                productId: f.inventory.productId,
                quantity: 2,
              },
            ],
          },
          randomUUID(),
          context(),
        ),
      ).rejects.toMatchObject({ statusCode: 410 });

      expect(
        await prisma.order.count({
          where: { guestId: guest.access.guestId },
        }),
      ).toBe(orderCount);

      const after = await prisma.inventory.findUniqueOrThrow({
        where: { id: f.inventory.id },
      });

      expect(after.quantity).toBe(before.quantity);
      expect(after.reserved).toBe(before.reserved);
    });

    it("rejects new guest quotations without creating a quote or email event", async () => {
      const f = await fixture();
      await classify(f);

      const unlinked = await enquiry(f, false);
      const actor = await adminActor(f);

      const before = await prisma.outboxEvent.count();

      await expect(
        quotes.issue(actor, unlinked.id, quotationInput(f), randomUUID(), context()),
      ).rejects.toMatchObject({ statusCode: 409 });

      expect(
        await prisma.partsQuote.count({
          where: { enquiryId: unlinked.id },
        }),
      ).toBe(0);

      expect(await prisma.outboxEvent.count()).toBe(before);
    });

    it("issues an exact VAT quotation to an account-owned enquiry", async () => {
      const f = await fixture();
      await classify(f);

      const owned = await enquiry(f, true);
      const actor = await adminActor(f);
      const key = randomUUID();
      const input = quotationInput(f);

      const issued = await quotes.issue(actor, owned.id, input, key, context());

      const saved = await prisma.partsQuote.findFirstOrThrow({
        where: { enquiryId: owned.id },
      });

      expect(saved).toMatchObject({
        guestEmail: null,
        subtotalKobo: 20000n,
        taxKobo: 1500n,
        totalKobo: 21500n,
      });

      expect(saved.expiresAt.getTime() - saved.createdAt.getTime()).toBe(7 * 86_400_000);

      expect(await quotes.issue(actor, owned.id, input, key, context())).toEqual(issued);

      expect(
        await prisma.partsQuote.count({
          where: { enquiryId: owned.id },
        }),
      ).toBe(1);

      expect(
        (await get(f.customer, `/customers/parts-quotes/enquiries/${owned.id}`)).status,
      ).toBe(200);
    });

    it("prevents checkout of an unclassified taxable product", async () => {
      const f = await fixture();

      await prisma.product.update({
        where: { id: f.inventory.productId },
        data: {
          taxCategory: "UNCLASSIFIED",
          taxReviewedAt: null,
        },
      });

      await cart(f, 1);

      const before = await prisma.order.count({
        where: { customerId: f.customer.user.profile!.id },
      });

      const response = await post(f.customer, "/customers/orders/checkout", {
        branchId: f.branch.id,
        fulfillmentMethod: "COLLECTION",
      });

      expect(response.status).toBe(409);

      expect(
        await prisma.order.count({
          where: { customerId: f.customer.user.profile!.id },
        }),
      ).toBe(before);
    });

    it("preserves exact authenticated monetary allocation and historical aftercare basis", async () => {
      const f = await fixture();
      await classify(f, 10001n);
      await cart(f, 3);

      const offer = await prisma.promotion.create({
        data: {
          name: "Synthetic customer promotion",
          code: `ACCOUNT-${randomUUID().slice(0, 8)}`,
          discountType: "PERCENTAGE",
          percentageBasisPoints: 5000,
          usageLimit: 20,
          perCustomerLimit: 1,
          startsAt: new Date(Date.now() - 60_000),
          endsAt: new Date(Date.now() + 86_400_000),
        },
      });

      const response = await post(f.customer, "/customers/orders/checkout", {
        branchId: f.branch.id,
        fulfillmentMethod: "COLLECTION",
        promotionCode: offer.code,
      });

      expect(response.status, JSON.stringify(response.body)).toBe(201);

      const orderId = response.body.data.order.id as string;

      const saved = await prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          invoice: true,
          items: { orderBy: { id: "asc" } },
        },
      });

      expect(saved).toMatchObject({
        customerId: f.customer.user.profile!.id,
        guestId: null,
        subtotalKobo: 30003n,
        discountAmountKobo: 15002n,
        taxKobo: 1125n,
        totalKobo: 16126n,
        paidAt: null,
      });

      const allocation = readOrderMoneyAllocation(saved.policySnapshot)!;

      expect(allocation.lines[0]).toMatchObject({
        quantity: 3,
        subtotalKobo: "30003",
        discountKobo: "15002",
        taxKobo: "1125",
        totalKobo: "16126",
      });

      expect(readOrderMoneyAllocation(saved.invoice!.policySnapshot)).toEqual(allocation);

      expect(
        [0, 1, 2].map(
          (offset) => allocatedUnitRange(allocation.lines[0]!, offset, 1).totalKobo,
        ),
      ).toEqual([5376n, 5375n, 5375n]);

      await prisma.product.update({
        where: { id: f.inventory.productId },
        data: { priceKobo: 20001n },
      });

      const body = {
        kind: "CANCELLATION",
        reason: "Synthetic request to review one saved quantity",
        items: [
          {
            orderItemId: saved.items[0]!.id,
            quantity: 1,
          },
        ],
      };

      const aftercare = await post(
        f.customer,
        `/customers/orders/${orderId}/aftercare`,
        body,
      );

      expect(aftercare.status, JSON.stringify(aftercare.body)).toBe(201);

      const review = await prisma.orderAftercareRequest.findFirstOrThrow({
        where: { orderId },
      });

      expect(readOrderMoneyAllocation(review.policySnapshot)).toEqual(allocation);
      expect(review.items).toEqual(body.items);

      const current = await prisma.order.findUniqueOrThrow({
        where: { id: orderId },
      });

      expect(current.totalKobo).toBe(saved.totalKobo);
      expect(current.policySnapshot).toEqual(saved.policySnapshot);
      expect(current.paidAt).toBeNull();

      expect(await prisma.payment.count({ where: { orderId } })).toBe(0);
    });
  },
);
