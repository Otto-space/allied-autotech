import { z } from "zod";
import {
  approvedQuoteDepositBasisPoints,
  approvedQuoteDepositPolicyVersions,
} from "../service-operations/booking-deposit-policy.js";
import { basisPoints } from "../policies/policy-money.js";

export const bookingDepositBindingSchema = z
  .object({
    policyVersion: z.enum(approvedQuoteDepositPolicyVersions),
    quoteId: z.uuid(),
    quoteVersion: z.number().int().positive(),
    quoteTotalKobo: z.string().regex(/^[1-9][0-9]*$/),
    depositAmountKobo: z.string().regex(/^[1-9][0-9]*$/),
    scheduleVersion: z.number().int().min(0),
    assignedStaffId: z.uuid(),
  })
  .strict();

export function bookingDepositBinding(snapshot: unknown) {
  if (snapshot === null || typeof snapshot !== "object" || Array.isArray(snapshot))
    return null;
  const value = (snapshot as Record<string, unknown>)["bookingDeposit"];
  const result = bookingDepositBindingSchema.safeParse(value);
  return result.success ? result.data : null;
}

/** A verified capture must belong to this exact, still-approved checkout window. */
export function bookingDepositCaptureWithinWindow(input: {
  capturedAt: Date;
  paymentCreatedAt: Date;
  termsAcceptedAt: Date | null;
  holdExpiresAt: Date | null;
}) {
  const { capturedAt, paymentCreatedAt, termsAcceptedAt, holdExpiresAt } = input;
  if (!termsAcceptedAt || !holdExpiresAt) return false;
  const timestamps = [capturedAt, paymentCreatedAt, termsAcceptedAt, holdExpiresAt].map(
    (value) => value.getTime(),
  );
  return (
    timestamps.every(Number.isFinite) &&
    timestamps[0]! >= timestamps[1]! &&
    timestamps[0]! >= timestamps[2]! &&
    timestamps[0]! <= timestamps[3]!
  );
}

export function bookingDepositSettlementMatches(input: {
  binding: ReturnType<typeof bookingDepositBinding>;
  booking: {
    scheduleVersion: number;
    assignedStaffId: string | null;
    depositBaseKobo: bigint | null;
    depositBasisPoints: number | null;
    depositPolicyVersion: string | null;
    depositAmountKobo: bigint | null;
    quotedPriceKobo: bigint | null;
  };
  quote: {
    id: string;
    version: number;
    status: string;
    totalKobo: bigint;
  } | null;
  paymentAmountKobo: bigint;
}) {
  const { binding, booking, quote, paymentAmountKobo } = input;
  if (!binding || !quote || quote.totalKobo < 3n) return false;
  const rate = approvedQuoteDepositBasisPoints(binding.policyVersion);
  if (rate === null || booking.depositPolicyVersion !== binding.policyVersion)
    return false;
  const expected = basisPoints(quote.totalKobo, rate);
  return (
    quote.status === "ACCEPTED" &&
    quote.id === binding.quoteId &&
    quote.version === binding.quoteVersion &&
    quote.totalKobo.toString() === binding.quoteTotalKobo &&
    expected > 0n &&
    expected < quote.totalKobo &&
    expected === paymentAmountKobo &&
    binding.depositAmountKobo === paymentAmountKobo.toString() &&
    booking.depositBaseKobo === quote.totalKobo &&
    booking.quotedPriceKobo === quote.totalKobo &&
    booking.depositBasisPoints === rate &&
    booking.depositAmountKobo === paymentAmountKobo &&
    booking.scheduleVersion === binding.scheduleVersion &&
    booking.assignedStaffId === binding.assignedStaffId
  );
}
