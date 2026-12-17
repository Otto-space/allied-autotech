import { z } from "zod";

export const invoiceIdentifierSchema = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .refine(
    (value) =>
      [...value].every(
        (character) =>
          (character.codePointAt(0) ?? 0) > 31 && character.codePointAt(0) !== 127,
      ),
    "Use plain text without control characters",
  )
  .refine(
    (value) =>
      !/^(none|n\/?a|unknown|pending|awaiting verification|not applicable)$/i.test(value),
    "Enter the verified identifier",
  );

export const financeSettingsSchema = z
  .object({
    vatBasisPoints: z.literal(750),
    pricesIncludeVat: z.literal(false),
    rounding: z.literal("HALF_UP_MINOR_UNIT"),
    discountTreatment: z.literal("BEFORE_VAT"),
    deliveryTaxable: z.boolean(),
    invoiceName: z.string().trim().min(2).max(200),
    invoiceAddress: z.string().trim().min(10).max(500),
    paymentTerms: z.string().trim().min(10).max(1000),
    invoiceTaxId: invoiceIdentifierSchema.optional(),
    invoiceCacNumber: invoiceIdentifierSchema.optional(),
    applicability: z.enum(["ALL_PRODUCTS_AND_SERVICES", "LINE_LEVEL"]),
    statutoryInvoiceReady: z.boolean().optional(),
  })
  .strict();
// Historical versions remain readable. v1.2.2 staging approval does not
// fabricate legal identifiers and explicitly keeps statutory readiness false.
export const financeApprovalSettingsSchema = financeSettingsSchema.extend({
  deliveryTaxable: z.literal(false),
  invoiceTaxId: invoiceIdentifierSchema.optional(),
  invoiceCacNumber: invoiceIdentifierSchema.optional(),
  applicability: z.literal("LINE_LEVEL"),
  statutoryInvoiceReady: z.literal(false),
});
