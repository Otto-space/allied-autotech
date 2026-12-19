import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../src/generated/prisma/client.js";
import {
  accountsCsv,
  accountsPdf,
  csvCell,
  decimalKobo,
} from "../../src/modules/organization/accounts-report-export.js";
import { accountsQuerySchema } from "../../src/modules/organization/accounts-report.schemas.js";
import {
  accountsDay,
  accountsInvoiceScope,
  invoiceBalance,
  readAccountsReport,
} from "../../src/modules/organization/accounts-report.js";

const now = new Date("2026-12-17T23:00:00Z");
const query = { from: "2026-12-01", to: "2026-12-17", page: 1 };

describe("Accounts reports", () => {
  it("bounds Lagos dates and requires a statement reference", () => {
    expect(accountsDay(now)).toBe("2026-12-18");
    expect(
      accountsQuerySchema.safeParse({ ...query, section: "statement" }).success,
    ).toBe(false);
    expect(
      accountsQuerySchema.safeParse({ ...query, section: "payments", from: "2024-12-01" })
        .success,
    ).toBe(false);
  });

  it("requires positive provenance and the current branch for invoices", () => {
    expect(accountsInvoiceScope(["allowed"])).toMatchObject({
      reportingScope: "VERIFIED_COMPANY",
      vehicleTransactionId: null,
      OR: [
        { order: { branchId: { in: ["allowed"] } } },
        { booking: { branchId: { in: ["allowed"] } } },
        { additionalQuote: { booking: { branchId: { in: ["allowed"] } } } },
      ],
    });
  });

  it("computes exact partial balances and floors overpayment at zero", () => {
    expect(invoiceBalance(9007199254740999n, 111n)).toBe(9007199254740888n);
    expect(invoiceBalance(10n, 11n)).toBe(0n);
  });

  it("uses Lagos refund activity bounds and counts initiated refunds separately", async () => {
    const findMany = vi.fn().mockResolvedValue([
      {
        status: "PROCESSING",
        currency: "NGN",
        amountKobo: 100n,
        processedAt: null,
        paymentAttempt: { payment: {} },
      },
      {
        status: "SUCCEEDED",
        currency: "NGN",
        amountKobo: 200n,
        processedAt: new Date("2026-12-01T00:00:00Z"),
        paymentAttempt: { payment: {} },
      },
      {
        status: "SUCCEEDED",
        currency: "NGN",
        amountKobo: 300n,
        processedAt: null,
        paymentAttempt: { payment: {} },
      },
    ]);
    const tx = {
      invoice: { findMany: vi.fn().mockResolvedValue([]) },
      paymentAttempt: { findMany: vi.fn().mockResolvedValue([]) },
      refund: { findMany },
      paymentAnomaly: { count: vi.fn().mockResolvedValue(2) },
    } as unknown as Prisma.TransactionClient;
    const report = await readAccountsReport(
      tx,
      ["allowed"],
      { ...query, section: "overview" },
      now,
    );
    expect(report.totals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ activity: "Completed refunds", amountKobo: "200" }),
        expect.objectContaining({ activity: "Pending refunds", amountKobo: "100" }),
        expect.objectContaining({ activity: "Open financial exceptions", count: "2" }),
      ]),
    );
    expect(findMany.mock.calls[0]?.[0].where.paymentAttempt.payment.AND[0]).toMatchObject(
      { reportingScope: "VERIFIED_COMPANY" },
    );
    expect(findMany.mock.calls[0]?.[0].where.OR[0].requestedAt).toEqual({
      gte: new Date("2026-11-30T23:00:00Z"),
      lt: now,
    });
  });

  it("escapes spreadsheet cells and preserves money without floating point", async () => {
    expect(decimalKobo("9007199254740999")).toBe("90071992547409.99");
    expect(csvCell(' =HYPERLINK("target")')).toBe('"\' =HYPERLINK(""target"")"');
    expect(csvCell("hello,\nworld")).toBe('"hello,\nworld"');
    const report = {
      title: "Invoice register",
      generatedAt: now.toISOString(),
      exclusions: ["Company records only"],
      columns: [
        { key: "reference", label: "Reference" },
        { key: "amountKobo", label: "Amount", money: true },
      ],
      rows: [{ reference: "INV-01", amountKobo: "10001", currency: "NGN" }],
      totals: [],
      count: 1,
    };
    expect(accountsCsv(report)).toBe(
      '\uFEFF"Record type","Reference","Amount"\r\n"Record","INV-01","100.01"\r\n',
    );
    const pdf = await accountsPdf(
      report,
      { ...query, section: "invoices" },
      "accounts@example.test",
    );
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.toString("latin1")).toContain("/Count 1");
  });
});

it("allocates direct and order payments once and rejects mismatched verification", async () => {
  const findMany = vi.fn().mockResolvedValue([
    {
      invoiceNumber: "INV-01",
      statutoryInvoiceNumber: null,
      status: "ISSUED",
      currency: "NGN",
      customerId: "customer",
      guestId: null,
      customer: { firstName: "Test", lastName: "Customer" },
      documentSnapshot: null,
      issuedAt: new Date("2026-12-01T09:00:00Z"),
      dueAt: new Date("2026-12-10T09:00:00Z"),
      subtotalKobo: 1000n,
      taxKobo: 75n,
      totalKobo: 1075n,
      depositCreditKobo: 0n,
      booking: null,
      payments: [
        {
          id: "direct",
          paymentNumber: "PAY-01",
          amountKobo: 200n,
          currency: "NGN",
          customerId: "customer",
          invoiceId: "invoice",
          settledAttempt: {
            paymentId: "direct",
            verifiedAmountKobo: 200n,
            verifiedCurrency: "NGN",
            refunds: [],
          },
        },
      ],
      order: {
        customerName: "Test Customer",
        payments: [
          {
            id: "direct",
            invoiceId: "invoice",
          },
          {
            id: "legacy",
            paymentNumber: "PAY-02",
            amountKobo: 300n,
            currency: "NGN",
            customerId: "customer",
            invoiceId: null,
            settledAttempt: {
              paymentId: "legacy",
              verifiedAmountKobo: 300n,
              verifiedCurrency: "NGN",
              refunds: [],
            },
          },
          {
            id: "mismatch",
            paymentNumber: "PAY-03",
            amountKobo: 500n,
            currency: "NGN",
            customerId: "customer",
            invoiceId: null,
            settledAttempt: {
              paymentId: "mismatch",
              verifiedAmountKobo: 499n,
              verifiedCurrency: "NGN",
              refunds: [],
            },
          },
        ],
      },
    },
  ]);
  const tx = { invoice: { findMany } } as unknown as Prisma.TransactionClient;
  const report = await readAccountsReport(
    tx,
    ["allowed"],
    { ...query, section: "outstanding" },
    now,
  );
  expect(report.rows).toMatchObject([
    {
      balanceKobo: "575",
      paidKobo: "500",
      paymentReferences: "PAY-01, PAY-02",
      overdueDays: "8",
    },
  ]);
  expect(report.totals).toMatchObject([
    { balanceKobo: "575", paidKobo: "500", currency: "NGN" },
  ]);
  expect(findMany.mock.calls[0]?.[0].select.payments.where.AND[1]).toMatchObject({
    reportingScope: "VERIFIED_COMPANY",
    status: "SUCCEEDED",
    settledAttempt: { verificationStatus: "VERIFIED" },
  });
});
