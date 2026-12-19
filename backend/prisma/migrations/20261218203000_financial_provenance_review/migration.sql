BEGIN;

CREATE TABLE "FinancialProvenanceEvidence" (
 "id" UUID NOT NULL PRIMARY KEY, "recordType" VARCHAR(10) NOT NULL,
 "recordId" UUID NOT NULL, "ownerUserId" UUID NOT NULL,
 "uploadObjectKey" TEXT NOT NULL, "sealedObjectKey" TEXT NOT NULL,
 "checksumSha256" CHAR(64) NOT NULL, "sizeBytes" INTEGER NOT NULL,
 "mimeType" VARCHAR(100) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "uploadExpiresAt" TIMESTAMP(3) NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL,
 "verifiedAt" TIMESTAMP(3), "revokedAt" TIMESTAMP(3),
 CONSTRAINT "FinancialProvenanceEvidence_type" CHECK ("recordType" IN ('PAYMENT','INVOICE')),
 CONSTRAINT "FinancialProvenanceEvidence_size" CHECK ("sizeBytes" BETWEEN 1 AND 10485760),
 CONSTRAINT "FinancialProvenanceEvidence_digest" CHECK ("checksumSha256" ~ '^[a-f0-9]{64}$')
);
CREATE UNIQUE INDEX "FinancialProvenanceEvidence_uploadObjectKey_key" ON "FinancialProvenanceEvidence"("uploadObjectKey");
CREATE UNIQUE INDEX "FinancialProvenanceEvidence_sealedObjectKey_key" ON "FinancialProvenanceEvidence"("sealedObjectKey");
CREATE INDEX "FinancialProvenanceEvidence_recordType_recordId_createdAt_idx" ON "FinancialProvenanceEvidence"("recordType","recordId","createdAt");
CREATE TABLE "FinancialProvenanceDecision" (
 "id" UUID NOT NULL PRIMARY KEY, "recordType" VARCHAR(10) NOT NULL, "recordId" UUID NOT NULL,
 "recordVersion" INTEGER NOT NULL, "transactionId" BIGINT NOT NULL DEFAULT txid_current(), "previousScope" "FinancialReportingScope" NOT NULL,
 "newScope" "FinancialReportingScope" NOT NULL, "decision" VARCHAR(10) NOT NULL,
 "reviewerUserId" UUID NOT NULL, "reviewerEmail" VARCHAR(320) NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "evidenceId" UUID NOT NULL,
 "evidenceSha256" CHAR(64) NOT NULL, "rationale" VARCHAR(1000) NOT NULL,
 "commandId" UUID NOT NULL, "fingerprint" CHAR(64) NOT NULL,
 "previousDecisionId" UUID, "auditId" UUID NOT NULL, "requestId" VARCHAR(100) NOT NULL,
 CONSTRAINT "FinancialProvenanceDecision_evidenceId_fkey" FOREIGN KEY("evidenceId") REFERENCES "FinancialProvenanceEvidence"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "FinancialProvenanceDecision_auditId_fkey" FOREIGN KEY("auditId") REFERENCES "AuditLog"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "FinancialProvenanceDecision_type" CHECK ("recordType" IN ('PAYMENT','INVOICE')),
 CONSTRAINT "FinancialProvenanceDecision_kind" CHECK ("decision" IN ('VERIFY','REJECT','REVERSE')),
 CONSTRAINT "FinancialProvenanceDecision_not_qa" CHECK ("previousScope" <> 'SYNTHETIC_QA' AND "newScope" <> 'SYNTHETIC_QA'),
 CONSTRAINT "FinancialProvenanceDecision_version" CHECK ("recordVersion">0)
);
CREATE UNIQUE INDEX "FinancialProvenanceDecision_commandId_key" ON "FinancialProvenanceDecision"("commandId");
CREATE UNIQUE INDEX "FinancialProvenanceDecision_auditId_key" ON "FinancialProvenanceDecision"("auditId");
CREATE UNIQUE INDEX "FinancialProvenanceDecision_recordType_recordId_recordVersion_key" ON "FinancialProvenanceDecision"("recordType","recordId","recordVersion");
CREATE INDEX "FinancialProvenanceDecision_recordType_recordId_createdAt_idx" ON "FinancialProvenanceDecision"("recordType","recordId","createdAt");
CREATE FUNCTION "preserve_financial_provenance_decision"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Financial provenance decisions are append-only'; END; $$;
CREATE TRIGGER "FinancialProvenanceDecision_immutable" BEFORE UPDATE OR DELETE ON "FinancialProvenanceDecision" FOR EACH ROW EXECUTE FUNCTION "preserve_financial_provenance_decision"();
CREATE FUNCTION "preserve_financial_provenance_evidence"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Financial evidence metadata is retained'; END IF;
 IF (to_jsonb(NEW)-'verifiedAt'-'revokedAt') IS DISTINCT FROM (to_jsonb(OLD)-'verifiedAt'-'revokedAt')
 OR (OLD."verifiedAt" IS NOT NULL AND NEW."verifiedAt" IS DISTINCT FROM OLD."verifiedAt")
 OR (OLD."revokedAt" IS NOT NULL AND NEW."revokedAt" IS DISTINCT FROM OLD."revokedAt")
 THEN RAISE EXCEPTION 'Financial evidence identity is immutable'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER "FinancialProvenanceEvidence_immutable" BEFORE UPDATE OR DELETE ON "FinancialProvenanceEvidence" FOR EACH ROW EXECUTE FUNCTION "preserve_financial_provenance_evidence"();
CREATE TRIGGER "FinancialProvenanceDecision_no_truncate" BEFORE TRUNCATE ON "FinancialProvenanceDecision" FOR EACH STATEMENT EXECUTE FUNCTION "preserve_financial_provenance_decision"();
CREATE TRIGGER "FinancialProvenanceEvidence_no_truncate" BEFORE TRUNCATE ON "FinancialProvenanceEvidence" FOR EACH STATEMENT EXECUTE FUNCTION "preserve_financial_provenance_decision"();
CREATE FUNCTION "guard_financial_provenance_transition"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE kind TEXT;
BEGIN
 IF NEW."reportingScope" IS NOT DISTINCT FROM OLD."reportingScope" THEN RETURN NEW; END IF;
 IF OLD."reportingScope" = 'SYNTHETIC_QA' THEN RAISE EXCEPTION 'Synthetic QA financial records cannot be promoted'; END IF;
 kind := CASE WHEN TG_TABLE_NAME = 'Payment' THEN 'PAYMENT' ELSE 'INVOICE' END;
 IF NOT EXISTS (SELECT 1 FROM "FinancialProvenanceDecision" d
   WHERE d."recordType" = kind AND d."recordId" = NEW."id"
   AND d."transactionId" = txid_current()
   AND d."previousScope" = OLD."reportingScope" AND d."newScope" = NEW."reportingScope"
   AND d."recordVersion" = (SELECT max(x."recordVersion") FROM "FinancialProvenanceDecision" x WHERE x."recordType"=kind AND x."recordId"=NEW."id"))
 THEN RAISE EXCEPTION 'Classification changes require a current atomic audited decision'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER "Payment_provenance_transition" BEFORE UPDATE OF "reportingScope" ON "Payment" FOR EACH ROW EXECUTE FUNCTION "guard_financial_provenance_transition"();
CREATE TRIGGER "Invoice_provenance_transition" BEFORE UPDATE OF "reportingScope" ON "Invoice" FOR EACH ROW EXECUTE FUNCTION "guard_financial_provenance_transition"();

COMMIT;
