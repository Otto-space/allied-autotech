import type { AuthenticatedActor } from "../../common/contracts/actor.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { paymentConflict, paymentForbidden } from "../payments/payments.errors.js";
import { currentPolicy } from "./policies.service.js";
import {
  refundAuthorityPolicyKey,
  refundAuthoritySettingsSchema,
  supervisorRefundLimitKobo,
} from "./refund-authority.schemas.js";

export function requiredRefundAuthority(aggregateKobo: bigint) {
  if (aggregateKobo <= 0n) throw paymentConflict("Refund approval amount is invalid");
  return aggregateKobo <= supervisorRefundLimitKobo
    ? "OPERATIONS_SUPERVISOR"
    : "MANAGING_DIRECTOR";
}

/** Called only within the existing current-session/capability checked approval transaction.
 * The organization access lock serializes human approvals and authority publications.
 * Scope is the original payment target, including separate attempts/payments.
 */
export async function assertRefundAuthority(
  tx: Prisma.TransactionClient,
  actor: AuthenticatedActor,
  refund: {
    amountKobo: bigint;
    currency: string;
    paymentAttempt: { paymentId: string };
  },
  now: Date,
) {
  if (refund.currency !== "NGN" || refund.amountKobo <= 0n)
    throw paymentConflict("Refund approval amount or currency is invalid");

  const policy = await currentPolicy(tx, refundAuthorityPolicyKey, now);
  const parsed = refundAuthoritySettingsSchema.safeParse(policy.settings);
  if (policy.approvalStatus !== "APPROVED" || !parsed.success || !policy.approvalEvidence)
    throw paymentConflict("Approved refund authority configuration is required");

  const payment = await tx.payment.findUnique({
    where: { id: refund.paymentAttempt.paymentId },
    select: {
      orderId: true,
      invoiceId: true,
      bookingId: true,
      vehicleTransactionId: true,
      currency: true,
    },
  });
  if (!payment || payment.currency !== "NGN")
    throw paymentConflict("The original payment target could not be verified");

  const targets: Prisma.PaymentWhereInput[] = [
    ...(payment.orderId ? [{ orderId: payment.orderId }] : []),
    ...(payment.invoiceId ? [{ invoiceId: payment.invoiceId }] : []),
    ...(payment.bookingId ? [{ bookingId: payment.bookingId }] : []),
    ...(payment.vehicleTransactionId
      ? [{ vehicleTransactionId: payment.vehicleTransactionId }]
      : []),
  ];
  if (targets.length !== 1)
    throw paymentConflict("Refund approval requires an unambiguous payment target");

  // Count prior and pending requests for this original target, including this request.
  // Cancelled, never-approved requests do not consume authority. A previously approved
  // failure/cancellation remains counted conservatively until separately reconciled.
  const total = await tx.refund.aggregate({
    where: {
      paymentAttempt: { payment: targets[0]! },
      OR: [{ status: { not: "CANCELLED" } }, { approvedAt: { not: null } }],
    },
    _sum: { amountKobo: true },
  });
  const aggregateKobo = total._sum.amountKobo;
  if (aggregateKobo === null || aggregateKobo < refund.amountKobo)
    throw paymentConflict("The cumulative refund amount could not be verified");
  const required = requiredRefundAuthority(aggregateKobo);
  const allowedId =
    required === "OPERATIONS_SUPERVISOR"
      ? parsed.data.operationsSupervisorUserId
      : parsed.data.managingDirectorUserId;
  if (actor.userId !== allowedId) throw paymentForbidden();
  return {
    refundAuthorityPolicyId: policy.id,
    refundAuthorityPolicyVersion: policy.version,
    refundAuthority: required,
    refundAuthorityAggregateKobo: aggregateKobo.toString(),
    refundAuthorityLimitKobo: supervisorRefundLimitKobo.toString(),
  };
}
