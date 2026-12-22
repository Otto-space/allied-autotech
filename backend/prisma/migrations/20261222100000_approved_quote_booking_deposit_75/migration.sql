-- Forward-only: new 75% agreements; preserve all existing snapshots and history.
ALTER TABLE "Booking"
  DROP CONSTRAINT "aat_booking_deposit_snapshot_complete";

ALTER TABLE "Booking"
  ADD CONSTRAINT "aat_booking_deposit_snapshot_complete" CHECK (
    ("bookingSlotId" IS NULL AND "depositPolicyVersion" IS DISTINCT FROM 'approved-quote-deposit-20-v1' AND "depositPolicyVersion" IS DISTINCT FROM 'approved-quote-deposit-75-v2')
    OR (
      "depositPolicyVersion" = 'owner-booking-request-v2'
      AND "branchId" IS NOT NULL
      AND "assignedStaffId" IS NOT NULL
      AND "depositAmountKobo" IS NULL
      AND "paymentHoldExpiresAt" IS NULL
    )
    OR (
      "branchId" IS NOT NULL
      AND "assignedStaffId" IS NOT NULL
      AND "depositBaseKobo" > 0
      AND "depositBasisPoints" = 3000
      AND "depositAmountKobo" = ("depositBaseKobo" * "depositBasisPoints" + 5000) / 10000
      AND "depositPolicyVersion" IS NOT NULL
      AND "depositPolicyVersion" NOT IN ('approved-quote-deposit-20-v1', 'approved-quote-deposit-75-v2')
      AND "depositTermsAcceptedAt" IS NOT NULL
      AND "paymentHoldExpiresAt" > "createdAt"
    )
    OR (
      "depositPolicyVersion" = 'approved-quote-deposit-20-v1'
      AND "branchId" IS NOT NULL
      AND "assignedStaffId" IS NOT NULL
      AND "depositBaseKobo" > 0
      AND "depositBasisPoints" = 2000
      AND "depositAmountKobo" IS NOT NULL
      AND "depositAmountKobo" > 0
      AND "depositAmountKobo" = ("depositBaseKobo" * 2000 + 5000) / 10000
      AND "depositTermsAcceptedAt" IS NOT NULL
      AND "paymentHoldExpiresAt" IS NOT NULL
      AND "paymentHoldExpiresAt" > "createdAt"
    )
    OR (
      "depositPolicyVersion" = 'approved-quote-deposit-75-v2'
      AND "branchId" IS NOT NULL
      AND "assignedStaffId" IS NOT NULL
      AND "depositBaseKobo" IS NOT NULL
      AND "depositBaseKobo" >= 3
      AND "depositBasisPoints" IS NOT NULL
      AND "depositBasisPoints" = 7500
      AND "depositAmountKobo" IS NOT NULL
      AND "depositAmountKobo" > 0
      AND "depositAmountKobo" < "depositBaseKobo"
      AND "depositAmountKobo" = floor(("depositBaseKobo"::numeric * 7500 + 5000) / 10000)
      AND "depositTermsAcceptedAt" IS NOT NULL
      AND "paymentHoldExpiresAt" IS NOT NULL
      AND "paymentHoldExpiresAt" > "createdAt"
    )
  );

ALTER TABLE "Booking"
  ADD CONSTRAINT "aat_booking_75_deposit_required_fields" CHECK (
    "depositPolicyVersion" IS DISTINCT FROM 'approved-quote-deposit-75-v2' OR (
      "depositBaseKobo" IS NOT NULL AND "depositBasisPoints" IS NOT NULL
      AND "depositAmountKobo" IS NOT NULL AND "branchId" IS NOT NULL
      AND "assignedStaffId" IS NOT NULL AND "depositTermsAcceptedAt" IS NOT NULL
      AND "paymentHoldExpiresAt" IS NOT NULL
    )
  );

CREATE OR REPLACE FUNCTION aat_validate_invoice_source_snapshot()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  expected_customer UUID;
  expected_guest UUID;
  expected_currency CHAR(3);
  expected_subtotal BIGINT;
  expected_tax BIGINT;
  expected_credit BIGINT := 0;
  expected_total BIGINT;
  pending_refunds INTEGER := 0;
