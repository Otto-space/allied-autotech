import { randomUUID } from "node:crypto";
import {
  fixtureAcceptedReview,
  reviewFixtureOrderForPayment,
} from "../helpers/purchase-review.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/config/database.js";
import { env } from "../../src/config/env.js";
import { createApp } from "../../src/app.js";
import { purchaseCookieName } from "../../src/common/security/cookies.js";
import { FinancialDocumentsService } from "../../src/modules/billing/documents.service.js";
import { buildInvoiceSnapshot } from "../../src/modules/billing/document-snapshot.js";
import type { AuthenticatedActor } from "../../src/common/contracts/actor.js";
import request from "supertest";
import { PaymentsService } from "../../src/modules/payments/payments.service.js";
import {
  PaymentProviderRegistry,
  type OnlinePaymentProvider,
} from "../../src/providers/payments/payment-provider.registry.js";
import type {
  InitializePaymentCommand,
  PaymentProviderPort,
  VerifiedPayment,
} from "../../src/providers/payments/payment-provider.port.js";
import { account, app, fixture, get, post } from "../helpers/aftercare.js";
import { purchaseGuest } from "../helpers/purchase-guest.js";
import { assertIsolatedLoopbackDatabase } from "../helpers/isolated-database.js";

const context = () => ({ requestId: randomUUID(), ipAddress: null, userAgent: null });
type Buyer = Awaited<ReturnType<typeof account>>;
async function actorFor(buyer: Buyer): Promise<AuthenticatedActor> {
  const session = await prisma.session.findFirstOrThrow({
    where: { userId: buyer.user.id, revokedAt: null },
  });
  return {
    userId: buyer.user.id,
    email: buyer.user.email,
    role: "CUSTOMER",
    sessionId: session.id,
    mfaRequired: false,
    mfaVerifiedAt: null,
  };
}
async function createOrder(f: Awaited<ReturnType<typeof fixture>>, quantity = 2) {
  await prisma.cart.create({
    data: {
      customerId: f.customer.user.profile!.id,
      items: { create: { productId: f.inventory.productId, quantity } },
    },
  });
  const result = await post(f.customer, "/customers/orders/checkout", {
    branchId: f.branch.id,
    fulfillmentMethod: "COLLECTION",
  });
  expect(result.status, JSON.stringify(result.body)).toBe(201);
  return result.body.data.order.id as string;
}
async function setup() {
  const f = await fixture();
  const actor = await actorFor(f.customer);
  const orderId = await createOrder(f);
  const commands: InitializePaymentCommand[] = [];
  const results = {
    status: "success" as VerifiedPayment["status"],
    amount: 21500n,
    currency: "NGN",
    verifications: 0,
  };
  const port = (provider: OnlinePaymentProvider): PaymentProviderPort => ({
    async initialize(command) {
      commands.push(command);
      return {
        authorizationUrl: `https://checkout.${provider === "PAYSTACK" ? "paystack" : "monnify"}.com/${command.reference}`,
        accessCode: "synthetic-account-access",
        providerReference: command.reference,
        authorizationExpiresAt: new Date(Date.now() + 600_000),
      };
    },
    async verify(reference) {
      results.verifications++;
      return {
        reference,
        gatewayTransactionId: `account-fixture-${reference}`,
        status: results.status,
        amountKobo: results.amount,
        currency: results.currency,
        paidAt: results.status === "success" ? new Date() : null,
        providerFeeKobo: 0n,
        method: "card",
      };
    },
    async refund() {
      throw Error("No external refund in account payment fixtures");
    },
  });
  const payments = new PaymentsService(
    prisma,
    new PaymentProviderRegistry({ PAYSTACK: port("PAYSTACK"), MONNIFY: port("MONNIFY") }),
  );
  const intentKey = randomUUID();
  await reviewFixtureOrderForPayment(orderId);
  const intent = (await payments.createIntent(
    actor,
    {
      targetType: "ORDER",
      targetId: orderId,
      purpose: "ORDER_PAYMENT",
      acceptedReview: await fixtureAcceptedReview(orderId),
    },
    intentKey,
    context(),
  )) as { payment: { id: string; amountKobo: string }; replayed: boolean };
  return {
    ...f,
    actor,
    orderId,
    payments,
    intent,
    intentKey,
    commands,
    results,
  };
}
async function initialise(
  f: Awaited<ReturnType<typeof setup>>,
  provider: OnlinePaymentProvider = "PAYSTACK",
  key = randomUUID(),
) {
  return provider === "PAYSTACK"
    ? f.payments.initializePaystack(f.actor, f.intent.payment.id, key, context())
    : f.payments.initializeMonnify(f.actor, f.intent.payment.id, key, context());
}

