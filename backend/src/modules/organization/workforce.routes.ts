import { alternativeOptionsQuerySchema } from "../service-operations/booking-alternatives.js";
import {
  bookingAttendanceBodySchema,
  bookingAttendanceQuerySchema,
} from "../service-operations/booking-attendance.js";
import { Router, type Request, type Response } from "express";
import { workforceSupportLiveRouter } from "../support/support-live.routes.js";
import { provenanceRouter } from "./provenance.routes.js";
import { z } from "zod";
import { prisma } from "../../config/database.js";
import { authenticate } from "../../common/middleware/authenticate.js";
import { requireStaff, requireAdministrator } from "../../common/middleware/authorize.js";
import { privateNoStore } from "../../common/middleware/private-no-store.js";
import { requireCsrf } from "../../common/middleware/csrf.js";
import { createSensitiveRateLimit } from "../../common/middleware/rate-limits.js";
import { validate } from "../../common/middleware/validate.js";
import { successResponse } from "../../common/http/api-response.js";
import { WorkforceAccessService } from "./workforce-access.service.js";
import { WorkforceDirectoryService } from "./workforce-directory.service.js";
import { WorkforceWorkService } from "./workforce-work.service.js";
import { projectWorkforceMutationReceipt } from "./workforce-receipts.js";
import {
  accountsCsvQuerySchema,
  accountsPdfQuerySchema,
  accountsQuerySchema,
} from "./accounts-report.schemas.js";
import * as schemas from "./workforce.schemas.js";

import { TeamAccessService } from "./team-access.service.js";
import { ServiceOperationsService } from "../service-operations/service-operations.service.js";
import { OrderAftercareService } from "../orders/order-aftercare.service.js";
import { privilegedInvitationBodySchema } from "./organization.schemas.js";

