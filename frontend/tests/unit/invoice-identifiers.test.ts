import { describe, expect, it } from "vitest";
import {
  financeSettingsSchema,
  financeApprovalSettingsSchema,
} from "@/lib/api/policy-schemas";
import { invoiceDocumentSchema } from "@/lib/api/document-schemas";
import { financePolicyRow } from "../fixtures/work-finance-policy";
describe("invoice identifier contracts", () => {
  it("accepts v1.2.2 staging approval without statutory identifiers", () => {
    const old = financeSettingsSchema.parse(financePolicyRow(4).settings);

    // Historical settings remain readable but cannot be submitted
    // as a new v1.2.2 approval.
    expect(financeApprovalSettingsSchema.safeParse(old).success).toBe(false);

    const stagingApproval = {
      ...old,
      deliveryTaxable: false,
      applicability: "LINE_LEVEL",
      statutoryInvoiceReady: false,
    };

    // Staging approval does not require fabricated Tax ID or CAC.
    expect(financeApprovalSettingsSchema.safeParse(stagingApproval).success).toBe(true);

    // Genuine identifiers remain supported.
    expect(
      financeApprovalSettingsSchema.safeParse({
        ...stagingApproval,
        invoiceTaxId: "TEST-TAX-001",
        invoiceCacNumber: "TEST-CAC-001",
      }).success,
    ).toBe(true);

    // Placeholder identifiers remain prohibited.
    expect(
      financeApprovalSettingsSchema.safeParse({
        ...stagingApproval,
        invoiceTaxId: "none",
        invoiceCacNumber: "pending",
      }).success,
    ).toBe(false);

    // Staging approval must never claim statutory readiness.
    expect(
      financeApprovalSettingsSchema.safeParse({
        ...stagingApproval,
        statutoryInvoiceReady: true,
      }).success,
    ).toBe(false);
  });
  it("requires legal identifiers and a document hash for explicit statutory approval", () => {
    const old = financeSettingsSchema.parse(financePolicyRow(4).settings);
    const reviewed = {
      ...old,
      deliveryTaxable: false,
      applicability: "LINE_LEVEL",
      statutoryInvoiceReady: true,
      invoiceTaxId: "TEST-TAX-001",
      invoiceCacNumber: "TEST-CAC-001",
      statutoryEvidenceSha256: "ab".repeat(32),
    };
    expect(financeApprovalSettingsSchema.parse(reviewed)).toEqual(reviewed);
    expect(
      financeApprovalSettingsSchema.safeParse({
        ...reviewed,
        statutoryEvidenceSha256: undefined,
      }).success,
    ).toBe(false);
    expect(
      financeApprovalSettingsSchema.safeParse({
        ...reviewed,
        invoiceTaxId: "pending",
      }).success,
    ).toBe(false);
  });
  it("preserves recorded identifiers and never invents them for historic invoices", () => {
    const old = {
      name: "Synthetic company",
      address: "Synthetic address",
      paymentTerms: "",
    };
    expect(invoiceDocumentSchema.shape.issuer.parse(old)).toEqual(old);
    const saved = { ...old, taxId: "TEST-TAX-001", cacNumber: "TEST-CAC-001" };
    expect(invoiceDocumentSchema.shape.issuer.parse(saved)).toEqual(saved);
  });
});
