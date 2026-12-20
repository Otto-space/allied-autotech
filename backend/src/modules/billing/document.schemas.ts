import { z } from "zod";
import { servicePaymentPlanSchema } from "./service-payment-plan.js";
import { servicePaymentStageSchema } from "./service-payment-plan.js";

const money = z.string().regex(/^\d{1,19}$/);
const text = (max: number) => z.string().min(1).max(max);
export const documentLineSchema = z.object({
  description: text(1000),
  quantity: z.number().int().min(1).max(1_000_000),
  unitPriceKobo: money,
  subtotalKobo: money,
  taxCategory: z
    .enum(["STANDARD_7_5", "ZERO_RATED_0", "EXEMPT", "UNCLASSIFIED"])
    .optional(),
  taxRateBasisPoints: z.number().int().min(0).max(750).optional(),
  discountAllocationKobo: money.optional(),
  taxableBaseKobo: money.optional(),
  taxKobo: money.optional(),
  grossKobo: money.optional(),
});
export const invoiceSnapshotSchema = z.object({
  schemaVersion: z.literal(1),
  issuer: z.object({
    name: text(200),
    address: text(500),
    paymentTerms: z.string().max(1000),
    taxId: z.string().min(2).max(80).optional(),
    cacNumber: z.string().min(2).max(80).optional(),
  }),
  billTo: z.object({
    name: text(400),
    address: z.string().max(1000).nullable(),
    reference: z.uuid(),
  }),
  source: z.object({
    type: z.enum(["ORDER", "BOOKING", "VEHICLE_TRANSACTION", "SERVICE_ADDITION"]),
    id: z.uuid(),
    reference: text(100),
    description: text(1000),
    originalInvoiceNumber: text(50).optional(),
    amendmentReason: text(1000).optional(),
  }),
  lines: z.array(documentLineSchema).min(1).max(200),
  supplyAt: z.iso.datetime().nullable().optional(),
  supplyEventBasis: z.string().max(80).nullable().optional(),
  statutoryInvoiceNumber: z.string().max(50).nullable().optional(),
  discountKobo: money,
  deliveryKobo: money,
  detailBasis: z.enum(["SNAPSHOT", "SOURCE_RECORDS", "LEGACY_SUMMARY"]),
  servicePaymentPlan: servicePaymentPlanSchema.optional(),
});
export const receiptSummarySchema = z.object({
  paymentId: z.uuid(),
  paymentNumber: text(50),
  amountKobo: money,
  confirmedAt: z.iso.datetime(),
  refundedKobo: money,
  serviceStage: servicePaymentStageSchema.optional(),
});
export const invoiceDocumentSchema = invoiceSnapshotSchema.extend({
  id: z.uuid(),
  invoiceNumber: text(50),
  currency: z.literal("NGN"),
  status: z.enum(["ISSUED", "PAID", "VOID"]),
  version: z.number().int().nonnegative(),
  issuedAt: z.iso.datetime().nullable(),
  dueAt: z.iso.datetime().nullable(),
  paidAt: z.iso.datetime().nullable(),
  subtotalKobo: money,
  taxKobo: money,
  depositCreditKobo: money,
  totalKobo: money,
  receipts: z.array(receiptSummarySchema).max(200),
  paymentRequests: z
    .array(
      z.object({
        id: z.uuid(),
        paymentNumber: text(50),
        amountKobo: money,
        status: z.enum([
          "REQUIRES_PAYMENT",
          "REQUIRES_REVIEW",
          "PROCESSING",
          "SUCCEEDED",
          "CANCELLED",
          "EXPIRED",
        ]),
        succeededAt: z.iso.datetime().nullable(),
        serviceStage: servicePaymentStageSchema.optional(),
      }),
    )
    .max(200),
});
export const receiptDocumentSchema = z.object({
  paymentId: z.uuid(),
  paymentNumber: text(50),
  currency: z.literal("NGN"),
  issuer: invoiceSnapshotSchema.shape.issuer,
  customerReference: z.uuid(),
  amountKobo: money,
  confirmedAt: z.iso.datetime(),
  method: text(80),
  serviceStage: servicePaymentStageSchema.optional(),
  refundedKobo: money,
  source: invoiceSnapshotSchema.shape.source.extend({
    type: z.enum(["ORDER", "BOOKING", "VEHICLE_TRANSACTION", "INVOICE"]),
  }),
});
export const staffInvoiceDocumentSchema = invoiceDocumentSchema.extend({
  status: z.enum(["DRAFT", "ISSUED", "PAID", "VOID"]),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  voidedAt: z.iso.datetime().nullable(),
});
export const staffInvoiceDownloadQuerySchema = z
  .object({
    expectedVersion: z.coerce.number().int().min(0).max(2_147_483_647),
    expectedStatus: staffInvoiceDocumentSchema.shape.status,
  })
  .strict();
export type InvoiceSnapshot = z.infer<typeof invoiceSnapshotSchema>;
export type InvoiceDocument = z.infer<typeof invoiceDocumentSchema>;
export type StaffInvoiceDocument = z.infer<typeof staffInvoiceDocumentSchema>;
export type ReceiptDocument = z.infer<typeof receiptDocumentSchema>;
