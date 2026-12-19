import { randomUUID, createHash } from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "../../src/config/database.js";
import { env } from "../../src/config/env.js";
import type { AuthenticatedActor } from "../../src/common/contracts/actor.js";
import { hashToken } from "../../src/common/security/session-tokens.js";
import { sessionCookieName } from "../../src/common/security/cookies.js";
import { errorHandler } from "../../src/common/middleware/error-handler.js";
import {
  ProvenanceService,
  type ProvenanceStorage,
} from "../../src/modules/organization/provenance.service.js";
import {
  provenanceRouter,
  provenanceBase,
} from "../../src/modules/organization/provenance.routes.js";
import { accountsQuerySchema } from "../../src/modules/organization/accounts-report.schemas.js";
import { readAccountsReport } from "../../src/modules/organization/accounts-report.js";
import { assertRestrictedApplicationConnection } from "../helpers/database-safety-connection.js";
import { testOwner } from "../helpers/owner.js";

const enabled =
  process.env.RUN_DATABASE_TESTS === "true" &&
  process.env.RUN_PROVENANCE_DATABASE_TESTS === "true";
describe.skipIf(!enabled)("persistent financial provenance acceptance", () => {
  const objects = new Map<string, Buffer>();
  const bytes = Buffer.from(
    "%PDF-1.4\nSynthetic isolated financial evidence only\n%%EOF",
  );
  const checksum = createHash("sha256").update(bytes).digest("hex");
  const storage: ProvenanceStorage = {
    async createUpload(r) {
      return {
        method: "PUT",
        url: `https://storage.invalid/${r.key}`,
        expiresAt: new Date(Date.now() + 60000),
        headers: {},
      };
    },
    async createDownload() {
      throw Error("Private downloads must be proxied");
    },
    async read(key, max) {
      const data = objects.get(key);
      if (!data) throw Error("synthetic missing object");
      if (data.length > max) throw Error("synthetic byte limit");
      return Buffer.from(data);
    },
    async write(key, data) {
      objects.set(key, Buffer.from(data));
    },
  };
  const service = new ProvenanceService(prisma, storage, true, 1);
  let actor: AuthenticatedActor,
    reviewerActor: AuthenticatedActor,
    reversalActor: AuthenticatedActor,
    reversalActor2: AuthenticatedActor,
    reversalActor3: AuthenticatedActor,
    denied: AuthenticatedActor,
    foreign: AuthenticatedActor,
    weak: AuthenticatedActor,
    branchId: string,
    foreignBranchId: string,
    customerId: string;
  let headers: Record<string, string>, reviewerHeaders: Record<string, string>;
  const ctx = () => ({
    requestId: randomUUID(),
    ipAddress: null,
    userAgent: "isolated-provenance-test",
  });
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use((req, res, next) => {
    req.id = randomUUID();
    res.locals.requestId = req.id;
    next();
  });
  app.use("/api/v1", provenanceRouter(service));
  app.use(errorHandler);
  beforeAll(async () => {
    if (
      env.DEPLOYMENT_ENV !== "local" ||
      env.DB_HOST !== "127.0.0.1" ||
      env.DB_PORT !== 5432 ||
      process.env.TEST_DB_NAME !== env.DB_NAME ||
      !/^aat_reconciliation_[0-9]{8}_[0-9]{6}_[a-f0-9]{8}_test$/.test(env.DB_NAME)
    )
      throw Error("Wrong isolated provenance target");
    await assertRestrictedApplicationConnection(prisma);
    const owner = await testOwner("unusable-provenance-owner");
    const branch = async () =>
      prisma.branch.create({
        data: {
          code: `PV-${randomUUID().slice(0, 8)}`,
          name: "Synthetic provenance branch",
          address: "Synthetic test only",
          city: "Test",
          state: "Test",
        },
      });
    branchId = (await branch()).id;
    foreignBranchId = (await branch()).id;
    const user = await prisma.user.create({
      data: {
        email: `pv-customer-${randomUUID()}@example.test`,
        passwordHash: "unusable-only",
        profile: {
          create: {
            firstName: "Synthetic",
            lastName: "Provenance",
            phone: "+2348000000000",
          },
        },
      },
      include: { profile: true },
    });
    customerId = user.profile!.id;
    async function reviewer(
      grant: boolean,
      branch: string,
      mfa = true,
      capabilities: readonly string[] = ["FINANCIAL_PROVENANCE_REVIEW"],
    ) {
      const u = await prisma.user.create({
        data: {
          role: "STAFF",
          email: `pv-review-${randomUUID()}@example.test`,
          passwordHash: "unusable-only",
          emailVerifiedAt: new Date(),
          staffProfile: { create: { firstName: "Synthetic", lastName: "Reviewer" } },
        },
      });
      await prisma.workforceAccess.create({
        data: { userId: u.id, position: "ACCOUNTANT", updatedByUserId: owner.id },
      });
      await prisma.workforceAssignment.create({
        data: {
          userId: u.id,
          template: "ACCOUNTANT",
          scope: "BRANCH",
          branchId: branch,
          startsAt: new Date(Date.now() - 60000),
          reason: "Synthetic provenance test",
          assignedByUserId: owner.id,
        },
      });
      if (grant)
        for (const capability of capabilities)
          await prisma.userCapability.create({
            data: {
              userId: u.id,
              capability,
              grantedByUserId: owner.id,
            },
          });
      const token = randomUUID(),
        csrf = randomUUID(),
        createdAt = new Date(),
        expiresAt = new Date(createdAt.getTime() + 3600000),
        mfaVerifiedAt = mfa ? createdAt : null;
      const s = await prisma.session.create({
        data: {
          userId: u.id,
          // Use one clock for the persisted security timestamps. A DB-default
          // createdAt can be later than an application-generated MFA timestamp.
          createdAt,
          lastRotatedAt: createdAt,
          tokenHash: hashToken("session", token),
          csrfTokenHash: hashToken("csrf", csrf),
          expiresAt,
          idleExpiresAt: expiresAt,
          mfaRequired: true,
          mfaVerifiedAt,
        },
      });
      return {
        actor: {
          userId: u.id,
          sessionId: s.id,
          role: u.role,
          email: u.email,
          mfaRequired: true,
          mfaVerifiedAt,
        } satisfies AuthenticatedActor,
        headers: {
          Cookie: `${sessionCookieName}=${token}`,
          Origin: env.FRONTEND_URL[0]!,
          "x-csrf-token": csrf,
        },
      };
    }
    const submitter = await reviewer(true, branchId);
    actor = submitter.actor;
    headers = submitter.headers;
    const approver = await reviewer(true, branchId);
    reviewerActor = approver.actor;
    reviewerHeaders = approver.headers;
    reversalActor = (
      await reviewer(true, branchId, true, [
        "FINANCIAL_PROVENANCE_REVIEW",
        "FINANCIAL_PROVENANCE_REVERSE",
      ])
    ).actor;
    reversalActor2 = (
      await reviewer(true, branchId, true, [
        "FINANCIAL_PROVENANCE_REVIEW",
        "FINANCIAL_PROVENANCE_REVERSE",
      ])
    ).actor;
    reversalActor3 = (
      await reviewer(true, branchId, true, [
        "FINANCIAL_PROVENANCE_REVIEW",
        "FINANCIAL_PROVENANCE_REVERSE",
      ])
    ).actor;
    denied = (await reviewer(false, branchId)).actor;
    foreign = (await reviewer(true, foreignBranchId)).actor;
    weak = (await reviewer(true, branchId, false)).actor;
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await prisma.$disconnect();
  });
  async function record(qa = false) {
    const order = await prisma.order.create({
      data: {
        customerId,
        branchId,
        orderNumber: `PV-${randomUUID()}`,
        subtotalKobo: 10000n,
        totalKobo: 10000n,
        customerName: "Synthetic provenance",
        customerEmail: "synthetic@example.test",
        customerPhone: "+2348000000000",
      },
    });
    return prisma.payment.create({
      data: {
        customerId,
        orderId: order.id,
        paymentNumber: `PV-${randomUUID()}`,
        purpose: "ORDER_PAYMENT",
        amountKobo: 10000n,
        idempotencyKeyHash: randomUUID().replaceAll("-", "").repeat(2),
        reportingScope: qa ? "SYNTHETIC_QA" : "UNCLASSIFIED",
      },
    });
  }
  async function fixture(submitter: AuthenticatedActor = actor) {
    const payment = await record();
    const registered = await service.register(
      submitter,
      {
        recordType: "PAYMENT",
        recordId: payment.id,
        checksumSha256: checksum,
        sizeBytes: bytes.length,
        mimeType: "application/pdf",
      },
      ctx(),
    );
    objects.set(new URL(registered.upload.url).pathname.slice(1), Buffer.from(bytes));
    const evidence = await service.confirm(submitter, registered.evidence.id, ctx());
    const input = {
      recordType: "PAYMENT" as const,
      recordId: payment.id,
      commandId: randomUUID(),
      expectedDecisionId: null,
      expectedScope: "UNCLASSIFIED" as const,
      decision: "VERIFY" as const,
      evidenceReference: evidence.id,
      evidenceSha256: checksum,
      rationale: "Reviewed the synthetic isolated source evidence for acceptance.",
    };
    return { payment, evidence, input, submitter };
  }
  it("allows an authorized independent reviewer to inspect sealed evidence", async () => {
    const f = await fixture();
    const accessed = await service.evidenceAccess(
      reviewerActor,
      f.evidence.id,
      false,
      ctx(),
    );
    expect("bytes" in accessed ? accessed.bytes : Buffer.alloc(0)).toEqual(bytes);
  });
  it("registers, hashes, seals and returns metadata without private keys", async () => {
    const f = await fixture();
    expect(f.evidence.verifiedAt).toBeInstanceOf(Date);
    expect(f.evidence).not.toHaveProperty("sealedObjectKey");
    expect(f.evidence.checksumSha256).toBe(checksum);
  });
  it("blocks evidence registration until an approved retention period is configured", async () => {
    const payment = await record();
    const unconfigured = new ProvenanceService(prisma, storage, true, Number.NaN);
    const upload = vi.spyOn(storage, "createUpload");
    await expect(
      unconfigured.register(
        actor,
        {
          recordType: "PAYMENT",
          recordId: payment.id,
          checksumSha256: checksum,
          sizeBytes: bytes.length,
          mimeType: "application/pdf",
        },
        ctx(),
      ),
    ).rejects.toMatchObject({ statusCode: 503 });
    expect(upload).not.toHaveBeenCalled();
    expect(
      await prisma.financialProvenanceEvidence.count({ where: { recordId: payment.id } }),
    ).toBe(0);
    upload.mockRestore();
  });
  it("enforces maker-checker separation for evidence submitters", async () => {
    const f = await fixture();
    await expect(service.decide(f.submitter, f.input, ctx())).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(
      await prisma.financialProvenanceDecision.count({
        where: { recordId: f.payment.id },
      }),
    ).toBe(0);
    const decision = await service.decide(reviewerActor, f.input, ctx());
    expect(decision.reviewerUserId).toBe(reviewerActor.userId);
    expect(decision.reviewerUserId).not.toBe(f.submitter.userId);
  });
  it("requires a distinct reversal-capable reviewer for reversals", async () => {
    const f = await fixture();
    const first = await service.decide(reversalActor, f.input, ctx());
    const reversal = {
      ...f.input,
      commandId: randomUUID(),
      decision: "REVERSE" as const,
      expectedScope: "VERIFIED_COMPANY" as const,
      expectedDecisionId: first.id,
    };
    await expect(service.decide(reversalActor, reversal, ctx())).rejects.toMatchObject({
      statusCode: 403,
    });
    const reversed = await service.decide(reversalActor2, reversal, ctx());
    expect(reversed.reviewerUserId).toBe(reversalActor2.userId);
    expect(reversed.previousDecisionId).toBe(first.id);
  });
  it("requires the reversal capability even when the reviewer is otherwise authorized", async () => {
    const f = await fixture();
    const first = await service.decide(reviewerActor, f.input, ctx());
    await expect(
      service.decide(
        reviewerActor,
        {
          ...f.input,
          commandId: randomUUID(),
          decision: "REVERSE",
          expectedScope: "VERIFIED_COMPANY",
          expectedDecisionId: first.id,
        },
        ctx(),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(
      (await prisma.payment.findUniqueOrThrow({ where: { id: f.payment.id } }))
        .reportingScope,
    ).toBe("VERIFIED_COMPANY");
  });
  it("scopes invoice history and refuses verification of a draft invoice", async () => {
    const p = await record();
    const invoice = await prisma.invoice.create({
      data: {
        customerId,
        orderId: p.orderId,
        invoiceNumber: `PV-INV-${randomUUID()}`,
        subtotalKobo: 10000n,
        totalKobo: 10000n,
        reportingScope: "UNCLASSIFIED",
      },
    });
    const registered = await service.register(
      actor,
      {
        recordType: "INVOICE",
        recordId: invoice.id,
        checksumSha256: checksum,
        sizeBytes: bytes.length,
        mimeType: "application/pdf",
      },
      ctx(),
    );
    objects.set(new URL(registered.upload.url).pathname.slice(1), Buffer.from(bytes));
    const evidence = await service.confirm(submitter, registered.evidence.id, ctx());
    const input = {
      recordType: "INVOICE" as const,
      recordId: invoice.id,
      commandId: randomUUID(),
      expectedDecisionId: null,
      expectedScope: "UNCLASSIFIED" as const,
      decision: "VERIFY" as const,
      evidenceReference: evidence.id,
      evidenceSha256: checksum,
      rationale: "Reviewed this isolated synthetic invoice evidence.",
    };
    await expect(service.decide(reviewerActor, input, ctx())).rejects.toMatchObject({
      statusCode: 409,
    });
    await expect(
      service.record(foreign, "INVOICE", invoice.id, 1, undefined, ctx()),
    ).rejects.toMatchObject({ statusCode: 404 });
    const rejected = await service.decide(
      reviewerActor,
      { ...input, decision: "REJECT" },
      ctx(),
    );
    expect(rejected.newScope).toBe("UNCLASSIFIED");
    expect(
      (await service.record(actor, "INVOICE", invoice.id, 1, undefined, ctx())).history[0]
        ?.id,
    ).toBe(rejected.id);
  });
  it("rejects unauthorized registration before creating evidence", async () => {
    const p = await record(),
      before = await prisma.financialProvenanceEvidence.count();
    await expect(
      service.register(
        denied,
        {
          recordType: "PAYMENT",
          recordId: p.id,
          checksumSha256: checksum,
          sizeBytes: bytes.length,
          mimeType: "application/pdf",
        },
        ctx(),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(await prisma.financialProvenanceEvidence.count()).toBe(before);
  });
  it("rejects missing stored upload bytes", async () => {
    const p = await record(),
      r = await service.register(
        actor,
        {
          recordType: "PAYMENT",
          recordId: p.id,
          checksumSha256: checksum,
          sizeBytes: bytes.length,
          mimeType: "application/pdf",
        },
        ctx(),
      );
    await expect(service.confirm(actor, r.evidence.id, ctx())).rejects.toThrow(
      "missing object",
    );
    expect(
      (
        await prisma.financialProvenanceEvidence.findUniqueOrThrow({
          where: { id: r.evidence.id },
        })
      ).verifiedAt,
    ).toBeNull();
  });
  it.each(["tampered", "wrong-size"])("rejects %s upload bytes", async (kind) => {
    const p = await record(),
      r = await service.register(
        actor,
        {
          recordType: "PAYMENT",
          recordId: p.id,
          checksumSha256: checksum,
          sizeBytes: bytes.length,
          mimeType: "application/pdf",
        },
        ctx(),
      );
    objects.set(
      new URL(r.upload.url).pathname.slice(1),
      kind === "tampered" ? Buffer.alloc(bytes.length) : Buffer.from("short"),
    );
    await expect(service.confirm(actor, r.evidence.id, ctx())).rejects.toMatchObject({
      statusCode: 409,
    });
  });
  it("rejects a mismatched requested digest", async () => {
    const f = await fixture();
    await expect(
      service.decide(
        reviewerActor,
        { ...f.input, evidenceSha256: "0".repeat(64) },
        ctx(),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(
      await prisma.financialProvenanceDecision.count({
        where: { recordId: f.payment.id },
      }),
    ).toBe(0);
  });
  it("requires a separate reviewer to revoke evidence and keeps metadata", async () => {
    const f = await fixture(reversalActor);
    await service.decide(reversalActor2, f.input, ctx());
    await expect(
      service.evidenceAccess(reversalActor, f.evidence.id, true, ctx()),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      service.evidenceAccess(reversalActor2, f.evidence.id, true, ctx()),
    ).rejects.toMatchObject({ statusCode: 403 });
    await service.evidenceAccess(reversalActor3, f.evidence.id, true, ctx());
    await expect(service.decide(reviewerActor, f.input, ctx())).rejects.toMatchObject({
      statusCode: 409,
    });
    expect(
      await prisma.financialProvenanceEvidence.count({ where: { id: f.evidence.id } }),
    ).toBe(1);
  });
  it("rejects expired evidence", async () => {
    const f = await fixture();
    const expired = await prisma.financialProvenanceEvidence.create({
      data: {
        recordType: "PAYMENT",
        recordId: f.payment.id,
        ownerUserId: actor.userId,
        uploadObjectKey: `financial-provenance/uploads/${randomUUID()}`,
        sealedObjectKey: `financial-provenance/sealed/${randomUUID()}`,
        checksumSha256: checksum,
        sizeBytes: bytes.length,
        mimeType: "application/pdf",
        uploadExpiresAt: new Date(Date.now() - 10000),
        expiresAt: new Date(Date.now() - 1000),
        verifiedAt: new Date(Date.now() - 10000),
      },
    });
    await expect(
      service.decide(reviewerActor, { ...f.input, evidenceReference: expired.id }, ctx()),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
  it("rejects foreign reviewer evidence access", async () => {
    const f = await fixture();
    await expect(
      service.evidenceAccess(foreign, f.evidence.id, false, ctx()),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
  it("rejects evidence substitution across records", async () => {
    const a = await fixture(),
      b = await fixture();
    await expect(
      service.decide(
        reviewerActor,
        { ...a.input, evidenceReference: b.evidence.id },
        ctx(),
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
  it("rejects synthetic QA promotion", async () => {
    const f = await fixture(),
      qa = await record(true);
    await expect(
      service.decide(reviewerActor, { ...f.input, recordId: qa.id }, ctx()),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(
      (await prisma.payment.findUniqueOrThrow({ where: { id: qa.id } })).reportingScope,
    ).toBe("SYNTHETIC_QA");
  });
  it("persists verification, evidence identity and audit without changing financial values", async () => {
    const f = await fixture(),
      decision = await service.decide(reviewerActor, f.input, ctx()),
      p = await prisma.payment.findUniqueOrThrow({ where: { id: f.payment.id } });
    expect(p.reportingScope).toBe("VERIFIED_COMPANY");
    expect(p.amountKobo).toBe(f.payment.amountKobo);
    expect(p.status).toBe(f.payment.status);
    expect(
      await prisma.auditLog.findUnique({ where: { id: decision.auditId } }),
    ).toMatchObject({
      userId: reviewerActor.userId,
      entityId: f.payment.id,
      newValues: expect.objectContaining({
        decisionId: decision.id,
        evidenceSha256: checksum,
      }),
    });
  });
  it("replays an identical command once and rejects conflicting command bodies", async () => {
    const f = await fixture(),
      d = await service.decide(reviewerActor, f.input, ctx());
    expect((await service.decide(reviewerActor, f.input, ctx())).id).toBe(d.id);
    expect(
      await prisma.financialProvenanceDecision.count({
        where: { recordId: f.payment.id },
      }),
    ).toBe(1);
    await expect(
      service.decide(
        reviewerActor,
        {
          ...f.input,
          rationale: "Different synthetic rationale with same command identifier",
        },
        ctx(),
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
  it("serializes competing reviews and rejects stale decisions", async () => {
    const f = await fixture();
    const r = await Promise.allSettled([
      service.decide(reviewerActor, f.input, ctx()),
      service.decide(reviewerActor, { ...f.input, commandId: randomUUID() }, ctx()),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(
      await prisma.financialProvenanceDecision.count({
        where: { recordId: f.payment.id },
      }),
    ).toBe(1);
  });
  it("persists rejection without inclusion", async () => {
    const f = await fixture(),
      d = await service.decide(reviewerActor, { ...f.input, decision: "REJECT" }, ctx());
    expect(d.newScope).toBe("UNCLASSIFIED");
    expect(d.decision).toBe("REJECT");
  });
  it("appends reversal and preserves the earlier decision", async () => {
    const f = await fixture(),
      first = await service.decide(reviewerActor, f.input, ctx()),
      reversed = await service.decide(
        reversalActor,
        {
          ...f.input,
          commandId: randomUUID(),
          decision: "REVERSE",
          expectedScope: "VERIFIED_COMPANY",
          expectedDecisionId: first.id,
        },
        ctx(),
      );
    expect(reversed.previousDecisionId).toBe(first.id);
    expect(reversed.recordVersion).toBe(2);
    expect(
      (await prisma.payment.findUniqueOrThrow({ where: { id: f.payment.id } }))
        .reportingScope,
    ).toBe("UNCLASSIFIED");
    expect(
      await prisma.financialProvenanceDecision.count({
        where: { recordId: f.payment.id },
      }),
    ).toBe(2);
  });
  it("rolls back decisions and classification when audit insertion fails", async () => {
    const f = await fixture();
    const spy = vi
      .spyOn(prisma, "$transaction")
      .mockImplementationOnce(async (callback) => {
        if (typeof callback !== "function") throw Error("unexpected transaction");
        return prisma.$transaction(async (tx) => {
          const original = tx.auditLog.create;
          tx.auditLog.create = () => {
            throw Error("synthetic audit persistence failure");
          };
          try {
            return await callback(tx);
          } finally {
            tx.auditLog.create = original;
          }
        });
      });
    await expect(service.decide(reviewerActor, f.input, ctx())).rejects.toThrow(
      "audit persistence failure",
    );
    spy.mockRestore();
    expect(
      await prisma.financialProvenanceDecision.count({
        where: { recordId: f.payment.id },
      }),
    ).toBe(0);
    expect(
      (await prisma.payment.findUniqueOrThrow({ where: { id: f.payment.id } }))
        .reportingScope,
    ).toBe("UNCLASSIFIED");
  });
  it("rolls back audit when decision persistence fails", async () => {
    const f = await fixture(),
      before = await prisma.auditLog.count({ where: { entityId: f.payment.id } });
    const spy = vi
      .spyOn(prisma, "$transaction")
      .mockImplementationOnce(async (callback) => {
        if (typeof callback !== "function") throw Error("unexpected transaction");
        return prisma.$transaction(async (tx) => {
          tx.financialProvenanceDecision.create = () => {
            throw Error("synthetic decision failure");
          };
          return callback(tx);
        });
      });
    await expect(service.decide(reviewerActor, f.input, ctx())).rejects.toThrow(
      "decision failure",
    );
    spy.mockRestore();
    expect(await prisma.auditLog.count({ where: { entityId: f.payment.id } })).toBe(
      before,
    );
  });
  it("denies unauthorized history and weak MFA", async () => {
    // These requests use persisted account/session/assignment state, not a fake actor gate.
    const f = await fixture();
    await expect(
      service.record(denied, "PAYMENT", f.payment.id, 1, undefined, ctx()),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      service.record(weak, "PAYMENT", f.payment.id, 1, undefined, ctx()),
    ).rejects.toMatchObject({ statusCode: 403 });
  });
  it("rolls back decision and audit if the final classification write fails", async () => {
    const f = await fixture(),
      before = await prisma.auditLog.count({ where: { entityId: f.payment.id } });
    const spy = vi
      .spyOn(prisma, "$transaction")
      .mockImplementationOnce(async (callback) => {
        if (typeof callback !== "function") throw Error("unexpected transaction");
        return prisma.$transaction(async (tx) => {
          tx.payment.update = () => {
            throw Error("synthetic classification write failure");
          };
          return callback(tx);
        });
      });
    await expect(service.decide(reviewerActor, f.input, ctx())).rejects.toThrow(
      "classification write failure",
    );
    spy.mockRestore();
    expect(await prisma.auditLog.count({ where: { entityId: f.payment.id } })).toBe(
      before,
    );
    expect(
      await prisma.financialProvenanceDecision.count({
        where: { recordId: f.payment.id },
      }),
    ).toBe(0);
    expect(
      (await prisma.payment.findUniqueOrThrow({ where: { id: f.payment.id } }))
        .reportingScope,
    ).toBe("UNCLASSIFIED");
  });
  it("paginates append-only decision history", async () => {
    const f = await fixture();
    let prior: string | null = null;
    for (let n = 0; n < 27; n++) {
      const d = await service.decide(
        reviewerActor,
        {
          ...f.input,
          commandId: randomUUID(),
          expectedDecisionId: prior,
          decision: "REJECT",
        },
        ctx(),
      );
      prior = d.id;
    }
    const p1 = await service.record(actor, "PAYMENT", f.payment.id, 1, "REJECT", ctx()),
      p2 = await service.record(actor, "PAYMENT", f.payment.id, 2, "REJECT", ctx());
    expect(p1.history).toHaveLength(25);
    expect(p1.hasMore).toBe(true);
    expect(p2.history).toHaveLength(2);
    expect(new Set([...p1.history, ...p2.history].map((x) => x.id)).size).toBe(27);
  });
  it("reports exclude unclassified, include verified, then exclude reversed records", async () => {
    const f = await fixture();
    const date = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Lagos",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const q = accountsQuerySchema.parse({
      section: "payments",
      from: date,
      to: date,
      q: f.payment.paymentNumber,
    });
    const report = () =>
      prisma.$transaction((tx) => readAccountsReport(tx, [branchId], q, new Date()));
    expect((await report()).count).toBe(0);
    const d = await service.decide(reviewerActor, f.input, ctx());
    expect((await report()).count).toBe(1);
    await service.decide(
      reversalActor,
      {
        ...f.input,
        commandId: randomUUID(),
        decision: "REVERSE",
        expectedScope: "VERIFIED_COMPANY",
        expectedDecisionId: d.id,
      },
      ctx(),
    );
    expect((await report()).count).toBe(0);
  });
  it("database triggers prevent direct promotion and decision mutation", async () => {
    const f = await fixture();
    await expect(
      prisma.payment.update({
        where: { id: f.payment.id },
        data: { reportingScope: "VERIFIED_COMPANY" },
      }),
    ).rejects.toThrow();
    const d = await service.decide(reviewerActor, f.input, ctx());
    await expect(
      prisma.financialProvenanceDecision.update({
        where: { id: d.id },
        data: { rationale: "Changed history" },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.financialProvenanceDecision.delete({ where: { id: d.id } }),
    ).rejects.toThrow();
  });
  it("API rejects unauthenticated, missing CSRF, bulk decisions and malformed inputs", async () => {
    expect(
      (await request(app).get("/api/v1" + provenanceBase + "/records?recordType=PAYMENT"))
        .status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post("/api/v1" + provenanceBase + "/decisions")
          .set({ Cookie: headers.Cookie!, Origin: headers.Origin! })
          .send({})
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post("/api/v1" + provenanceBase + "/decisions")
          .set(headers)
          .send([])
      ).status,
    ).toBe(422);
    const f = await fixture();
    const good = await request(app)
      .post("/api/v1" + provenanceBase + "/decisions")
      .set(reviewerHeaders)
      .send(f.input);
    expect(good.status).toBe(200);
    expect(good.body.data.evidenceId).toBe(f.evidence.id);
  });
});
