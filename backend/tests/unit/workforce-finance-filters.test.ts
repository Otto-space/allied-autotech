import { describe, expect, it } from "vitest";
import { financeRegisterFilters } from "../../src/modules/organization/workforce-finance-workspace.js";
import { workforceFinanceQuerySchema } from "../../src/modules/organization/workforce.schemas.js";
import { newFinancialReportingScope } from "../../src/modules/organization/financial-reporting-scope.js";

describe("Workforce payment register filters", () => {
  it("only admits positively verified company records into a company query", () => {
    expect(newFinancialReportingScope("staging")).toBe("SYNTHETIC_QA");
    expect(newFinancialReportingScope("production")).toBe("UNCLASSIFIED");
    expect(financeRegisterFilters({ reportingScope: "VERIFIED_COMPANY" })).toEqual({
      reportingScope: "VERIFIED_COMPANY",
    });
  });
  it("includes the full Lagos business day across the UTC date boundary", () => {
    const query = workforceFinanceQuerySchema.parse({
      from: "2026-12-17",
      to: "2026-12-17",
    });

    expect(financeRegisterFilters(query)).toEqual({
      createdAt: {
        gte: new Date("2026-12-16T23:00:00Z"),
        lt: new Date("2026-12-17T23:00:00Z"),
      },
    });
  });

  it.each([
    { from: "2026-12-17" },
    { from: "2026-02-29", to: "2026-03-01" },
    { from: "2026-12-18", to: "2026-12-17" },
    { from: "2025-01-01", to: "2026-01-02" },
    { provider: "OTHER" },
    { customerId: "not-a-uuid" },
  ])("rejects invalid filters %j", (filters) => {
    expect(workforceFinanceQuerySchema.safeParse(filters).success).toBe(false);
  });

  it("does not match a settled payment by a superseded attempt's provider", () => {
    const customerId = "ca85881f-e511-4271-83ed-9ae131ec47f3";
    const query = workforceFinanceQuerySchema.parse({ provider: "PAYSTACK", customerId });

    expect(financeRegisterFilters(query)).toEqual({
      OR: [
        { settledAttempt: { provider: "PAYSTACK" } },
        { settledAttemptId: null, attempts: { some: { provider: "PAYSTACK" } } },
      ],
      customerId,
    });
  });
});
