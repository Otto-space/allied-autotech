-- Reject incomplete financial snapshots for the approved 20% deposit policy.
-- Preserve historical deposit policies and legitimate no-deposit bookings.
-- Existing migration history remains unchanged.

ALTER TABLE "Booking"
  ADD CONSTRAINT "aat_booking_approved_deposit_required_fields"
  CHECK (
    "depositPolicyVersion" IS DISTINCT FROM 'approved-quote-deposit-20-v1'
    OR (
      "depositBaseKobo" IS NOT NULL
      AND "depositBasisPoints" IS NOT NULL
    )
  );
