import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { env } from "../../config/env.js";
import { AppError } from "../../common/errors/app-error.js";
import type { AuthenticatedActor } from "../../common/contracts/actor.js";
import type { RequestSecurityContext } from "../../common/contracts/request-security.js";
import { appendAuditEvent } from "../audit/audit.service.js";
import {
  S3ObjectStorageAdapter,
  matchesAllowedFileSignature,
} from "../../providers/storage/s3-object-storage.adapter.js";
import type { MediaStoragePort } from "../../providers/storage/media-storage.port.js";
import type { ObjectStoragePort } from "../../providers/storage/object-storage.port.js";
import { lockAccessActor } from "./team-access-security.js";
import { branchesFor, workforceSnapshot } from "./workforce.policy.js";
import { financeScope } from "./workforce-finance-workspace.js";
import { accountsInvoiceScope } from "./accounts-report.js";
import {
  nextProvenanceScope,
  provenanceDecisionSchema,
  type ProvenanceDecisionInput,
} from "./provenance-decision.js";
import { verifyProvenanceEvidence } from "./provenance-evidence.js";

export type ProvenanceRecordType = "PAYMENT" | "INVOICE";
type Tx = Prisma.TransactionClient;
export type ProvenanceStorage = Pick<MediaStoragePort, "read" | "write"> &
  Pick<ObjectStoragePort, "createUpload" | "createDownload">;
function fail(statusCode: number, message: string): never {
  throw new AppError({
    statusCode,
    code:
      statusCode === 403
        ? "FORBIDDEN"
        : statusCode === 404
          ? "NOT_FOUND"
          : statusCode === 409
            ? "CONFLICT"
            : "BAD_REQUEST",
    message,
  });
}
export const evidenceSelect = {
  id: true,
  recordType: true,
  recordId: true,
  ownerUserId: true,
  checksumSha256: true,
  sizeBytes: true,
  mimeType: true,
  createdAt: true,
  expiresAt: true,
  verifiedAt: true,
  revokedAt: true,
} as const;
const decisionSelect = {
  id: true,
  recordType: true,
  recordId: true,
  recordVersion: true,
  previousScope: true,
  newScope: true,
  decision: true,
  reviewerUserId: true,
  reviewerEmail: true,
  createdAt: true,
  evidenceId: true,
  evidenceSha256: true,
  rationale: true,
  commandId: true,
  previousDecisionId: true,
  auditId: true,
  requestId: true,
} as const;
export function provenanceExclusion(scope: string) {
  return scope === "SYNTHETIC_QA"
    ? "Synthetic QA records are permanently excluded from company reports."
    : scope === "UNCLASSIFIED"
      ? "Excluded until an authorized evidence-backed verification is completed; rejection or reversal keeps this record excluded."
      : "Eligible for company reporting; payment capture, currency and invoice lifecycle checks still apply. This is not bank settlement certification.";
}

