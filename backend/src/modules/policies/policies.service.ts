import { validateWorkshopResourceReferences } from "./workshop-resource-policy.js";
import { lockWorkforce } from "../organization/workforce-access.service.js";
import {
  financeApprovalSettingsSchema,
  financeSettingsSchema,
  statutoryFinanceReady,
} from "./finance-settings.schemas.js";
import { refundAuthorityPolicyKey } from "./refund-authority.schemas.js";
import type { PublishPolicyInput } from "./policies.schemas.js";
import type { AuthenticatedActor } from "../../common/contracts/actor.js";
import type { RequestSecurityContext } from "../../common/contracts/request-security.js";
import {
  bookingDepositLiveEnabled,
  bookingDepositTestEnabled,
  env,
} from "../../config/env.js";
import { approvedQuoteDepositPolicy } from "../service-operations/booking-deposit-policy.js";
import {
  bookingRequestsEnabled,
  productPurchasesEnabled,
  vehicleTransactionsEnabled,
} from "../../common/contracts/public-release.js";
import { prisma } from "../../config/database.js";
import type { BusinessPolicyVersion, Prisma } from "../../generated/prisma/client.js";
import { appendAuditEvent } from "../audit/audit.service.js";
import { paymentConflict, paymentForbidden } from "../payments/payments.errors.js";
import { lockAccessActor } from "../organization/team-access-security.js";

type PolicyDatabase = Pick<
  Prisma.TransactionClient,
  "businessPolicyVersion" | "userCapability" | "user"
>;

export async function currentPolicy(
  database: PolicyDatabase,
  key: string,
  now = new Date(),
) {
  const policy = await database.businessPolicyVersion.findFirst({
    where: { key, effectiveAt: { lte: now } },
    orderBy: [{ effectiveAt: "desc" }, { version: "desc" }],
  });
  if (!policy) throw paymentConflict(`Policy configuration is missing: ${key}`);
  return policy;
}

export async function approvedPolicy(database: PolicyDatabase, key: string) {
  const policy = await currentPolicy(database, key);
  if (policy.approvalStatus !== "APPROVED")
    throw paymentConflict(`This operation requires approved ${key} policy`);
  return policy;
}

export function policySnapshot(
  policy: Awaited<ReturnType<typeof currentPolicy>>,
): Prisma.InputJsonObject {
  return {
    id: policy.id,
    key: policy.key,
    version: policy.version,
    approvalStatus: policy.approvalStatus,
    source: policy.source,
    effectiveAt: policy.effectiveAt.toISOString(),
    settings: policy.settings,
  };
}

export async function assertCapability(
  database: PolicyDatabase,
  actor: AuthenticatedActor,
  capability: string,
) {
  if (actor.role === "CUSTOMER" || actor.mfaVerifiedAt === null) throw paymentForbidden();
  const user = await database.user.findUnique({
    where: { id: actor.userId },
    select: { role: true, status: true, emailVerifiedAt: true },
  });
  if (
    !user ||
    user.role !== actor.role ||
    user.status !== "ACTIVE" ||
    !user.emailVerifiedAt
  )
    throw paymentForbidden();
  if (
    !(await database.userCapability.findFirst({
      where: { userId: actor.userId, capability, revokedAt: null },
    }))
  )
    throw paymentForbidden();
}

export async function assertFinanceGate(database: PolicyDatabase) {
  const policy = await currentPolicy(database, "finance");
  // Synthetic local and private staging transactions may exercise draft totals.
  if (env.DEPLOYMENT_ENV === "production" && policy.approvalStatus !== "APPROVED")
    throw paymentConflict(
      "Accounting approval is required before live checkout or invoices",
    );
  return policy;
}

/** Operational policy approval is separate from statutory invoice readiness. */
export async function assertStatutoryInvoiceGate(database: PolicyDatabase) {
  const policy = await currentPolicy(database, "finance");
  const ready =
    policy.approvalStatus === "APPROVED" && statutoryFinanceReady(policy.settings);
  if (env.DEPLOYMENT_ENV === "production" && !ready)
    throw paymentConflict(
      "Statutory invoice issue is blocked until supplier legal identity, Tax ID, CAC, line-level tax classification, time-of-supply and NRS fiscalisation are independently verified",
    );
  return { policy, ready };
}

