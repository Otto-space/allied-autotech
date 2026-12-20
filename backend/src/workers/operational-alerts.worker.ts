import { prisma } from "../config/database.js";
import { enqueueNotification } from "../modules/notifications/notifications.service.js";
import { currentPolicy } from "../modules/policies/policies.service.js";
import {
  addBusinessMinutes,
  type BusinessCalendar,
} from "../modules/support/business-calendar.js";
import { requestFreeCancellationRefund } from "../modules/payments/refund-workflow.js";
import {
  readOperationalScan,
  operationalScanBoundary,
  advanceOperationalScan,
  operationalScanLimit,
} from "./operational-scan.js";

export class OperationalAlertsWorker {
  constructor(private readonly database = prisma) {}
  async runOnce() {
    const accountScan = await readOperationalScan(
      this.database,
      "account-cancellation-refunds",
    );
    const cancelledPaid = await this.database.order.findMany({
      where: {
        AND: operationalScanBoundary(accountScan),
        status: "CANCELLED",
        customerId: { not: null },
        confirmedAt: null,
        paidAt: { not: null },
        payments: {
          some: {
            attempts: {
              some: {
                status: "SUCCESSFUL",
                verificationStatus: "VERIFIED",
                refunds: { none: {} },
              },
            },
          },
        },
      },
      select: { id: true, createdAt: true, customer: { select: { userId: true } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: operationalScanLimit,
    });
    for (const order of cancelledPaid) {
      const requesterId = order.customer?.userId;
      if (!requesterId) continue;
      let recovered: boolean;
      try {
        recovered = await this.database.$transaction((tx) =>
          requestFreeCancellationRefund(tx, order.id, requesterId),
        );
      } catch (error) {
        // The database guard is authoritative for affected supply refunds.
        // Its known rejection rolls back the attempted request. Escalate it,
        // rather than blocking unrelated alerts or catching arbitrary failures.
        if (
          !(error instanceof Error) ||
          !("code" in error) ||
          error.code !== "P2039" ||
          !error.message.includes(
            "Bind the affected supply remedy or review the actual full pre-confirmation buyer cancellation",
          )
        )
          throw error;
        recovered = false;
      }
      if (!recovered)
        await this.database.operationalAlert.upsert({
          where: { key: `account-cancellation-refund:${order.id}` },
          update: {},
          create: {
            key: `account-cancellation-refund:${order.id}`,
            category: "ACCOUNT_ORDER_REFUND_REVIEW",
            resourceId: order.id,
            message:
              "A cancelled account order has a verified payment but automatic buyer-cancellation recovery is not established. Review the original cancellation, any supply remedy and captured funds. No refund is automatically authorised.",
          },
        });
    }
    await advanceOperationalScan(this.database, accountScan, cancelledPaid);
    const guestScan = await readOperationalScan(
      this.database,
      "guest-cancellation-refunds",
    );
    // Scan only genuinely uncovered verified captures, cycling a durable cursor.
    // A failed/cancelled refund reopens review; a pending full refund belongs in
    // the existing separate-approval/refund queues, never automatic guest authority.
    const guestOrders = await this.database.$queryRaw<{ id: string; createdAt: Date }[]>`
      SELECT o."id", o."createdAt" FROM "Order" o
      WHERE o."guestId" IS NOT NULL AND o."customerId" IS NULL
        AND o."status" = 'CANCELLED' AND o."confirmedAt" IS NULL
        AND (${guestScan.afterCreatedAt}::timestamp IS NULL OR ${guestScan.afterId}::uuid IS NULL
          OR (o."createdAt",o."id") > (${guestScan.afterCreatedAt}::timestamp,${guestScan.afterId}::uuid))
        AND EXISTS (SELECT 1 FROM "Payment" p JOIN "PaymentAttempt" pa ON pa."paymentId" = p."id"
          WHERE p."orderId" = o."id" AND pa."status" = 'SUCCESSFUL' AND pa."verificationStatus" = 'VERIFIED'
          AND pa."amountKobo" > COALESCE((SELECT SUM(r."amountKobo") FROM "Refund" r
            WHERE r."paymentAttemptId" = pa."id" AND r."status" NOT IN ('FAILED','CANCELLED')),0))
      ORDER BY o."createdAt",o."id" LIMIT ${operationalScanLimit}`;
    for (const order of guestOrders) {
      await this.database.operationalAlert.upsert({
        where: { key: `guest-cancellation-refund:${order.id}` },
        update: { resolvedAt: null },
        create: {
          key: `guest-cancellation-refund:${order.id}`,
          category: "GUEST_ORDER_REFUND_REVIEW",
          resourceId: order.id,
          message:
            "A cancelled guest order has a verified payment. An authorised operator must request the full pre-confirmation refund for separate approval. No automatic refund is authorised.",
        },
      });
    }
    await advanceOperationalScan(this.database, guestScan, guestOrders);
    const disputeScan = await readOperationalScan(this.database, "disputes");
    const disputes = await this.database.paymentDispute.findMany({
      where: { resolvedAt: null, AND: operationalScanBoundary(disputeScan) },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: operationalScanLimit,
    });
    const disputePolicy = await currentPolicy(this.database, "disputes");
    const settings = disputePolicy.settings as Record<string, unknown>;
    for (const dispute of disputes) {
      if (disputePolicy.approvalStatus === "APPROVED" && !dispute.acknowledgementDueAt) {
        const calendar = settings as unknown as BusinessCalendar;
        const start = addBusinessMinutes(dispute.openedAt, 0, calendar);
        const localDay = new Date(start.getTime() + 3_600_000).toISOString().slice(0, 10);
        const dueAt = new Date(
          new Date(`${localDay}T00:00:00+01:00`).getTime() +
            calendar.closeMinute * 60_000,
        );
        await this.database.paymentDispute.update({
          where: { id: dispute.id },
          data: {
            acknowledgementDueAt: dueAt,
            ...(dispute.primaryUserId
              ? {}
              : {
                  primaryUserId: String(settings["primaryUserId"]),
                  backupUserId: String(settings["backupUserId"]),
                }),
          },
        });
      }
      const needsAction =
        !dispute.primaryUserId ||
        !dispute.backupUserId ||
        !dispute.responseDueAt ||
        (!dispute.acknowledgedAt &&
          (!dispute.acknowledgementDueAt ||
            dispute.acknowledgementDueAt <= new Date())) ||
        (!dispute.respondedAt &&
          dispute.responseDueAt <= new Date(Date.now() + 86_400_000));
      if (needsAction) {
        await this.database.operationalAlert.upsert({
          where: { key: `dispute:${dispute.id}` },
          update: { resolvedAt: null },
          create: {
            key: `dispute:${dispute.id}`,
            category: "DISPUTE_ACTION_REQUIRED",
            resourceId: dispute.id,
            message:
              "Dispute requires assignment, working-day acknowledgement or provider-deadline evidence review. Missing provider deadline/calendar must be verified in the provider dashboard; no deadline is inferred.",
          },
        });
        for (const userId of [dispute.primaryUserId, dispute.backupUserId].filter(
          (id): id is string => id !== null,
        )) {
          const user = await this.database.user.findFirst({
            where: {
              id: userId,
              status: "ACTIVE",
              emailVerifiedAt: { not: null },
              role: { not: "CUSTOMER" },
            },
          });
          if (user)
            await this.database.$transaction((tx) =>
              enqueueNotification(tx, {
                userId,
                type: "PAYMENT",
                category: "TRANSACTIONAL",
                title: "Payment dispute requires attention",
                message:
                  "Review acknowledgement, private evidence and the authoritative provider deadline in the dispute queue.",
                resourceType: "DISPUTE",
                resourceId: dispute.id,
                deduplicationKey: `dispute:${dispute.id}:reminder:${new Date().toISOString().slice(0, 10)}:${userId}`,
                channels: ["EMAIL"],
              }),
            );
        }
      }
    }
    await advanceOperationalScan(this.database, disputeScan, disputes);
    const refundScan = await readOperationalScan(this.database, "refunds");
    const attentionRefunds = await this.database.refund.findMany({
      where: {
        AND: operationalScanBoundary(refundScan),
        OR: [
          { status: "NEEDS_ATTENTION" },
          {
            status: { in: ["REQUESTED", "APPROVED", "PENDING", "PROCESSING"] },
            dueAt: { lt: new Date() },
          },
          {
            status: { in: ["PENDING", "PROCESSING"] },
            createdAt: { lt: new Date(Date.now() - 86_400_000) },
          },
        ],
      },
      select: { id: true, createdAt: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: operationalScanLimit,
    });
    for (const refund of attentionRefunds)
      await this.database.operationalAlert.upsert({
        where: { key: `refund:${refund.id}` },
        update: { resolvedAt: null },
        create: {
          key: `refund:${refund.id}`,
          category: "REFUND_RECONCILIATION",
          resourceId: refund.id,
          message:
            "Refund needs reconciliation or independent bank evidence checking. Never resubmit an uncertain gateway refund or pay it a second time by bank.",
        },
      });
    await advanceOperationalScan(this.database, refundScan, attentionRefunds);
    const due = await this.database.complaint.findMany({
      where: {
        priority: "URGENT",
        acknowledgedAt: null,
        acknowledgementDueAt: { lte: new Date() },
        escalatedAt: null,
      },
      take: 100,
      orderBy: { acknowledgementDueAt: "asc" },
    });
    for (const complaint of due)
      await this.database.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Complaint" WHERE "id" = ${complaint.id}::uuid FOR UPDATE`;
        const current = await tx.complaint.findUniqueOrThrow({
          where: { id: complaint.id },
        });
        if (current.acknowledgedAt || current.escalatedAt) return;
        const policy = await currentPolicy(tx, "complaints");
        const settings = policy.settings as Record<string, unknown>;
        const userId = settings["escalationUserId"];
        const recipient =
          typeof userId === "string"
            ? await tx.user.findFirst({
                where: {
                  id: userId,
                  role: { in: ["ADMIN", "SUPER_ADMIN"] },
                  status: "ACTIVE",
                  emailVerifiedAt: { not: null },
                },
              })
            : null;
        await tx.operationalAlert.upsert({
          where: { key: `urgent-complaint:${current.id}` },
          update: { resolvedAt: null },
          create: {
            key: `urgent-complaint:${current.id}`,
            category: "URGENT_COMPLAINT_OVERDUE",
            resourceId: current.id,
            message: recipient
              ? "Urgent complaint acknowledgement is overdue; owner/manager notified"
              : "Urgent complaint acknowledgement is overdue. Owner/manager email routing is not configured; manual escalation required.",
          },
        });
        if (recipient)
          await enqueueNotification(tx, {
            userId: recipient.id,
            type: "COMPLAINT",
            category: "TRANSACTIONAL",
            title: "Urgent complaint acknowledgement overdue",
            message:
              "Review the assigned complaint and acknowledge the customer. Acknowledgement does not mark the issue resolved.",
            resourceType: "COMPLAINT",
            resourceId: current.id,
            deduplicationKey: `complaint:${current.id}:urgent-escalation`,
            channels: ["EMAIL"],
          });
        await tx.complaint.update({
          where: { id: current.id },
          data: { escalatedAt: new Date() },
        });
      });
    const paymentScan = await readOperationalScan(this.database, "payments");
    const stuck = await this.database.payment.findMany({
      where: {
        AND: operationalScanBoundary(paymentScan),
        status: { in: ["REQUIRES_REVIEW", "PROCESSING"] },
        createdAt: { lt: new Date(Date.now() - 86_400_000) },
      },
      select: { id: true, createdAt: true },
      take: operationalScanLimit,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    for (const payment of stuck)
      await this.database.operationalAlert.upsert({
        where: { key: `stuck-payment:${payment.id}` },
        update: { resolvedAt: null },
        create: {
          key: `stuck-payment:${payment.id}`,
          category: "PAYMENT_RECONCILIATION",
          resourceId: payment.id,
          message:
            "Payment has remained in processing/review for over 24 hours. Reconcile provider/bank evidence; do not release protected vehicle allocations or re-charge blindly.",
        },
      });
    await advanceOperationalScan(this.database, paymentScan, stuck);
    const vehicleScan = await readOperationalScan(this.database, "vehicle-holds");
    const paidHoldPending = await this.database.vehicleTransaction.findMany({
      where: {
        AND: operationalScanBoundary(vehicleScan),
        status: { in: ["PARTIALLY_PAID", "PAID", "HANDOVER_PENDING"] },
        paidHoldStartsAt: null,
      },
      select: { id: true, createdAt: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: operationalScanLimit,
    });
    for (const vehicle of paidHoldPending)
      await this.database.operationalAlert.upsert({
        where: { key: `vehicle-hold:${vehicle.id}` },
        update: { resolvedAt: null },
        create: {
          key: `vehicle-hold:${vehicle.id}`,
          category: "VEHICLE_HOLD_POLICY_PENDING",
          resourceId: vehicle.id,
          message:
            "Paid vehicle allocation remains protected. Paid-hold anchor, delayed-confirmation handling and expiry disposition require approved policy; no automatic forfeiture or reassignment.",
        },
      });
    await advanceOperationalScan(this.database, vehicleScan, paidHoldPending);
    // Reopen automatically resolved account review alerts when a committed
    // refund later fails or is cancelled and verified funds are uncovered again.
    await this.database.$executeRaw`
      UPDATE "OperationalAlert" a SET "resolvedAt" = NULL
      WHERE a."category" = 'ACCOUNT_ORDER_REFUND_REVIEW'
        AND a."resolvedAt" IS NOT NULL AND a."resolvedByUserId" IS NULL
        AND EXISTS (SELECT 1 FROM "Payment" p JOIN "PaymentAttempt" pa ON pa."paymentId" = p."id"
          WHERE p."orderId" = a."resourceId" AND pa."status" = 'SUCCESSFUL' AND pa."verificationStatus" = 'VERIFIED'
          AND pa."amountKobo" > COALESCE((SELECT SUM(r."amountKobo") FROM "Refund" r
            WHERE r."paymentAttemptId" = pa."id" AND r."status" NOT IN ('FAILED','CANCELLED')),0))`;
    // Close derived alerts only when their underlying recorded condition is resolved.
    await this.database.$executeRaw`
      UPDATE "OperationalAlert" a SET "resolvedAt" = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
      WHERE a."resolvedAt" IS NULL AND (
        (a."category" = 'URGENT_COMPLAINT_OVERDUE' AND EXISTS (SELECT 1 FROM "Complaint" c WHERE c."id" = a."resourceId" AND c."acknowledgedAt" IS NOT NULL))
        OR (a."category" = 'REFUND_RECONCILIATION' AND EXISTS (SELECT 1 FROM "Refund" r WHERE r."id" = a."resourceId" AND r."status" IN ('SUCCEEDED','CANCELLED')))
        OR (a."category" IN ('GUEST_ORDER_REFUND_REVIEW', 'ACCOUNT_ORDER_REFUND_REVIEW')
          AND EXISTS (SELECT 1 FROM "Payment" p JOIN "PaymentAttempt" pa ON pa."paymentId" = p."id"
            WHERE p."orderId" = a."resourceId" AND pa."status" = 'SUCCESSFUL' AND pa."verificationStatus" = 'VERIFIED')
          AND NOT EXISTS (SELECT 1 FROM "Payment" p JOIN "PaymentAttempt" pa ON pa."paymentId" = p."id"
            WHERE p."orderId" = a."resourceId" AND pa."status" = 'SUCCESSFUL' AND pa."verificationStatus" = 'VERIFIED'
            AND pa."amountKobo" > COALESCE((SELECT SUM(r."amountKobo") FROM "Refund" r
              WHERE r."paymentAttemptId" = pa."id" AND r."status" NOT IN ('FAILED','CANCELLED')),0)))
        OR (a."category" = 'DISPUTE_ACTION_REQUIRED' AND EXISTS (SELECT 1 FROM "PaymentDispute" d WHERE d."id" = a."resourceId" AND d."resolvedAt" IS NOT NULL))
        OR (a."category" = 'PAYMENT_RECONCILIATION' AND EXISTS (SELECT 1 FROM "Payment" p WHERE p."id" = a."resourceId" AND p."status" NOT IN ('REQUIRES_REVIEW','PROCESSING')))
        OR (a."category" = 'VEHICLE_HOLD_POLICY_PENDING' AND EXISTS (SELECT 1 FROM "VehicleTransaction" v WHERE v."id" = a."resourceId" AND (v."paidHoldStartsAt" IS NOT NULL OR v."status" NOT IN ('PARTIALLY_PAID','PAID','HANDOVER_PENDING'))))
      )`;
    await this.database.rateLimitBucket.deleteMany({
      where: { resetAt: { lt: new Date(Date.now() - 86_400_000) } },
    });
    return { escalated: due.length, stuckPayments: stuck.length };
  }
}
