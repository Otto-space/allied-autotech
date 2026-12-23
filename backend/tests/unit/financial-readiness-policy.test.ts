import { describe, expect, it } from "vitest";
import {
  financeApprovalSettingsSchema,
  financeSettingsSchema,
} from "../../src/modules/policies/policies.schemas.js";
import { statutoryFinanceReady } from "../../src/modules/policies/finance-settings.schemas.js";

const stagingPolicy = {
  vatBasisPoints: 750,
  pricesIncludeVat: false,
  rounding: "HALF_UP_MINOR_UNIT",
  discountTreatment: "BEFORE_VAT",
  deliveryTaxable: false,
  invoiceName: "Allied AutoTech",
  invoiceAddress: "133 Stadium Road, Port Harcourt, Rivers State, Nigeria",
  paymentTerms:
    "Payment is due before collection unless a written quote states otherwise.",
  applicability: "LINE_LEVEL",
  statutoryInvoiceReady: false,
};

describe("financial readiness policy v1.2.2", () => {
  it("allows staging policy publication without unprovided Tax ID or CAC", () => {
    expect(financeApprovalSettingsSchema.parse(stagingPolicy)).toEqual(stagingPolicy);
  });

  it("requires line-level classification and keeps statutory readiness false", () => {
    expect(() =>
      financeApprovalSettingsSchema.parse({
        ...stagingPolicy,
        applicability: "ALL_PRODUCTS_AND_SERVICES",
      }),
    ).toThrow();
    expect(() =>
      financeApprovalSettingsSchema.parse({
        ...stagingPolicy,
        statutoryInvoiceReady: true,
      }),
    ).toThrow();
    expect(() =>
      financeApprovalSettingsSchema.parse({
        ...stagingPolicy,
        deliveryTaxable: true,
      }),
    ).toThrow();
  });

  it("accepts documented review settings but never treats a first review as ready", () => {
    const reviewed = {
      ...stagingPolicy,
      invoiceTaxId: "TEST-TAX-001",
      invoiceCacNumber: "TEST-CAC-001",
      statutoryEvidenceSha256: "ab".repeat(32),
    };
    expect(financeApprovalSettingsSchema.parse(reviewed)).toEqual(reviewed);
    expect(statutoryFinanceReady(reviewed)).toBe(false);
    const ready = { ...reviewed, statutoryInvoiceReady: true };
    expect(financeApprovalSettingsSchema.parse(ready)).toEqual(ready);
    expect(statutoryFinanceReady(ready)).toBe(true);
    for (const input of [
      { ...ready, statutoryEvidenceSha256: undefined },
      { ...ready, statutoryEvidenceSha256: "not-a-checksum" },
      { ...ready, invoiceTaxId: undefined },
      { ...ready, invoiceCacNumber: "pending" },
      { ...ready, applicability: "ALL_PRODUCTS_AND_SERVICES" },
      { ...ready, deliveryTaxable: true },
    ]) {
      expect(financeApprovalSettingsSchema.safeParse(input).success).toBe(false);
      expect(statutoryFinanceReady(input)).toBe(false);
    }
  });

  it("continues to read historical policy settings without the new readiness field", () => {
    const { statutoryInvoiceReady: _ignored, ...historical } = stagingPolicy;
    expect(
      financeSettingsSchema.parse({
        ...historical,
        applicability: "ALL_PRODUCTS_AND_SERVICES",
        deliveryTaxable: false,
      }),
    ).toMatchObject({
      applicability: "ALL_PRODUCTS_AND_SERVICES",
      deliveryTaxable: false,
    });
  });

  it("rejects placeholder identifiers when a verified identifier is supplied", () => {
    expect(() =>
      financeApprovalSettingsSchema.parse({
        ...stagingPolicy,
        invoiceTaxId: "pending",
      }),
    ).toThrow();
    expect(() =>
      financeApprovalSettingsSchema.parse({
        ...stagingPolicy,
        invoiceCacNumber: "none",
      }),
    ).toThrow();
  });
});
