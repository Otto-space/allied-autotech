import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../common/errors/app-error.js";
import { invoiceSnapshotSchema } from "../billing/document.schemas.js";
import { verifiedCompanyRecords } from "./financial-reporting-scope.js";
import { financeScope, lagosFinanceDateRange } from "./workforce-finance-workspace.js";
import {
  invoiceStates,
  paymentStates,
  refundStates,
  transactionStates,
  type AccountsQuery,
  type AccountsResult,
} from "./accounts-report.schemas.js";

type Row = AccountsResult["rows"][number];
const maxRows = 2000;
const pageSize = 25;
const customer = { select: { firstName: true, lastName: true } } as const;
const orderCustomer = { select: { customerName: true } } as const;
const invoiceReference = { select: { invoiceNumber: true } } as const;
const capture = {
  ...verifiedCompanyRecords,
  status: "SUCCEEDED",
  succeededAt: { not: null },
  settledAttempt: { status: "SUCCESSFUL", verificationStatus: "VERIFIED" },
} satisfies Prisma.PaymentWhereInput;
const refunds = {
  orderBy: { refundNumber: "asc" },
  take: maxRows + 1,
  select: {
    refundNumber: true,
    status: true,
    processedAt: true,
    amountKobo: true,
    currency: true,
  },
} as const satisfies Prisma.RefundFindManyArgs;
const attemptFields = {
  internalReference: true,
  provider: true,
  providerReference: true,
  status: true,
  verificationStatus: true,
  providerFeeKobo: true,
  initiatedAt: true,
  paidAt: true,
  verifiedAt: true,
  amountKobo: true,
  currency: true,
  reconciliationDue: { select: { latestItemStatus: true } },
} as const satisfies Prisma.PaymentAttemptSelect;

const labels = {
  overview: "Accounts overview",
  transactions: "Financial transactions",
  invoices: "Invoice register",
  payments: "Payment register",
  outstanding: "Outstanding balances",
  refunds: "Refund register",
  tax: "Recorded VAT summary",
  statement: "Customer invoice statement",
};
const fieldLabels: Record<string, string> = {
  reference: "Reference",
  currency: "Currency",
  date: "Recorded date",
  customer: "Customer",
  invoice: "Invoice",
  provider: "Provider",
  status: "Status",
  paymentStatus: "Payment status",
  verification: "Verification",
  settlement: "Bank settlement",
  reconciliation: "Provider reconciliation",
  providerReference: "Provider reference",
  attempt: "Attempt reference",
  paidAt: "Provider paid date",
  verifiedAt: "Verified date",
  payment: "Payment",
  refunds: "Refund references",
  reason: "Reason",
  authorization: "Authorization",
  completion: "Completion",
  approvedAt: "Approval date",
  due: "Due date",
  overdueDays: "Overdue days",
  activity: "Activity",
  period: "Period / provider",
  count: "Count",
  category: "VAT category",
  relatedInvoice: "Original invoice",
  paymentReferences: "Payment allocations",
  statutory: "Statutory invoice",
  amountKobo: "Amount",
  feeKobo: "Recorded fee",
  netKobo: "Recorded subtotal",
  discountKobo: "Recorded discount",
  vatKobo: "VAT",
  grossKobo: "Gross before deposit credit",
  creditKobo: "Recorded deposit credit",
  paidKobo: "Verified allocations",
  balanceKobo: "Outstanding",
  requestedKobo: "Requested amount",
  approvedKobo: "Approved amount",
  baseKobo: "Recorded tax base",
};
const columns = (keys: string[]): AccountsResult["columns"] =>
  keys.map((key) => ({
    key,
    label: fieldLabels[key]!,
    ...(key.endsWith("Kobo") ? { money: true } : {}),
  }));
