CREATE TYPE "FinancialReportingScope" AS ENUM ('UNCLASSIFIED', 'SYNTHETIC_QA', 'VERIFIED_COMPANY');

ALTER TABLE "Payment" ADD COLUMN "reportingScope" "FinancialReportingScope" NOT NULL DEFAULT 'UNCLASSIFIED';
ALTER TABLE "Invoice" ADD COLUMN "reportingScope" "FinancialReportingScope" NOT NULL DEFAULT 'UNCLASSIFIED';
