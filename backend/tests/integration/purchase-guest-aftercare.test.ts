import { randomUUID } from "node:crypto";
import {
  fixtureAcceptedReview,
  reviewFixtureOrderForPayment,
} from "../helpers/purchase-review.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/config/database.js";
import { env } from "../../src/config/env.js";
import { createApp } from "../../src/app.js";
import { OrdersService } from "../../src/modules/orders/orders.service.js";
import { OrderAftercareService } from "../../src/modules/orders/order-aftercare.service.js";
import { readAftercareReceipt } from "../../src/modules/orders/order-aftercare-receipt.js";
import { OperationalAlertsWorker } from "../../src/workers/operational-alerts.worker.js";
import { testCapability } from "../helpers/owner-policy.js";
import { testRefundAuthority } from "../helpers/refund-authority.js";
import { hashToken } from "../../src/common/security/session-tokens.js";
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
    role: buyer.user.role,
    sessionId: session.id,
    mfaRequired: session.mfaRequired,
    mfaVerifiedAt: session.mfaVerifiedAt,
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
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  return {
    ...f,
    orderVersion: order.version,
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

const aftercare = new OrderAftercareService();
const orders = new OrdersService();
const key = () => `aftercare-v1.${Date.now()}.${randomUUID()}`;
type Setup = Awaited<ReturnType<typeof setup>>;
const cancel = (f: Setup, expectedVersion = f.orderVersion) =>
  orders.customerCancel(
    f.actor,
    f.orderId,
    { expectedVersion, reason: "Synthetic cancellation before confirmation" },
    context(),
  );
async function intake(f: Setup, kind: "RETURN" | "CANCELLATION" = "RETURN") {
  const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: f.orderId } });
  return {
    kind,
    reason: "Synthetic buyer request requiring staff review",
    items: [{ orderItemId: item.id, quantity: 1 }],
  };
}
async function pay(f: Setup) {
  const attempt = await initialise(f);
  await f.payments.verifyAttempt(
    f.actor,
    f.intent.payment.id,
    attempt.attemptId,
    context(),
  );
  return attempt.attemptId;
}
async function historicalCapture(paidBeforeCancellation: boolean, guestOwned = true) {
  const f = await fixture(),
    guest = await purchaseGuest(f.customer.user.email);
  // Seed historical persistence only; no retired checkout, guest payment, or live gateway command.
  const now = new Date(),
    earlier = new Date(now.getTime() - 60_000);
  const order = await prisma.order.create({
    data: {
      guestId: guestOwned ? guest.access.guestId : null,
      customerId: guestOwned ? null : f.customer.user.profile!.id,
      branchId: f.branch.id,
      orderNumber: randomUUID(),
      customerEmail: guest.access.email,
      customerName: "Synthetic historical buyer",
      customerPhone: "+2348000000000",
      subtotalKobo: 20000n,
      taxKobo: 1500n,
      totalKobo: 21500n,
      status: "CANCELLED",
      cancelledAt: earlier,
      cancellationReason: "Synthetic historical cancellation",
      paidAt: paidBeforeCancellation ? new Date(earlier.getTime() - 1000) : null,
      items: {
        create: {
          productId: f.inventory.productId,
          productName: "Synthetic historical part",
          sku: randomUUID(),
          quantity: 2,
          unitPriceKobo: 10000n,
          subtotalKobo: 20000n,
        },
      },
    },
  });
  const payment = await prisma.payment.create({
    data: {
      orderId: order.id,
      customerId: order.customerId,
      paymentNumber: randomUUID(),
      purpose: "ORDER_PAYMENT",
      amountKobo: 21500n,
      idempotencyKeyHash: hashToken("payment-intent-idempotency", randomUUID()),
    },
  });
  const capturedAt = paidBeforeCancellation ? new Date(earlier.getTime() - 1000) : now;
  const attempt = await prisma.paymentAttempt.create({
    data: {
      paymentId: payment.id,
      attemptNumber: 1,
      internalReference: randomUUID(),
      provider: "PAYSTACK",
      status: "SUCCESSFUL",
      verificationStatus: "VERIFIED",
      amountKobo: 21500n,
      verifiedAmountKobo: 21500n,
      verifiedCurrency: "NGN",
      providerReference: randomUUID(),
      gatewayTransactionId: randomUUID(),
      paidAt: capturedAt,
      verifiedAt: now,
    },
  });
  await prisma.paymentLedgerEntry.create({
    data: {
      paymentAttemptId: attempt.id,
      sourceKey: `capture:${attempt.id}`,
      type: "CAPTURE",
      direction: "CREDIT",
      amountKobo: 21500n,
      currency: "NGN",
      occurredAt: capturedAt,
    },
  });
  await prisma.payment.update({
    where: { id: payment.id },
    data: {
      status: "SUCCEEDED",
      settledAttemptId: attempt.id,
      succeededAt: capturedAt,
    },
  });
  return {
    ...f,
    order,
    attempt,
    operator: await actorFor(f.admin),
    payments: new PaymentsService(prisma, new PaymentProviderRegistry({})),
  };
}