const context = (req: Request) => ({
  requestId: String(req.id),
  ipAddress: req.ip ?? null,
  userAgent: req.get("user-agent") ?? null,
});
const empty = z.strictObject({});
// Route definitions are shared with OpenAPI, so every new contract is documented.
export const workforceRouteDefinitions = [
  [
    "get",
    "/staff/workforce/aftercare",
    "aftercare",
    schemas.workforceAftercareQuerySchema,
    empty,
  ],
  [
    "get",
    "/staff/workforce/aftercare/:id",
    "aftercareRequest",
    empty,
    schemas.workforceRecordParams,
  ],
  [
    "post",
    "/staff/workforce/aftercare/:id/decision",
    "aftercareDecision",
    schemas.workforceAftercareDecisionSchema,
    schemas.workforceRecordParams,
  ],
  [
    "get",
    "/admin/workforce/accounts",
    "directory",
    schemas.workforceDirectoryQuerySchema,
    empty,
  ],
  [
    "post",
    "/staff/workforce/enquiries/:id/email-deliveries/dismiss",
    "enquiryDeliveryDismiss",
    schemas.supportDeliveryDismissSchema,
    schemas.workforceRecordParams,
  ],
  [
    "post",
    "/staff/workforce/complaints/:id/email-deliveries/dismiss",
    "complaintDeliveryDismiss",
    schemas.supportDeliveryDismissSchema,
    schemas.workforceRecordParams,
  ],
  [
    "get",
    "/staff/workforce/jobs/:id/assignees",
    "jobAssignees",
    schemas.workforceJobAssigneesQuerySchema,
    schemas.workforceRecordParams,
  ],
  [
    "get",
    "/staff/workforce/enquiries/:id/assignees",
    "enquiryAssignees",
    schemas.workforceEnquiryAssigneesQuerySchema,
    schemas.workforceRecordParams,
  ],
  [
    "post",
    "/staff/workforce/complaints/:id/replies",
    "complaintReply",
    schemas.workforceComplaintReplySchema,
    schemas.workforceRecordParams,
  ],
  [
    "get",
    "/staff/workforce/complaints/:id/assignees",
    "complaintAssignees",
    schemas.workforceEnquiryAssigneesQuerySchema,
    schemas.workforceRecordParams,
  ],
  [
    "patch",
    "/staff/workforce/complaints/:id/assignment",
    "complaintAssignment",
    schemas.workforceComplaintAssignmentSchema,
    schemas.workforceRecordParams,
  ],
  [
    "patch",
    "/staff/workforce/enquiries/:id/assignment",
    "enquiryAssignment",
    schemas.workforceEnquiryAssignmentSchema,
    schemas.workforceRecordParams,
  ],
  [
    "post",
    "/admin/workforce/invitations",
    "inviteAdmin",
    privilegedInvitationBodySchema,
    empty,
  ],
  ["get", "/staff/workforce/access", "own", empty, empty],
  ["get", "/staff/workforce/overview", "overview", empty, empty],
  ["get", "/staff/workforce/jobs", "jobs", schemas.workforceJobsQuerySchema, empty],
  [
    "get",
    "/staff/workforce/bookings",
    "bookings",
    schemas.workforceBookingsQuerySchema,
    empty,
  ],
  ["get", "/staff/workforce/jobs/:id", "job", empty, schemas.workforceRecordParams],
  [
    "get",
    "/staff/workforce/bookings/:id/alternative-options",
    "bookingAlternativeOptions",
    alternativeOptionsQuerySchema,
    schemas.workforceRecordParams,
  ],
  [
    "get",
    "/staff/workforce/bookings/:id/quotation",
    "bookingQuotation",
    empty,
    schemas.workforceRecordParams,
  ],
  [
    "post",
    "/staff/workforce/bookings/:id/alternative",
    "bookingAlternative",
    schemas.workforceBookingAlternativeSchema,
    schemas.workforceRecordParams,
  ],
  [
    "get",
    "/staff/workforce/bookings/:id/work-review",
    "bookingWorkReviewOptions",
    empty,
    schemas.workforceRecordParams,
  ],
  [
    "post",
    "/staff/workforce/bookings/:id/work-review",
    "bookingWorkReview",
    schemas.workforceBookingWorkReviewSchema,
    schemas.workforceRecordParams,
  ],
  [
    "post",
    "/staff/workforce/bookings/:id/timing",
    "bookingTiming",
    schemas.workforceBookingTimingSchema,
    schemas.workforceRecordParams,
  ],
  [
    "post",
    "/staff/workforce/bookings/:id/reschedule-decision",
    "bookingReschedule",
    schemas.workforceBookingRescheduleSchema,
    schemas.workforceRecordParams,
  ],
  [
    "get",
    "/staff/workforce/bookings/:id/reschedule-assignees",
    "bookingRescheduleAssignees",
    schemas.workforceBookingRescheduleAssigneesSchema,
    schemas.workforceRecordParams,
  ],
  [
    "get",
    "/staff/workforce/bookings/:id/attendance",
    "bookingAttendanceRead",
    bookingAttendanceQuerySchema,
    schemas.workforceRecordParams,
  ],
  [
    "post",
    "/staff/workforce/bookings/:id/attendance",
    "bookingAttendance",
    bookingAttendanceBodySchema,
    schemas.workforceRecordParams,
  ],
  [
    "post",
    "/staff/workforce/bookings/:id/confirmation",
    "bookingConfirmation",
    schemas.workforceBookingConfirmationSchema,
    schemas.workforceRecordParams,
  ],
  [
    "get",
    "/staff/workforce/bookings/:id",
    "booking",
    empty,
    schemas.workforceRecordParams,
  ],
  [
    "get",
    "/staff/workforce/enquiries/:id",
    "enquiry",
    schemas.workforceMessageQuerySchema,
    schemas.workforceRecordParams,
  ],
  [
    "patch",
    "/staff/workforce/jobs/:id/work",
    "work",
    schemas.workforceWorkSchema,
    schemas.workforceRecordParams,
  ],
  [
    "post",
    "/staff/workforce/jobs/:id/quality",
    "quality",
    schemas.workforceQualitySchema,
    schemas.workforceRecordParams,
  ],
  [
    "patch",
    "/staff/workforce/jobs/:id/assignment",
    "jobAssignment",
    schemas.workforceJobAssignmentSchema,
    schemas.workforceRecordParams,
  ],
  [
    "get",
    "/staff/workforce/enquiries",
    "enquiries",
    schemas.workforceEnquiriesQuerySchema,
    empty,
  ],
  [
    "post",
    "/staff/workforce/enquiries/:id/replies",
    "reply",
    schemas.workforceEnquiryReplySchema,
    schemas.workforceRecordParams,
  ],
  [
    "get",
    "/staff/workforce/complaints",
    "complaints",
    schemas.workforceComplaintsQuerySchema,
    empty,
  ],
  [
    "get",
    "/staff/workforce/complaints/:id",
    "complaint",
    schemas.workforceMessageQuerySchema,
    schemas.workforceRecordParams,
  ],
  ["get", "/staff/workforce/orders", "orders", schemas.workforceOrdersQuerySchema, empty],
  ["get", "/staff/workforce/orders/:id", "order", empty, schemas.workforceRecordParams],
  [
    "patch",
    "/staff/workforce/orders/:id",
    "prepare",
    schemas.workforceOrderSchema,
    schemas.workforceRecordParams,
  ],
  [
    "get",
    "/staff/workforce/finance",
    "finance",
    schemas.workforceFinanceQuerySchema,
    empty,
  ],
  [
    "get",
    "/staff/workforce/finance/summary",
    "financeSummary",
    schemas.workforceFinanceSummaryQuerySchema,
    empty,
  ],
  [
    "get",
    "/staff/workforce/finance/accounts",
    "accountsReport",
    accountsQuerySchema,
    empty,
  ],
  [
    "get",
    "/staff/workforce/finance/accounts/csv",
    "accountsCsv",
    accountsCsvQuerySchema,
    empty,
  ],
  [
    "get",
    "/staff/workforce/finance/accounts/pdf",
    "accountsPdf",
    accountsPdfQuerySchema,
    empty,
  ],
  [
    "get",
    "/staff/workforce/finance/:id",
    "financePayment",
    empty,
    schemas.workforceRecordParams,
  ],
  [
    "get",
    "/admin/workforce/accounts/:userId",
    "inspect",
    empty,
    schemas.workforceAccountParams,
  ],
  [
    "put",
    "/admin/workforce/accounts/:userId",
    "enroll",
    schemas.workforceEnrollmentSchema,
    schemas.workforceAccountParams,
  ],
  [
    "post",
    "/admin/workforce/accounts/:userId/access-preview",
    "accessPreview",
    schemas.workforceAccessPreviewSchema,
    schemas.workforceAccountParams,
  ],
  [
    "post",
    "/admin/workforce/accounts/:userId/assignments",
    "assign",
    schemas.workforceAssignmentSchema,
    schemas.workforceAccountParams,
  ],
  [
    "post",
    "/admin/workforce/accounts/:userId/assignments/:assignmentId/revoke",
    "revoke",
    schemas.workforceRevocationSchema,
    schemas.workforceAssignmentParams,
  ],
  [
    "put",
    "/admin/workforce/accounts/:userId/delegation",
    "delegate",
    schemas.workforceDelegationSchema,
    schemas.workforceAccountParams,
  ],
] as const;