export async function safeCapabilities(
  database: PolicyDatabase = prisma,
  now = new Date(),
) {
  const [delivery, vehicle, finance] = await Promise.all([
    availabilityPolicy(database, "delivery", now),
    availabilityPolicy(database, "vehicle", now),
    availabilityPolicy(database, "finance", now),
  ]);
  const fulfillment = fulfillmentAvailability(delivery, finance, now);
  return {
    scope: "POLICY_SUMMARY" as const,
    serverTime: fulfillment.serverTime,
    release: {
      mode: env.PUBLIC_LAUNCH_MODE,
      customerAccountsEnabled: env.PUBLIC_LAUNCH_MODE !== "catalogue",
      enquiriesEnabled: env.PUBLIC_LAUNCH_MODE !== "catalogue",
      bookingRequestsEnabled: bookingRequestsEnabled(env),
      inspectionRequestsEnabled: bookingRequestsEnabled(env),
    },
    checkoutEnabled: fulfillment.checkoutEnabled,
    collection: fulfillment.collection,
    delivery: { enabled: fulfillment.delivery.enabled },
    vehicleDeposits: {
      enabled:
        vehicleTransactionsEnabled(env) &&
        vehicle?.approvalStatus === "APPROVED" &&
        fulfillment.checkoutEnabled,
    },
    bookingDeposits: {
      // Independent of parts checkout; live deposits also require statutory readiness.
      enabled:
        bookingDepositTestEnabled(env) ||
        (bookingDepositLiveEnabled(env) &&
          finance?.approvalStatus === "APPROVED" &&
          statutoryFinanceReady(finance.settings)),
      basisPoints: approvedQuoteDepositPolicy.basisPoints,
    },
    finance: {
      approvalStatus: finance?.approvalStatus ?? null,
      draftVatBasisPoints: 750 as const,
      pricesIncludeVat: false as const,
    },
    booking: {
      confirmation: "STAFF_REVIEW" as const,
      cancellationFeeKobo: "0" as const,
      reminderMinutes: null,
      reminderTiming: "APPOINTMENT_POLICY" as const,
    },
    marketing: { enabled: false as const },
    destructiveRetention: { enabled: false as const },
  };
}

type AvailabilityPolicy = Pick<
  BusinessPolicyVersion,
  "version" | "approvalStatus" | "settings"
> | null;

function availabilityPolicy(database: PolicyDatabase, key: string, now: Date) {
  return database.businessPolicyVersion.findFirst({
    where: { key, effectiveAt: { lte: now } },
    orderBy: [{ effectiveAt: "desc" }, { version: "desc" }],
    select: { version: true, approvalStatus: true, settings: true },
  });
}

export async function publicFulfillmentOptions(
  database: PolicyDatabase = prisma,
  now = new Date(),
) {
  const finance = await availabilityPolicy(database, "finance", now);
  return fulfillmentAvailability(null, finance, now);
}

function fulfillmentAvailability(
  _delivery: AvailabilityPolicy,
  finance: AvailabilityPolicy,
  now: Date,
) {
  const checkoutEnabled =
    productPurchasesEnabled(env) &&
    !!finance &&
    (env.DEPLOYMENT_ENV !== "production" || finance.approvalStatus === "APPROVED");
  return {
    serverTime: now.toISOString(),
    currency: "NGN" as const,
    checkoutEnabled,
    collection: {
      enabled: true as const,
      address:
        "133 Stadium Road, beside Kilimanjaro Pizza Jungle Restaurant, Port Harcourt, Rivers State, Nigeria",
    },
    // Preserve stored policy/history, but never advertise delivery for new orders.
    delivery: { enabled: false as const, policyVersion: null, zones: [] },
  };
}