const keys = {
  overview: ["period", "activity", "currency", "count", "amountKobo"],
  transactions: [
    "reference",
    "payment",
    "date",
    "customer",
    "invoice",
    "provider",
    "providerReference",
    "paymentStatus",
    "status",
    "verification",
    "settlement",
    "feeKobo",
    "refunds",
    "reconciliation",
    "currency",
    "amountKobo",
  ],
  payments: [
    "reference",
    "date",
    "customer",
    "invoice",
    "provider",
    "providerReference",
    "attempt",
    "status",
    "verification",
    "paidAt",
    "verifiedAt",
    "settlement",
    "feeKobo",
    "refunds",
    "reconciliation",
    "currency",
    "amountKobo",
  ],
  invoices: [
    "reference",
    "statutory",
    "customer",
    "date",
    "due",
    "status",
    "currency",
    "netKobo",
    "discountKobo",
    "vatKobo",
    "grossKobo",
    "creditKobo",
    "paidKobo",
    "balanceKobo",
    "paymentReferences",
    "refunds",
    "relatedInvoice",
  ],
  outstanding: [
    "reference",
    "customer",
    "date",
    "due",
    "overdueDays",
    "status",
    "currency",
    "amountKobo",
    "creditKobo",
    "paidKobo",
    "balanceKobo",
    "paymentReferences",
  ],
  refunds: [
    "reference",
    "payment",
    "invoice",
    "date",
    "provider",
    "reason",
    "authorization",
    "approvedAt",
    "status",
    "completion",
    "currency",
    "requestedKobo",
    "approvedKobo",
  ],
  tax: ["category", "currency", "baseKobo", "vatKobo"],
  statement: [
    "reference",
    "customer",
    "date",
    "due",
    "status",
    "currency",
    "grossKobo",
    "creditKobo",
    "paidKobo",
    "balanceKobo",
    "paymentReferences",
    "refunds",
  ],
};

export function accountsDay(date: Date | null) {
  return date ? new Date(date.getTime() + 3_600_000).toISOString().slice(0, 10) : null;
}
const name = (record: { firstName: string; lastName: string } | null) =>
  record ? `${record.firstName} ${record.lastName}` : null;
const text = (q: string) => ({
  contains: q.replace(/[\\%_]/g, "\\$&"),
  mode: "insensitive" as const,
});
const ensureBounded = <T>(rows: T[]): T[] => {
  if (rows.length > maxRows)
    throw new AppError({
      code: "VALIDATION_FAILED",
      message: "Narrow the report filters to at most 2,000 source records.",
      statusCode: 422,
    });
  return rows;
};
const complete = (refund: { status: string; processedAt: Date | null }) =>
  refund.status === "SUCCEEDED" && refund.processedAt !== null;

export function accountsInvoiceScope(branches: string[]): Prisma.InvoiceWhereInput {
  const branchId = { in: branches };
  return {
    ...verifiedCompanyRecords,
    vehicleTransactionId: null,
    OR: [
      { order: { branchId } },
      { booking: { branchId } },
      { additionalQuote: { booking: { branchId } } },
    ],
    AND: [
      { OR: [{ orderId: null }, { order: { branchId } }] },
      { OR: [{ bookingId: null }, { booking: { branchId } }] },
      {
        OR: [{ additionalQuoteId: null }, { additionalQuote: { booking: { branchId } } }],
      },
    ],
  };
}

export function invoiceBalance(total: bigint, allocated: bigint) {
  return total > allocated ? total - allocated : 0n;
}