BEGIN
  IF NEW."orderId" IS NOT NULL THEN
    SELECT "customerId", "guestId", "currency", "totalKobo" - "taxKobo", "taxKobo", 0, "totalKobo"
      INTO expected_customer, expected_guest, expected_currency, expected_subtotal, expected_tax, expected_credit, expected_total
      FROM "Order" WHERE "id" = NEW."orderId";
  ELSIF NEW."bookingId" IS NOT NULL THEN
    -- Do not silently turn a paid-but-stale approved-quotation deposit into zero credit.
    -- The application rejects this mismatch too; direct database writes must
    -- fail closed rather than generate an invoice that charges the full amount.
    IF EXISTS (
      SELECT 1 FROM "Booking" b
      JOIN LATERAL (
        SELECT q."totalKobo" FROM "ServiceQuote" q
        WHERE q."bookingId" = b."id"
          AND q."status" = 'ACCEPTED'
          AND q."originalInvoiceId" IS NULL
        ORDER BY q."version" DESC LIMIT 1
      ) q ON TRUE
      WHERE b."id" = NEW."bookingId"
        AND b."depositPolicyVersion" IN ('approved-quote-deposit-20-v1', 'approved-quote-deposit-75-v2')
        AND b."depositPaidAt" IS NOT NULL
        AND (
          b."depositBaseKobo" IS DISTINCT FROM q."totalKobo"
          OR b."depositBasisPoints" IS DISTINCT FROM (CASE b."depositPolicyVersion" WHEN 'approved-quote-deposit-20-v1' THEN 2000 WHEN 'approved-quote-deposit-75-v2' THEN 7500 END)
          OR b."depositAmountKobo" IS DISTINCT FROM floor((q."totalKobo"::numeric * (CASE b."depositPolicyVersion" WHEN 'approved-quote-deposit-20-v1' THEN 2000 WHEN 'approved-quote-deposit-75-v2' THEN 7500 END) + 5000) / 10000)
          OR b."depositForfeitedAt" IS NOT NULL
          OR NOT EXISTS (
            SELECT 1 FROM "Payment" p
            WHERE p."bookingId" = b."id" AND p."status" = 'SUCCEEDED'
          )
        )
    ) THEN
      RAISE EXCEPTION 'Paid booking deposit and accepted quotation are inconsistent';
    END IF;
    SELECT b."customerId", q."currency", q."subtotalKobo", q."taxKobo",
      CASE
        WHEN b."depositPolicyVersion" IN ('approved-quote-deposit-20-v1', 'approved-quote-deposit-75-v2')
          AND p."id" IS NOT NULL
          AND b."depositPaidAt" IS NOT NULL
          AND b."depositForfeitedAt" IS NULL
          AND b."depositBaseKobo" = q."totalKobo"
          AND b."depositBasisPoints" = (CASE b."depositPolicyVersion" WHEN 'approved-quote-deposit-20-v1' THEN 2000 WHEN 'approved-quote-deposit-75-v2' THEN 7500 END)
          AND b."depositAmountKobo" = floor((q."totalKobo"::numeric * (CASE b."depositPolicyVersion" WHEN 'approved-quote-deposit-20-v1' THEN 2000 WHEN 'approved-quote-deposit-75-v2' THEN 7500 END) + 5000) / 10000)
          THEN LEAST(COALESCE(b."depositAmountKobo", 0) - COALESCE(refunds.refunded, 0), q."totalKobo")
        WHEN b."depositPolicyVersion" IN ('approved-quote-deposit-20-v1', 'approved-quote-deposit-75-v2') THEN 0
        WHEN b."bookingSlotId" IS NULL THEN 0
        ELSE LEAST(COALESCE(b."depositAmountKobo", 0) - COALESCE(refunds.refunded, 0), q."totalKobo")
      END,
      q."totalKobo" - CASE
        WHEN b."depositPolicyVersion" IN ('approved-quote-deposit-20-v1', 'approved-quote-deposit-75-v2')
          AND p."id" IS NOT NULL
          AND b."depositPaidAt" IS NOT NULL
          AND b."depositForfeitedAt" IS NULL
          AND b."depositBaseKobo" = q."totalKobo"
          AND b."depositBasisPoints" = (CASE b."depositPolicyVersion" WHEN 'approved-quote-deposit-20-v1' THEN 2000 WHEN 'approved-quote-deposit-75-v2' THEN 7500 END)
          AND b."depositAmountKobo" = floor((q."totalKobo"::numeric * (CASE b."depositPolicyVersion" WHEN 'approved-quote-deposit-20-v1' THEN 2000 WHEN 'approved-quote-deposit-75-v2' THEN 7500 END) + 5000) / 10000)
          THEN LEAST(COALESCE(b."depositAmountKobo", 0) - COALESCE(refunds.refunded, 0), q."totalKobo")
        WHEN b."depositPolicyVersion" IN ('approved-quote-deposit-20-v1', 'approved-quote-deposit-75-v2') THEN 0
        WHEN b."bookingSlotId" IS NULL THEN 0
        ELSE LEAST(COALESCE(b."depositAmountKobo", 0) - COALESCE(refunds.refunded, 0), q."totalKobo")
      END,
      COALESCE(refunds.pending, 0)
      INTO expected_customer, expected_currency, expected_subtotal, expected_tax, expected_credit, expected_total, pending_refunds
      FROM "Booking" b
      JOIN "ServiceQuote" q ON q."bookingId" = b."id" AND q."status" = 'ACCEPTED' AND q."originalInvoiceId" IS NULL
      LEFT JOIN "Payment" p ON p."bookingId" = b."id" AND p."status" = 'SUCCEEDED'
      LEFT JOIN (
        SELECT pa."paymentId",
          COALESCE(SUM(r."amountKobo") FILTER (WHERE r."status" = 'SUCCEEDED'), 0) AS refunded,
          COUNT(*) FILTER (WHERE r."status" NOT IN ('SUCCEEDED', 'FAILED', 'CANCELLED')) AS pending
        FROM "PaymentAttempt" pa LEFT JOIN "Refund" r ON r."paymentAttemptId" = pa."id"
        GROUP BY pa."paymentId"
      ) refunds ON refunds."paymentId" = p."id"
      WHERE b."id" = NEW."bookingId"
        AND (b."bookingSlotId" IS NULL OR b."depositPolicyVersion" = 'owner-booking-request-v2' OR (b."depositPaidAt" IS NOT NULL AND b."depositForfeitedAt" IS NULL))
      ORDER BY q."version" DESC LIMIT 1;
  ELSIF NEW."additionalQuoteId" IS NOT NULL THEN
    SELECT b."customerId", q."currency", q."subtotalKobo", q."taxKobo", 0, q."totalKobo"
      INTO expected_customer, expected_currency, expected_subtotal, expected_tax, expected_credit, expected_total
      FROM "ServiceQuote" q JOIN "Booking" b ON b."id"=q."bookingId"
      JOIN "Invoice" original ON original."id"=q."originalInvoiceId" AND original."bookingId"=b."id"
      JOIN "CustomerProfile" c ON c."id"=b."customerId"
      WHERE q."id"=NEW."additionalQuoteId" AND q."status"='ACCEPTED' AND q."acceptedAt" IS NOT NULL
      AND original."status" IN ('ISSUED','PAID') AND b."status"<>'CANCELLED'
      AND q."acceptedAdditionalContext" = jsonb_build_object('kind','ADDITIONAL_WORK',
        'invoiceNumber',original."invoiceNumber",'quoteVersion',q."version",
        'reason',q."amendmentReason",'customerUserId',c."userId");
  ELSIF NEW."vehicleTransactionId" IS NOT NULL THEN
    SELECT "customerId", "currency", "agreedPriceKobo", 0, 0, "agreedPriceKobo"
      INTO expected_customer, expected_currency, expected_subtotal, expected_tax, expected_credit, expected_total
      FROM "VehicleTransaction" WHERE "id" = NEW."vehicleTransactionId";
  END IF;

  IF pending_refunds > 0 THEN
    RAISE EXCEPTION 'Invoice cannot snapshot a booking deposit while a refund is pending';
  END IF;
  IF num_nonnulls(expected_customer, expected_guest) <> 1
    OR expected_credit < 0
    OR NEW."customerId" IS DISTINCT FROM expected_customer
    OR NEW."guestId" IS DISTINCT FROM expected_guest
    OR NEW."currency" IS DISTINCT FROM expected_currency
    OR NEW."subtotalKobo" IS DISTINCT FROM expected_subtotal
    OR NEW."taxKobo" IS DISTINCT FROM expected_tax
    OR NEW."depositCreditKobo" IS DISTINCT FROM expected_credit
    OR NEW."totalKobo" IS DISTINCT FROM expected_total THEN
    RAISE EXCEPTION 'Invoice source, customer, currency, and amount snapshot must match server truth';
  END IF;
  RETURN NEW;
END;
$$;
