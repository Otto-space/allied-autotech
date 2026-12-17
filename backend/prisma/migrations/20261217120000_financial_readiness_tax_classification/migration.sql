CREATE TYPE "SupplyTaxCategory" AS ENUM (
  'STANDARD_7_5',
  'ZERO_RATED_0',
  'EXEMPT',
  'UNCLASSIFIED'
);

ALTER TABLE "Product"
  ADD COLUMN "taxCategory" "SupplyTaxCategory" NOT NULL DEFAULT 'UNCLASSIFIED',
  ADD COLUMN "taxReviewedAt" TIMESTAMP(3);

ALTER TABLE "Service"
  ADD COLUMN "taxCategory" "SupplyTaxCategory" NOT NULL DEFAULT 'UNCLASSIFIED',
  ADD COLUMN "taxReviewedAt" TIMESTAMP(3);

ALTER TABLE "QuoteItem"
  ADD COLUMN "taxCategory" "SupplyTaxCategory" NOT NULL DEFAULT 'UNCLASSIFIED',
  ADD COLUMN "taxRateBasisPoints" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "discountAllocationKobo" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "taxableBaseKobo" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "taxKobo" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "grossKobo" BIGINT NOT NULL DEFAULT 0;

ALTER TABLE "OrderItem"
  ADD COLUMN "taxCategory" "SupplyTaxCategory" NOT NULL DEFAULT 'UNCLASSIFIED',
  ADD COLUMN "taxRateBasisPoints" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "discountAllocationKobo" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "taxableBaseKobo" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "taxKobo" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "grossKobo" BIGINT NOT NULL DEFAULT 0;

ALTER TABLE "WorkOrderItem"
  ADD COLUMN "taxCategory" "SupplyTaxCategory" NOT NULL DEFAULT 'UNCLASSIFIED',
  ADD COLUMN "taxRateBasisPoints" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "discountAllocationKobo" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "taxableBaseKobo" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "taxKobo" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "grossKobo" BIGINT NOT NULL DEFAULT 0;

ALTER TABLE "PartsQuote"
  ADD COLUMN "taxCategory" "SupplyTaxCategory" NOT NULL DEFAULT 'UNCLASSIFIED',
  ADD COLUMN "taxRateBasisPoints" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Invoice"
  ADD COLUMN "statutoryInvoiceNumber" VARCHAR(50),
  ADD COLUMN "statutorySequenceAllocatedAt" TIMESTAMP(3),
  ADD COLUMN "supplyAt" TIMESTAMP(3),
  ADD COLUMN "supplyEventBasis" VARCHAR(80);

CREATE UNIQUE INDEX "Invoice_statutoryInvoiceNumber_key"
  ON "Invoice"("statutoryInvoiceNumber");

CREATE INDEX "Product_taxCategory_idx" ON "Product"("taxCategory");
CREATE INDEX "Service_taxCategory_idx" ON "Service"("taxCategory");
CREATE INDEX "Invoice_supplyAt_idx" ON "Invoice"("supplyAt");

CREATE TABLE "StatutoryInvoiceSequence" (
  "key" VARCHAR(40) NOT NULL,
  "lastNumber" BIGINT NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StatutoryInvoiceSequence_pkey" PRIMARY KEY ("key")
);
