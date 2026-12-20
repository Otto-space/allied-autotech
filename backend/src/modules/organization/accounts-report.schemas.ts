import { z } from "zod";

export const accountsSections = [
  "overview",
  "transactions",
  "invoices",
  "payments",
  "outstanding",
  "refunds",
  "tax",
  "statement",
] as const;

export const transactionStates = [
  "INITIALIZED",
  "PENDING",
  "PROCESSING",
  "SUCCESSFUL",
  "FAILED",
  "ABANDONED",
  "CANCELLED",
] as const;
export const paymentStates = [
  "REQUIRES_PAYMENT",
  "PROCESSING",
  "REQUIRES_REVIEW",
  "SUCCEEDED",
  "CANCELLED",
  "EXPIRED",
] as const;
export const refundStates = [
  "REQUESTED",
  "APPROVED",
  "PENDING",
  "PROCESSING",
  "NEEDS_ATTENTION",
  "SUCCEEDED",
  "FAILED",
  "CANCELLED",
] as const;
export const invoiceStates = ["ISSUED", "PAID", "VOID"] as const;
const reportStates: Partial<
  Record<(typeof accountsSections)[number], readonly string[]>
> = {
  transactions: transactionStates,
  payments: paymentStates,
  refunds: refundStates,
  invoices: invoiceStates,
  outstanding: ["ISSUED", "PAID"],
};

const accountFilters = z.strictObject({
  section: z.enum(accountsSections),
  from: z.iso.date(),
  to: z.iso.date(),
  q: z.string().trim().min(1).max(100).optional(),
  status: z.string().min(1).max(30).optional(),
  provider: z.enum(["PAYSTACK", "MONNIFY", "MANUAL"]).optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
  format: z.enum(["csv", "pdf"]).optional(),
  invoice: z.string().min(1).max(50).optional(),
});

const validateFilters = (query: z.infer<typeof accountFilters>, ctx: z.RefinementCtx) => {
  if (
    query.invoice &&
    (query.format || !["invoices", "outstanding", "statement"].includes(query.section))
  )
    ctx.addIssue({
      code: "custom",
      path: ["invoice"],
      message: "Choose an invoice register entry.",
    });
  if (
    query.from > query.to ||
    Date.parse(query.to) - Date.parse(query.from) >= 366 * 86_400_000
  )
    ctx.addIssue({
      code: "custom",
      path: ["to"],
      message: "Choose up to 366 days in order.",
    });
  if (query.section === "statement" && !query.q)
    ctx.addIssue({
      code: "custom",
      path: ["q"],
      message: "Enter an exact invoice reference.",
    });
  if (query.status && !reportStates[query.section]?.includes(query.status))
    ctx.addIssue({
      code: "custom",
      path: ["status"],
      message: "Choose a status available for this register.",
    });
  if (query.provider && !["transactions", "payments", "refunds"].includes(query.section))
    ctx.addIssue({
      code: "custom",
      path: ["provider"],
      message: "Provider is available on payment and refund reports.",
    });
};
export const accountsQuerySchema = accountFilters
  .omit({ format: true, invoice: true })
  .superRefine(validateFilters);
export const accountsCsvQuerySchema = accountsQuerySchema;
export const accountsPdfQuerySchema = accountFilters
  .omit({ format: true })
  .superRefine(validateFilters);
export type AccountsQuery = z.infer<typeof accountFilters>;

const column = z.object({
  key: z.string(),
  label: z.string(),
  money: z.boolean().optional(),
});
const row = z.record(z.string(), z.string().nullable());
export const accountsResponseSchema = z.object({
  title: z.string(),
  generatedAt: z.iso.datetime(),
  columns: z.array(column),
  rows: z.array(row),
  totals: z.array(row),
  count: z.number().int(),
  exclusions: z.array(z.string()),
});
export type AccountsResult = z.infer<typeof accountsResponseSchema>;
