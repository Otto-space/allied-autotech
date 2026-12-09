import { attendanceEventSchema } from "./booking-attendance";
import { bookingWorkEstimateSchema } from "./booking-work-review-schemas";
import { z } from "zod";
import { serviceSchema } from "./public-schemas";
import { branchRef, money } from "./commerce-schemas";
export const bookingPolicySchema = z.object({
  version: z.string(),
  minimumAdvanceHours: z.number(),
  maximumAdvanceHours: z.number(),
  paymentHoldMinutes: z.number(),
  depositBasisPoints: z.number().int(),
  depositRefundableForCustomerCancellation: z.boolean(),
  customerRescheduleLimit: z.number(),
  customerRescheduleCutoffHours: z.number(),
  reminderHoursBeforeAppointment: z.array(z.number()),
});
export const parseBookingPolicy = (value: unknown) => bookingPolicySchema.parse(value);
export const slotSchema = z.object({
  id: z.string().uuid(),
  branchId: z.string().uuid(),
  serviceId: z.string().uuid(),
  startsAt: z.string(),
  endsAt: z.string(),
  version: z.number(),
});
export const parseSlots = (value: unknown) =>
  z
    .object({ items: z.array(slotSchema), nextCursor: z.string().optional() })
    .parse(value);
export const quoteSchema = z
  .object({
    originalInvoice: z
      .object({ invoiceNumber: z.string().min(1).max(50) })
      .nullable()
      .optional(),
    amendmentReason: z.string().trim().min(1).max(1000).nullable().optional(),
    id: z.string().uuid(),
    quoteNumber: z.string(),
    version: z.number(),
    revision: z.number(),
    status: z.string(),
    totalKobo: money,
    subtotalKobo: money,
    taxKobo: money,
    expiresAt: z.string().nullable(),
    notes: z.string().nullable(),
    items: z.array(
      z.object({
        id: z.string().uuid(),
        description: z.string(),
        quantity: z.number(),
        unitPriceKobo: money,
        subtotalKobo: money,
      }),
    ),
  })
  .superRefine((quote, context) => {
    if (!!quote.originalInvoice !== !!quote.amendmentReason)
      context.addIssue({
        code: "custom",
        message: "Additional-work quotation context is incomplete",
      });
  });
export const rescheduleRequestSchema = z.object({
  id: z.uuid(),
  status: z.enum(["PENDING", "APPROVED", "DECLINED", "WITHDRAWN", "SUPERSEDED"]),
  source: z.enum(["CUSTOMER", "WORKSHOP_ALTERNATIVE"]),
  branchId: z.uuid(),
  slotId: z.uuid().nullable(),
  startsAt: z.iso.datetime({ offset: true }),
  reason: z.string().max(1000),
  createdAt: z.iso.datetime({ offset: true }),
  decidedAt: z.iso.datetime({ offset: true }).nullable(),
  decisionReason: z.string().nullable(),
  proposedStaff: z
    .object({ id: z.uuid(), firstName: z.string(), lastName: z.string() })
    .nullable()
    .optional(),
});
export type BookingRescheduleRequest = z.infer<typeof rescheduleRequestSchema>;
export const bookingSchema = z.object({
  issuedInvoices: z
    .array(z.object({ id: z.uuid(), invoiceNumber: z.string().min(1) }))
    .optional(),
  attendanceEvents: z.array(attendanceEventSchema).max(30).optional(),
  startedAt: z.iso.datetime({ offset: true }).nullable().optional(),
  workEstimate: bookingWorkEstimateSchema.nullable().optional(),
  rescheduleRequests: z.array(rescheduleRequestSchema).max(10).optional(),
  id: z.string().uuid(),
  status: z.string(),
  version: z.number().int(),
  scheduledAt: z.string().nullable(),
  service: serviceSchema.nullable(),
  requestedServiceCategoryId: z.uuid().nullable().optional(),
  requestedServiceCategoryName: z.string().nullable().optional(),
  customerConcern: z.string().nullable().optional(),
  alternativeStartsAt: z.iso.datetime({ offset: true }).nullable().optional(),
  alternativeReason: z.string().nullable().optional(),
  alternativeVersion: z.number().int().nonnegative().nullable().optional(),
  branch: branchRef.nullable(),
  vehicle: z
    .object({
      id: z.uuid(),
      make: z.string(),
      model: z.string(),
      year: z.number().int(),
      registrationNumber: z.string().nullable(),
    })
    .nullable()
    .optional(),
  customerNotes: z.string().nullable().optional(),
  depositAmountKobo: money.nullable(),
  depositPaidAt: z.string().nullable(),
  paymentHoldExpiresAt: z.string().nullable(),
  customerRescheduleCount: z.number(),
  disruptionRequestedAt: z.string().nullable(),
  disruptionReason: z.string().nullable(),
  disruptionResolution: z.string().nullable(),
  depositPayment: z
    .object({ id: z.string().uuid(), status: z.string(), amountKobo: money })
    .nullable(),
  quotes: z.array(quoteSchema),
  vehicleRelease: z
    .object({ id: z.uuid(), releasedAt: z.iso.datetime({ offset: true }) })
    .strict()
    .nullable()
    .optional(),
  workOrder: z
    .object({
      workOrderNumber: z.string(),
      status: z.string(),
      diagnosis: z.string().nullable(),
    })
    .nullable(),
});
export const parseBooking = (value: unknown) => bookingSchema.parse(value);
export const parseBookings = (value: unknown) =>
  z
    .object({ items: z.array(bookingSchema), nextCursor: z.string().optional() })
    .parse(value);

export type RescheduleDecision = {
  requestId: string;
  expectedVersion: number;
  decision: "APPROVE" | "DECLINE";
  reason: string;
  resourceReviewNote?: string;
  assignedStaffId?: string;
};
