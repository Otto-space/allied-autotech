import { z } from "zod";
import { purchaseOfferAcceptanceSchema } from "../orders/purchase-review.schemas.js";
import { acceptedServiceStageSchema } from "../billing/service-payment-plan.js";

const uuid = z.uuid();
const cleanText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine(
      (value) => [...value].every((character) => (character.codePointAt(0) ?? 0) > 31),
      "Contains invalid characters",
    );
const page = {
  cursor: uuid.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
};

export const paymentsEmptySchema = z.object({}).strict().default({});
export const paymentParamsSchema = z.object({ paymentId: uuid }).strict();
export const attemptParamsSchema = paymentParamsSchema
  .extend({ attemptId: uuid })
  .strict();
export const refundParamsSchema = z.object({ refundId: uuid }).strict();
export const bookingDepositParamsSchema = z.object({ bookingId: uuid }).strict();
export const bookingDepositIntentBodySchema = z
  .object({
    acceptedQuoteId: uuid,
    acceptedQuoteVersion: z.number().int().min(1),
    acceptDepositTerms: z.literal(true),
    // Optional only for replay of a historical 20% intent; new intents require both.
    acceptedDepositPolicyVersion: z
      .enum(["approved-quote-deposit-20-v1", "approved-quote-deposit-75-v2"])
      .optional(),
    acceptedDepositAmountKobo: z
      .string()
      .regex(/^[1-9][0-9]*$/)
      .max(19)
      .optional(),
  })
  .strict();
export type BookingDepositIntentInput = z.infer<typeof bookingDepositIntentBodySchema>;
export const paymentIdempotencyHeadersSchema = z.looseObject({
  "idempotency-key": z
    .string()
    .trim()
    .min(8)
    .max(120)
    .regex(/^[\x21-\x7E]+$/),
});
export const paymentCreateBodySchema = z.discriminatedUnion("targetType", [
  z
    .object({
      targetType: z.literal("ORDER"),
      targetId: uuid,
      purpose: z.literal("ORDER_PAYMENT"),
      // Optional only so original intent receipts remain recoverable. New order
      // intents must identify the offer the buyer saw, checked under the order lock.
      acceptedReview: purchaseOfferAcceptanceSchema.optional(),
    })
    .strict(),
  z
    .object({
      targetType: z.literal("INVOICE"),
      targetId: uuid,
      purpose: z.literal("SERVICE_INVOICE"),
      acceptedServiceStage: acceptedServiceStageSchema.optional(),
    })
    .strict(),
  z
    .object({
      targetType: z.literal("VEHICLE_TRANSACTION"),
      targetId: uuid,
      purpose: z.enum([
        "VEHICLE_RESERVATION",
        "VEHICLE_PARTIAL_PAYMENT",
        "VEHICLE_BALANCE_PAYMENT",
        "VEHICLE_FULL_PAYMENT",
      ]),
    })
    .strict(),
]);
export const paymentListQuerySchema = z
  .object({
    ...page,
    vehicleTransactionId: uuid.optional(),
    status: z
      .enum([
        "REQUIRES_PAYMENT",
        "PROCESSING",
        "REQUIRES_REVIEW",
        "SUCCEEDED",
        "CANCELLED",
        "EXPIRED",
      ])
      .optional(),
  })
  .strict();
export const staffPaymentListQuerySchema = paymentListQuerySchema
  .omit({ vehicleTransactionId: true })
  .extend({
    customerId: uuid.optional(),
    provider: z.enum(["PAYSTACK", "MONNIFY", "MANUAL"]).optional(),
  })
  .strict();
export const manualPaymentBodySchema = z
  .object({
    method: z.enum(["BANK_TRANSFER", "POS", "CASH"]),
    bankReference: cleanText(160).optional(),
    payerName: cleanText(160),
    transferredAt: z.iso.datetime({ offset: true }),
    evidenceToken: z.string().min(80).max(4_096).optional(),
  })
  .strict();
export const paymentEvidenceUploadBodySchema = z
  .object({
    mimeType: z.enum(["application/pdf", "image/jpeg", "image/png"]),
    sizeBytes: z
      .number()
      .int()
      .min(1)
      .max(10 * 1024 * 1024),
    checksumSha256: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();
export const manualReviewBodySchema = z
  .object({ decision: z.enum(["APPROVED", "REJECTED"]), reviewerNote: cleanText(1_000) })
  .strict();
export const refundCreateBodySchema = z
  .object({
    paymentAttemptId: uuid,
    supplyRemedyChoiceId: uuid.optional(),
    amountKobo: z.coerce.bigint().positive(),
    reason: cleanText(1_000),
  })
  .strict();
export const refundRecoveryQuerySchema = z.object({ paymentAttemptId: uuid }).strict();
export const refundDecisionBodySchema = z
  .object({
    decision: z.enum(["APPROVED", "CANCELLED"]),
    note: cleanText(1_000).optional(),
  })
  .strict();
export const webhookHeadersSchema = z
  .looseObject({
    "x-paystack-signature": z.string().max(4_096).optional(),
    "paystack-signature": z.string().max(4_096).optional(),
  })
  .refine(
    (headers) =>
      headers["x-paystack-signature"] !== undefined ||
      headers["paystack-signature"] !== undefined,
    { message: "A Paystack webhook signature header is required" },
  );
export const monnifyWebhookHeadersSchema = z.looseObject({
  "monnify-signature": z
    .string()
    .regex(/^[0-9a-f]{128}$/i)
    .optional(),
});

export type PaymentCreateInput = z.infer<typeof paymentCreateBodySchema>;
export type PaymentListQuery = z.infer<typeof paymentListQuerySchema>;
export type StaffPaymentListQuery = z.infer<typeof staffPaymentListQuerySchema>;
export type ManualPaymentInput = z.infer<typeof manualPaymentBodySchema>;
export type PaymentEvidenceUploadInput = z.infer<typeof paymentEvidenceUploadBodySchema>;
export type ManualReviewInput = z.infer<typeof manualReviewBodySchema>;
export type RefundCreateInput = z.infer<typeof refundCreateBodySchema>;
export type RefundDecisionInput = z.infer<typeof refundDecisionBodySchema>;
