import { basisPoints } from "./policy-money.js";

export const supplyTaxCategories = [
  "STANDARD_7_5",
  "ZERO_RATED_0",
  "EXEMPT",
  "UNCLASSIFIED",
] as const;
export type SupplyTaxCategory = (typeof supplyTaxCategories)[number];

export interface TaxInputLine {
  id: string;
  quantity: number;
  unitPriceKobo: bigint;
  subtotalKobo: bigint;
  taxCategory: SupplyTaxCategory;
}

export interface TaxCalculatedLine extends TaxInputLine {
  taxRateBasisPoints: number;
  discountAllocationKobo: bigint;
  taxableBaseKobo: bigint;
  taxKobo: bigint;
  grossKobo: bigint;
}

export interface TaxCalculation {
  subtotalKobo: bigint;
  discountKobo: bigint;
  netSupplyKobo: bigint;
  standardRatedBaseKobo: bigint;
  zeroRatedBaseKobo: bigint;
  exemptSupplyKobo: bigint;
  taxKobo: bigint;
  totalKobo: bigint;
  lines: TaxCalculatedLine[];
}

/** Deterministic largest-remainder allocation; equal remainders retain line order. */
export function allocateTaxKobo(total: bigint, weights: readonly bigint[]): bigint[] {
  if (total < 0n || weights.some((weight) => weight < 0n))
    throw new Error("Tax allocation amounts cannot be negative");
  const denominator = weights.reduce((sum, weight) => sum + weight, 0n);
  if (denominator === 0n) {
    if (total !== 0n) throw new Error("Tax allocation has no positive basis");
    return weights.map(() => 0n);
  }
  const shares = weights.map((weight) => (total * weight) / denominator);
  let remaining = total - shares.reduce((sum, amount) => sum + amount, 0n);
  const order = weights
    .map((weight, index) => ({ index, remainder: (total * weight) % denominator }))
    .sort((a, b) =>
      a.remainder === b.remainder
        ? a.index - b.index
        : a.remainder > b.remainder
          ? -1
          : 1,
    );
  for (const { index } of order) {
    if (remaining === 0n) break;
    shares[index]! += 1n;
    remaining -= 1n;
  }
  return shares;
}

/**
 * Apply a discount to all lines before VAT, calculate the standard-rated VAT
 * bucket once at 750 bps using half-up kobo rounding, then allocate the exact
 * bucket amount back to its lines. Zero-rated and exempt bases stay distinct.
 */
export function calculateSupplyTax(
  input: readonly TaxInputLine[],
  discountKobo = 0n,
): TaxCalculation {
  if (
    !input.length ||
    input.length > 200 ||
    new Set(input.map((line) => line.id)).size !== input.length ||
    input.some(
      (line) =>
        !line.id ||
        !Number.isSafeInteger(line.quantity) ||
        line.quantity < 1 ||
        line.quantity > 1_000_000 ||
        line.unitPriceKobo < 0n ||
        line.subtotalKobo !== line.unitPriceKobo * BigInt(line.quantity),
    )
  )
    throw new Error("Invalid VAT calculation lines");
  if (input.some((line) => !supplyTaxCategories.includes(line.taxCategory)))
    throw new Error("Unknown supply tax category");
  if (input.some((line) => line.taxCategory === "UNCLASSIFIED"))
    throw new Error("UNCLASSIFIED supplies cannot be sold or invoiced");

  const subtotalKobo = input.reduce((sum, line) => sum + line.subtotalKobo, 0n);
  if (discountKobo < 0n || discountKobo > subtotalKobo)
    throw new Error("Discount must be between zero and the line subtotal");

  const discounts = allocateTaxKobo(
    discountKobo,
    input.map((line) => line.subtotalKobo),
  );
  const netBases = input.map((line, index) => line.subtotalKobo - discounts[index]!);
  const standardIndices = input.flatMap((line, index) =>
    line.taxCategory === "STANDARD_7_5" ? [index] : [],
  );
  const standardRatedBaseKobo = standardIndices.reduce(
    (sum, index) => sum + netBases[index]!,
    0n,
  );
  const zeroRatedBaseKobo = input.reduce(
    (sum, line, index) =>
      sum + (line.taxCategory === "ZERO_RATED_0" ? netBases[index]! : 0n),
    0n,
  );
  const exemptSupplyKobo = input.reduce(
    (sum, line, index) =>
      sum + (line.taxCategory === "EXEMPT" ? netBases[index]! : 0n),
    0n,
  );
  const taxKobo = basisPoints(standardRatedBaseKobo, 750);
  const standardTaxes = allocateTaxKobo(
    taxKobo,
    input.map((line, index) =>
      line.taxCategory === "STANDARD_7_5" ? netBases[index]! : 0n,
    ),
  );
  const lines = input.map((line, index) => {
    const taxRateBasisPoints = line.taxCategory === "STANDARD_7_5" ? 750 : 0;
    const taxableBaseKobo =
      line.taxCategory === "EXEMPT" ? 0n : netBases[index]!;
    const lineTaxKobo = standardTaxes[index]!;
    return {
      ...line,
      taxRateBasisPoints,
      discountAllocationKobo: discounts[index]!,
      taxableBaseKobo,
      taxKobo: lineTaxKobo,
      grossKobo: netBases[index]! + lineTaxKobo,
    };
  });
  const netSupplyKobo = subtotalKobo - discountKobo;
  const totalKobo = netSupplyKobo + taxKobo;
  if (lines.reduce((sum, line) => sum + line.taxKobo, 0n) !== taxKobo)
    throw new Error("VAT line allocation does not reconcile");
  if (lines.reduce((sum, line) => sum + line.grossKobo, 0n) !== totalKobo)
    throw new Error("Gross line allocation does not reconcile");
  return {
    subtotalKobo,
    discountKobo,
    netSupplyKobo,
    standardRatedBaseKobo,
    zeroRatedBaseKobo,
    exemptSupplyKobo,
    taxKobo,
    totalKobo,
    lines,
  };
}