export async function grantCapability(
  actor: AuthenticatedActor,
  userId: string,
  capability: string,
  context: RequestSecurityContext,
) {
  if (actor.role !== "SUPER_ADMIN" || actor.mfaVerifiedAt === null)
    throw paymentForbidden();
  return prisma.$transaction(async (tx) => {
    await lockAccessActor(tx, actor);
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (
      !user ||
      user.role === "CUSTOMER" ||
      user.status !== "ACTIVE" ||
      !user.emailVerifiedAt
    )
      throw paymentConflict("Select a verified active privileged account");
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`capability:${userId}:${capability}`}, 0))`;
    const prior = await tx.userCapability.findFirst({
      where: { userId, capability, revokedAt: null },
    });
    if (prior) return prior;
    const record = await tx.userCapability.create({
      data: { userId, capability, grantedByUserId: actor.userId },
    });
    await appendAuditEvent(tx, {
      actorUserId: actor.userId,
      action: "UPDATE",
      entityType: "USER",
      entityId: userId,
      newValues: { capability, capabilityGrantId: record.id },
      context,
    });
    return record;
  });
}

export async function publishPolicy(
  actor: AuthenticatedActor,
  input: PublishPolicyInput,
  context: RequestSecurityContext,
) {
  if (actor.mfaVerifiedAt === null || actor.role === "CUSTOMER") throw paymentForbidden();
  // Independent publication requires an explicit current grant in every environment.
  const delegatedRefundPublication =
    input.kind === "REFUND_AUTHORITY" && actor.role !== "SUPER_ADMIN";
  if (
    input.kind !== "FINANCE" &&
    !delegatedRefundPublication &&
    actor.role !== "SUPER_ADMIN"
  )
    throw paymentForbidden();
  const key =
    input.kind === "BRANCH_CAPACITY"
      ? `booking-capacity:${input.branchId}`
      : input.kind === "BRANCH_RESOURCES"
        ? `booking-resources:${input.branchId}`
        : input.kind === "REFUND_AUTHORITY"
          ? refundAuthorityPolicyKey
          : input.kind.toLowerCase();
  return prisma.$transaction(async (tx) => {
    if (input.kind === "BRANCH_RESOURCES" || input.kind === "BRANCH_CAPACITY")
      await lockWorkforce(tx);
    if (
      input.kind === "FINANCE" ||
      input.kind === "REFUND_AUTHORITY" ||
      input.kind === "RETENTION" ||
      input.kind === "BANK_REFUND_CLOCK" ||
      input.kind === "DELIVERY" ||
      input.kind === "VEHICLE_RESERVATION_TERMS"
    )
      await lockAccessActor(tx, actor);
    if (input.kind === "BRANCH_CAPACITY" || input.kind === "BRANCH_RESOURCES") {
      await lockAccessActor(tx, actor);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`branch:${input.branchId}`}, 0))`;
      await tx.$queryRaw`SELECT "id" FROM "Branch" WHERE "id" = ${input.branchId}::uuid FOR UPDATE`;
    }
    if (input.kind === "COMPLAINTS" || input.kind === "DISPUTES") {
      await lockAccessActor(tx, actor);
      const selected =
        input.kind === "COMPLAINTS"
          ? [input.settings.escalationUserId]
          : [input.settings.primaryUserId, input.settings.backupUserId];
      for (const id of selected.sort())
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id}::uuid FOR UPDATE`;
    }
    if (input.kind === "FINANCE" || input.kind === "REFUND_AUTHORITY")
      await assertCapability(
        tx,
        actor,
        delegatedRefundPublication
          ? "REFUND_AUTHORITY_PUBLISH"
          : "FINANCE_POLICY_APPROVE",
      );
    if (input.kind === "REFUND_AUTHORITY") {
      const ids = [
        input.settings.operationsSupervisorUserId,
        input.settings.managingDirectorUserId,
      ];
      // A policy publisher cannot assign refund approval authority to themselves.
      if (ids.includes(actor.userId) || new Set(ids).size !== 2) throw paymentForbidden();
      for (const id of ids.sort())
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const eligible = await tx.user.count({
        where: {
          id: { in: ids },
          status: "ACTIVE",
          emailVerifiedAt: { not: null },
          role: { in: ["STAFF", "ADMIN", "SUPER_ADMIN"] },
        },
      });
      const grants = await tx.userCapability.findMany({
        where: { userId: { in: ids }, capability: "REFUND_APPROVE", revokedAt: null },
        select: { userId: true },
      });
      if (eligible !== 2 || new Set(grants.map((grant) => grant.userId)).size !== 2)
        throw paymentConflict(
          "Both refund authorities must be distinct verified active accounts with existing refund approval permission",
        );
    }
    const contactIds =
      input.kind === "DISPUTES"
        ? [input.settings.primaryUserId, input.settings.backupUserId]
        : input.kind === "COMPLAINTS"
          ? [input.settings.escalationUserId]
          : [];
    if (
      contactIds.length &&
      (await tx.user.count({
        where: {
          id: { in: contactIds },
          status: "ACTIVE",
          emailVerifiedAt: { not: null },
          role: {
            in:
              input.kind === "COMPLAINTS"
                ? ["ADMIN", "SUPER_ADMIN"]
                : ["STAFF", "ADMIN", "SUPER_ADMIN"],
          },
        },
      })) !== contactIds.length
    )
      throw paymentConflict(
        "Policy contacts must map to verified active authorized accounts",
      );
    if (
      input.kind === "DISPUTES" &&
      (await tx.userCapability.count({
        where: {
          userId: { in: contactIds },
          capability: "DISPUTE_MANAGE",
          revokedAt: null,
        },
      })) !== 2
    )
      throw paymentConflict("Both dispute contacts require dispute capability");
    if (
      (input.kind === "BRANCH_CAPACITY" || input.kind === "BRANCH_RESOURCES") &&
      !(await tx.branch.findFirst({ where: { id: input.branchId, isActive: true } }))
    )
      throw paymentConflict("Select an active branch");
    if (input.kind === "BRANCH_RESOURCES")
      await validateWorkshopResourceReferences(tx, actor, input.branchId, input.settings);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`policy:${key}`}, 0))`;
    const latest = await tx.businessPolicyVersion.findFirst({
      where: { key },
      orderBy: { version: "desc" },
    });
    if ((latest?.version ?? 0) !== input.expectedVersion)
      throw paymentConflict("Policy version changed; review the latest version");
    const effectiveAt = new Date(input.effectiveAt);
    if (effectiveAt.getTime() < Date.now() - 60_000)
      throw paymentConflict("Policy approvals cannot be backdated");
    if (input.kind === "FINANCE") {
      // The normalized schema rejects unsupported identifiers and evidence shapes.
      const proposed = financeSettingsSchema.parse(
        financeApprovalSettingsSchema.parse(input.settings),
      );
      if (proposed.statutoryEvidenceSha256 || proposed.statutoryInvoiceReady) {
        const now = new Date();
        if (effectiveAt.getTime() > now.getTime())
          throw paymentConflict("Statutory review must take effect immediately");
        if (
          await tx.businessPolicyVersion.findFirst({
            where: { key, effectiveAt: { gt: now } },
            select: { id: true },
          })
        )
          throw paymentConflict(
            "Resolve scheduled financial policies before statutory review",
          );
      }
      if (proposed.statutoryInvoiceReady) {
        if (env.DEPLOYMENT_ENV !== "production" || !statutoryFinanceReady(proposed))
          throw paymentForbidden();
        const prior = financeSettingsSchema.safeParse(latest?.settings);
        if (
          !latest ||
          latest.approvalStatus !== "APPROVED" ||
          latest.effectiveAt.getTime() > Date.now() ||
          latest.effectiveAt.getTime() > effectiveAt.getTime() ||
          !latest.approvalEvidence ||
          !latest.approvedByUserId ||
          !prior.success ||
          prior.data.statutoryInvoiceReady !== false ||
          !prior.data.statutoryEvidenceSha256 ||
          JSON.stringify({ ...prior.data, statutoryInvoiceReady: true }) !==
            JSON.stringify(proposed)
        )
          throw paymentConflict(
            "First record the same statutory evidence and exact financial terms in an effective review version",
          );
        if (latest.approvedByUserId === actor.userId) throw paymentForbidden();
        if (latest.approvalEvidence === input.approvalEvidence)
          throw paymentConflict("Record your independent review attestation");
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${latest.approvedByUserId}::uuid FOR UPDATE`;
        const preparer = await tx.user.findUnique({
          where: { id: latest.approvedByUserId },
          select: { role: true, status: true, emailVerifiedAt: true },
        });
        if (
          !preparer ||
          preparer.status !== "ACTIVE" ||
          !preparer.emailVerifiedAt ||
          preparer.role === "CUSTOMER" ||
          (preparer.role === "SUPER_ADMIN") === (actor.role === "SUPER_ADMIN") ||
          !(await tx.userCapability.findFirst({
            where: {
              userId: latest.approvedByUserId,
              capability: "FINANCE_POLICY_APPROVE",
              revokedAt: null,
            },
          }))
        )
          throw paymentForbidden();
        const accountantId =
          actor.role === "SUPER_ADMIN" ? latest.approvedByUserId : actor.userId;
        const accountant = await tx.workforceAccess.findUnique({
          where: { userId: accountantId },
          select: { position: true },
        });
        if (accountant?.position !== "ACCOUNTANT") throw paymentForbidden();
      }
    }
    const policy = await tx.businessPolicyVersion.create({
      data: {
        key,
        version: input.expectedVersion + 1,
        approvalStatus: "APPROVED",
        source: input.source,
        sourceQuestion: {
          FINANCE: "Q7-Q8",
          REFUND_AUTHORITY: "Q4",
          DELIVERY: "Q1",
          BRANCH_CAPACITY: "Q5",
          BRANCH_RESOURCES: "D06-D07",
          COMPLAINTS: "Q11",
          DISPUTES: "Q9",
          RETENTION: "Q13",
          BANK_REFUND_CLOCK: "Q6",
          VEHICLE_RESERVATION_TERMS: "Q3",
        }[input.kind],
        approvedByUserId: actor.userId,
        effectiveAt,
        settings: input.settings,
        approvalEvidence: input.approvalEvidence,
      },
    });
    await appendAuditEvent(tx, {
      actorUserId: actor.userId,
      action: "CREATE",
      entityType: "USER",
      entityId: actor.userId,
      newValues: { policyVersionId: policy.id, policyKey: key, version: policy.version },
      context,
    });
    return policy;
  });
}