export class ProvenanceService {
  constructor(
    private readonly database: PrismaClient = prisma,
    private readonly storage: ProvenanceStorage = new S3ObjectStorageAdapter(),
    private readonly enabled = env.FINANCIAL_PROVENANCE_REVIEW_ENABLED,
    private readonly evidenceRetentionDays = env.FINANCIAL_PROVENANCE_EVIDENCE_RETENTION_DAYS,
  ) {}
  private run<T>(
    actor: AuthenticatedActor,
    action: (tx: Tx, branches: string[]) => Promise<T>,
    requiredCapability:
      | "FINANCIAL_PROVENANCE_REVIEW"
      | "FINANCIAL_PROVENANCE_REVERSE" = "FINANCIAL_PROVENANCE_REVIEW",
  ) {
    if (!this.enabled)
      fail(404, "Financial provenance review is awaiting authorized publication");
    return this.database.$transaction(
      async (tx) => {
        await lockAccessActor(tx, actor);
        const access = await workforceSnapshot(tx, actor);
        if (
          !access.permissions.includes("FINANCE_READ") ||
          !access.independentCapabilities.includes("FINANCIAL_PROVENANCE_REVIEW") ||
          !access.independentCapabilities.includes(requiredCapability)
        )
          fail(403, "Financial evidence review is not part of your authorized duties");
        return action(tx, branchesFor(access, "FINANCE_READ"));
      },
      { isolationLevel: "ReadCommitted", timeout: 60000, maxWait: 5000 },
    );
  }
  private scopes(branches: string[]) {
    const { reportingScope: _scope, ...invoice } = accountsInvoiceScope(branches);
    const payment: Prisma.PaymentWhereInput = {
      AND: [
        financeScope(branches),
        { vehicleTransactionId: null },
        { OR: [{ orderId: null }, { order: { branchId: { in: branches } } }] },
        { OR: [{ bookingId: null }, { booking: { branchId: { in: branches } } }] },
        { OR: [{ invoiceId: null }, { invoice }] },
      ],
    };
    return { invoice, payment };
  }
  private async subject(
    tx: Tx,
    branches: string[],
    kind: ProvenanceRecordType,
    id: string,
    lock = false,
  ) {
    if (lock)
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM ${Prisma.raw(kind === "PAYMENT" ? '"Payment"' : '"Invoice"')} WHERE "id"=${id}::uuid FOR UPDATE`,
      );
    const scope = this.scopes(branches);
    const row =
      kind === "PAYMENT"
        ? await tx.payment.findFirst({
            where: { id, AND: [scope.payment] },
            select: { id: true, paymentNumber: true, reportingScope: true, status: true },
          })
        : await tx.invoice.findFirst({
            where: { id, AND: [scope.invoice] },
            select: { id: true, invoiceNumber: true, reportingScope: true, status: true },
          });
    if (!row) fail(404, "Financial record not found");
    return {
      id: row.id,
      reference: "paymentNumber" in row ? row.paymentNumber : row.invoiceNumber,
      reportingScope: row.reportingScope,
      status: row.status,
    };
  }
  private async audit(
    tx: Tx,
    actor: AuthenticatedActor,
    kind: ProvenanceRecordType,
    id: string,
    resource: string,
    context: RequestSecurityContext,
    details: Record<string, Prisma.InputJsonValue>,
  ) {
    await appendAuditEvent(tx, {
      actorUserId: actor.userId,
      action: resource.endsWith("REGISTERED")
        ? "CREATE"
        : resource.endsWith("CONFIRMED") || resource.endsWith("REVOKED")
          ? "UPDATE"
          : "READ",
      entityType: kind,
      entityId: id,
      newValues: { resource, ...details },
      context,
    });
  }
  records(
    actor: AuthenticatedActor,
    kind: ProvenanceRecordType,
    scope: string | undefined,
    page: number,
    context: RequestSecurityContext,
  ) {
    return this.run(actor, async (tx, branches) => {
      const filters = this.scopes(branches);
      const reportingScope = scope as
        "UNCLASSIFIED" | "SYNTHETIC_QA" | "VERIFIED_COMPANY" | undefined;
      const rows =
        kind === "PAYMENT"
          ? await tx.payment.findMany({
              where: {
                AND: [filters.payment],
                ...(reportingScope ? { reportingScope } : {}),
              },
              select: {
                id: true,
                paymentNumber: true,
                reportingScope: true,
                status: true,
              },
              orderBy: { id: "asc" },
              take: 26,
              skip: (page - 1) * 25,
            })
          : await tx.invoice.findMany({
              where: {
                AND: [filters.invoice],
                ...(reportingScope ? { reportingScope } : {}),
              },
              select: {
                id: true,
                invoiceNumber: true,
                reportingScope: true,
                status: true,
              },
              orderBy: { id: "asc" },
              take: 26,
              skip: (page - 1) * 25,
            });
      await this.audit(
        tx,
        actor,
        kind,
        "provenance-list",
        "PROVENANCE_RECORDS",
        context,
        { page, recordType: kind },
      );
      return {
        items: rows.slice(0, 25).map((row) => ({
          ...row,
          reference: "paymentNumber" in row ? row.paymentNumber : row.invoiceNumber,
          exclusionReason: provenanceExclusion(row.reportingScope),
        })),
        hasMore: rows.length > 25,
        page,
      };
    });
  }
  record(
    actor: AuthenticatedActor,
    kind: ProvenanceRecordType,
    id: string,
    page: number,
    decision: string | undefined,
    context: RequestSecurityContext,
  ) {
    return this.run(actor, async (tx, branches) => {
      const record = await this.subject(tx, branches, kind, id);
      const latest = await tx.financialProvenanceDecision.findFirst({
        where: { recordType: kind, recordId: id },
        orderBy: { recordVersion: "desc" },
        select: decisionSelect,
      });
      const history = await tx.financialProvenanceDecision.findMany({
        where: { recordType: kind, recordId: id, ...(decision ? { decision } : {}) },
        orderBy: { recordVersion: "desc" },
        take: 26,
        skip: (page - 1) * 25,
        select: decisionSelect,
      });
      const evidence = await tx.financialProvenanceEvidence.findMany({
        where: { recordType: kind, recordId: id },
        orderBy: { createdAt: "desc" },
        take: 26,
        skip: (page - 1) * 25,
        select: evidenceSelect,
      });
      await this.audit(tx, actor, kind, id, "PROVENANCE_HISTORY", context, { page });
      return {
        record,
        exclusionReason: provenanceExclusion(record.reportingScope),
        latestDecisionId: latest?.id ?? null,
        recordVersion: latest?.recordVersion ?? 0,
        history: history.slice(0, 25),
        evidence: evidence.slice(0, 25),
        hasMore: history.length > 25 || evidence.length > 25,
        page,
      };
    });
  }
  register(
    actor: AuthenticatedActor,
    input: {
      recordType: ProvenanceRecordType;
      recordId: string;
      checksumSha256: string;
      sizeBytes: number;
      mimeType: string;
    },
    context: RequestSecurityContext,
  ) {
    return this.run(actor, async (tx, branches) => {
      if (!this.evidenceRetentionDays || !Number.isInteger(this.evidenceRetentionDays))
        fail(
          503,
          "Financial evidence retention must be approved and configured before registration",
        );
      const record = await this.subject(tx, branches, input.recordType, input.recordId);
      if (record.reportingScope === "SYNTHETIC_QA")
        fail(409, provenanceExclusion(record.reportingScope));
      const id = randomUUID(),
        uploadObjectKey = `financial-provenance/uploads/${id}`,
        sealedObjectKey = `financial-provenance/sealed/${id}`;
      const upload = await this.storage.createUpload({
        key: uploadObjectKey,
        checksumSha256: input.checksumSha256,
        sizeBytes: input.sizeBytes,
        mimeType: input.mimeType,
      });
      if (!Number.isFinite(upload.expiresAt.getTime()) || upload.expiresAt <= new Date())
        fail(409, "Evidence upload is unavailable");
      const evidence = await tx.financialProvenanceEvidence.create({
        data: {
          id,
          ...input,
          ownerUserId: actor.userId,
          uploadObjectKey,
          sealedObjectKey,
          uploadExpiresAt: upload.expiresAt,
          // Evidence retention is an explicit, approved deployment policy. The
          // upload URL TTL is separate and never controls sealed evidence retention.
          expiresAt: new Date(
            Date.now() + this.evidenceRetentionDays * 24 * 60 * 60 * 1000,
          ),
        },
        select: evidenceSelect,
      });
      await this.audit(
        tx,
        actor,
        input.recordType,
        input.recordId,
        "PROVENANCE_EVIDENCE_REGISTERED",
        context,
        { evidenceId: id },
      );
      return { evidence, upload };
    });
  }
  private async lockedEvidence(
    tx: Tx,
    _actor: AuthenticatedActor,
    branches: string[],
    id: string,
  ) {
    await tx.$queryRaw`SELECT "id" FROM "FinancialProvenanceEvidence" WHERE "id"=${id}::uuid FOR UPDATE`;
    const evidence = await tx.financialProvenanceEvidence.findUnique({ where: { id } });
    if (!evidence) fail(404, "Evidence not found");
    await this.subject(
      tx,
      branches,
      evidence.recordType as ProvenanceRecordType,
      evidence.recordId,
    );
    if (evidence.revokedAt || evidence.expiresAt <= new Date())
      fail(409, "Evidence has expired or been revoked");
    return evidence;
  }
  confirm(actor: AuthenticatedActor, id: string, context: RequestSecurityContext) {
    return this.run(actor, async (tx, branches) => {
      const e = await this.lockedEvidence(tx, actor, branches, id);
      if (e.ownerUserId !== actor.userId)
        fail(403, "Only the evidence submitter can confirm this upload");
      if (!e.verifiedAt) {
        const bytes = await this.storage.read(e.uploadObjectKey, e.sizeBytes);
        if (
          bytes.length !== e.sizeBytes ||
          createHash("sha256").update(bytes).digest("hex") !== e.checksumSha256 ||
          !matchesAllowedFileSignature(e.mimeType, bytes)
        )
          fail(409, "Stored evidence bytes do not match the registered file");
        await this.storage.write(e.sealedObjectKey, bytes, e.mimeType);
        await verifyProvenanceEvidence(
          this.storage,
          {
            reference: e.id,
            objectKey: e.sealedObjectKey,
            checksumSha256: e.checksumSha256,
            sizeBytes: e.sizeBytes,
            expiresAt: e.expiresAt,
            revokedAt: e.revokedAt,
            allowedReviewerIds: [actor.userId],
            private: true,
          },
          actor.userId,
          e.id,
          e.checksumSha256,
        );
        await tx.financialProvenanceEvidence.update({
          where: { id },
          data: { verifiedAt: new Date() },
        });
      }
      await this.audit(
        tx,
        actor,
        e.recordType as ProvenanceRecordType,
        e.recordId,
        "PROVENANCE_EVIDENCE_CONFIRMED",
        context,
        { evidenceId: id },
      );
      return tx.financialProvenanceEvidence.findUniqueOrThrow({
        where: { id },
        select: evidenceSelect,
      });
    });
  }
  evidenceAccess(
    actor: AuthenticatedActor,
    id: string,
    revoke: boolean,
    context: RequestSecurityContext,
  ) {
    return this.run(
      actor,
      async (tx, branches) => {
        const e = await this.lockedEvidence(tx, actor, branches, id);
        if (revoke) {
          if (e.ownerUserId === actor.userId)
            fail(403, "Evidence submitters cannot revoke their own registered evidence");
          const priorDecision = await tx.financialProvenanceDecision.findFirst({
            where: { evidenceId: e.id },
            orderBy: { recordVersion: "desc" },
            select: { reviewerUserId: true },
          });
          if (priorDecision?.reviewerUserId === actor.userId)
            fail(
              403,
              "The reviewer who decided this record cannot revoke its supporting evidence",
            );
          await tx.financialProvenanceEvidence.update({
            where: { id },
            data: { revokedAt: new Date() },
          });
          await this.audit(
            tx,
            actor,
            e.recordType as ProvenanceRecordType,
            e.recordId,
            "PROVENANCE_EVIDENCE_REVOKED",
            context,
            { evidenceId: id },
          );
          return { revoked: true };
        }
        if (!e.verifiedAt) fail(409, "Evidence upload has not been verified");
        await verifyProvenanceEvidence(
          this.storage,
          {
            reference: e.id,
            objectKey: e.sealedObjectKey,
            checksumSha256: e.checksumSha256,
            sizeBytes: e.sizeBytes,
            expiresAt: e.expiresAt,
            revokedAt: e.revokedAt,
            allowedReviewerIds: [actor.userId],
            private: true,
          },
          actor.userId,
          e.id,
          e.checksumSha256,
        );
        await this.audit(
          tx,
          actor,
          e.recordType as ProvenanceRecordType,
          e.recordId,
          "PROVENANCE_EVIDENCE_ACCESS",
          context,
          { evidenceId: id },
        );
        // A proxied read avoids signed URLs outliving evidence revocation/expiry.
        const bytes = await this.storage.read(e.sealedObjectKey, e.sizeBytes);
        if (
          createHash("sha256").update(bytes).digest("hex") !== e.checksumSha256 ||
          e.expiresAt <= new Date()
        )
          fail(409, "Evidence changed during access");
        return { bytes, mimeType: e.mimeType };
      },
      revoke ? "FINANCIAL_PROVENANCE_REVERSE" : "FINANCIAL_PROVENANCE_REVIEW",
    );
  }
  decide(
    actor: AuthenticatedActor,
    raw: ProvenanceDecisionInput,
    context: RequestSecurityContext,
  ) {
    const input = provenanceDecisionSchema
        .extend({ evidenceReference: z.uuid() })
        .parse(raw),
      fingerprint = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    const requiredCapability =
      input.decision === "REVERSE"
        ? "FINANCIAL_PROVENANCE_REVERSE"
        : "FINANCIAL_PROVENANCE_REVIEW";
    return this.run(
      actor,
      async (tx, branches) => {
        const record = await this.subject(
          tx,
          branches,
          input.recordType,
          input.recordId,
          true,
        );
        const replay = await tx.financialProvenanceDecision.findUnique({
          where: { commandId: input.commandId },
        });
        if (replay) {
          if (
            replay.reviewerUserId !== actor.userId ||
            replay.fingerprint !== fingerprint
          )
            fail(409, "Decision command was already used for a different review");
          return tx.financialProvenanceDecision.findUniqueOrThrow({
            where: { id: replay.id },
            select: decisionSelect,
          });
        }
        const latest = await tx.financialProvenanceDecision.findFirst({
          where: { recordType: input.recordType, recordId: input.recordId },
          orderBy: { recordVersion: "desc" },
        });
        if ((latest?.id ?? null) !== input.expectedDecisionId)
          fail(409, "Decision history changed; refresh before reviewing");
        if (input.decision === "REVERSE" && latest?.reviewerUserId === actor.userId)
          fail(
            403,
            "A reversal requires a different authorized reviewer from the original decision-maker",
          );
        let next: "UNCLASSIFIED" | "VERIFIED_COMPANY";
        try {
          next = nextProvenanceScope(record.reportingScope, input);
        } catch (error) {
          fail(
            409,
            error instanceof Error ? error.message : "Invalid classification transition",
          );
        }
        if (
          input.recordType === "INVOICE" &&
          input.decision === "VERIFY" &&
          record.status === "DRAFT"
        )
          fail(409, "Draft invoices must be issued before company verification");
        const e = await this.lockedEvidence(tx, actor, branches, input.evidenceReference);
        if (
          e.recordId !== input.recordId ||
          e.recordType !== input.recordType ||
          !e.verifiedAt
        )
          fail(409, "Evidence is not verified for this financial record");
        if (e.ownerUserId === actor.userId)
          fail(403, "The evidence submitter cannot approve or reject their own evidence");
        await verifyProvenanceEvidence(
          this.storage,
          {
            reference: e.id,
            objectKey: e.sealedObjectKey,
            checksumSha256: e.checksumSha256,
            sizeBytes: e.sizeBytes,
            expiresAt: e.expiresAt,
            revokedAt: e.revokedAt,
            allowedReviewerIds: [actor.userId],
            private: true,
          },
          actor.userId,
          input.evidenceReference,
          input.evidenceSha256,
        );
        if (e.expiresAt <= new Date()) fail(409, "Evidence expired during review");
        const id = randomUUID(),
          now = new Date(),
          recordVersion = (latest?.recordVersion ?? 0) + 1;
        const audit = await tx.auditLog.create({
          data: {
            userId: actor.userId,
            action: "UPDATE",
            entityType: input.recordType,
            entityId: input.recordId,
            requestId: context.requestId.slice(0, 100),
            ipAddress: context.ipAddress,
            userAgent: context.userAgent?.slice(0, 512) ?? null,
            oldValues: {
              reportingScope: record.reportingScope,
              previousDecisionId: latest?.id ?? null,
            },
            newValues: {
              resource: "FINANCIAL_PROVENANCE_DECISION",
              decisionId: id,
              decision: input.decision,
              reportingScope: next,
              evidenceId: e.id,
              evidenceSha256: e.checksumSha256,
              rationale: input.rationale,
              recordVersion,
              decisionAt: now.toISOString(),
            },
          },
        });
        const decision = await tx.financialProvenanceDecision.create({
          data: {
            id,
            recordType: input.recordType,
            recordId: input.recordId,
            recordVersion,
            previousScope: record.reportingScope,
            newScope: next,
            decision: input.decision,
            reviewerUserId: actor.userId,
            reviewerEmail: actor.email,
            createdAt: now,
            evidenceId: e.id,
            evidenceSha256: e.checksumSha256,
            rationale: input.rationale,
            commandId: input.commandId,
            fingerprint,
            previousDecisionId: latest?.id ?? null,
            auditId: audit.id,
            requestId: context.requestId.slice(0, 100),
          },
          select: decisionSelect,
        });
        if (input.recordType === "PAYMENT")
          await tx.payment.update({
            where: { id: input.recordId },
            data: { reportingScope: next },
          });
        else
          await tx.invoice.update({
            where: { id: input.recordId },
            data: { reportingScope: next },
          });
        return decision;
      },
      requiredCapability,
    );
  }
}
