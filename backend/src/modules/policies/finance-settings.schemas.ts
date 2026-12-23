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
    statutoryEvidenceSha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  })
  .strict();
// A normal operating approval cannot claim readiness or attach statutory evidence.
const financeApprovalBase = financeSettingsSchema
  .omit({ statutoryEvidenceSha256: true })
  .extend({
    deliveryTaxable: z.literal(false),
    applicability: z.literal("LINE_LEVEL"),
  })
  .strict();

// Statutory review is an explicit two-version workflow. Evidence is referenced
// by SHA-256 only; private documents remain in the company's approved storage.
export const financeApprovalSettingsSchema = z.union([
  financeApprovalBase.extend({ statutoryInvoiceReady: z.literal(false) }),
  financeApprovalBase.extend({
    statutoryInvoiceReady: z.boolean(),
    statutoryEvidenceSha256: z.string().regex(/^[a-f0-9]{64}$/),
    invoiceTaxId: invoiceIdentifierSchema,
    invoiceCacNumber: invoiceIdentifierSchema,
  }),
]);

export function statutoryFinanceReady(settings: unknown): boolean {
  const parsed = financeSettingsSchema.safeParse(settings);
  return (
    parsed.success &&
    parsed.data.statutoryInvoiceReady === true &&
    parsed.data.applicability === "LINE_LEVEL" &&
    !parsed.data.deliveryTaxable &&
    !!parsed.data.invoiceTaxId &&
    !!parsed.data.invoiceCacNumber &&
    !!parsed.data.statutoryEvidenceSha256
  );
}