const documents = new FinancialDocumentsService();
type Setup = Awaited<ReturnType<typeof setup>>;
async function invoice(f: Setup) {
  return prisma.invoice.findFirstOrThrow({ where: { orderId: f.orderId } });
}
async function issue(f: Setup) {
  const paper = await invoice(f);
  const issued = await post(f.admin, `/staff/invoices/${paper.id}/issue`, {
    expectedVersion: paper.version,
  });
  expect(issued.status, JSON.stringify(issued.body)).toBe(200);
  return paper.id;
}
async function pay(f: Setup) {
  const attempt = await initialise(f);
  await f.payments.verifyAttempt(
    f.actor,
    f.intent.payment.id,
    attempt.attemptId,
    context(),
  );
}

describe.skipIf(process.env.RUN_DATABASE_TESTS !== "true")(
  "private account financial documents and historical guest isolation",
  () => {
    beforeAll(() => assertIsolatedLoopbackDatabase());
    afterAll(() => prisma.$disconnect());

    it("hides draft invoices and retains issued snapshots for the owning account", async () => {
      const f = await setup(),
        paper = await invoice(f);
      await expect(documents.invoice(f.actor, paper.id)).rejects.toMatchObject({
        statusCode: 404,
      });
      await issue(f);
      await pay(f);
      expect(await documents.invoice(f.actor, paper.id)).toMatchObject({
        id: paper.id,
        status: "PAID",
        totalKobo: "21500",
        billTo: { reference: f.customer.user.profile!.id, name: "Synthetic Aftercare" },
      });
      const other = await account("CUSTOMER");
      await expect(
        documents.invoice(await actorFor(other), paper.id),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it("refuses a receipt before verified settlement", async () => {
      const f = await setup();
      await expect(documents.receipt(f.actor, f.intent.payment.id)).rejects.toMatchObject(
        { statusCode: 409 },
      );
      const response = await get(
        f.customer,
        `/customers/payments/${f.intent.payment.id}/receipt`,
      );
      expect(response.status).toBe(409);
      expect(response.headers["content-disposition"]).toBeUndefined();
    });

    it.each(["invoice", "receipt"] as const)(
      "returns private matching %s JSON and genuine PDF only to its account owner",
      async (kind) => {
        const f = await setup();
        const invoiceId = await issue(f);
        await pay(f);
        const id = kind === "invoice" ? invoiceId : f.intent.payment.id;
        const path = kind === "invoice" ? `invoices/${id}` : `payments/${id}/receipt`;
        const json = await get(f.customer, `/customers/${path}/document`);
        expect(json.status).toBe(200);
        expect(json.body.data).toMatchObject(
          kind === "invoice"
            ? {
                id,
                totalKobo: "21500",
                status: "PAID",
                receipts: [
                  {
                    paymentId: f.intent.payment.id,
                    amountKobo: "21500",
                    refundedKobo: "0",
                  },
                ],
              }
            : {
                paymentId: id,
                amountKobo: "21500",
                refundedKobo: "0",
                customerReference: f.customer.user.profile!.id,
              },
        );
        const downloadPath = kind === "invoice" ? `${path}/download` : path;
        const pdf = await get(f.customer, `/customers/${downloadPath}`);
        expect(pdf.status).toBe(200);
        expect(pdf.headers).toMatchObject({
          "content-type": "application/pdf",
          "x-document-id": id,
          "x-document-type": kind,
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
        });
        expect(pdf.headers["content-disposition"]).toMatch(/^attachment;/);
        expect(Buffer.from(pdf.body).subarray(0, 5).toString()).toBe("%PDF-");
        const other = await account("CUSTOMER");
        const denied = await get(other, `/customers/${downloadPath}`);
        expect(denied.status).toBe(404);
        expect(denied.headers["content-disposition"]).toBeUndefined();
        const guest = await purchaseGuest(f.customer.user.email);
        const retired = await request(app)
          .get(`/api/v1/purchase/${path}/download`)
          .set("Cookie", `${purchaseCookieName}=${guest.sessionToken}`);
        expect(retired.status).toBe(410);
        expect(retired.headers["content-disposition"]).toBeUndefined();
      },
    );

    it("rejects unauthenticated and revoked account sessions before document delivery", async () => {
      const f = await setup();
      const id = await issue(f);
      const path = `/api/v1/customers/invoices/${id}/download`;
      const anonymous = await request(app).get(path);
      expect(anonymous.status).toBe(401);
      expect(anonymous.headers["content-disposition"]).toBeUndefined();
      await prisma.session.updateMany({
        where: { userId: f.customer.user.id },
        data: { revokedAt: new Date() },
      });
      const revoked = await request(app).get(path).set(f.customer.headers);
      expect(revoked.status).toBe(401);
      expect(revoked.headers["content-disposition"]).toBeUndefined();
    });

    it("retains account document reads in limited mode while catalogue mode closes customer access", async () => {
      const f = await setup();
      const id = await issue(f);
      await pay(f);
      const previous = env.PUBLIC_LAUNCH_MODE;
      try {
        env.PUBLIC_LAUNCH_MODE = "browse_enquiries";
        const limited = createApp({ checkReadiness: async () => undefined });
        const path = `/api/v1/customers/invoices/${id}/document`;
        expect((await request(limited).get(path).set(f.customer.headers)).status).toBe(
          200,
        );
        env.PUBLIC_LAUNCH_MODE = "catalogue";
        const catalogue = createApp({ checkReadiness: async () => undefined });
        expect((await request(catalogue).get(path).set(f.customer.headers)).status).toBe(
          403,
        );
      } finally {
        env.PUBLIC_LAUNCH_MODE = previous;
      }
    });

    it("keeps immutable invoice facts after catalogue and customer profile changes", async () => {
      const f = await setup();
      const id = await issue(f);
      await pay(f);
      const before = await documents.invoice(f.actor, id);
      await prisma.product.update({
        where: { id: f.inventory.productId },
        data: { name: "Later synthetic catalogue revision", priceKobo: 99999n },
      });
      await prisma.customerProfile.update({
        where: { id: f.customer.user.profile!.id },
        data: { firstName: "Later synthetic name" },
      });
      expect(await documents.invoice(f.actor, id)).toEqual(before);
    });

    it("preserves a synthetic historical guest invoice for internal review without account or guest HTTP access", async () => {
      const f = await fixture();
      const guest = await purchaseGuest(f.customer.user.email);
      // Historical persistence fixture: never use retired guest checkout or issue a new live transaction.
      const order = await prisma.order.create({
        data: {
          guestId: guest.access.guestId,
          customerId: null,
          branchId: f.branch.id,
          orderNumber: randomUUID(),
          customerName: "Synthetic historical buyer",
          customerEmail: guest.access.email,
          customerPhone: "+2348000000000",
          subtotalKobo: 30000n,
          totalKobo: 30000n,
          items: {
            create: {
              productId: f.inventory.productId,
              productName: "Historical fixture part",
              sku: randomUUID(),
              quantity: 3,
              unitPriceKobo: 10000n,
              subtotalKobo: 30000n,
            },
          },
        },
      });
      const source = {
        guestId: guest.access.guestId,
        customerId: null,
        orderId: order.id,
        subtotalKobo: 30000n,
        taxKobo: 0n,
        totalKobo: 30000n,
      };
      const snapshot = await prisma.$transaction((tx) =>
        buildInvoiceSnapshot(tx, source),
      );
      const paper = await prisma.invoice.create({
        data: {
          ...source,
          invoiceNumber: randomUUID(),
          documentSnapshot: snapshot,
          status: "ISSUED",
          issuedAt: new Date(),
        },
      });
      const internal = await get(f.admin, `/staff/invoices/${paper.id}/document`);
      expect(internal.status).toBe(200);
      expect(internal.body.data.billTo).toEqual(snapshot.billTo);
      expect(internal.body.data.totalKobo).toBe("30000");
      expect(
        (await get(f.customer, `/customers/invoices/${paper.id}/document`)).status,
      ).toBe(404);
      const path = `/api/v1/purchase/invoices/${paper.id}/document`;
      const cookie = `${purchaseCookieName}=${guest.sessionToken}`;
      expect((await request(app).get(path).set("Cookie", cookie)).status).toBe(410);
      expect(
        (
          await request(app)
            .get(path)
            .set("Cookie", `${cookie}; ${f.customer.headers.Cookie}`)
        ).status,
      ).toBe(410);
      await prisma.purchaseGuestSession.update({
        where: { id: guest.access.sessionId },
        data: { revokedAt: new Date() },
      });
      expect((await request(app).get(path).set("Cookie", cookie)).status).toBe(410);
      expect(await prisma.invoice.findUniqueOrThrow({ where: { id: paper.id } })).toEqual(
        paper,
      );
    });
  },
);
