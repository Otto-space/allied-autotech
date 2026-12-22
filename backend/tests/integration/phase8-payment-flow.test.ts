import { ManualRefundsService } from "../../src/modules/payments/manual-refunds.service.js";
import type { AuthenticatedActor } from "../../src/common/contracts/actor.js";
import { testCapability } from "../helpers/owner-policy.js";
import { testRefundAuthority } from "../helpers/refund-authority.js";
import { RefundWorker } from "../../src/workers/refund.worker.js";
import { randomUUID } from "node:crypto";
import {
  fixtureAcceptedReview,
  reviewFixtureOrderForPayment,
} from "../helpers/purchase-review.js";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { sessionCookieName } from "../../src/common/security/cookies.js";
import { hashPassword } from "../../src/common/security/passwords.js";
import {
  generateOpaqueToken,
  hashToken,
} from "../../src/common/security/session-tokens.js";
import { prisma } from "../../src/config/database.js";
import type { UserRole } from "../../src/generated/prisma/enums.js";
import type { PaymentProviderPort } from "../../src/providers/payments/payment-provider.port.js";
import { PaymentProviderRegistry } from "../../src/providers/payments/payment-provider.registry.js";
import { PaymentsService } from "../../src/modules/payments/payments.service.js";

const runDatabaseTests = process.env.RUN_DATABASE_TESTS === "true";
const origin = "http://localhost:3000";
async function user(role: UserRole, branchId?: string) {
  const id = randomUUID();
  return prisma.user.create({
    data: {
      id,
      email: `p8-${role.toLowerCase()}-${id}@example.test`,
      passwordHash: await hashPassword(`phase eight passphrase ${id}`),
      role,
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
      ...(role === "CUSTOMER"
        ? {
            profile: {
              create: {
                firstName: "Phase",
                lastName: "Eight",
                phone: `+23480${id.replaceAll("-", "").slice(0, 8)}`,
              },
            },
          }
        : {
            staffProfile: {
              create: { firstName: "Phase", lastName: role, branchId: branchId ?? null },
            },
          }),
    },
    select: { id: true, role: true, profile: { select: { id: true } } },
  });
}
async function session(userId: string, role: UserRole) {
  const token = generateOpaqueToken();
  const csrf = generateOpaqueToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 3_600_000);
  const stored = await prisma.session.create({
    data: {
      userId,
      tokenHash: hashToken("session", token),
      csrfTokenHash: hashToken("csrf", csrf),
      expiresAt,
      idleExpiresAt: expiresAt,
      createdAt: now,
      lastRotatedAt: now,
      mfaRequired: role !== "CUSTOMER",
      mfaVerifiedAt: role === "CUSTOMER" ? null : now,
    },
  });
  return { id: stored.id, cookie: `${sessionCookieName}=${token}`, csrf };
}
const headers = (value: Awaited<ReturnType<typeof session>>, key?: string) => ({
  Origin: origin,
  Cookie: value.cookie,
  "X-CSRF-Token": value.csrf,
  ...(key ? { "Idempotency-Key": key } : {}),
});