export function createWorkforceRouter(): Router {
  const router = Router(),
    access = new WorkforceAccessService(),
    work = new WorkforceWorkService();
  router.use(workforceSupportLiveRouter());
  router.use(provenanceRouter());
  for (const [method, path, action, schema, params] of workforceRouteDefinitions) {
    const handler = async (req: Request, res: Response) => {
      if (
        path === "/admin/workforce/accounts" ||
        path.startsWith("/admin/workforce/accounts/") ||
        path.startsWith("/staff/workforce/finance")
      )
        res.set("Cache-Control", "private, no-store");
      const actor = req.actor!,
        ctx = context(req),
        body = req.body,
        query = ["enquiry", "complaint"].includes(action)
          ? schemas.workforceMessageQuerySchema.parse(req.query)
          : action === "jobs"
            ? schemas.workforceJobsQuerySchema.parse(req.query)
            : [
                  "jobAssignees",
                  "bookingRescheduleAssignees",
                  "bookingAlternativeOptions",
                  "enquiryAssignees",
                  "complaintAssignees",
                  "bookings",
                  "enquiries",
                  "complaints",
                  "orders",
                  "finance",
                  "financeSummary",
                  "accountsReport",
                  "accountsCsv",
                  "accountsPdf",
                  "directory",
                  "aftercare",
                ].includes(action)
              ? schemas.workforceListSchema.parse({})
              : schemas.workforceListSchema.parse(req.query);
      const {
        id = "",
        userId = "",
        assignmentId = "",
      } = req.params as Record<string, string>;
      let data: unknown;
      switch (action) {
        case "aftercare":
          data = await new OrderAftercareService().workforceList(
            actor,
            schemas.workforceAftercareQuerySchema.parse(req.query),
            ctx,
          );
          break;
        case "aftercareRequest":
          data = await new OrderAftercareService().workforceRequest(actor, id, ctx);
          break;
        case "aftercareDecision":
          data = await new OrderAftercareService().workforceDecision(
            actor,
            id,
            schemas.workforceAftercareDecisionSchema.parse(body),
            ctx,
          );
          break;
        case "directory":
          data = await new WorkforceDirectoryService().list(
            actor,
            schemas.workforceDirectoryQuerySchema.parse(req.query),
          );
          break;
        case "enquiryDeliveryDismiss":
        case "complaintDeliveryDismiss":
          data = await work.dismissDeliveryNotices(
            actor,
            action === "enquiryDeliveryDismiss" ? "enquiries" : "complaints",
            id,
            body,
            ctx,
          );
          break;
        case "jobAssignees":
          data = await work.assignees(
            actor,
            id,
            ctx,
            "jobs",
            schemas.workforceJobAssigneesQuerySchema.parse(req.query),
          );
          break;
        case "enquiryAssignees":
          data = await work.assignees(
            actor,
            id,
            ctx,
            "enquiries",
            schemas.workforceEnquiryAssigneesQuerySchema.parse(req.query),
          );
          break;
        case "complaintAssignees":
          data = await work.careAssignees(
            actor,
            id,
            ctx,
            "COMPLAINT",
            schemas.workforceEnquiryAssigneesQuerySchema.parse(req.query),
          );
          break;
        case "complaintReply":
          data = await work.complaintReply(
            actor,
            id,
            schemas.workforceComplaintReplySchema.parse(body),
            ctx,
          );
          break;
        case "enquiryAssignment":
          data = await work.assignEnquiry(
            actor,
            id,
            schemas.workforceEnquiryAssignmentSchema.parse(body),
            ctx,
          );
          break;
        case "complaintAssignment":
          data = await work.assignComplaint(
            actor,
            id,
            schemas.workforceComplaintAssignmentSchema.parse(body),
            ctx,
          );
          break;
        case "inviteAdmin":
          data = await new TeamAccessService(prisma).invite(
            actor,
            privilegedInvitationBodySchema.parse(body),
            ctx,
          );
          break;
        case "own":
          data = await access.own(actor);
          break;
        case "overview":
          data = await work.overview(actor, ctx);
          break;
        case "jobs":
          data = await work.jobs(actor, query, ctx);
          break;
        case "bookings":
          data = await work.bookings(
            actor,
            schemas.workforceBookingsQuerySchema.parse(req.query),
            ctx,
          );
          break;
        case "enquiry":
          data = await work.enquiry(actor, id, query, ctx);
          break;
        case "booking":
          data = await work.booking(actor, id, ctx);
          break;
        case "bookingQuotation":
          res.set("Cache-Control", "private, no-store");
          data = await new ServiceOperationsService().workforceQuotationBooking(
            actor,
            id,
          );
          break;
        case "bookingAlternativeOptions":
          res.set("Cache-Control", "private, no-store");
          data = await new ServiceOperationsService().bookingAlternativeOptions(
            actor,
            id,
            alternativeOptionsQuerySchema.parse(req.query).day,
            true,
          );
          break;
        case "bookingAlternative":
          data = await new ServiceOperationsService().proposeWorkforceBookingAlternative(
            actor,
            id,
            schemas.workforceBookingAlternativeSchema.parse(body),
            ctx,
          );
          break;
        case "bookingWorkReviewOptions":
          res.set("Cache-Control", "private, no-store");
          data = await new ServiceOperationsService().bookingWorkReviewOptions(
            actor,
            id,
            true,
          );
          break;
        case "bookingWorkReview":
          res.set("Cache-Control", "private, no-store");
          data = await new ServiceOperationsService().reviewBookingWork(
            actor,
            id,
            schemas.workforceBookingWorkReviewSchema.parse(body),
            ctx,
            true,
          );
          break;
        case "bookingTiming":
          data = await new ServiceOperationsService().overrideWorkforceBookingTiming(
            actor,
            id,
            schemas.workforceBookingTimingSchema.parse(body),
            ctx,
          );
          break;
        case "bookingReschedule":
          data = await new ServiceOperationsService().decideWorkforceBookingReschedule(
            actor,
            id,
            schemas.workforceBookingRescheduleSchema.parse(body),
            ctx,
          );
          break;
        case "bookingRescheduleAssignees": {
          const options = schemas.workforceBookingRescheduleAssigneesSchema.parse(
            req.query,
          );
          const { requestId, staffId, ...paging } = options;
          data = await work.assignees(
            actor,
            id,
            ctx,
            "jobs",
            { ...paging, limit: paging.limit ?? 25 },
            requestId,
            staffId,
          );
          break;
        }
        case "bookingAttendanceRead":
          data = await new ServiceOperationsService().readBookingAttendance(
            actor,
            id,
            ctx,
            true,
            bookingAttendanceQuerySchema.parse(req.query).receiptId,
          );
          break;
        case "bookingAttendance":
          data = await new ServiceOperationsService().recordBookingAttendance(
            actor,
            id,
            bookingAttendanceBodySchema.parse(body),
            ctx,
            true,
          );
          break;
        case "bookingConfirmation":
          data = await new ServiceOperationsService().confirmWorkforceBooking(
            actor,
            id,
            schemas.workforceBookingConfirmationSchema.parse(body),
            ctx,
          );
          break;
        case "job":
          data = await work.job(actor, id, ctx);
          break;
        case "work":
          data = await work.work(actor, id, schemas.workforceWorkSchema.parse(body), ctx);
          break;
        case "quality":
          data = await work.quality(
            actor,
            id,
            schemas.workforceQualitySchema.parse(body),
            ctx,
          );
          break;
        case "jobAssignment":
          data = await work.assign(
            actor,
            id,
            schemas.workforceJobAssignmentSchema.parse(body),
            ctx,
          );
          break;
        case "enquiries":
          data = await work.enquiries(
            actor,
            schemas.workforceEnquiriesQuerySchema.parse(req.query),
            ctx,
          );
          break;
        case "reply":
          data = await work.reply(
            actor,
            id,
            schemas.workforceEnquiryReplySchema.parse(body),
            ctx,
          );
          break;
        case "complaints":
          data = await work.complaints(
            actor,
            schemas.workforceComplaintsQuerySchema.parse(req.query),
            ctx,
          );
          break;
        case "complaint":
          data = await work.complaint(actor, id, query, ctx);
          break;
        case "orders":
          data = await work.orders(
            actor,
            schemas.workforceOrdersQuerySchema.parse(req.query),
            ctx,
          );
          break;
        case "order":
          data = await work.order(actor, id, ctx);
          break;
        case "prepare":
          data = await work.prepare(
            actor,
            id,
            schemas.workforceOrderSchema.parse(body),
            ctx,
          );
          break;
        case "finance":
          data = await work.finance(
            actor,
            schemas.workforceFinanceQuerySchema.parse(req.query),
            ctx,
          );
          break;
        case "accountsReport":
        case "accountsCsv":
        case "accountsPdf": {
          const filters =
            action === "accountsPdf"
              ? accountsPdfQuerySchema.parse(req.query)
              : accountsQuerySchema.parse(req.query);
          const format =
            action === "accountsCsv"
              ? "csv"
              : action === "accountsPdf"
                ? "pdf"
                : undefined;
          const invoice =
            "invoice" in filters && typeof filters.invoice === "string"
              ? filters.invoice
              : undefined;
          const report = await work.accountsReport(
            actor,
            { ...filters, ...(invoice ? { invoice } : format ? { format } : {}) },
            ctx,
          );
          if (report.file !== null && (format || invoice)) {
            const name = invoice
              ? `invoice-${invoice.replace(/[^a-z0-9_-]/gi, "-")}.pdf`
              : `allied-${filters.section}-${filters.from}-${filters.to}.${format}`;
            res
              .set("X-Content-Type-Options", "nosniff")
              .attachment(name)
              .type(format === "csv" ? "text/csv; charset=utf-8" : "application/pdf")
              .send(report.file);
            return;
          }
          data = report.result;
          break;
        }
        case "financeSummary":
          data = await work.financeSummary(
            actor,
            schemas.workforceFinanceSummaryQuerySchema.parse(req.query),
            ctx,
          );
          break;
        case "financePayment":
          data = await work.financePayment(actor, id, ctx);
          break;
        case "inspect":
          data = await access.inspect(actor, userId, ctx);
          break;
        case "accessPreview":
          data = await access.preview(
            actor,
            userId,
            schemas.workforceAccessPreviewSchema.parse(body),
            ctx,
          );
          break;
        case "enroll":
          data = await access.enroll(
            actor,
            userId,
            schemas.workforceEnrollmentSchema.parse(body),
            ctx,
          );
          break;
        case "assign":
          data = await access.assign(
            actor,
            userId,
            schemas.workforceAssignmentSchema.parse(body),
            ctx,
          );
          break;
        case "revoke":
          data = await access.revoke(
            actor,
            userId,
            assignmentId,
            schemas.workforceRevocationSchema.parse(body),
            ctx,
          );
          break;
        case "delegate":
          data = await access.delegate(
            actor,
            userId,
            schemas.workforceDelegationSchema.parse(body),
            ctx,
          );
          break;
      }
      res
        .status(200)
        .json(
          successResponse(
            "Workspace request completed",
            req.id,
            projectWorkforceMutationReceipt(action, data, body?.receiptVersion),
          ),
        );
    };
    router[method](
      path,
      ...(path.startsWith("/staff/workforce/finance") ? [privateNoStore] : []),
      authenticate(),
      path.startsWith("/admin/") ? requireAdministrator : requireStaff,
      ...(method !== "get"
        ? [requireCsrf, createSensitiveRateLimit(30)]
        : action === "accountsCsv" || action === "accountsPdf"
          ? [createSensitiveRateLimit(30)]
          : []),
      validate({
        params,
        query: method === "get" ? schema : empty,
        ...(method === "get" ? {} : { body: schema }),
      }),
      handler,
    );
  }
  return router;
}
