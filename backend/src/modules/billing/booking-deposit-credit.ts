import { approvedQuoteDepositBasisPoints } from "../service-operations/booking-deposit-policy.js";
import { basisPoints } from "../policies/policy-money.js";

/** Only a booking-allocated, verified deposit can offset workshop settlement. */
export function bookingDepositCredit(input: {
  bookingSlotId: string | null;
  depositPolicyVersion: string | null;
  depositBaseKobo: bigint | null;
  depositBasisPoints: number | null;
  depositAmountKobo: bigint | null;
  depositPaidAt: Date | null;
  depositForfeitedAt: Date | null;
  depositPaymentStatus: string | null;
  refundedKobo: bigint;
  acceptedQuoteTotalKobo: bigint;
}): bigint {
  const rate = approvedQuoteDepositBasisPoints(input.depositPolicyVersion);
  const eligible =
    (input.bookingSlotId !== null || rate !== null) &&
    input.depositPaymentStatus === "SUCCEEDED" &&
    input.depositPaidAt !== null &&
    input.depositForfeitedAt === null;
  if (!eligible) return 0n;
  const amount = input.depositAmountKobo ?? 0n;
  if (
    rate !== null &&
    (input.depositBaseKobo !== input.acceptedQuoteTotalKobo ||
      input.depositBasisPoints !== rate ||
      amount !== basisPoints(input.acceptedQuoteTotalKobo, rate))
  )
    throw new Error("Approved booking deposit no longer matches its quote");
  const credit = amount - input.refundedKobo;
  if (credit < 0n || credit > input.acceptedQuoteTotalKobo)
    throw new Error("Booking deposit credit is inconsistent");
  return credit;
}
