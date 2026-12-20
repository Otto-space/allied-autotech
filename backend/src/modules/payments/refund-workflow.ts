import { randomUUID } from "node:crypto";
import { hashToken } from "../../common/security/session-tokens.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { appendAuditEvent } from "../audit/audit.service.js";
import {
  approvedPolicy,
  currentPolicy,
  policySnapshot,
} from "../policies/policies.service.js";

/** Called under the capture transaction and attempt lock. No network inside this transaction. */
export async function enqueueLateOrderRefund(
  tx: Prisma.TransactionClient,
  attemptId: string,
) {
  const attempt = await tx.paymentAttempt.findUniqueOrThrow({ where: { id: attemptId } });
  const payment = await tx.payment.findUniqueOrThrow({
    where: { id: attempt.paymentId },
    include: { order: true },
  });
  if (!payment.order?.paymentDueAt || payment.order.paymentDueAt > new Date()) return;
  const policy = await approvedPolicy(tx, "order-payment");
  if (attempt.provider !== "PAYSTACK") return; // Manual money movement always requires human approval.
  const key = hashToken("refund-idempotency", `late-order:${attemptId}`);
  if (await tx.refund.findUnique({ where: { idempotencyKeyHash: key } })) return;
  const committed =
    (
      await tx.refund.aggregate({
        where: {
          paymentAttemptId: attemptId,
          status: { notIn: ["FAILED", "CANCELLED"] },
        },
        _sum: { amountKobo: true },
      })
    )._sum.amountKobo ?? 0n;
  const amount = attempt.amountKobo - committed;
  if (amount <= 0n) return;
  const refund = await tx.refund.create({
    data: {
      paymentAttemptId: attemptId,
      requestedByUserId: null,
      approvedByUserId: null,
      authorizationKind: "SYSTEM_LATE_ORDER",
      policyVersionId: policy.id,
      policySnapshot: policySnapshot(policy),
      status: "APPROVED",
      approvedAt: new Date(),
      refundNumber: `REF-LATE-${randomUUID().replaceAll("-", "")}`,
      idempotencyKeyHash: key,
      amountKobo: amount,
      currency: attempt.currency,
      reason:
        "Automatic full technical reversal of late order payment; no cancellation fee",
    },
  });
  await appendAuditEvent(tx, {
    actorUserId: null,
    action: "REFUND_APPROVED",
    entityType: "REFUND",
    entityId: refund.id,
    newValues: {
      systemActor: "late-order-reversal",
      policyVersionId: policy.id,
      amountKobo: amount.toString(),
    },
    context: { requestId: `late-refund:${refund.id}`, ipAddress: null, userAgent: null },
  });
}

