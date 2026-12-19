import { assertAgreedWorkCanProceed } from "../service-operations/agreed-service-work.js";
import { currentWorkEstimate } from "../service-operations/booking-work-estimate.js";
import { allocateBookingResources } from "../service-operations/booking-resources.js";
import {
  bookedJobMinutes,
  assignmentTimingWindow,
  assertPublishedSlotAssignment,
  captureAssessedTimingIfMissing,
} from "../service-operations/booking-timing.js";
import { bookingSelect } from "../service-operations/service-operations.repository.js";
import { ServiceOperationsRepository } from "../service-operations/service-operations.repository.js";
import {
  workforceCareContactSelect,
  projectWorkforceCareContact,
  projectWorkforceEnquiryContact,
} from "./workforce-care-contact.js";
import { enquiryScope } from "./workforce-enquiry-scope.js";
import { careBranchesFor, complaintScope } from "./workforce-care-scope.js";
import type { WorkforceCareKind } from "./workforce-care-scope.js";
import {
  assignWorkforceCareCase,
  workforceCareAssignees,
} from "./workforce-care-assignment.js";
import {
  enqueueSupportCustomerUpdate,
  dismissSupportDeliveryNotices,
  supportEmailDeliveries,
} from "../support/customer-email.js";
import type { z } from "zod";
import { enqueueNotification } from "../notifications/notifications.service.js";
import type { AuthenticatedActor } from "../../common/contracts/actor.js";
import type { RequestSecurityContext } from "../../common/contracts/request-security.js";
import { prisma } from "../../config/database.js";
import { withTransactionRetry } from "../../common/database/transaction-retry.js";
import { assertReviewedPurchaseFulfilment } from "../orders/purchase-review-fulfilment.js";
import { Prisma } from "../../generated/prisma/client.js";
import { appendAuditEvent } from "../audit/audit.service.js";
import { cancelPendingReminders } from "../service-operations/service-operations.service.js";
import { lockAccessActor } from "./team-access-security.js";
import { lockWorkforce } from "./workforce-access.service.js";
import { assignmentAllows, supportedAssignmentPolicies } from "./workforce-catalogue.js";
import {
  bookingScope,
  bookingSnapshotAllowed,
  branchesFor,
  workforceSnapshot,
  workforceConflict,
  workforceDenied,
  workforceNotFound,
  type WorkforceSnapshot,
} from "./workforce.policy.js";
import {
  enquirySearchFilters,
  latestEnquiryMessage,
  readWorkforceEnquiry,
  workforceEnquirySelect,
} from "./workforce-enquiry-workspace.js";
import {
  complaintSearchFilters,
  latestComplaintMessage,
  readWorkforceComplaint,
  workforceComplaintSelect,
} from "./workforce-complaint-workspace.js";
import type {
  workforceOrdersQuerySchema,
  workforceFinanceQuerySchema,
  workforceListSchema,
  workforceMessageQuerySchema,
  workforceJobsQuerySchema,
  workforceBookingsQuerySchema,
  workforceEnquiriesQuerySchema,
  workforceEnquiryReplySchema,
  workforceJobAssigneesQuerySchema,
  workforceWorkSchema,
  workforceQualitySchema,
  workforceJobAssignmentSchema,
  workforceOrderSchema,
  workforceComplaintsQuerySchema,
  workforceComplaintReplySchema,
  workforceEnquiryAssignmentSchema,
} from "./workforce.schemas.js";
import {
  workforceOrderSelect as orderSelect,
  orderSearchFilters,
  orderNextStates,
  readWorkforceOrder,
} from "./workforce-order-workspace.js";

import {
  financeScope,
  financeRegisterFilters,
  lagosFinanceDateRange,
  financeSearchFilters,
  workforceFinanceSelect,
  workforceFinanceDetailSelect,
  projectWorkforcePayment,
} from "./workforce-finance-workspace.js";

import { accountsInvoiceScope, readAccountsReport } from "./accounts-report.js";
import { financialDocumentsService } from "../billing/documents.service.js";
import { renderFinancialPdf } from "../billing/document-pdf.js";
import { verifiedCompanyRecords } from "./financial-reporting-scope.js";
import { accountsCsv, accountsPdf } from "./accounts-report-export.js";
import type { AccountsQuery } from "./accounts-report.schemas.js";

