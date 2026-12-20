import { randomUUID } from "node:crypto";
import {
  fixtureAcceptedReview,
  reviewFixtureOrderForPayment,
} from "../helpers/purchase-review.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/config/database.js";
import { env } from "../../src/config/env.js";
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

describe.skipIf(process.env.RUN_DATABASE_TESTS !== "true")(
  "customer-only gateway payment engine and retired guest boundaries",
  () => {
    beforeAll(() => assertIsolatedLoopbackDatabase());
    afterAll(() => prisma.$disconnect());

    it("requires the customer's displayed offer for a new intent while retaining exact receipt recovery", async () => {
      const f = await setup();
      const second = await fixture();
      const actor = await actorFor(second.customer);
      const createdId = await createOrder(second, 1);
      const review = await reviewFixtureOrderForPayment(createdId);
      const accepted = { id: review.id, revision: review.revision };
      const key = randomUUID();
      const prepare = (offer?: typeof accepted) =>
        f.payments.createIntent(
          actor,
          {
            targetType: "ORDER",
            targetId: createdId,
            purpose: "ORDER_PAYMENT",
            acceptedReview: offer,
          },
          key,
          context(),
        );
      await expect(prepare()).rejects.toMatchObject({ statusCode: 409 });
      await expect(
        prepare({ ...accepted, revision: accepted.revision + 1 }),
      ).rejects.toMatchObject({ statusCode: 409 });
      expect(await prisma.payment.count({ where: { orderId: createdId } })).toBe(0);
      const payment = (await prepare(accepted)) as {
        payment: { id: string };
        replayed: boolean;
      };
      expect(payment.replayed).toBe(false);
      expect(await prepare()).toMatchObject({
        replayed: true,
        payment: { id: payment.payment.id },
      });
      await expect(prepare({ ...accepted, id: randomUUID() })).rejects.toMatchObject({
        statusCode: 409,
      });
      expect(await prisma.payment.count({ where: { orderId: createdId } })).toBe(1);
      expect(f.commands).toHaveLength(0);
    });
    it.each([
      ["PAYSTACK", "DRAFT"],
      ["PAYSTACK", "ISSUED"],
      ["MONNIFY", "DRAFT"],
      ["MONNIFY", "ISSUED"],
    ] as const)(
      "verifies %s funds once for a %s invoice while preserving allocation and collection controls",
      async (provider, invoiceState) => {
        const f = await setup(),
          beforeUsers = await prisma.user.count();
        const originalInvoice = await prisma.invoice.findFirstOrThrow({
          where: { orderId: f.orderId },
        });

        expect(originalInvoice.status).toBe("DRAFT");
        expect(originalInvoice.issuedAt).toBeNull();
        expect(originalInvoice.paidAt).toBeNull();

        if (invoiceState === "ISSUED") {
          const issued = await post(
            f.admin,
            `/staff/invoices/${originalInvoice.id}/issue`,
            { expectedVersion: originalInvoice.version },
          );

          expect(issued.status, JSON.stringify(issued.body)).toBe(200);

          const current = await prisma.invoice.findUniqueOrThrow({
            where: { id: originalInvoice.id },
          });

          expect(current.status).toBe("ISSUED");
          expect(current.issuedAt).not.toBeNull();
          expect(current.paidAt).toBeNull();
        }

        const callbackSetting =
          provider === "PAYSTACK" ? "PAYSTACK_CALLBACK_URL" : "MONNIFY_CALLBACK_URL";
        const originalCallback = env[callbackSetting];
        env[callbackSetting] = "http://localhost:3000/payments/complete";
        let initialised: Awaited<ReturnType<typeof initialise>>;
        try {
          initialised = await initialise(f, provider);
        } finally {
          env[callbackSetting] = originalCallback;
        }
        expect(f.commands).toHaveLength(1);
        expect(f.commands[0]).toMatchObject({
          email: f.customer.user.email,
          customerName: "Synthetic Aftercare",
          amountKobo: 21500n,
          currency: "NGN",
        });
        const callback = new URL(f.commands[0]!.callbackUrl!);
        expect(callback.pathname).toBe("/payments/complete");
        expect(callback.searchParams.get("paymentId")).toBe(f.intent.payment.id);
        expect(callback.searchParams.get("attemptId")).toBe(initialised.attemptId);
        expect(await prisma.order.findUnique({ where: { id: f.orderId } })).toMatchObject(
          { paidAt: null, status: "PENDING" },
        );
        const verified = (await f.payments.verifyAttempt(
          f.actor,
          f.intent.payment.id,
          initialised.attemptId,
          context(),
        )) as { status: string };
        expect(verified.status).toBe("SUCCEEDED");
        await f.payments.verifyAttempt(
          f.actor,
          f.intent.payment.id,
          initialised.attemptId,
          context(),
        );
        const order = await prisma.order.findUniqueOrThrow({
          where: { id: f.orderId },
          include: { invoice: true },
        });
        expect(order.paidAt).not.toBeNull();
        expect(order).toMatchObject({
          status: "PENDING",
          confirmedAt: null,
          processingAt: null,
          readyAt: null,
        });
        expect(order.invoice).toMatchObject({
          id: originalInvoice.id,
          status: invoiceState === "ISSUED" ? "PAID" : "DRAFT",
          guestId: null,
          customerId: f.customer.user.profile!.id,
          subtotalKobo: 20000n,
          taxKobo: 1500n,
          totalKobo: 21500n,
        });

        expect(order.invoice?.documentSnapshot).toEqual(originalInvoice.documentSnapshot);

        if (invoiceState === "ISSUED") {
          expect(order.invoice?.issuedAt).not.toBeNull();
          expect(order.invoice?.paidAt).not.toBeNull();
        } else {
          expect(order.invoice?.issuedAt).toBeNull();
          expect(order.invoice?.paidAt).toBeNull();
        }
        expect(
          await prisma.paymentLedgerEntry.count({
            where: { paymentAttemptId: initialised.attemptId, type: "CAPTURE" },
          }),
        ).toBe(1);
        expect(
          await prisma.inventory.findUnique({ where: { id: f.inventory.id } }),
        ).toMatchObject({ quantity: 12, reserved: 4 });
        expect(await prisma.user.count()).toBe(beforeUsers);
        expect(
          (await get(f.customer, `/customers/payments/${f.intent.payment.id}`)).status,
        ).toBe(200);
      },
    );

    it("scopes intent replay and gateway state to the current account", async () => {
      const f = await setup();
      const replay = await f.payments.createIntent(
        f.actor,
        { targetType: "ORDER", targetId: f.orderId, purpose: "ORDER_PAYMENT" },
        f.intentKey,
        context(),
      );
      expect(replay).toMatchObject({
        replayed: true,
        payment: { id: f.intent.payment.id },
      });
      const other = await actorFor(await account("CUSTOMER"));
      await expect(
        f.payments.customerGet(other, f.intent.payment.id),
      ).rejects.toMatchObject({ statusCode: 404 });
      await expect(
        f.payments.initializePaystack(
          other,
          f.intent.payment.id,
          randomUUID(),
          context(),
        ),
      ).rejects.toMatchObject({ statusCode: 404 });
      expect(f.commands).toHaveLength(0);
    });

    it("refuses retired guest payment writes even with the owning account's email", async () => {
      const f = await setup();
      const guest = await purchaseGuest(f.customer.user.email);
      const credentials = {
        sessionToken: guest.sessionToken,
        csrfToken: guest.csrfToken,
      };
      const attempts = await prisma.paymentAttempt.count({
        where: { paymentId: f.intent.payment.id },
      });
      await expect(
        f.payments.guestCreateIntent(credentials, f.orderId, randomUUID(), context()),
      ).rejects.toMatchObject({ statusCode: 410 });
      await expect(
        f.payments.guestInitialize(
          credentials,
          f.intent.payment.id,
          randomUUID(),
          context(),
          "PAYSTACK",
        ),
      ).rejects.toMatchObject({ statusCode: 410 });
      await expect(
        f.payments.guestVerifyAttempt(
          credentials,
          f.intent.payment.id,
          randomUUID(),
          context(),
        ),
      ).rejects.toMatchObject({ statusCode: 410 });
      expect(
        await prisma.paymentAttempt.count({ where: { paymentId: f.intent.payment.id } }),
      ).toBe(attempts);
      expect(f.commands).toHaveLength(0);
      expect(f.results.verifications).toBe(0);
    });

    it("recovers an original initialized attempt without creating another charge request", async () => {
      const f = await setup(),
        key = f.intentKey;
      const first = await initialise(f, "PAYSTACK", key),
        second = await initialise(f, "PAYSTACK", key);
      expect(second).toMatchObject({
        attemptId: first.attemptId,
        authorizationUrl: first.authorizationUrl,
        replayed: true,
      });
      expect(f.commands).toHaveLength(1);
      expect(
        await prisma.paymentAttempt.count({ where: { paymentId: f.intent.payment.id } }),
      ).toBe(1);
    });

    it("rejects missing CSRF and revoked account sessions before payment initialization", async () => {
      const f = await setup();
      const path = `/api/v1/customers/payments/${f.intent.payment.id}/paystack`;
      const denied = await request(app)
        .post(path)
        .set("Cookie", f.customer.headers.Cookie)
        .set("Origin", f.customer.headers.Origin)
        .set("Idempotency-Key", randomUUID())
        .send({});
      expect(denied.status).toBe(403);
      await prisma.session.update({
        where: { id: f.actor.sessionId },
        data: { revokedAt: new Date() },
      });
      const revoked = await request(app)
        .post(path)
        .set(f.customer.headers)
        .set("Idempotency-Key", randomUUID())
        .send({});
      expect(revoked.status).toBe(401);
      expect(
        await prisma.paymentAttempt.count({ where: { paymentId: f.intent.payment.id } }),
      ).toBe(0);
      expect(f.commands).toHaveLength(0);
    });

    it.each(["amount", "currency"] as const)(
      "records %s mismatch for review without marking the customer order paid",
      async (kind) => {
        const f = await setup(),
          initialised = await initialise(f);
        if (kind === "amount") f.results.amount = 1n;
        else f.results.currency = "USD";
        const result = (await f.payments.verifyAttempt(
          f.actor,
          f.intent.payment.id,
          initialised.attemptId,
          context(),
        )) as { status: string };
        expect(result.status).toBe("REQUIRES_REVIEW");
        expect(await prisma.order.findUnique({ where: { id: f.orderId } })).toMatchObject(
          { paidAt: null, status: "PENDING" },
        );
        expect(
          await prisma.paymentAnomaly.count({
            where: { paymentId: f.intent.payment.id },
          }),
        ).toBeGreaterThan(0);
      },
    );

    it("keeps a pending provider observation separate from confirmed payment", async () => {
      const f = await setup(),
        initialised = await initialise(f);
      f.results.status = "pending";
      const result = (await f.payments.verifyAttempt(
        f.actor,
        f.intent.payment.id,
        initialised.attemptId,
        context(),
      )) as { status: string };
      expect(result.status).not.toBe("SUCCEEDED");
      expect(await prisma.order.findUnique({ where: { id: f.orderId } })).toMatchObject({
        paidAt: null,
      });
      expect(
        await prisma.paymentLedgerEntry.count({
          where: { paymentAttemptId: initialised.attemptId, type: "CAPTURE" },
        }),
      ).toBe(0);
    });

    it("uses the existing approved late-capture reversal policy without inventing a refund approver", async () => {
      const f = await setup(),
        initialised = await initialise(f);
      await prisma.order.update({
        where: { id: f.orderId },
        data: { paymentDueAt: new Date(Date.now() - 1_000) },
      });
      await f.payments.verifyAttempt(
        f.actor,
        f.intent.payment.id,
        initialised.attemptId,
        context(),
      );
      expect(await prisma.order.findUnique({ where: { id: f.orderId } })).toMatchObject({
        paidAt: null,
      });
      expect(
        await prisma.refund.findFirst({
          where: { paymentAttemptId: initialised.attemptId },
        }),
      ).toMatchObject({
        authorizationKind: "SYSTEM_LATE_ORDER",
        requestedByUserId: null,
        approvedByUserId: null,
        amountKobo: 21500n,
      });
    });

    it.each(["browse_enquiries", "catalogue"] as const)(
      "keeps retired payment writes closed in %s mode",
      async (mode) => {
        const f = await setup();
        const guest = await purchaseGuest(f.customer.user.email);
        const credentials = {
          sessionToken: guest.sessionToken,
          csrfToken: guest.csrfToken,
        };
        const previous = env.PUBLIC_LAUNCH_MODE;
        try {
          env.PUBLIC_LAUNCH_MODE = mode;
          await expect(
            f.payments.guestInitialize(
              credentials,
              f.intent.payment.id,
              randomUUID(),
              context(),
              "PAYSTACK",
            ),
          ).rejects.toMatchObject({ statusCode: 410 });
          await expect(
            f.payments.guestCreateIntent(credentials, f.orderId, randomUUID(), context()),
          ).rejects.toMatchObject({ statusCode: 410 });
        } finally {
          env.PUBLIC_LAUNCH_MODE = previous;
        }
        expect(f.commands).toHaveLength(0);
      },
    );

    it("rejects a retired guest return origin before opening a provider attempt", async () => {
      const f = await setup();
      const guest = await purchaseGuest(f.customer.user.email);
      await expect(
        f.payments.guestInitialize(
          { sessionToken: guest.sessionToken, csrfToken: guest.csrfToken },
          f.intent.payment.id,
          randomUUID(),
          context(),
          "PAYSTACK",
          "https://untrusted.example",
        ),
      ).rejects.toMatchObject({ statusCode: 410 });
      expect(f.commands).toHaveLength(0);
      expect(
        await prisma.paymentAttempt.count({ where: { paymentId: f.intent.payment.id } }),
      ).toBe(0);
    });
  },
);