/** A customer cancellation requests a refund; a separate capable human must approve it. */
export async function requestFreeCancellationRefund(
  tx: Prisma.TransactionClient,
  orderId: string,
  requesterId: string,
): Promise<boolean> {
  // Account ownership alone does not prove the customer cancelled the order.
  // Enforce this in the shared helper, including direct API retries.
  const order = await tx.order.findFirst({
    where: {
      id: orderId,
      status: "CANCELLED",
      confirmedAt: null,
      guestId: null,
      customer: { is: { userId: requesterId } },
    },
    select: { id: true },
  });
  if (!order) return false;
  const cancellation = await tx.auditLog.findFirst({
    where: {
      entityType: "ORDER",
      entityId: orderId,
      userId: requesterId,
      action: "STATUS_CHANGE",
      newValues: { path: ["status"], equals: "CANCELLED" },
    },
    select: { id: true },
  });
  if (!cancellation) return false;
  const attempts = await tx.paymentAttempt.findMany({
    where: { payment: { orderId }, status: "SUCCESSFUL", verificationStatus: "VERIFIED" },
    orderBy: { id: "asc" },
  });
  const policy = await currentPolicy(tx, "cancellation");
  for (const attempt of attempts) {
    await tx.$queryRaw`SELECT "id" FROM "PaymentAttempt" WHERE "id" = ${attempt.id}::uuid FOR UPDATE`;
    const key = hashToken("refund-idempotency", `free-cancellation:${attempt.id}`);
    if (await tx.refund.findUnique({ where: { idempotencyKeyHash: key } })) continue;
    const committed =
      (
        await tx.refund.aggregate({
          where: {
            paymentAttemptId: attempt.id,
            status: { notIn: ["FAILED", "CANCELLED"] },
          },
          _sum: { amountKobo: true },
        })
      )._sum.amountKobo ?? 0n;
    if (attempt.amountKobo <= committed) continue;
    const refund = await tx.refund.create({
      data: {
        paymentAttemptId: attempt.id,
        requestedByUserId: requesterId,
        refundNumber: `REF-CANCEL-${randomUUID().replaceAll("-", "")}`,
        idempotencyKeyHash: key,
        amountKobo: attempt.amountKobo - committed,
        currency: attempt.currency,
        reason: "Free pre-confirmation cancellation; separate approval required",
        policyVersionId: policy.id,
        policySnapshot: policySnapshot(policy),
      },
    });
    await appendAuditEvent(tx, {
      actorUserId: requesterId,
      action: "REFUND_REQUESTED",
      entityType: "REFUND",
      entityId: refund.id,
      newValues: { orderId, feeKobo: "0" },
      context: {
        requestId: `cancel-refund:${refund.id}`,
        ipAddress: null,
        userAgent: null,
      },
    });
  }
  return true;
}

/** Bookings cancelled at least 48 hours ahead request full remaining deposit review.
 * Never approves, dispatches, forfeits or moves funds. The existing independent
 * refund approval path remains authoritative. */
export async function requestEarlyBookingDepositRefundReview(
  tx: Prisma.TransactionClient,
  bookingId: string,
  requesterId: string,
) {
  const attempts = await tx.paymentAttempt.findMany({
    where: {
      payment: { bookingId, purpose: "BOOKING_DEPOSIT" },
      status: "SUCCESSFUL",
      verificationStatus: "VERIFIED",
    },
    orderBy: { id: "asc" },
  });
  if (!attempts.length) return;
  const policy = await currentPolicy(tx, "cancellation");
  for (const attempt of attempts) {
    await tx.$queryRaw`SELECT "id" FROM "PaymentAttempt" WHERE "id" = ${attempt.id}::uuid FOR UPDATE`;
    const key = hashToken(
      "refund-idempotency",
      `booking-early-cancellation:${attempt.id}`,
    );
    if (await tx.refund.findUnique({ where: { idempotencyKeyHash: key } })) continue;
    const committed =
      (
        await tx.refund.aggregate({
          where: {
            paymentAttemptId: attempt.id,
            status: { notIn: ["FAILED", "CANCELLED"] },
          },
          _sum: { amountKobo: true },
        })
      )._sum.amountKobo ?? 0n;
    const remainder = attempt.amountKobo - committed;
    if (remainder <= 0n) continue;
    const refund = await tx.refund.create({
      data: {
        paymentAttemptId: attempt.id,
        requestedByUserId: requesterId,
        refundNumber: `REF-BOOK-${randomUUID().replaceAll("-", "")}`,
        idempotencyKeyHash: key,
        amountKobo: remainder,
        currency: attempt.currency,
        reason:
          "Customer booking cancelled with at least 48 hours' notice; full remaining deposit requested for independent refund review",
        policyVersionId: policy.id,
        policySnapshot: {
          ...policySnapshot(policy),
          bookingDepositCancellation: "approved-quote-deposit-cancellation-v1",
          feeKobo: "0",
        },
      },
    });
    await appendAuditEvent(tx, {
      actorUserId: requesterId,
      action: "REFUND_REQUESTED",
      entityType: "REFUND",
      entityId: refund.id,
      newValues: { bookingId, feeKobo: "0", amountKobo: remainder.toString() },
      context: {
        requestId: `booking-refund:${refund.id}`,
        ipAddress: null,
        userAgent: null,
      },
    });
  }
}
