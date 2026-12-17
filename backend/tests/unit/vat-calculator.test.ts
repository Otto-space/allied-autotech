import { describe, expect, it } from "vitest";
import { calculateSupplyTax } from "../../src/modules/policies/vat-calculator.js";

const line = (
  id: string,
  subtotalKobo: bigint,
  taxCategory: "STANDARD_7_5" | "ZERO_RATED_0" | "EXEMPT" | "UNCLASSIFIED" = "STANDARD_7_5",
) => ({
  id,
  quantity: 1,
  unitPriceKobo: subtotalKobo,
  subtotalKobo,
  taxCategory,
});

describe("line-level Nigerian VAT calculation", () => {
  it("calculates 7.5% VAT on standard-rated supply only", () => {
    const result = calculateSupplyTax([line("standard", 1_000_000n)]);
    expect(result).toMatchObject({
      subtotalKobo: 1_000_000n,
      discountKobo: 0n,
      standardRatedBaseKobo: 1_000_000n,
      taxKobo: 75_000n,
      totalKobo: 1_075_000n,
    });
    expect(result.lines[0]).toMatchObject({
      taxCategory: "STANDARD_7_5",
      taxRateBasisPoints: 750,
      taxableBaseKobo: 1_000_000n,
      taxKobo: 75_000n,
      grossKobo: 1_075_000n,
    });
  });

  it("keeps zero-rated and exempt supplies separate with zero VAT", () => {
    const result = calculateSupplyTax([
      line("standard", 1_000_000n, "STANDARD_7_5"),
      line("zero", 500_000n, "ZERO_RATED_0"),
      line("exempt", 250_000n, "EXEMPT"),
    ]);
    expect(result.standardRatedBaseKobo).toBe(1_000_000n);
    expect(result.zeroRatedBaseKobo).toBe(500_000n);
    expect(result.exemptSupplyKobo).toBe(250_000n);
    expect(result.taxKobo).toBe(75_000n);
    expect(result.lines[1]).toMatchObject({ taxableBaseKobo: 500_000n, taxKobo: 0n });
    expect(result.lines[2]).toMatchObject({ taxableBaseKobo: 0n, taxKobo: 0n });
  });

  it("allocates discounts before VAT and reconciles every line to the order total", () => {
    const result = calculateSupplyTax(
      [line("a", 1_000_001n), line("b", 500_000n, "ZERO_RATED_0")],
      500_001n,
    );
    expect(result.discountKobo).toBe(500_001n);
    expect(result.netSupplyKobo).toBe(1_000_000n);
    expect(result.taxKobo).toBe(50_000n);
    expect(result.lines.reduce((sum, item) => sum + item.discountAllocationKobo, 0n)).toBe(
      500_001n,
    );
    expect(result.lines.reduce((sum, item) => sum + item.grossKobo, 0n)).toBe(
      result.totalKobo,
    );
  });

  it("uses half-up rounding to the nearest kobo", () => {
    expect(calculateSupplyTax([line("below", 6n)]).taxKobo).toBe(0n);
    expect(calculateSupplyTax([line("half-up", 7n)]).taxKobo).toBe(1n);
  });

  it("rejects unclassified supplies rather than assuming standard-rated", () => {
    expect(() =>
      calculateSupplyTax([line("unclassified", 100_000n, "UNCLASSIFIED")]),
    ).toThrow("UNCLASSIFIED supplies cannot be sold or invoiced");
  });
});