describe.skipIf(process.env.RUN_DATABASE_TESTS !== "true")(
  "account cancellation, aftercare and retained historical guest refund review",
  () => {
    beforeAll(() => assertIsolatedLoopbackDatabase());
    afterAll(() => prisma.$disconnect());

    it("cancels unpaid owned order once under concurrent retries and releases only its holds", async () => {
      const f = await setup();
      const results = await Promise.all([cancel(f), cancel(f)]);
      for (const result of results)
        expect(result).toMatchObject({ id: f.orderId, status: "CANCELLED" });
      expect(
        await prisma.inventory.findUnique({ where: { id: f.inventory.id } }),
      ).toMatchObject({ quantity: 12, reserved: 2 });
      expect(
        await prisma.refund.count({
          where: { paymentAttempt: { payment: { orderId: f.orderId } } },
        }),
      ).toBe(0);
      const logs = await prisma.auditLog.findMany({
        where: { entityId: f.orderId, action: "STATUS_CHANGE" },
      });
      expect(
        logs.filter(
          (log) => (log.newValues as { status?: string } | null)?.status === "CANCELLED",
        ),
      ).toHaveLength(1);
      expect(
        logs.find(
          (log) => (log.newValues as { status?: string } | null)?.status === "CANCELLED",
        ),
      ).toMatchObject({ userId: f.customer.user.id });
      expect(
        (await get(f.customer, `/customers/orders/${f.orderId}`)).body.data,
      ).toMatchObject({ id: f.orderId, status: "CANCELLED" });
    });

    it("enforces ownership, CSRF, overposting and current versions", async () => {
      const f = await setup(),
        other = await account("CUSTOMER"),
        path = `/api/v1/customers/orders/${f.orderId}/cancel`;
      const input = { expectedVersion: f.orderVersion, reason: "Synthetic cancellation" };
      expect((await request(app).post(path).set(other.headers).send(input)).status).toBe(
        404,
      );
      expect(
        (
          await request(app)
            .post(path)
            .set("Cookie", f.customer.headers.Cookie)
            .set("Origin", f.customer.headers.Origin)
            .send(input)
        ).status,
      ).toBe(403);
      await expect(cancel(f, 99)).rejects.toMatchObject({ statusCode: 409 });
      expect(
        (
          await request(app)
            .post(path)
            .set(f.customer.headers)
            .send({ ...input, guestId: randomUUID() })
        ).status,
      ).toBe(422);
      expect(await prisma.order.findUnique({ where: { id: f.orderId } })).toMatchObject({
        status: "PENDING",
        version: f.orderVersion,
      });
    });

    it("records partial aftercare once and exposes only customer-visible fields over HTTP", async () => {
      const f = await setup(),
        input = await intake(f),
        requestKey = key();
      const response = await request(app)
        .post(`/api/v1/customers/orders/${f.orderId}/aftercare`)
        .set(f.customer.headers)
        .set("Idempotency-Key", requestKey)
        .send(input);
      expect(response.status).toBe(201);
      expect(response.body.data).toMatchObject({
        orderId: f.orderId,
        kind: "RETURN",
        items: input.items,
        replayed: false,
      });
      for (const field of [
        "guestId",
        "customerId",
        "inspectionNote",
        "policySnapshot",
        "reviewReason",
      ])
        expect(response.body.data[field]).toBeUndefined();
      const replay = await aftercare.requestPartial(
        f.actor,
        f.orderId,
        input,
        context(),
        requestKey,
      );
      expect(replay).toMatchObject({
        id: response.body.data.id,
        customerId: f.customer.user.profile!.id,
        guestId: null,
        replayed: true,
      });
      const list = await get(f.customer, `/customers/orders/${f.orderId}/aftercare`);
      expect(list.status).toBe(200);
      expect(list.body.data).toHaveLength(1);
      await expect(
        aftercare.requestPartial(
          f.actor,
          f.orderId,
          { ...input, reason: "Changed content on the same retry key" },
          context(),
          requestKey,
        ),
      ).rejects.toMatchObject({ statusCode: 409 });
    });

    it("rejects excess quantities, foreign order lines and foreign owners", async () => {
      const f = await setup(),
        other = await account("CUSTOMER"),
        input = await intake(f);
      await expect(
        aftercare.requestPartial(
          f.actor,
          f.orderId,
          { ...input, items: [{ ...input.items[0]!, quantity: 3 }] },
          context(),
          key(),
        ),
      ).rejects.toMatchObject({ statusCode: 409 });
      await expect(
        aftercare.requestPartial(f.actor, f.order.id, input, context(), key()),
      ).rejects.toMatchObject({ statusCode: 409 });
      await expect(
        aftercare.list(await actorFor(other), f.orderId),
      ).rejects.toMatchObject({ statusCode: 404 });
      expect(
        await prisma.orderAftercareRequest.count({ where: { orderId: f.orderId } }),
      ).toBe(0);
    });

    it("keeps confirmed order cancellation as reviewed request without moving funds or stock", async () => {
      const f = await setup();
      await pay(f);
      const paid = await prisma.order.findUniqueOrThrow({ where: { id: f.orderId } });
      await orders.transition(
        await actorFor(f.admin),
        f.orderId,
        { expectedVersion: paid.version, status: "CONFIRMED" },
        context(),
      );
      const confirmed = await prisma.order.findUniqueOrThrow({
        where: { id: f.orderId },
      });
      const saved = await cancel(f, confirmed.version);
      expect(saved).toMatchObject({
        status: "CONFIRMED",
        cancellationRequest: { kind: "CANCELLATION", status: "REQUESTED" },
      });
      expect(await prisma.order.findUnique({ where: { id: f.orderId } })).toMatchObject({
        status: "CONFIRMED",
      });
      expect(
        await prisma.inventory.findUnique({ where: { id: f.inventory.id } }),
      ).toMatchObject({ quantity: 10, reserved: 2 });
      expect(
        await prisma.refund.count({
          where: { paymentAttempt: { payment: { orderId: f.orderId } } },
        }),
      ).toBe(0);
    });

    it("enforces limited-mode HTTP mutation restrictions, catalogue closure and revoked sessions", async () => {
      const f = await setup(),
        previous = env.PUBLIC_LAUNCH_MODE;
      const path = `/api/v1/customers/orders/${f.orderId}/aftercare`;
      try {
        env.PUBLIC_LAUNCH_MODE = "browse_enquiries";
        const limited = createApp({ checkReadiness: async () => undefined });
        expect((await request(limited).get(path).set(f.customer.headers)).status).toBe(
          200,
        );
        expect(
          (
            await request(limited)
              .post(path)
              .set(f.customer.headers)
              .set("Idempotency-Key", key())
              .send(await intake(f))
          ).status,
        ).toBe(403);
        expect(
          (
            await request(limited)
              .post(`/api/v1/customers/orders/${f.orderId}/cancel`)
              .set(f.customer.headers)
              .send({ expectedVersion: f.orderVersion, reason: "Synthetic cancellation" })
          ).status,
        ).toBe(403);
        env.PUBLIC_LAUNCH_MODE = "catalogue";
        const catalogue = createApp({ checkReadiness: async () => undefined });
        expect((await request(catalogue).get(path).set(f.customer.headers)).status).toBe(
          403,
        );
      } finally {
        env.PUBLIC_LAUNCH_MODE = previous;
      }
      await prisma.session.updateMany({
        where: { userId: f.customer.user.id },
        data: { revokedAt: new Date() },
      });
      expect((await request(app).get(path).set(f.customer.headers)).status).toBe(401);
    });

    it("requests one full pre-confirmation account refund and requires independent human approval", async () => {
      const f = await setup(),
        attemptId = await pay(f);
      await cancel(f);
      await cancel(f);
      const refunds = await prisma.refund.findMany({
        where: { paymentAttemptId: attemptId },
      });
      expect(refunds).toHaveLength(1);
      expect(refunds[0]).toMatchObject({
        requestedByUserId: f.customer.user.id,
        approvedByUserId: null,
        status: "REQUESTED",
        authorizationKind: "HUMAN",
        amountKobo: 21500n,
      });
      const approver = await actorFor(f.admin);
      await testCapability(f.admin.user.id, "REFUND_APPROVE");
      await testRefundAuthority(f.admin.user.id);
      await f.payments.decideRefund(
        approver,
        refunds[0]!.id,
        { decision: "APPROVED" },
        context(),
      );
      expect(
        await prisma.refund.findUnique({ where: { id: refunds[0]!.id } }),
      ).toMatchObject({ status: "APPROVED", approvedByUserId: f.admin.user.id });
    });

    it("alerts on a cancelled account without buyer audit and continues historical guest review", async () => {
      const blocked = await historicalCapture(true, false);
      // Even without a supply exception, a direct account retry cannot create a refund.
      await new OrdersService().customerCancel(
        await actorFor(blocked.customer),
        blocked.order.id,
        { expectedVersion: blocked.order.version, reason: "Synthetic account retry" },
        context(),
      );
      expect(
        await prisma.refund.count({
          where: { paymentAttemptId: blocked.attempt.id },
        }),
      ).toBe(0);
      const guest = await historicalCapture(true);
      const before = await prisma.order.findUniqueOrThrow({
        where: { id: blocked.order.id },
      });
      await new OperationalAlertsWorker().runOnce();
      expect(
        await prisma.refund.count({ where: { paymentAttemptId: blocked.attempt.id } }),
      ).toBe(0);
      expect(
        await prisma.order.findUniqueOrThrow({ where: { id: blocked.order.id } }),
      ).toEqual(before);
      expect(
        await prisma.operationalAlert.findUnique({
          where: { key: `account-cancellation-refund:${blocked.order.id}` },
        }),
      ).toMatchObject({
        category: "ACCOUNT_ORDER_REFUND_REVIEW",
        resourceId: blocked.order.id,
        resolvedAt: null,
      });
      expect(
        await prisma.operationalAlert.findUnique({
          where: { key: `guest-cancellation-refund:${guest.order.id}` },
        }),
      ).toMatchObject({
        category: "GUEST_ORDER_REFUND_REVIEW",
        resourceId: guest.order.id,
        resolvedAt: null,
      });
      expect(
        await prisma.refund.count({ where: { paymentAttemptId: guest.attempt.id } }),
      ).toBe(0);
    });

    it.each([true, false])(
      "retains human review of a historical guest capture (paidAt present: %s)",
      async (paidBefore) => {
        const f = await historicalCapture(paidBefore),
          attemptId = f.attempt.id;
        const alertKey = `guest-cancellation-refund:${f.order.id}`;
        await new OperationalAlertsWorker().runOnce();
        expect(
          await prisma.operationalAlert.findUnique({ where: { key: alertKey } }),
        ).toMatchObject({ category: "GUEST_ORDER_REFUND_REVIEW", resolvedAt: null });
        expect(
          await prisma.refund.count({ where: { paymentAttemptId: attemptId } }),
        ).toBe(0);
        await expect(
          f.payments.requestRefund(
            f.operator,
            {
              paymentAttemptId: attemptId,
              amountKobo: 20000n,
              reason: "Synthetic full free cancellation",
            },
            randomUUID(),
            context(),
          ),
        ).rejects.toMatchObject({ statusCode: 409 });
        const requested = (await f.payments.requestRefund(
          f.operator,
          {
            paymentAttemptId: attemptId,
            amountKobo: 21500n,
            reason: "Synthetic full free cancellation",
          },
          randomUUID(),
          context(),
        )) as { refund: { id: string } };
        expect(
          await prisma.refund.findUnique({ where: { id: requested.refund.id } }),
        ).toMatchObject({
          requestedByUserId: f.admin.user.id,
          approvedByUserId: null,
          authorizationKind: "HUMAN",
          status: "REQUESTED",
          amountKobo: 21500n,
        });
        await testCapability(f.admin.user.id, "REFUND_APPROVE");
        await testRefundAuthority(f.admin.user.id);
        await expect(
          f.payments.decideRefund(
            f.operator,
            requested.refund.id,
            { decision: "APPROVED" },
            context(),
          ),
        ).rejects.toMatchObject({ statusCode: 409 });
        await new OperationalAlertsWorker().runOnce();
        expect(
          (await prisma.operationalAlert.findUniqueOrThrow({ where: { key: alertKey } }))
            .resolvedAt,
        ).not.toBeNull();
        const approver = await account("ADMIN");
        await testCapability(approver.user.id, "REFUND_APPROVE");
        await f.payments.decideRefund(
          await actorFor(approver),
          requested.refund.id,
          {
            decision: "CANCELLED",
            note: "Synthetic request needs corrected operator evidence",
          },
          context(),
        );
        await new OperationalAlertsWorker().runOnce();
        expect(
          (await prisma.operationalAlert.findUniqueOrThrow({ where: { key: alertKey } }))
            .resolvedAt,
        ).toBeNull();
        expect(
          await prisma.order.findUniqueOrThrow({ where: { id: f.order.id } }),
        ).toEqual(f.order);
      },
    );

    it("recovers original authenticated aftercare receipt using the server clock", async () => {
      const f = await setup(),
        input = await intake(f),
        requestKey = key();
      const reply = await request(app)
        .post(`/api/v1/customers/orders/${f.orderId}/aftercare`)
        .set(f.customer.headers)
        .set("Idempotency-Key", requestKey)
        .send(input);
      expect(reply.status).toBe(201);
      const recover = (requestKey: string) =>
        prisma.$transaction((tx) =>
          readAftercareReceipt(
            tx,
            f.actor.userId,
            `aftercare:${f.orderId}:${f.actor.userId}`,
            requestKey,
            (id) =>
              tx.orderAftercareRequest.findFirst({
                where: {
                  id,
                  orderId: f.orderId,
                  customerId: f.customer.user.profile!.id,
                },
              }),
          ),
        );
      expect(await recover(requestKey)).toMatchObject({
        found: true,
        canStartNew: false,
        record: { id: reply.body.data.id },
      });
      expect(
        await recover(`aftercare-v1.${Date.now() - 86_460_000}.${randomUUID()}`),
      ).toMatchObject({ found: false, record: null, canStartNew: true });
      await expect(
        recover(`aftercare-v1.${Date.now() + 120_000}.${randomUUID()}`),
      ).rejects.toMatchObject({ statusCode: 409 });
      const other = await account("CUSTOMER");
      expect((await get(other, `/customers/orders/${f.orderId}/aftercare`)).status).toBe(
        404,
      );
    });

    it("shows payment destinations only to existing administrators", async () => {
      const f = await setup();
      const admin = await get(f.admin, `/staff/orders/${f.orderId}`);
      expect(admin.status).toBe(200);
      expect(admin.body.data.paymentReferences).toEqual([
        {
          id: f.intent.payment.id,
          paymentNumber: expect.any(String),
          status: "REQUIRES_PAYMENT",
        },
      ]);
      const staff = await get(f.staff, `/staff/orders/${f.orderId}`);
      expect(staff.status).toBe(200);
      expect(staff.body.data.paymentReferences).toBeUndefined();
    });
  },
);