describe.skipIf(!runDatabaseTests)("Phase 8 payment flow", () => {
  afterAll(async () => prisma.$disconnect());
  it("settles reviewed manual payments once and prevents over-refunds", async () => {
    const app = createApp({ checkReadiness: async () => undefined });
    const branch = await prisma.branch.create({
      data: {
        code: `P8-${randomUUID().slice(0, 8)}`,
        name: "Phase Eight",
        address: "8 Test Road",
        city: "Lagos",
        state: "Lagos",
      },
    });
    const other = await prisma.branch.create({
      data: {
        code: `P8-${randomUUID().slice(0, 8)}`,
        name: "Other Eight",
        address: "9 Test Road",
        city: "Abuja",
        state: "FCT",
      },
    });
    const [customer, requester, otherStaff, admin] = await Promise.all([
      user("CUSTOMER"),
      user("ADMIN"),
      user("STAFF", other.id),
      user("ADMIN"),
    ]);
    await testCapability(admin.id, "REFUND_APPROVE");
    await testRefundAuthority(admin.id);
    const [customerSession, requesterSession, otherSession, adminSession] =
      await Promise.all([
        session(customer.id, customer.role),
        session(requester.id, requester.role),
        session(otherStaff.id, otherStaff.role),
        session(admin.id, admin.role),
      ]);
    const order = await prisma.order.create({
      data: {
        customerId: customer.profile!.id,
        branchId: branch.id,
        orderNumber: `P8-${randomUUID()}`,
        status: "PENDING",
        currency: "NGN",
        subtotalKobo: 10_000n,
        totalKobo: 10_000n,
        customerName: "Phase Eight",
        customerEmail: `snapshot-${randomUUID()}@example.test`,
        customerPhone: "+2348000000000",
        paymentDueAt: new Date(Date.now() + 3_600_000),
      },
    });
    await reviewFixtureOrderForPayment(order.id);
    const create = await request(app)
      .post("/api/v1/customers/payments")
      .set(headers(customerSession, "p8-payment-intent"))
      .send({
        targetType: "ORDER",
        targetId: order.id,
        purpose: "ORDER_PAYMENT",
        acceptedReview: await fixtureAcceptedReview(order.id),
      });
    expect(create.status).toBe(201);
    expect(create.body.data.payment.amountKobo).toBe("10000");
    const paymentId = create.body.data.payment.id as string;
    const replay = await request(app)
      .post("/api/v1/customers/payments")
      .set(headers(customerSession, "p8-payment-intent"))
      .send({
        targetType: "ORDER",
        targetId: order.id,
        purpose: "ORDER_PAYMENT",
        acceptedReview: await fixtureAcceptedReview(order.id),
      });
    expect(replay.body.data.replayed).toBe(true);
    const transferredAt = new Date().toISOString();
    const manual = await request(app)
      .post(`/api/v1/customers/payments/${paymentId}/manual`)
      .set(headers(customerSession, "p8-manual-payment"))
      .send({
        method: "BANK_TRANSFER",
        bankReference: "P8-TRANSFER",
        payerName: "Phase Eight",
        transferredAt,
      });
    expect(manual.status).toBe(201);
    const attemptId = manual.body.data.attempts[0].id as string;
    const manualReplay = await request(app)
      .post(`/api/v1/customers/payments/${paymentId}/manual`)
      .set(headers(customerSession, "p8-manual-payment"))
      .send({
        method: "BANK_TRANSFER",
        bankReference: "P8-TRANSFER",
        payerName: "Phase Eight",
        transferredAt,
      });
    expect(manualReplay.status).toBe(201);
    expect(manualReplay.body.data.replayed).toBe(true);
    expect(
      await prisma.paymentAttempt.count({
        where: { paymentId, provider: "MANUAL" },
      }),
    ).toBe(1);
    const review = await request(app)
      .post(`/api/v1/staff/payments/manual-attempts/${attemptId}/review`)
      .set(headers(adminSession))
      .send({
        decision: "APPROVED",
        reviewerNote: "Matched independently against bank records",
      });
    expect(review.status).toBe(200);
    expect(review.body.data.status).toBe("SUCCEEDED");
    expect(
      await prisma.paymentLedgerEntry.count({
        where: { paymentAttemptId: attemptId, type: "CAPTURE" },
      }),
    ).toBe(1);
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paidAt,
    ).not.toBeNull();
    await prisma.order.update({
      where: { id: order.id },
      data: { status: "PROCESSING", processingAt: new Date() },
    });
    const settledReplay = await request(app)
      .post("/api/v1/customers/payments")
      .set(headers(customerSession, "p8-payment-intent"))
      .send({
        targetType: "ORDER",
        targetId: order.id,
        purpose: "ORDER_PAYMENT",
        acceptedReview: await fixtureAcceptedReview(order.id),
      });
    expect(settledReplay.status).toBe(201);
    expect(settledReplay.body.data.replayed).toBe(true);
    expect(settledReplay.body.data.payment.id).toBe(paymentId);
    expect(settledReplay.body.data.payment.status).toBe("SUCCEEDED");
    const newIntent = await request(app)
      .post("/api/v1/customers/payments")
      .set(headers(customerSession, "p8-new-key-after-processing"))
      .send({
        targetType: "ORDER",
        targetId: order.id,
        purpose: "ORDER_PAYMENT",
        acceptedReview: await fixtureAcceptedReview(order.id),
      });
    expect(newIntent.status).toBe(404);
    expect(await prisma.payment.count({ where: { orderId: order.id } })).toBe(1);
    const changedReplay = await request(app)
      .post("/api/v1/customers/payments")
      .set(headers(customerSession, "p8-payment-intent"))
      .send({ targetType: "ORDER", targetId: randomUUID(), purpose: "ORDER_PAYMENT" });
    expect(changedReplay.status).toBe(409);
    const stranger = await user("CUSTOMER");
    const strangerSession = await session(stranger.id, stranger.role);
    const stolenReplay = await request(app)
      .post("/api/v1/customers/payments")
      .set(headers(strangerSession, "p8-payment-intent"))
      .send({
        targetType: "ORDER",
        targetId: order.id,
        purpose: "ORDER_PAYMENT",
        acceptedReview: await fixtureAcceptedReview(order.id),
      });
    expect(stolenReplay.status).toBe(404);
    expect(stolenReplay.body).not.toHaveProperty("data");
    const crossBranch = await request(app)
      .get("/api/v1/staff/payments")
      .set("Cookie", otherSession.cookie);
    expect(crossBranch.status).toBe(403);
    expect(crossBranch.body).not.toHaveProperty("data");
    const refunds = await Promise.all([
      request(app)
        .post("/api/v1/staff/payments/refunds")
        .set(headers(requesterSession, "p8-refund-one"))
        .send({
          paymentAttemptId: attemptId,
          amountKobo: "7000",
          reason: "Approved partial refund",
        }),
      request(app)
        .post("/api/v1/staff/payments/refunds")
        .set(headers(requesterSession, "p8-refund-two"))
        .send({
          paymentAttemptId: attemptId,
          amountKobo: "7000",
          reason: "Concurrent duplicate exposure",
        }),
    ]);
    expect(refunds.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(JSON.stringify(refunds.map(({ body }) => body))).not.toMatch(
      /reconciliationToken|reconciliationLeaseUntil/,
    );
    const refundId = refunds.find(({ status }) => status === 201)!.body.data.refund
      .id as string;
    const decision = await request(app)
      .post(`/api/v1/staff/payments/refunds/${refundId}/decision`)
      .set(headers(adminSession))
      .send({ decision: "APPROVED" });
    expect(decision.status).toBe(200);
    expect(decision.body.data.status).toBe("NEEDS_ATTENTION");

    // Contract mock: object storage metadata verification, not a real bank transfer.
    const bank = new ManualRefundsService(prisma, {
      async createUpload() {
        return {
          method: "PUT",
          url: "https://private.example.test/upload",
          expiresAt: new Date(Date.now() + 60000),
          headers: {},
        };
      },
      async verifyObject() {
        return true;
      },
      async createDownload() {
        return "https://private.example.test/download";
      },
      async createView() {
        return "https://private.example.test/view";
      },
    });
    const [operator, checker] = await Promise.all([user("ADMIN"), user("ADMIN")]);
    const [operatorSession, checkerSession] = await Promise.all([
      session(operator.id, "ADMIN"),
      session(checker.id, "ADMIN"),
    ]);
    const actorFor = (id: string): AuthenticatedActor => ({
      userId: id,
      role: "ADMIN",
      email: "synthetic@example.test",
      sessionId:
        id === operator.id
          ? operatorSession.id
          : id === checker.id
            ? checkerSession.id
            : adminSession.id,
      mfaRequired: true,
      mfaVerifiedAt: new Date(),
    });
    await testCapability(operator.id, "REFUND_TRANSFER");
    await testCapability(checker.id, "REFUND_CHECK");
    await testCapability(admin.id, "REFUND_TRANSFER");
    await testCapability(operator.id, "REFUND_CHECK");
    const bankContext = { requestId: randomUUID(), ipAddress: null, userAgent: null };
    await expect(
      bank.check(
        actorFor(checker.id),
        refundId,
        true,
        "Synthetic checker reviewed evidence",
        bankContext,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      prisma.refund.update({
        where: { id: refundId },
        data: { status: "SUCCEEDED", processedAt: new Date() },
      }),
    ).rejects.toThrow();
    const evidenceInput = {
      mimeType: "application/pdf" as const,
      sizeBytes: 100,
      checksumSha256: "a".repeat(64),
    };
    const wrong = await bank.evidenceUpload(actorFor(admin.id), refundId, evidenceInput);
    const bankInput = {
      bankReference: `BANK-${randomUUID()}`,
      transferredAt: new Date().toISOString(),
      beneficiary: {
        bankName: "Synthetic Bank",
        accountName: "Synthetic Customer",
        accountNumber: "0000000000",
      },
      evidenceToken: wrong.evidenceToken,
    };
    await expect(
      bank.recordTransfer(actorFor(admin.id), refundId, bankInput, bankContext),
    ).rejects.toMatchObject({ statusCode: 409 });
    const upload = await bank.evidenceUpload(
      actorFor(operator.id),
      refundId,
      evidenceInput,
    );
    const recorded = await bank.recordTransfer(
      actorFor(operator.id),
      refundId,
      { ...bankInput, evidenceToken: upload.evidenceToken },
      bankContext,
    );
    expect(recorded.status).toBe("PROCESSING");
    await expect(
      bank.check(
        actorFor(operator.id),
        refundId,
        true,
        "Synthetic self-check forbidden",
        bankContext,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(
      (
        await bank.check(
          actorFor(checker.id),
          refundId,
          true,
          "Synthetic independent bank reference and amount checked",
          bankContext,
        )
      ).status,
    ).toBe("SUCCEEDED");
    await bank.check(
      actorFor(checker.id),
      refundId,
      true,
      "Synthetic repeated independent check",
      bankContext,
    );
    expect(
      await prisma.paymentLedgerEntry.count({ where: { refundId, type: "REFUND" } }),
    ).toBe(1);
    const securedRefund = await prisma.refund.findUniqueOrThrow({
      where: { id: refundId },
    });
    expect(JSON.stringify(securedRefund.beneficiaryEncrypted)).not.toContain(
      "0000000000",
    );
    // The general payment flow must also work after the calendar suite has
    // published an approved policy. Do not delete policy history to reset tests.
    const refundCalendar = await prisma.businessPolicyVersion.findFirst({
      where: {
        key: "bank_refund_clock",
        approvalStatus: "APPROVED",
        effectiveAt: { lte: securedRefund.requestedAt },
      },
      orderBy: { version: "desc" },
    });
    if (refundCalendar) {
      expect(securedRefund.clockPolicySnapshot).toMatchObject({ id: refundCalendar.id });
      expect(securedRefund.dueAt).toBeInstanceOf(Date);
      expect(securedRefund.dueAt!.getTime()).toBeGreaterThan(
        securedRefund.requestedAt.getTime(),
      );
      expect(securedRefund.clockStatus).toBe("APPROVED_CLOCK_SNAPSHOTTED");
    } else {
      expect(securedRefund.clockPolicySnapshot).toBeNull();
      expect(securedRefund.dueAt).toBeNull();
      expect(securedRefund.clockStatus).toBe("ANCHOR_AND_BANK_CALENDAR_PENDING");
    }

    let activeReference = "";
    const providerRefundId = `provider-refund-${randomUUID()}`;
    const provider: PaymentProviderPort = {
      async initialize(command) {
        activeReference = command.reference;
        return {
          authorizationUrl: "https://checkout.example.test/authorize",
          accessCode: "test-access-code",
          providerReference: command.reference,
          authorizationExpiresAt: new Date(Date.now() + 600_000),
        };
      },
      async verify(reference) {
        return {
          reference,
          gatewayTransactionId: `gateway-${reference}`,
          status: "success",
          amountKobo: 20_000n,
          currency: "NGN",
          paidAt: new Date(),
          providerFeeKobo: 300n,
          method: "card",
        };
      },
      async refund() {
        return { providerRefundId, status: "pending" };
      },
    };
    const service = new PaymentsService(
      prisma,
      new PaymentProviderRegistry({ PAYSTACK: provider }),
    );
    const context = { requestId: randomUUID(), ipAddress: null, userAgent: null };
    const customerActor = {
      userId: customer.id,
      sessionId: customerSession.id,
      email: "customer@example.test",
      role: "CUSTOMER" as const,
      mfaRequired: false,
      mfaVerifiedAt: null,
    };
    const requesterActor = {
      userId: requester.id,
      sessionId: requesterSession.id,
      email: "requester@example.test",
      role: "ADMIN" as const,
      mfaRequired: true,
      mfaVerifiedAt: new Date(),
    };
    const adminActor = {
      userId: admin.id,
      sessionId: adminSession.id,
      email: "admin@example.test",
      role: "ADMIN" as const,
      mfaRequired: true,
      mfaVerifiedAt: new Date(),
    };
    const onlineOrder = await prisma.order.create({
      data: {
        customerId: customer.profile!.id,
        branchId: branch.id,
        orderNumber: `P8-${randomUUID()}`,
        status: "PENDING",
        currency: "NGN",
        subtotalKobo: 20_000n,
        totalKobo: 20_000n,
        customerName: "Phase Eight",
        customerEmail: `online-${randomUUID()}@example.test`,
        customerPhone: "+2348000000001",
        paymentDueAt: new Date(Date.now() + 3_600_000),
      },
    });
    await reviewFixtureOrderForPayment(onlineOrder.id);
    const onlineResult = (await service.createIntent(
      customerActor,
      {
        targetType: "ORDER",
        targetId: onlineOrder.id,
        purpose: "ORDER_PAYMENT",
        acceptedReview: await fixtureAcceptedReview(onlineOrder.id),
      },
      "online-intent",
      context,
    )) as { payment: { id: string } };
    const onlineId = onlineResult.payment.id;
    const initialized = await service.initializePaystack(
      customerActor,
      onlineId,
      "online-attempt",
      context,
    );
    expect(initialized).toMatchObject({ replayed: false });
    const initializedAgain = await service.initializePaystack(
      customerActor,
      onlineId,
      "online-attempt",
      context,
    );
    expect(initializedAgain).toMatchObject({ replayed: true });
    const attempt = await prisma.paymentAttempt.findUniqueOrThrow({
      where: { internalReference: activeReference },
    });
    await service.verifyAttempt(customerActor, onlineId, attempt.id, context);
    expect(
      (await prisma.payment.findUniqueOrThrow({ where: { id: onlineId } })).status,
    ).toBe("SUCCEEDED");
    const requested = (await service.requestRefund(
      requesterActor,
      {
        paymentAttemptId: attempt.id,
        amountKobo: 1_000n,
        reason: "Provider refund test",
      },
      "provider-refund",
      context,
    )) as { refund: { id: string } };
    const replayed = await service.requestRefund(
      requesterActor,
      {
        paymentAttemptId: attempt.id,
        amountKobo: 1_000n,
        reason: "Provider refund test",
      },
      "provider-refund",
      context,
    );
    expect(JSON.stringify({ requested, replayed })).not.toMatch(
      /reconciliationToken|reconciliationLeaseUntil/,
    );
    await service.decideRefund(
      adminActor,
      requested.refund.id,
      { decision: "APPROVED" },
      context,
    );
    await new RefundWorker(
      prisma,
      new PaymentProviderRegistry({ PAYSTACK: provider }),
    ).runOnce(25, requested.refund.id);
    await service.ingestWebhook(
      {
        eventType: "refund.processed",
        providerEventId: `refund.processed:${providerRefundId}`,
        resourceId: providerRefundId,
        reference: providerRefundId,
        gatewayTransactionId: null,
        status: "processed",
        amountKobo: 1_000n,
        currency: "NGN",
        paidAt: null,
        providerFeeKobo: null,
        method: null,
        category: null,
        responseDueAt: null,
      },
      "b".repeat(64),
      context,
    );
    expect(
      (await prisma.refund.findUniqueOrThrow({ where: { id: requested.refund.id } }))
        .status,
    ).toBe("SUCCEEDED");
    const providerDisputeId = `dispute-${randomUUID()}`;
    const disputeEvent = {
      eventType: "charge.dispute.resolve",
      providerEventId: `charge.dispute.resolve:${providerDisputeId}`,
      resourceId: providerDisputeId,
      reference: activeReference,
      gatewayTransactionId: null,
      status: "lost",
      amountKobo: 20_000n,
      currency: "NGN",
      paidAt: null,
      providerFeeKobo: null,
      method: null,
      category: "fraud",
      responseDueAt: null,
    };
    await service.ingestWebhook(disputeEvent, "c".repeat(64), context);
    const disputeReplay = await service.ingestWebhook(
      disputeEvent,
      "c".repeat(64),
      context,
    );
    expect(disputeReplay.duplicate).toBe(true);
    expect(
      await prisma.paymentLedgerEntry.count({
        where: { type: "CHARGEBACK", dispute: { providerDisputeId } },
      }),
    ).toBe(1);
  }, 30_000);
});