export async function readAccountsReport(
  tx: Prisma.TransactionClient,
  branches: string[],
  query: AccountsQuery,
  now: Date,
): Promise<AccountsResult> {
  const { section, q, provider } = query;
  const invoiceStatus = invoiceStates.find((status) => status === query.status);
  const range = lagosFinanceDateRange(query.from, query.to);
  const branch = { in: branches };
  const invoiceWhere = accountsInvoiceScope(branches);
  const accessiblePayment: Prisma.PaymentWhereInput = {
    ...financeScope(branches),
    ...verifiedCompanyRecords,
    AND: [
      { OR: [{ invoiceId: null }, { invoice: invoiceWhere }] },
      { OR: [{ orderId: null }, { order: { branchId: branch } }] },
      { OR: [{ bookingId: null }, { booking: { branchId: branch } }] },
      { vehicleTransactionId: null },
    ],
  };
  const paymentSearch: Prisma.PaymentWhereInput = q
    ? {
        OR: [
          { paymentNumber: text(q) },
          { customer: { firstName: text(q) } },
          { customer: { lastName: text(q) } },
          { order: { customerName: text(q) } },
          { invoice: { invoiceNumber: text(q) } },
          { order: { invoice: { invoiceNumber: text(q), ...invoiceWhere } } },
        ],
      }
    : {};

  const order = {
    select: {
      customerName: true,
      invoice: {
        select: { invoiceNumber: true, reportingScope: true },
      },
    },
  } as const;
  const reference = (payment: {
    invoice: { invoiceNumber: string } | null;
    order: { invoice: { invoiceNumber: string; reportingScope: string } | null } | null;
  }) =>
    payment.invoice?.invoiceNumber ??
    (payment.order?.invoice?.reportingScope === "VERIFIED_COMPANY"
      ? payment.order.invoice.invoiceNumber
      : null);
  const allocation = {
    where: { AND: [accessiblePayment, capture] },
    take: maxRows + 1,
    orderBy: { paymentNumber: "asc" },
    select: {
      id: true,
      paymentNumber: true,
      amountKobo: true,
      currency: true,
      customerId: true,
      invoiceId: true,
      order: { select: { guestId: true } },
      settledAttempt: {
        select: {
          paymentId: true,
          verifiedAmountKobo: true,
          verifiedCurrency: true,
          refunds,
        },
      },
    },
  } as const satisfies Prisma.PaymentFindManyArgs;
  const rows: Row[] = [];
  const activity = new Map<
    string,
    { period: string; label: string; currency: string; count: number; amount: bigint }
  >();
  const addActivity = (
    period: string,
    label: string,
    currency: string,
    amount: bigint,
  ) => {
    const key = JSON.stringify([period, label, currency]);
    const entry = activity.get(key) ?? { period, label, currency, count: 0, amount: 0n };
    entry.count++;
    entry.amount += amount;
    activity.set(key, entry);
  };
  const tax = new Map<
    string,
    { currency: string; category: string; base: bigint | null; vat: bigint }
  >();

  if (["overview", "invoices", "outstanding", "tax", "statement"].includes(section)) {
    const statementOwner =
      section === "statement"
        ? await tx.invoice.findFirst({
            where: {
              AND: [
                invoiceWhere,
                { invoiceNumber: q!, status: { in: ["ISSUED", "PAID"] } },
              ],
            },
            select: { customerId: true, guestId: true },
          })
        : null;
    const statementScope: Prisma.InvoiceWhereInput = statementOwner?.customerId
      ? { customerId: statementOwner.customerId, guestId: null }
      : statementOwner?.guestId
        ? { guestId: statementOwner.guestId, customerId: null }
        : { invoiceNumber: q!, customerId: null, guestId: null };
    const invoices = ensureBounded(
      await tx.invoice.findMany({
        where: {
          AND: [
            invoiceWhere,
            {
              status: invoiceStatus ?? {
                in: section === "invoices" ? [...invoiceStates] : ["ISSUED", "PAID"],
              },
              issuedAt: range,
              ...(section === "statement"
                ? statementScope
                : {
                    ...(q
                      ? {
                          OR: [
                            { invoiceNumber: text(q) },
                            { statutoryInvoiceNumber: text(q) },
                            { customer: { firstName: text(q) } },
                            { customer: { lastName: text(q) } },
                          ],
                        }
                      : {}),
                  }),
            },
          ],
        },
        orderBy: [{ issuedAt: "desc" }, { invoiceNumber: "asc" }],
        take: maxRows + 1,
        select: {
          invoiceNumber: true,
          statutoryInvoiceNumber: true,
          currency: true,
          status: true,
          issuedAt: true,
          dueAt: true,
          subtotalKobo: true,
          taxKobo: true,
          depositCreditKobo: true,
          totalKobo: true,
          customerId: true,
          guestId: true,
          customer,
          documentSnapshot: true,
          payments: allocation,
          order: { select: { ...orderCustomer.select, payments: allocation } },
          booking: {
            select: {
              depositPayment: {
                select: {
                  id: true,
                  customerId: true,
                  reportingScope: true,
                  purpose: true,
                  status: true,
                  succeededAt: true,
                  currency: true,
                  amountKobo: true,
                  settledAttempt: {
                    select: {
                      paymentId: true,
                      status: true,
                      verificationStatus: true,
                      verifiedAmountKobo: true,
                      verifiedCurrency: true,
                    },
                  },
                },
              },
            },
          },
        },
      }),
    );
    const snapshots = invoices.map((invoice) =>
      invoiceSnapshotSchema.safeParse(invoice.documentSnapshot),
    );
    const originalReferences = [
      ...new Set(
        snapshots.flatMap((snapshot) => {
          const original = snapshot.success
            ? snapshot.data.source.originalInvoiceNumber
            : undefined;
          return original ? [original] : [];
        }),
      ),
    ];
    const originals =
      originalReferences.length > 0
        ? await tx.invoice.findMany({
            where: {
              AND: [
                invoiceWhere,
                {
                  invoiceNumber: { in: originalReferences },
                  status: { in: ["ISSUED", "PAID", "VOID"] },
                },
              ],
            },
            select: { invoiceNumber: true, customerId: true, guestId: true },
          })
        : [];
    const originalByNumber = new Map(
      originals.map((invoice) => [invoice.invoiceNumber, invoice]),
    );
    for (const [index, invoice] of invoices.entries()) {
      const snapshot = snapshots[index]!;
      const document = snapshot.success ? snapshot.data : null;
      const original = originalByNumber.get(document?.source.originalInvoiceNumber ?? "");
      const originalReference =
        original &&
        original.customerId === invoice.customerId &&
        original.guestId === invoice.guestId
          ? original.invoiceNumber
          : null;
      const allocations = ensureBounded([
        ...invoice.payments,
        ...(invoice.order?.payments.filter((p) => p.invoiceId === null) ?? []),
      ]).filter(
        (p) =>
          p.customerId === invoice.customerId &&
          p.currency === invoice.currency &&
          (!invoice.guestId || p.order?.guestId === invoice.guestId) &&
          p.id === p.settledAttempt?.paymentId &&
          p.amountKobo === p.settledAttempt.verifiedAmountKobo &&
          p.currency === p.settledAttempt.verifiedCurrency,
      );
      const paid = allocations.reduce((sum, p) => sum + p.amountKobo, 0n);
      const deposit = invoice.booking?.depositPayment;
      const attempt = deposit?.settledAttempt;
      const creditVerified =
        invoice.depositCreditKobo === 0n ||
        (deposit?.reportingScope === "VERIFIED_COMPANY" &&
          deposit.purpose === "BOOKING_DEPOSIT" &&
          deposit.status === "SUCCEEDED" &&
          deposit.succeededAt !== null &&
          deposit.customerId === invoice.customerId &&
          deposit.currency === invoice.currency &&
          deposit.amountKobo >= invoice.depositCreditKobo &&
          attempt?.paymentId === deposit.id &&
          attempt.status === "SUCCESSFUL" &&
          attempt.verificationStatus === "VERIFIED" &&
          attempt.verifiedAmountKobo === deposit.amountKobo &&
          attempt.verifiedCurrency === deposit.currency &&
          !allocations.some((payment) => payment.id === deposit.id));
      const balance =
        creditVerified && invoice.status !== "VOID"
          ? invoiceBalance(invoice.totalKobo, paid)
          : null;
      const gross = invoice.totalKobo + invoice.depositCreditKobo;
      const date = accountsDay(invoice.issuedAt);
      const due = accountsDay(invoice.dueAt);
      const currency = invoice.currency;
      const recordedRefunds = allocations.flatMap((p) =>
        ensureBounded(p.settledAttempt?.refunds ?? []),
      );
      if (section === "overview") {
        addActivity(date?.slice(0, 7) ?? "", "Issued invoices", currency, gross);
        if (balance === null)
          addActivity(
            "Selected invoices",
            "Invoice credits needing verification",
            currency,
            0n,
          );
        else if (balance > 0n)
          addActivity("Selected invoices", "Outstanding balances", currency, balance);
      }
      if (section === "tax" || section === "overview") {
        const lines = document?.lines;
        const completeVat =
          lines?.every(
            (line) =>
              line.taxCategory &&
              line.taxCategory !== "UNCLASSIFIED" &&
              line.taxableBaseKobo !== undefined &&
              line.taxKobo !== undefined,
          ) &&
          lines.reduce((sum, line) => sum + BigInt(line.taxKobo!), 0n) ===
            invoice.taxKobo;
        const buckets = completeVat
          ? lines!.map((line) => ({
              category: line.taxCategory!,
              base: BigInt(line.taxableBaseKobo!),
              vat: BigInt(line.taxKobo!),
            }))
          : [
              {
                category: "Recorded VAT without complete category evidence",
                base: null,
                vat: invoice.taxKobo,
              },
            ];
        for (const bucket of buckets) {
          const key = JSON.stringify([currency, bucket.category]);
          const current = tax.get(key) ?? {
            currency,
            category: bucket.category,
            base: 0n,
            vat: 0n,
          };
          current.base =
            bucket.base === null || current.base === null
              ? null
              : current.base + bucket.base;
          current.vat += bucket.vat;
          tax.set(key, current);
        }
      }
      if (
        ["invoices", "statement"].includes(section) ||
        (section === "outstanding" && (balance === null || balance > 0n))
      )
        rows.push({
          reference: invoice.invoiceNumber,
          statutory: invoice.statutoryInvoiceNumber,
          customer:
            document?.billTo.name ??
            name(invoice.customer) ??
            invoice.order?.customerName ??
            null,
          date,
          due,
          status: invoice.status,
          currency,
          amountKobo: invoice.totalKobo.toString(),
          netKobo: invoice.subtotalKobo.toString(),
          discountKobo: document?.discountKobo ?? null,
          vatKobo: invoice.taxKobo.toString(),
          grossKobo: gross.toString(),
          creditKobo: invoice.depositCreditKobo.toString(),
          paidKobo: paid.toString(),
          balanceKobo: balance?.toString() ?? null,
          overdueDays:
            due && balance !== null && balance > 0n
              ? String(
                  Math.max(
                    0,
                    (Date.parse(accountsDay(now)!) - Date.parse(due)) / 86_400_000,
                  ),
                )
              : null,
          paymentReferences: allocations.map((p) => p.paymentNumber).join(", ") || null,
          refunds: recordedRefunds.map((r) => r.refundNumber).join(", ") || null,
          relatedInvoice: originalReference,
          invoicePdf: document ? "available" : null,
        });
    }
  }

  if (section === "payments") {
    const payments = ensureBounded(
      await tx.payment.findMany({
        where: {
          AND: [
            accessiblePayment,
            paymentSearch,
            {
              createdAt: range,
              status: paymentStates.find((status) => status === query.status) ?? {
                in: [...paymentStates],
              },
              ...(provider
                ? {
                    OR: [
                      { settledAttempt: { provider } },
                      { settledAttemptId: null, attempts: { some: { provider } } },
                    ],
                  }
                : {}),
            },
          ],
        },
        orderBy: [{ createdAt: "desc" }, { paymentNumber: "asc" }],
        take: maxRows + 1,
        select: {
          paymentNumber: true,
          amountKobo: true,
          currency: true,
          status: true,
          createdAt: true,
          customer,
          order,
          invoice: invoiceReference,
          settledAttempt: { select: { ...attemptFields, refunds } },
          attempts: {
            where: provider ? { provider } : {},
            take: 1,
            orderBy: { attemptNumber: "desc" },
            select: { ...attemptFields, refunds },
          },
        },
      }),
    );
    for (const p of payments) {
      const attempt = p.settledAttempt ?? p.attempts[0];
      rows.push({
        reference: p.paymentNumber,
        attempt: attempt?.internalReference ?? null,
        date: accountsDay(p.createdAt),
        customer: name(p.customer) ?? p.order?.customerName ?? null,
        invoice: reference(p),
        provider: attempt?.provider ?? null,
        providerReference: attempt?.providerReference ?? null,
        status: p.status,
        verification: attempt?.verificationStatus ?? null,
        paidAt: accountsDay(attempt?.paidAt ?? null),
        verifiedAt: accountsDay(attempt?.verifiedAt ?? null),
        settlement: "Evidence unavailable",
        feeKobo: attempt?.providerFeeKobo?.toString() ?? null,
        refunds:
          ensureBounded(attempt?.refunds ?? [])
            .map((r) => r.refundNumber)
            .join(", ") || null,
        reconciliation: attempt?.reconciliationDue?.latestItemStatus ?? null,
        currency: p.currency,
        amountKobo: p.amountKobo.toString(),
      });
    }
  }

  if (section === "transactions" || section === "overview") {
    const overview = section === "overview";
    const attempts = ensureBounded(
      await tx.paymentAttempt.findMany({
        where: {
          AND: [
            { payment: accessiblePayment },
            ...(q && !overview
              ? [
                  {
                    OR: [
                      { payment: paymentSearch },
                      { internalReference: text(q) },
                      { providerReference: text(q) },
                    ],
                  },
                ]
              : [{ payment: paymentSearch }]),
          ],
          ...(overview
            ? {
                OR: [
                  { status: "FAILED", failedAt: range },
                  { settlesPayment: { ...capture, succeededAt: range } },
                ],
              }
            : {
                initiatedAt: range,
                status: transactionStates.find((status) => status === query.status) ?? {
                  in: [...transactionStates],
                },
              }),
          ...(provider ? { provider } : {}),
        },
        orderBy: [{ initiatedAt: "desc" }, { internalReference: "asc" }],
        take: maxRows + 1,
        select: {
          ...attemptFields,
          failedAt: true,
          verifiedAmountKobo: true,
          verifiedCurrency: true,
          refunds,
          settlesPayment: { select: { paymentNumber: true } },
          payment: {
            select: {
              paymentNumber: true,
              amountKobo: true,
              currency: true,
              status: true,
              succeededAt: true,
              customer,
              order,
              invoice: invoiceReference,
            },
          },
        },
      }),
    );
    for (const attempt of attempts) {
      const p = attempt.payment;
      const verified =
        attempt.settlesPayment?.paymentNumber === p.paymentNumber &&
        p.status === "SUCCEEDED" &&
        attempt.status === "SUCCESSFUL" &&
        attempt.verificationStatus === "VERIFIED" &&
        attempt.verifiedAmountKobo === p.amountKobo &&
        attempt.verifiedCurrency === p.currency;
      if (overview) {
        if (attempt.status === "FAILED")
          addActivity(
            accountsDay(attempt.failedAt)?.slice(0, 7) ?? "",
            "Failed payment attempts",
            attempt.currency,
            0n,
          );
        if (verified) {
          addActivity(
            accountsDay(p.succeededAt)?.slice(0, 7) ?? "",
            "Verified payment captures",
            p.currency,
            p.amountKobo,
          );
          addActivity(
            attempt.provider,
            "Verified captures by provider",
            p.currency,
            p.amountKobo,
          );
        }
        continue;
      }
      rows.push({
        reference: attempt.internalReference,
        attempt: attempt.internalReference,
        payment: p.paymentNumber,
        date: accountsDay(attempt.initiatedAt),
        customer: name(p.customer) ?? p.order?.customerName ?? null,
        invoice: reference(p),
        provider: attempt.provider,
        providerReference: attempt.providerReference,
        paymentStatus: p.status,
        status: attempt.status,
        verification: attempt.verificationStatus,
        paidAt: accountsDay(attempt.paidAt),
        verifiedAt: accountsDay(attempt.verifiedAt),
        settlement: "Evidence unavailable",
        feeKobo: attempt.providerFeeKobo?.toString() ?? null,
        refunds:
          ensureBounded(attempt.refunds)
            .map((r) => r.refundNumber)
            .join(", ") || null,
        reconciliation: attempt.reconciliationDue?.latestItemStatus ?? null,
        currency: attempt.currency,
        amountKobo: attempt.amountKobo.toString(),
      });
    }
  }

  if (section === "refunds" || section === "overview") {
    const records = ensureBounded(
      await tx.refund.findMany({
        where: {
          status: refundStates.find((status) => status === query.status) ?? {
            in: [...refundStates],
          },
          OR: [{ requestedAt: range }, { status: "SUCCEEDED", processedAt: range }],
          paymentAttempt: {
            payment: {
              AND: [accessiblePayment, q && section === "refunds" ? {} : paymentSearch],
            },
            ...(provider ? { provider } : {}),
          },
          ...(q && section === "refunds"
            ? {
                AND: [
                  {
                    OR: [
                      { refundNumber: text(q) },
                      { paymentAttempt: { payment: paymentSearch } },
                    ],
                  },
                ],
              }
            : {}),
        },
        orderBy: [{ requestedAt: "desc" }, { refundNumber: "asc" }],
        take: maxRows + 1,
        select: {
          ...refunds.select,
          requestedAt: true,
          approvedAt: true,
          authorizationKind: true,
          reason: true,
          paymentAttempt: {
            select: {
              provider: true,
              payment: {
                select: { paymentNumber: true, invoice: invoiceReference, order },
              },
            },
          },
        },
      }),
    );
    for (const refund of records) {
      const p = refund.paymentAttempt.payment;
      if (section === "overview") {
        if (
          complete(refund) &&
          refund.processedAt! >= range.gte &&
          refund.processedAt! < range.lt
        )
          addActivity(
            accountsDay(refund.processedAt)?.slice(0, 7) ?? "",
            "Completed refunds",
            refund.currency,
            refund.amountKobo,
          );
        if (
          ["REQUESTED", "APPROVED", "PENDING", "PROCESSING", "NEEDS_ATTENTION"].includes(
            refund.status,
          )
        )
          addActivity(
            "Selected requests",
            "Pending refunds",
            refund.currency,
            refund.amountKobo,
          );
      } else
        rows.push({
          reference: refund.refundNumber,
          payment: p.paymentNumber,
          invoice: reference(p),
          date: accountsDay(refund.requestedAt),
          provider: refund.paymentAttempt.provider,
          reason: refund.reason,
          authorization: refund.approvedAt
            ? refund.authorizationKind
            : "Approval not recorded",
          approvedAt: accountsDay(refund.approvedAt),
          status: refund.status,
          completion: complete(refund) ? accountsDay(refund.processedAt) : null,
          currency: refund.currency,
          requestedKobo: refund.amountKobo.toString(),
          approvedKobo: refund.approvedAt ? refund.amountKobo.toString() : null,
        });
    }
  }
  if (section === "overview") {
    const exceptions = await tx.paymentAnomaly.count({
      where: {
        detectedAt: range,
        status: { in: ["OPEN", "INVESTIGATING"] },
        OR: [
          { payment: { AND: [accessiblePayment, paymentSearch] } },
          { paymentAttempt: { payment: { AND: [accessiblePayment, paymentSearch] } } },
          {
            refund: {
              paymentAttempt: { payment: { AND: [accessiblePayment, paymentSearch] } },
            },
          },
        ],
      },
    });
    rows.push({
      period: "Selected period",
      activity: "Open financial exceptions",
      count: String(exceptions),
      currency: null,
      amountKobo: null,
    });
    for (const item of activity.values())
      rows.push({
        period: item.period,
        activity: item.label,
        currency: item.currency,
        count: String(item.count),
        amountKobo: item.amount.toString(),
      });
    for (const bucket of tax.values())
      rows.push({
        period: bucket.category,
        activity: "Recorded VAT",
        currency: bucket.currency,
        count: null,
        amountKobo: bucket.vat.toString(),
      });
    rows.sort(
      (a, b) =>
        (a["period"] ?? "").localeCompare(b["period"] ?? "") ||
        (a["activity"] ?? "").localeCompare(b["activity"] ?? ""),
    );
  }
  if (section === "tax")
    for (const bucket of tax.values())
      rows.push({
        category: bucket.category,
        currency: bucket.currency,
        baseKobo: bucket.base?.toString() ?? null,
        vatKobo: bucket.vat.toString(),
      });

  if (query.format === "pdf" && rows.length > 200)
    throw new AppError({
      code: "VALIDATION_FAILED",
      message: "Narrow the PDF report to 200 rows or download CSV.",
      statusCode: 422,
    });
  const reportColumns = columns(keys[section]);
  const totals = new Map<string, Row>();
  for (const row of section === "overview" ? [] : rows) {
    if (!row["currency"] || row["status"] === "VOID") continue;
    const total = totals.get(row["currency"]) ?? { currency: row["currency"] };
    for (const col of reportColumns.filter((c) => c.money)) {
      const value = row[col.key];
      total[col.key] =
        total[col.key] === null || value == null
          ? null
          : (BigInt(total[col.key] ?? 0) + BigInt(value)).toString();
    }
    totals.set(row["currency"], total);
  }
  const summary = new Map<string, Row>();
  if (section === "overview") {
    for (const row of rows) {
      if (row["activity"] === "Verified captures by provider") continue;
      const key = JSON.stringify([row["activity"], row["currency"]]);
      const total = summary.get(key) ?? {
        activity: row["activity"] ?? null,
        currency: row["currency"] ?? null,
      };
      for (const field of ["amountKobo", "count"]) {
        if (row[field] != null)
          total[field] = (BigInt(total[field] ?? 0) + BigInt(row[field]!)).toString();
      }
      summary.set(key, total);
    }
  }
  return {
    title: labels[section],
    generatedAt: now.toISOString(),
    columns: reportColumns,
    rows: query.format
      ? rows
      : rows.slice((query.page - 1) * pageSize, query.page * pageSize),
    totals: [...(section === "overview" ? summary : totals).values()],
    count: rows.length,
    exclusions: [
      "Verified company records within your permitted branches only. Synthetic and unclassified records are excluded.",
      "Bank settlement evidence is unavailable. Verified captures are operational payment records.",
      "Current balances for invoices issued in the selected period use recorded totals after deposit credit and verified allocations. Refunds are shown separately.",
      "Balances with unverified deposit credits require review.",
      ...(section === "invoices"
        ? ["Voided invoices are listed separately from totals."]
        : []),
      ...(section === "transactions"
        ? [
            "Transaction amounts and fees describe attempts. Multiple attempts can belong to one payment.",
          ]
        : []),
      ...(section === "refunds"
        ? [
            "Includes requests in the period and successful refunds recorded as processed in the period.",
          ]
        : []),
      ...(section === "statement"
        ? [
            "The reference identifies the customer. This statement covers their authorized invoices issued in the selected period and current verified allocations.",
          ]
        : []),
    ],
  };
}