export const jobSelect = {
  id: true,
  branchId: true,
  scheduledAt: true,
  status: true,
  version: true,
  assignedStaffId: true,
  customerNotes: true,
  requestedServiceCategoryId: true,
  requestedServiceCategoryName: true,
  customerConcern: true,
  service: { select: { id: true, name: true } },
  vehicle: { select: { make: true, model: true, year: true, registrationNumber: true } },
  workOrder: {
    select: {
      id: true,
      workOrderNumber: true,
      status: true,
      diagnosis: true,
      internalNotes: true,
      version: true,
      workedByUserIds: true,
      qualityApprovedByUserId: true,
      qualityApprovedAt: true,
    },
  },
} satisfies Prisma.BookingSelect;
const jobDetailSelect = {
  ...jobSelect,
  attendanceEvents: bookingSelect.attendanceEvents,
  branch: { select: { id: true, name: true } },
  assignedStaff: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.BookingSelect;
async function changedJob(
  tx: Prisma.TransactionClient,
  access: WorkforceSnapshot,
  id: string,
) {
  const row = await tx.booking.findUniqueOrThrow({
    where: { id },
    select: jobDetailSelect,
  });
  return { ...row, access, generatedAt: new Date().toISOString() };
}
function page<T extends { id: string }>(rows: T[], limit: number) {
  const items = rows.slice(0, limit);
  return { items, ...(rows.length > limit ? { nextCursor: items.at(-1)!.id } : {}) };
}
function pagination(query: z.infer<typeof workforceListSchema>) {
  return {
    take: query.limit + 1,
    orderBy: { id: "asc" as const },
    ...(query.cursor ? { where: { id: { gt: query.cursor } } } : {}),
  };
}

async function audit(
  tx: Prisma.TransactionClient,
  actor: AuthenticatedActor,
  context: RequestSecurityContext,
  entityType: "BOOKING" | "WORK_ORDER" | "ORDER" | "ENQUIRY" | "COMPLAINT" | "PAYMENT",
  id: string | null,
  change: Readonly<Record<string, import("../audit/audit.types.js").AuditValue>>,
  read = false,
) {
  await appendAuditEvent(tx, {
    actorUserId: actor.userId,
    action: read ? "READ" : "UPDATE",
    entityType,
    entityId: id,
    newValues: change,
    context,
  });
}
export class WorkforceWorkService {
  private run<T>(
    actor: AuthenticatedActor,
    work: (tx: Prisma.TransactionClient, access: WorkforceSnapshot) => Promise<T>,
    options?: { isolationLevel: Prisma.TransactionIsolationLevel },
  ) {
    const operation = async (tx: Prisma.TransactionClient) => {
      await lockWorkforce(tx);
      await lockAccessActor(tx, actor);
      const snapshot = await workforceSnapshot(tx, actor);
      if (!snapshot.managed)
        workforceDenied(
          "This account has not been enrolled in responsibility-based access",
        );
      return work(tx, snapshot);
    };
    return options
      ? withTransactionRetry(prisma, operation, options)
      : prisma.$transaction(operation);
  }
  overview(actor: AuthenticatedActor, context: RequestSecurityContext) {
    return this.run(actor, async (tx, access) => {
      const counts: Record<string, number> = {};
      if (access.permissions.includes("JOBS_READ"))
        counts["jobs"] = await tx.booking.count({
          where: bookingScope(access, "JOBS_READ"),
        });
      if (access.permissions.includes("BOOKINGS_READ"))
        counts["bookings"] = await tx.booking.count({
          where: bookingScope(access, "BOOKINGS_READ"),
        });
      if (
        access.permissions.includes("CUSTOMER_ENQUIRIES") ||
        access.permissions.includes("CARE_CASE_VIEW") ||
        access.permissions.includes("SALES_ENQUIRIES")
      )
        counts["enquiries"] = await tx.enquiry.count({
          where: {
            AND: [enquiryScope(access), { status: { notIn: ["RESOLVED", "CLOSED"] } }],
          },
        });
      if (careBranchesFor(access, "COMPLAINT").length)
        counts["complaints"] = await tx.complaint.count({
          where: {
            ...complaintScope(access),
            status: { notIn: ["RESOLVED", "CLOSED"] },
          },
        });
      if (access.permissions.includes("ORDERS_READ"))
        counts["orders"] = await tx.order.count({
          where: { branchId: { in: branchesFor(access, "ORDERS_READ") } },
        });
      await audit(
        tx,
        actor,
        context,
        "BOOKING",
        null,
        { workforceAction: "OVERVIEW", permittedCounters: Object.keys(counts).join(",") },
        true,
      );
      const branches = await tx.branch.findMany({
        where: { id: { in: [...new Set(access.assignments.map((a) => a.branchId))] } },
        select: { id: true, name: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      });
      return { counts, generatedAt: new Date().toISOString(), access, branches };
    });
  }
  jobs(
    actor: AuthenticatedActor,
    query: z.infer<typeof workforceJobsQuerySchema>,
    context: RequestSecurityContext,
    technical = true,
  ) {
    return this.run(actor, async (tx, access) => {
      const scope = bookingScope(access, technical ? "JOBS_READ" : "BOOKINGS_READ");
      const paging = pagination(query);
      const filters: Prisma.BookingWhereInput[] = [];
      if (technical && query.q) {
        const contains = query.q.replace(/[\\%_]/g, "\\$&");
        const text = { contains, mode: "insensitive" as const };
        filters.push({
          OR: [
            { service: { name: text } },
            { customerConcern: text },
            { workOrder: { is: { workOrderNumber: text } } },
            {
              vehicle: {
                is: {
                  OR: [{ make: text }, { model: text }, { registrationNumber: text }],
                },
              },
            },
          ],
        });
      }
      if (technical && query.workStatus)
        filters.push({
          workOrder:
            query.workStatus === "NOT_CREATED"
              ? { is: null }
              : { is: { status: query.workStatus } },
        });
      const rows = await tx.booking.findMany({
        ...paging,
        where: { AND: [scope, paging.where ?? {}, ...filters] },
        select: technical
          ? jobSelect
          : {
              id: true,
              scheduledAt: true,
              status: true,
              version: true,
              service: { select: { name: true } },
              customer: { select: { firstName: true, lastName: true, phone: true } },
            },
      });
      await audit(
        tx,
        actor,
        context,
        "BOOKING",
        null,
        {
          workforceAction: technical ? "JOBS_LIST" : "BOOKINGS_LIST",
          resultCount: Math.min(rows.length, query.limit),
        },
        true,
      );
      const result = page(rows, query.limit);
      return technical
        ? { ...result, generatedAt: new Date().toISOString(), access }
        : result;
    });
  }
  bookings(
    actor: AuthenticatedActor,
    query: z.infer<typeof workforceBookingsQuerySchema>,
    context: RequestSecurityContext,
  ) {
    return this.run(actor, async (tx, access) => {
      const scope = bookingScope(access, "BOOKINGS_READ"),
        paging = pagination(query);
      const filters: Prisma.BookingWhereInput[] = [];
      for (const term of query.q?.split(/\s+/).filter(Boolean) ?? []) {
        const text = {
          contains: term.replace(/[\\%_]/g, "\\$&"),
          mode: "insensitive" as const,
        };
        filters.push({
          OR: [
            { service: { name: text } },
            { customerConcern: text },
            {
              customer: {
                OR: [{ firstName: text }, { lastName: text }, { phone: text }],
              },
            },
            {
              vehicle: {
                is: {
                  OR: [{ make: text }, { model: text }, { registrationNumber: text }],
                },
              },
            },
          ],
        });
      }
      if (query.status) filters.push({ status: query.status });
      const rows = await tx.booking.findMany({
        ...paging,
        where: { AND: [scope, paging.where ?? {}, ...filters] },
        select: {
          id: true,
          branchId: true,
          scheduledAt: true,
          status: true,
          version: true,
          service: { select: { name: true } },
          customer: { select: { firstName: true, lastName: true, phone: true } },
          branch: { select: { id: true, name: true } },
          vehicle: {
            select: { make: true, model: true, year: true, registrationNumber: true },
          },
        },
      });
      await audit(
        tx,
        actor,
        context,
        "BOOKING",
        null,
        {
          workforceAction: "BOOKINGS_LIST",
          resultCount: Math.min(rows.length, query.limit),
        },
        true,
      );
      return {
        ...page(rows, query.limit),
        access,
        generatedAt: new Date().toISOString(),
      };
    });
  }
  booking(actor: AuthenticatedActor, id: string, context: RequestSecurityContext) {
    return this.run(actor, async (tx, access) => {
      const row = await tx.booking.findFirst({
        where: { AND: [{ id }, bookingScope(access, "BOOKINGS_READ")] },
        select: {
          id: true,
          branchId: true,
          scheduledAt: true,
          status: true,
          version: true,
          requestedServiceCategoryId: true,
          requestedServiceCategoryName: true,
          customerConcern: true,
          scheduleVersion: true,
          timingSnapshots: bookingSelect.timingSnapshots,
          attendanceEvents: bookingSelect.attendanceEvents,
          resourceAllocations: bookingSelect.resourceAllocations,
          serviceId: true,
          assignedStaffId: true,
          startedAt: true,
          alternativeStartsAt: true,
          alternativeReason: true,
          alternativeVersion: true,
          rescheduleRequests: {
            select: {
              id: true,
              status: true,
              source: true,
              branchId: true,
              slotId: true,
              startsAt: true,
              reason: true,
              createdAt: true,
              decidedAt: true,
              decisionReason: true,
              slot: {
                select: {
                  staff: { select: { id: true, firstName: true, lastName: true } },
                },
              },
            },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: 10,
          },
          service: { select: { name: true, durationMinutes: true } },
          assignedStaff: { select: { id: true, firstName: true, lastName: true } },
          confirmedAt: true,
          customer: { select: { firstName: true, lastName: true, phone: true } },
          branch: { select: { id: true, name: true } },
          vehicle: {
            select: { make: true, model: true, year: true, registrationNumber: true },
          },
        },
      });
      if (!row) workforceNotFound();
      await audit(
        tx,
        actor,
        context,
        "BOOKING",
        id,
        { workforceAction: "BOOKING_DETAIL" },
        true,
      );
      const {
        resourceAllocations,
        serviceId: _serviceId,
        assignedStaffId: _staffId,
        ...safe
      } = row;
      return {
        ...safe,
        workEstimate: currentWorkEstimate(row, resourceAllocations),
        service: row.service
          ? {
              ...row.service,
              durationMinutes: bookedJobMinutes(row),
            }
          : null,
        rescheduleRequests: row.rescheduleRequests.map(({ slot, ...request }) => ({
          ...request,
          proposedStaff:
            slot?.staff &&
            bookingSnapshotAllowed(access, "BOOKINGS_READ", {
              branchId: request.branchId,
              assignedStaffId: slot.staff.id,
            })
              ? slot.staff
              : null,
        })),
        access,
        generatedAt: new Date().toISOString(),
      };
    });
  }
  job(actor: AuthenticatedActor, id: string, context: RequestSecurityContext) {
    return this.run(actor, async (tx, access) => {
      const row = await tx.booking.findFirst({
        where: { AND: [{ id }, bookingScope(access, "JOBS_READ")] },
        select: jobDetailSelect,
      });
      if (!row) workforceNotFound();
      await audit(
        tx,
        actor,
        context,
        "BOOKING",
        id,
        { workforceAction: "JOB_DETAIL" },
        true,
      );
      return { ...row, access, generatedAt: new Date().toISOString() };
    });
  }
  assignees(
    actor: AuthenticatedActor,
    id: string,
    context: RequestSecurityContext,
    kind: "jobs" | "enquiries",
    query?: z.infer<typeof workforceJobAssigneesQuerySchema>,
    rescheduleRequestId?: string,
    selectedStaffId?: string,
  ) {
    if (kind === "enquiries")
      return this.careAssignees(actor, id, context, "ENQUIRY", query);
    return this.run(actor, async (tx, access) => {
      const branches = branchesFor(access, "JOBS_ASSIGN");
      if (!branches.length) workforceDenied();
      const record = await tx.booking.findFirst({
        where: { id, branchId: { in: branches } },
        select: { branchId: true, version: true },
      });
      if (!record?.branchId) workforceNotFound();
      const originalBranchId = record.branchId;
      if (rescheduleRequestId) {
        if (
          !(await tx.booking.findFirst({
            where: { AND: [{ id }, bookingScope(access, "BOOKINGS_READ")] },
            select: { id: true },
          }))
        )
          workforceNotFound();
        const request = await tx.bookingRescheduleRequest.findFirst({
          where: { id: rescheduleRequestId, bookingId: id, status: "PENDING" },
          select: { branchId: true },
        });
        if (!request || !branches.includes(request.branchId)) workforceNotFound();
        record.branchId = request.branchId;
      }

      const paginated = query && Object.keys(query).length > 0;
      const limit = query?.limit ?? 25;
      const nameTerms = paginated
        ? (query.q ?? "")
            .split(/\s+/)
            .filter(Boolean)
            .map((term) => term.replace(/[\\%_]/g, "\\$&"))
        : [];
      const now = new Date();
      const pairs = supportedAssignmentPolicies().filter((pair) =>
        assignmentAllows(pair, "JOBS_UPDATE"),
      );
      const items = await tx.staffProfile.findMany({
        where: {
          ...(rescheduleRequestId && selectedStaffId ? { id: selectedStaffId } : {}),
          ...(paginated
            ? {
                AND: [
                  ...(query.cursor ? [{ id: { gt: query.cursor } }] : []),
                  ...nameTerms.map((term) => ({
                    OR: [
                      { firstName: { contains: term, mode: "insensitive" as const } },
                      { lastName: { contains: term, mode: "insensitive" as const } },
                    ],
                  })),
                ],
              }
            : {}),
          user: {
            role: { in: ["STAFF", "ADMIN"] },
            status: "ACTIVE",
            emailVerifiedAt: { not: null },
            workforceAccess: {
              assignments: {
                some: {
                  branchId: record.branchId,
                  branch: { isActive: true },
                  revokedAt: null,
                  startsAt: { lte: now },
                  AND: [
                    { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
                    { OR: pairs },
                  ],
                },
              },
            },
          },
        },
        select: { id: true, firstName: true, lastName: true },
        orderBy: paginated ? [{ id: "asc" }] : [{ firstName: "asc" }, { id: "asc" }],
        take: paginated ? limit + 1 : 100,
      });
      await audit(
        tx,
        actor,
        context,
        "BOOKING",
        id,
        {
          workforceAction: "ASSIGNEE_OPTIONS",
          resultCount: paginated ? Math.min(items.length, limit) : items.length,
        },
        true,
      );
      const receiptAccess = rescheduleRequestId
        ? await workforceSnapshot(tx, actor)
        : access;
      if (rescheduleRequestId) {
        const branches = branchesFor(receiptAccess, "JOBS_ASSIGN");
        if (
          !branches.includes(originalBranchId) ||
          !branches.includes(record.branchId) ||
          !(await tx.booking.findFirst({
            where: { AND: [{ id }, bookingScope(receiptAccess, "BOOKINGS_READ")] },
            select: { id: true },
          })) ||
          !(await tx.bookingRescheduleRequest.findFirst({
            where: {
              id: rescheduleRequestId,
              bookingId: id,
              status: "PENDING",
              branchId: record.branchId,
            },
            select: { id: true },
          }))
        )
          workforceNotFound();
      }
      return paginated
        ? {
            ...page(items, limit),
            access: receiptAccess,
            generatedAt: new Date().toISOString(),
            jobId: id,
            jobVersion: record.version,
            branchId: record.branchId,
            ...(rescheduleRequestId ? { requestId: rescheduleRequestId } : {}),
          }
        : { items };
    });
  }
  work(
    actor: AuthenticatedActor,
    id: string,
    input: z.infer<typeof workforceWorkSchema>,
    context: RequestSecurityContext,
  ) {
    return this.run(actor, async (tx, access) => {
      await tx.$queryRaw`SELECT "id" FROM "Booking" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const booking = await tx.booking.findFirst({
        where: { AND: [{ id }, bookingScope(access, "JOBS_UPDATE")] },
        select: {
          ...jobSelect,
          startedAt: true,
          workOrder: { select: { ...jobSelect.workOrder.select, startedAt: true } },
        },
      });
      if (!booking?.workOrder) workforceNotFound();
      const work = booking.workOrder;
      if (work.version !== input.expectedVersion) workforceConflict();
      if (
        !["CONFIRMED", "IN_PROGRESS"].includes(booking.status) ||
        !["APPROVED", "IN_PROGRESS", "AWAITING_PARTS"].includes(work.status)
      )
        workforceConflict(
          "This job is not open for technical work. Ask the workshop lead to review it.",
        );
      const transitions: Record<string, readonly string[]> = {
        APPROVED: ["IN_PROGRESS"],
        IN_PROGRESS: ["AWAITING_PARTS", "QUALITY_CHECK"],
        AWAITING_PARTS: ["IN_PROGRESS"],
      };
      if (input.status && !transitions[work.status]?.includes(input.status))
        workforceConflict("The requested work transition is unavailable");
      if (input.status === "IN_PROGRESS" || input.status === "QUALITY_CHECK")
        await assertAgreedWorkCanProceed(tx, id);
      const now = new Date();
      const updated = await tx.workOrder.updateMany({
        where: { id: work.id, version: input.expectedVersion, status: work.status },
        data: {
          ...(input.diagnosis === undefined ? {} : { diagnosis: input.diagnosis }),
          ...(input.internalNotes === undefined
            ? {}
            : { internalNotes: input.internalNotes }),
          ...(input.status ? { status: input.status } : {}),
          ...(input.status === "IN_PROGRESS" ? { startedAt: work.startedAt ?? now } : {}),
          workedByUserIds: [...new Set([...work.workedByUserIds, actor.userId])],
          version: { increment: 1 },
        },
      });
      if (updated.count !== 1) workforceConflict();
      if (input.status === "IN_PROGRESS" && booking.status === "CONFIRMED")
        await tx.booking.update({
          where: { id },
          data: {
            status: "IN_PROGRESS",
            startedAt: booking.startedAt ?? now,
            version: { increment: 1 },
          },
        });
      if (input.status === "IN_PROGRESS")
        await allocateBookingResources(
          tx,
          actor,
          id,
          "Technical work start reviewed against current workshop resources",
        );
      await audit(tx, actor, context, "WORK_ORDER", work.id, {
        workforceAction: "TECHNICAL_UPDATE",
        status: input.status ?? work.status,
        changedFields: Object.keys(input)
          .filter((k) => k !== "expectedVersion")
          .join(","),
      });
      return changedJob(tx, access, id);
    });
  }
  quality(
    actor: AuthenticatedActor,
    id: string,
    input: z.infer<typeof workforceQualitySchema>,
    context: RequestSecurityContext,
  ) {
    return this.run(actor, async (tx, access) => {
      await tx.$queryRaw`SELECT "id" FROM "Booking" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const booking = await tx.booking.findFirst({
        where: { AND: [{ id }, bookingScope(access, "QUALITY_APPROVE")] },
        select: jobSelect,
      });
      if (!booking?.workOrder) workforceNotFound();
      const work = booking.workOrder;
      // Unattributed legacy work requires a separately reviewed migration, not guessed authorship.
      if (
        !work.workedByUserIds.length ||
        work.workedByUserIds.includes(actor.userId) ||
        booking.assignedStaffId === access.staffId
      )
        workforceDenied(
          "An independent authorized reviewer is required; self-review is unavailable",
        );
      if (
        work.version !== input.expectedVersion ||
        work.status !== "QUALITY_CHECK" ||
        booking.status !== "IN_PROGRESS"
      )
        workforceConflict();
      await assertAgreedWorkCanProceed(tx, id, true);
      const now = new Date();
      const changed = await tx.workOrder.updateMany({
        where: { id: work.id, version: input.expectedVersion, status: "QUALITY_CHECK" },
        data: {
          status: "COMPLETED",
          qualityApprovedByUserId: actor.userId,
          qualityApprovedAt: now,
          completedAt: now,
          version: { increment: 1 },
        },
      });
      if (changed.count !== 1) workforceConflict();
      await tx.booking.update({
        where: { id },
        data: { status: "COMPLETED", completedAt: now, version: { increment: 1 } },
      });
      await cancelPendingReminders(tx, id);
      await audit(tx, actor, context, "WORK_ORDER", work.id, {
        workforceAction: "QUALITY_APPROVED",
        reason: input.reason,
      });
      return changedJob(tx, access, id);
    });
  }
  assign(
    actor: AuthenticatedActor,
    id: string,
    input: z.infer<typeof workforceJobAssignmentSchema>,
    context: RequestSecurityContext,
  ) {
    return this.run(actor, async (tx, access) => {
      await tx.$queryRaw`SELECT "id" FROM "Booking" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const booking = await tx.booking.findFirst({
        where: { AND: [{ id }, bookingScope(access, "JOBS_ASSIGN")] },
        select: jobSelect,
      });
      if (!booking) workforceNotFound();
      if (
        booking.version !== input.expectedVersion ||
        !["REQUESTED", "AWAITING_DEPOSIT", "CONFIRMED", "IN_PROGRESS"].includes(
          booking.status,
        )
      )
        workforceConflict();
      let classification:
        { serviceId: string; quotedPriceKobo: bigint | null } | undefined;
      if (!booking.service) {
        if (booking.status !== "REQUESTED" || !input.serviceId)
          workforceConflict(
            "Choose a published service before assigning this concern request",
          );
        await tx.$queryRaw`SELECT "id" FROM "Service" WHERE "id" = ${input.serviceId}::uuid FOR SHARE`;
        const service = await tx.service.findFirst({
          where: { id: input.serviceId, isActive: true, currency: "NGN" },
          select: { id: true, durationMinutes: true, pricingType: true, priceKobo: true },
        });
        if (!service || !service.durationMinutes)
          workforceConflict("Choose a published service with a configured duration");
        classification = {
          serviceId: service.id,
          quotedPriceKobo: service.pricingType === "FIXED" ? service.priceKobo : null,
        };
      } else if (input.serviceId && input.serviceId !== booking.service.id) {
        workforceConflict("The service cannot be changed during technician assignment");
      }
      const technician = await tx.staffProfile.findFirst({
        where: {
          id: input.staffId,
          user: { status: "ACTIVE", emailVerifiedAt: { not: null } },
        },
        select: { userId: true },
      });
      if (!technician) workforceNotFound();
      const targetUser = await tx.user.findUniqueOrThrow({
        where: { id: technician.userId },
        select: { role: true },
      });
      const technicianAccess = await workforceSnapshot(tx, {
        ...actor,
        userId: technician.userId,
        role: targetUser.role,
      });
      if (
        !booking.branchId ||
        !branchesFor(technicianAccess, "JOBS_UPDATE").includes(booking.branchId)
      )
        workforceDenied("Select an active technician with work access in this branch");
      const schedule = await tx.booking.findUniqueOrThrow({
        where: { id },
        select: {
          id: true,
          serviceId: true,
          scheduleVersion: true,
          scheduledAt: true,
          status: true,
          bookingSlotId: true,
          assignedStaffId: true,
        },
      });
      assertPublishedSlotAssignment(schedule, input.staffId);
      const occupied = await assignmentTimingWindow(
        tx,
        schedule,
        actor.userId,
        classification?.serviceId,
      );
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`staff-schedule:${input.staffId}`},0))`;
      if (
        await new ServiceOperationsRepository().hasScheduleConflict(
          input.staffId,
          occupied.startsAt,
          occupied.endsAt,
          id,
          tx,
        )
      )
        workforceConflict("This technician has another appointment at that time");
      const current = await workforceSnapshot(tx, actor);
      if (
        !(await tx.booking.findFirst({
          where: { AND: [{ id }, bookingScope(current, "JOBS_ASSIGN")] },
          select: { id: true },
        }))
      )
        workforceNotFound();
      const currentTechnician = await workforceSnapshot(tx, {
        ...actor,
        userId: technician.userId,
        role: targetUser.role,
      });
      if (!branchesFor(currentTechnician, "JOBS_UPDATE").includes(booking.branchId))
        workforceDenied();
      await tx.booking.update({
        where: { id },
        data: {
          assignedStaffId: input.staffId,
          ...classification,
          version: { increment: 1 },
        },
      });
      await captureAssessedTimingIfMissing(
        tx,
        { ...schedule, serviceId: classification?.serviceId ?? schedule.serviceId },
        actor.userId,
      );
      await allocateBookingResources(tx, actor, id, input.reason);
      await audit(tx, actor, context, "BOOKING", id, {
        workforceAction: "JOB_ASSIGNED",
        staffId: input.staffId,
        previousStaffId: booking.assignedStaffId,
        ...(classification ? { serviceId: classification.serviceId } : {}),
        reason: input.reason,
      });
      if (technician.userId !== actor.userId && booking.assignedStaffId !== input.staffId)
        await enqueueNotification(tx, {
          userId: technician.userId,
          type: "WORK_ORDER",
          category: "OPERATIONAL",
          title: "Workshop job assigned to you",
          message:
            "A workshop job has been assigned to you. Open the update to review the work.",
          resourceType: "WORKFORCE_JOB",
          resourceId: id,
          deduplicationKey: `job-assigned:${id}:${input.expectedVersion + 1}`,
          channels: [],
        });
      const result = await changedJob(tx, current, id);
      // Responsibility expiry can advance while audit/notification writes await I/O.
      // Recheck both participants before committing the assignment and its receipt.
      const finalAccess = await workforceSnapshot(tx, actor);
      if (
        !(await tx.booking.findFirst({
          where: { AND: [{ id }, bookingScope(finalAccess, "JOBS_ASSIGN")] },
          select: { id: true },
        }))
      )
        workforceNotFound();
      const finalTechnician = await workforceSnapshot(tx, {
        ...actor,
        userId: technician.userId,
        role: targetUser.role,
      });
      if (!branchesFor(finalTechnician, "JOBS_UPDATE").includes(booking.branchId))
        workforceDenied();
      return { ...result, access: finalAccess };
    });
  }
  enquiries(
    actor: AuthenticatedActor,
    query: z.infer<typeof workforceEnquiriesQuerySchema>,
    context: RequestSecurityContext,
  ) {
    return this.run(actor, async (tx, access) => {
      const paging = pagination(query);
      const rows = await tx.enquiry.findMany({
        ...paging,
        where: {
          AND: [
            enquiryScope(access),
            paging.where ?? {},
            ...enquirySearchFilters(query.q),
            ...(query.type ? [{ type: query.type }] : []),
            ...(query.status ? [{ status: query.status }] : []),
          ],
        },
        select: {
          ...workforceEnquirySelect,
          ...(careBranchesFor(access, "ENQUIRY").length
            ? workforceCareContactSelect
            : {}),
        },
      });
      await audit(
        tx,
        actor,
        context,
        "ENQUIRY",
        null,
        {
          workforceAction: "ENQUIRIES_LIST",
          resultCount: Math.min(rows.length, query.limit),
        },
        true,
      );
      const current = await workforceSnapshot(tx, actor);
      const visible = await tx.enquiry.findMany({
        where: {
          AND: [{ id: { in: rows.map((row) => row.id) } }, enquiryScope(current)],
        },
        select: { id: true },
      });
      // Do not return a partially authorised page or a misleading next cursor
      // when a responsibility expires during the query/audit work.
      if (visible.length !== rows.length) workforceConflict();
      return {
        ...page(
          rows.map((row) => projectWorkforceEnquiryContact(row, current)),
          query.limit,
        ),
        access: current,
        generatedAt: new Date().toISOString(),
      };
    });
  }
  enquiry(
    actor: AuthenticatedActor,
    id: string,
    query: z.infer<typeof workforceMessageQuerySchema>,
    context: RequestSecurityContext,
  ) {
    return this.run(actor, async (tx, access) => {
      const result = await readWorkforceEnquiry(tx, actor, access, id, query);
      await audit(
        tx,
        actor,
        context,
        "ENQUIRY",
        id,
        {
          workforceAction: "ENQUIRY_DETAIL",
          resultCount: result.messages.items.length,
        },
        true,
      );
      return {
        ...result,
        emailDeliveries: await supportEmailDeliveries(tx, id, actor.userId),
      };
    });
  }
  complaints(
    actor: AuthenticatedActor,
    query: z.infer<typeof workforceComplaintsQuerySchema>,
    context: RequestSecurityContext,
  ) {
    return this.run(actor, async (tx, access) => {
      const paging = pagination(query);
      const rows = await tx.complaint.findMany({
        ...paging,
        where: {
          AND: [
            complaintScope(access),
            paging.where ?? {},
            ...(query.priority ? [{ priority: query.priority }] : []),
            ...(query.status ? [{ status: query.status }] : []),
            ...complaintSearchFilters(query.q),
          ],
        },
        select: { ...workforceComplaintSelect, ...workforceCareContactSelect },
      });
      await audit(
        tx,
        actor,
        context,
        "COMPLAINT",
        null,
        {
          workforceAction: "COMPLAINTS_LIST",
          resultCount: Math.min(rows.length, query.limit),
        },
        true,
      );
      const current = await workforceSnapshot(tx, actor);
      const visible = await tx.complaint.findMany({
        where: {
          AND: [{ id: { in: rows.map((row) => row.id) } }, complaintScope(current)],
        },
        select: { id: true },
      });
      if (visible.length !== rows.length) workforceConflict();
      return {
        ...page(rows.map(projectWorkforceCareContact), query.limit),
        access: current,
        generatedAt: new Date().toISOString(),
      };
    });
  }
  complaint(
    actor: AuthenticatedActor,
    id: string,
    query: z.infer<typeof workforceMessageQuerySchema>,
    context: RequestSecurityContext,
  ) {
    return this.run(actor, async (tx, access) => {
      const result = await readWorkforceComplaint(tx, actor, access, id, query);
      await audit(
        tx,
        actor,
        context,
        "COMPLAINT",
        id,
        {
          workforceAction: "COMPLAINT_DETAIL",
          resultCount: result.messages.items.length,
        },
        true,
      );
      return {
        ...result,
        emailDeliveries: await supportEmailDeliveries(tx, id, actor.userId),
      };
    });
  }
  dismissDeliveryNotices(
    actor: AuthenticatedActor,
    kind: "enquiries" | "complaints",
    id: string,
    body: unknown,
    context: RequestSecurityContext,
  ) {
    return this.run(actor, async (tx, access) => {
      if (!careBranchesFor(access, kind === "enquiries" ? "ENQUIRY" : "COMPLAINT").length)
        workforceDenied();
      if (kind === "enquiries")
        await readWorkforceEnquiry(tx, actor, access, id, { limit: 20 });
      else {
        await readWorkforceComplaint(tx, actor, access, id, {
          limit: 20,
        });
      }
      const page = await dismissSupportDeliveryNotices(tx, actor.userId, id, body);
      await audit(
        tx,
        actor,
        context,
        kind === "enquiries" ? "ENQUIRY" : "COMPLAINT",
        id,
        { workforceAction: "DISMISS_OWN_DELIVERY_NOTICES" },
      );
      return page;
    });
  }
  reply(
    actor: AuthenticatedActor,
    id: string,
    input: z.infer<typeof workforceEnquiryReplySchema>,
    context: RequestSecurityContext,
  ) {
    return this.run(actor, async (tx, access) => {
      if (
        !(await tx.enquiry.findFirst({
          where: { AND: [{ id }, enquiryScope(access, "reply")] },
          select: { id: true },
        }))
      )
        workforceNotFound();
      await tx.$queryRaw`SELECT "id" FROM "Enquiry" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const current = await workforceSnapshot(tx, actor);
      const row = await tx.enquiry.findFirst({
        where: { AND: [{ id }, enquiryScope(current, "reply")] },
        select: {
          id: true,
          branchId: true,
          version: true,
          status: true,
          email: true,
          customer: { select: { userId: true } },
        },
      });
      if (!row?.branchId) workforceNotFound();
      if (
        row.version !== input.expectedVersion ||
        ["RESOLVED", "CLOSED"].includes(row.status)
      )
        workforceConflict();
      if (
        input.expectedLatestMessageId !== undefined &&
        (await latestEnquiryMessage(tx, id))?.id !==
          (input.expectedLatestMessageId ?? undefined)
      )
        workforceConflict(
          "The conversation changed. Refresh and review the latest messages.",
        );
      const updated = await tx.enquiry.updateMany({
        where: { id, version: input.expectedVersion },
        data: { version: { increment: 1 } },
      });
      if (updated.count !== 1) workforceConflict();
      const created = await tx.supportMessage.create({
        data: {
          enquiryId: id,
          authorUserId: actor.userId,
          kind: "REPLY",
          authorType: "STAFF",
          visibility: "CUSTOMER",
          body: input.body,
        },
      });
      await enqueueSupportCustomerUpdate(tx, {
        kind: "enquiry",
        record: row,
        messageId: created.id,
        response: input.body,
      });
      await audit(tx, actor, context, "ENQUIRY", id, {
        workforceAction: "REPLY",
        messageId: created.id,
      });
      const finalAccess = await workforceSnapshot(tx, actor);
      if (
        !(await tx.enquiry.findFirst({
          where: { AND: [{ id }, enquiryScope(finalAccess, "reply")] },
          select: { id: true },
        }))
      )
        workforceNotFound();
      return {
        id,
        version: input.expectedVersion + 1,
        branchId: row.branchId,
        action: "reply" as const,
        actorUserId: actor.userId,
        access: finalAccess,
        generatedAt: new Date().toISOString(),
        messageReceipt: {
          id: created.id,
          enquiryId: id,
          body: created.body,
          kind: created.kind,
          fromStatus: created.fromStatus,
          toStatus: created.toStatus,
          authorType: created.authorType,
          visibility: created.visibility,
          createdAt: created.createdAt,
        },
      };
    });
  }
  complaintReply(
    actor: AuthenticatedActor,
    id: string,
    input: z.infer<typeof workforceComplaintReplySchema>,
    context: RequestSecurityContext,
  ) {
    return this.run(actor, async (tx, access) => {
      if (
        !(await tx.complaint.findFirst({
          where: { AND: [{ id }, complaintScope(access, "reply")] },
          select: { id: true },
        }))
      )
        workforceNotFound();
      await tx.$queryRaw`SELECT "id" FROM "Complaint" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const current = await workforceSnapshot(tx, actor);
      const row = await tx.complaint.findFirst({
        where: { AND: [{ id }, complaintScope(current, "reply")] },
        select: {
          id: true,
          branchId: true,
          version: true,
          status: true,
          email: true,
          customer: { select: { userId: true } },
        },
      });
      if (!row?.branchId) workforceNotFound();
      if (
        row.version !== input.expectedVersion ||
        ["RESOLVED", "CLOSED"].includes(row.status)
      )
        workforceConflict();
      if (
        input.expectedLatestMessageId !== undefined &&
        (await latestComplaintMessage(tx, id))?.id !==
          (input.expectedLatestMessageId ?? undefined)
      )
        workforceConflict(
          "The conversation changed. Refresh and review the latest messages.",
        );
      const changed = await tx.complaint.updateMany({
        where: { id, version: input.expectedVersion },
        data: { version: { increment: 1 } },
      });
      if (changed.count !== 1) workforceConflict();
      const created = await tx.supportMessage.create({
        data: {
          complaintId: id,
          authorUserId: actor.userId,
          kind: "REPLY",
          authorType: "STAFF",
          visibility: "CUSTOMER",
          body: input.body,
        },
      });
      await enqueueSupportCustomerUpdate(tx, {
        kind: "complaint",
        record: row,
        messageId: created.id,
        response: input.body,
      });
      await audit(tx, actor, context, "COMPLAINT", id, {
        workforceAction: "REPLY",
        messageId: created.id,
      });
      const finalAccess = await workforceSnapshot(tx, actor);
      if (
        !(await tx.complaint.findFirst({
          where: { AND: [{ id }, complaintScope(finalAccess, "reply")] },
          select: { id: true },
        }))
      )
        workforceNotFound();
      return {
        id,
        version: input.expectedVersion + 1,
        branchId: row.branchId,
        action: "reply" as const,
        actorUserId: actor.userId,
        access: finalAccess,
        generatedAt: new Date().toISOString(),
        messageReceipt: {
          id: created.id,
          complaintId: id,
          body: created.body,
          kind: created.kind,
          fromStatus: created.fromStatus,
          toStatus: created.toStatus,
          authorType: created.authorType,
          visibility: created.visibility,
          createdAt: created.createdAt,
        },
      };
    });
  }
  assignEnquiry(
    actor: AuthenticatedActor,
    id: string,
    input: z.infer<typeof workforceEnquiryAssignmentSchema>,
    context: RequestSecurityContext,
  ) {
    return this.run(actor, (tx, access) =>
      assignWorkforceCareCase(tx, actor, access, "ENQUIRY", id, input, context),
    );
  }
  assignComplaint(
    actor: AuthenticatedActor,
    id: string,
    input: z.infer<typeof workforceEnquiryAssignmentSchema>,
    context: RequestSecurityContext,
  ) {
    return this.run(actor, (tx, access) =>
      assignWorkforceCareCase(tx, actor, access, "COMPLAINT", id, input, context),
    );
  }
  careAssignees(
    actor: AuthenticatedActor,
    id: string,
    context: RequestSecurityContext,
    kind: WorkforceCareKind,
    query?: z.infer<typeof workforceJobAssigneesQuerySchema>,
  ) {
    return this.run(actor, (tx, access) =>
      workforceCareAssignees(tx, actor, access, kind, id, context, query),
    );
  }

  orders(
    actor: AuthenticatedActor,
    query: z.infer<typeof workforceOrdersQuerySchema>,
    context: RequestSecurityContext,
  ) {
    return this.run(actor, async (tx, access) => {
      if (!access.permissions.includes("ORDERS_READ")) workforceDenied();
      const paging = pagination(query);
      const rows = await tx.order.findMany({
        ...paging,
        where: {
          AND: [
            { branchId: { in: branchesFor(access, "ORDERS_READ") } },
            paging.where ?? {},
            ...(query.status ? [{ status: query.status }] : []),
            ...(query.fulfillmentMethod
              ? [{ fulfillmentMethod: query.fulfillmentMethod }]
              : []),
            ...orderSearchFilters(query.q),
          ],
        },
        select: orderSelect,
      });
      await audit(
        tx,
        actor,
        context,
        "ORDER",
        null,
        {
          workforceAction: "ORDERS_LIST",
          resultCount: Math.min(rows.length, query.limit),
        },
        true,
      );
      return {
        ...page(
          rows.map((row) => ({
            ...row,
            availableNextStates: orderNextStates(row, access),
          })),
          query.limit,
        ),
        access,
        generatedAt: new Date().toISOString(),
      };
    });
  }
  order(actor: AuthenticatedActor, id: string, context: RequestSecurityContext) {
    return this.run(actor, async (tx, access) => {
      if (!access.permissions.includes("ORDERS_READ")) workforceDenied();
      const row = await readWorkforceOrder(tx, access, id);
      await audit(
        tx,
        actor,
        context,
        "ORDER",
        id,
        { workforceAction: "ORDER_CURRENT", resultCount: 1 },
        true,
      );
      return row;
    });
  }
  prepare(
    actor: AuthenticatedActor,
    id: string,
    input: z.infer<typeof workforceOrderSchema>,
    context: RequestSecurityContext,
  ) {
    return this.run(
      actor,
      async (tx, access) => {
        if (!access.permissions.includes("ORDERS_PREPARE")) workforceDenied();
        // Serialize preparation with other order writers before checking branch/state/payment.
        await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${id}::uuid FOR UPDATE`;
        const row = await tx.order.findFirst({
          where: { id, branchId: { in: branchesFor(access, "ORDERS_PREPARE") } },
          select: orderSelect,
        });
        if (!row) workforceNotFound();
        const from = input.status === "PROCESSING" ? "CONFIRMED" : "PROCESSING";
        if (
          row.version !== input.expectedVersion ||
          row.status !== from ||
          !row.paidAt ||
          row.fulfillmentMethod !== "COLLECTION"
        )
          workforceConflict(
            "Only paid collection orders in the preceding fulfillment state can advance",
          );
        await assertReviewedPurchaseFulfilment(tx, id);
        const changed = await tx.order.updateMany({
          where: {
            id,
            version: input.expectedVersion,
            status: from,
            paidAt: { not: null },
          },
          data: {
            status: input.status,
            ...(input.status === "PROCESSING"
              ? { processingAt: new Date() }
              : { readyAt: new Date() }),
            version: { increment: 1 },
          },
        });
        if (changed.count !== 1) workforceConflict();
        await audit(tx, actor, context, "ORDER", id, {
          workforceAction: "PREPARE_COLLECTION",
          status: input.status,
          reason: input.reason,
        });
        return {
          ...(await readWorkforceOrder(tx, access, id)),
          action: "prepare" as const,
          actorUserId: actor.userId,
          previousVersion: row.version,
          previousStatus: row.status,
          reason: input.reason,
        };
      },
      { isolationLevel: "Serializable" },
    );
  }
  finance(
    actor: AuthenticatedActor,
    query: z.infer<typeof workforceFinanceQuerySchema>,
    context: RequestSecurityContext,
  ) {
    return this.run(actor, async (tx, access) => {
      if (!access.permissions.includes("FINANCE_READ")) workforceDenied();
      const branchIds = branchesFor(access, "FINANCE_READ"),
        paging = pagination(query);
      const rows = await tx.payment.findMany({
        ...paging,
        where: {
          AND: [
            financeScope(branchIds),
            paging.where ?? {},
            ...(query.status ? [{ status: query.status }] : []),
            ...(query.purpose ? [{ purpose: query.purpose }] : []),
            financeRegisterFilters(query),
            ...financeSearchFilters(branchIds, query.q),
          ],
        },
        select: workforceFinanceSelect,
      });
      await audit(
        tx,
        actor,
        context,
        "PAYMENT",
        null,
        {
          workforceAction: "FINANCE_READ",
          filterFrom: query.from ?? null,
          filterTo: query.to ?? null,
          filterProvider: query.provider ?? null,
          filterCustomerId: query.customerId ?? null,
          filterReportingScope: query.reportingScope ?? null,
          filterStatus: query.status ?? null,
          filterPurpose: query.purpose ?? null,
          resultCount: Math.min(rows.length, query.limit),
        },
        true,
      );
      return {
        ...page(
          rows.map((row) => projectWorkforcePayment(row, branchIds)),
          query.limit,
        ),
        access,
        generatedAt: new Date().toISOString(),
      };
    });
  }
  async accountsReport(
    actor: AuthenticatedActor,
    query: AccountsQuery,
    context: RequestSecurityContext,
  ) {
    const filters = {
      workforceAction:
        query.format || query.invoice ? "ACCOUNTS_EXPORT" : "ACCOUNTS_REPORT",
      section: query.section,
      filterFrom: query.from,
      filterTo: query.to,
      filterProvider: query.provider ?? null,
      filterStatus: query.status ?? null,
      filterSearchApplied: Boolean(query.q),
      page: query.page,
      format: query.invoice ? "invoice-pdf" : (query.format ?? "json"),
      invoiceReference: query.invoice ?? null,
    };
    try {
      return await this.run(
        actor,
        async (tx, access) => {
          if (!access.permissions.includes("FINANCE_READ")) workforceDenied();
          const branches = branchesFor(access, "FINANCE_READ");
          if (query.invoice) {
            const invoiceScope = accountsInvoiceScope(branches);
            const invoice = await tx.invoice.findFirst({
              where: {
                AND: [
                  invoiceScope,
                  {
                    invoiceNumber: query.invoice,
                    status: { in: ["ISSUED", "PAID", "VOID"] },
                  },
                ],
              },
              select: { id: true },
            });
            if (!invoice) workforceNotFound();
            const document = await financialDocumentsService.accountsInvoice(
              actor,
              tx,
              invoice.id,
              context,
              invoiceScope,
              {
                AND: [
                  financeScope(branches),
                  verifiedCompanyRecords,
                  {
                    vehicleTransactionId: null,
                    AND: [
                      {
                        OR: [
                          { orderId: null },
                          { order: { branchId: { in: branches } } },
                        ],
                      },
                      {
                        OR: [
                          { bookingId: null },
                          { booking: { branchId: { in: branches } } },
                        ],
                      },
                    ],
                  },
                ],
              },
            );
            const file = await renderFinancialPdf(document, {
              omitInternalReferences: true,
            });
            await audit(
              tx,
              actor,
              context,
              "PAYMENT",
              null,
              { ...filters, outcome: "SUCCEEDED", resultCount: 1 },
              true,
            );
            return { result: null, file };
          }
          const result = await readAccountsReport(tx, branches, query, new Date());
          const file =
            query.format === "csv"
              ? accountsCsv(result)
              : query.format === "pdf"
                ? await accountsPdf(result, query, actor.email)
                : null;
          await audit(
            tx,
            actor,
            context,
            "PAYMENT",
            null,
            {
              ...filters,
              outcome: "SUCCEEDED",
              resultCount: result.count,
            },
            true,
          );
          return { result, file };
        },
        { isolationLevel: "RepeatableRead" },
      );
    } catch (error) {
      await prisma.$transaction((tx) =>
        audit(
          tx,
          actor,
          context,
          "PAYMENT",
          null,
          {
            ...filters,
            outcome: "FAILED",
          },
          true,
        ),
      );
      throw error;
    }
  }

  financeSummary(
    actor: AuthenticatedActor,
    range: { from: string; to: string },
    context: RequestSecurityContext,
  ) {
    return this.run(actor, async (tx, access) => {
      if (!access.permissions.includes("FINANCE_READ")) workforceDenied();

      const reportingScope = "VERIFIED_COMPANY" as const;
      const branches = branchesFor(access, "FINANCE_READ");
      const dateRange = lagosFinanceDateRange(range.from, range.to);
      const reportingScopeFilter = financeRegisterFilters({
        reportingScope,
      }).reportingScope;

      const branchIdList = branches.length
        ? Prisma.join(branches.map((id) => Prisma.sql`${id}::uuid`))
        : Prisma.sql`NULL`;

      const rows: Array<{ currency: string; count: bigint; amountKobo: bigint }> =
        branches.length
          ? await tx.$queryRaw<
              Array<{
                currency: string;
                count: bigint;
                amountKobo: bigint;
              }>
            >(Prisma.sql`
              SELECT
                p."currency" AS "currency",
                COUNT(*)::bigint AS "count",
                COALESCE(SUM(p."amountKobo"), 0)::bigint AS "amountKobo"
              FROM "Payment" AS p
              INNER JOIN "PaymentAttempt" AS a
                ON a."id" = p."settledAttemptId"
               AND a."paymentId" = p."id"
              WHERE p."status" = 'SUCCEEDED'
                AND p."reportingScope" = ${reportingScopeFilter}::"FinancialReportingScope"
                AND p."vehicleTransactionId" IS NULL
                AND p."succeededAt" >= ${dateRange.gte}
                AND p."succeededAt" < ${dateRange.lt}
                AND a."status" = 'SUCCESSFUL'
                AND a."verificationStatus" = 'VERIFIED'
                AND a."verifiedAmountKobo" = p."amountKobo"
                AND a."verifiedCurrency" = p."currency"
                AND (
                  EXISTS (
                    SELECT 1 FROM "Order" AS o
                    WHERE o."id" = p."orderId"
                      AND o."branchId" IN (${branchIdList})
                  )
                  OR EXISTS (
                    SELECT 1 FROM "Booking" AS b
                    WHERE b."id" = p."bookingId"
                      AND b."branchId" IN (${branchIdList})
                  )
                  OR EXISTS (
                    SELECT 1
                    FROM "Invoice" AS i
                    LEFT JOIN "Order" AS io ON io."id" = i."orderId"
                    LEFT JOIN "Booking" AS ib ON ib."id" = i."bookingId"
                    LEFT JOIN "ServiceQuote" AS aq ON aq."id" = i."additionalQuoteId"
                    LEFT JOIN "Booking" AS ab ON ab."id" = aq."bookingId"
                    WHERE i."id" = p."invoiceId"
                      AND (
                        io."branchId" IN (${branchIdList})
                        OR ib."branchId" IN (${branchIdList})
                        OR ab."branchId" IN (${branchIdList})
                      )
                  )
                )
              GROUP BY p."currency"
              ORDER BY p."currency" ASC
            `)
          : [];

      await audit(
        tx,
        actor,
        context,
        "PAYMENT",
        null,
        {
          workforceAction: "FINANCE_SUMMARY",
          filterFrom: range.from,
          filterTo: range.to,
          filterReportingScope: reportingScope,
        },
        true,
      );

      return {
        generatedAt: new Date().toISOString(),
        reportingScope,
        bankSettlement: "UNAVAILABLE" as const,
        verifiedCaptures: rows.map((row) => ({
          currency: row.currency,
          count: Number(row.count),
          amountKobo: row.amountKobo.toString(),
        })),
      };
    });
  }
  financePayment(actor: AuthenticatedActor, id: string, context: RequestSecurityContext) {
    return this.run(actor, async (tx, access) => {
      if (!access.permissions.includes("FINANCE_READ")) workforceDenied();
      const branchIds = branchesFor(access, "FINANCE_READ");
      await tx.$queryRaw`SELECT "id" FROM "Payment" WHERE "id" = ${id}::uuid FOR SHARE`;
      const row = await tx.payment.findFirst({
        where: { id, ...financeScope(branchIds) },
        select: workforceFinanceDetailSelect,
      });
      if (!row) workforceNotFound();
      const result = projectWorkforcePayment(row, branchIds);
      await audit(
        tx,
        actor,
        context,
        "PAYMENT",
        id,
        { workforceAction: "FINANCE_CURRENT", resultCount: 1 },
        true,
      );
      return { ...result, access, generatedAt: new Date().toISOString() };
    });
  }
}
