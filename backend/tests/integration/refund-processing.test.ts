import { databaseClock } from "../../src/common/database/clock.js";
import {
  refundSettlementSelect,
  verifiedOrderRefundSettlement,
} from "../../src/modules/payments/refund-settlement-evidence.js";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../src/config/database.js";
import { env } from "../../src/config/env.js";
import type { Prisma } from "../../src/generated/prisma/client.js";
import { createApp } from "../../src/app.js";
import { sessionCookieName } from "../../src/common/security/cookies.js";
import {
  generateOpaqueToken,
  hashToken,
} from "../../src/common/security/session-tokens.js";
import { objectStorage } from "../../src/providers/storage/s3-object-storage.adapter.js";
import { ManualRefundsService } from "../../src/modules/payments/manual-refunds.service.js";
import { issuePaymentEvidenceTicket } from "../../src/common/security/payment-evidence-tickets.js";
import {
  refundQueueRecordSchema,
  refundCurrentRecordSchema,
} from "../../src/modules/payments/refund-record.js";
import { testCapability } from "../helpers/owner-policy.js";
import { testOwner } from "../helpers/owner.js";
import { testRefundAuthority } from "../helpers/refund-authority.js";
import { assertIsolatedLoopbackDatabase } from "../helpers/isolated-database.js";
import { sessionWindow } from "../helpers/session-window.js";

const app = createApp({ checkReadiness: async () => undefined });
async function account(
  role: "CUSTOMER" | "STAFF" | "ADMIN" | "SUPER_ADMIN" = "STAFF",
  assured = true,
) {
  const user =
    role === "SUPER_ADMIN"
      ? await testOwner("unusable-isolated-test")
      : await prisma.user.create({
          data: {
            email: `${randomUUID()}@example.test`,
            passwordHash: "unusable-isolated-test",
            role,
            emailVerifiedAt: new Date(),
            ...(role === "CUSTOMER"
              ? {
                  profile: {
                    create: {
                      firstName: "Synthetic",
                      lastName: "Refund",
                      phone: "+2348000000000",
                    },
                  },
                }
              : {
                  staffProfile: {
                    create: { firstName: "Synthetic", lastName: "Refund" },
                  },
                }),
          },
          include: { profile: true },
        });
  const token = generateOpaqueToken(),
    csrf = generateOpaqueToken();
  const session = await prisma.session.create({
    data: {
      userId: user.id,
      createdAt: new Date(Date.now() - 1000),
      tokenHash: hashToken("session", token),
      csrfTokenHash: hashToken("csrf", csrf),
      ...sessionWindow(3600000),
      mfaRequired: role !== "CUSTOMER",
      mfaVerifiedAt: role !== "CUSTOMER" && assured ? new Date() : null,
    },
  });
  return {
    user,
    sessionId: session.id,
    headers: {
      Cookie: `${sessionCookieName}=${token}`,
      Origin: "http://localhost:3000",
      "X-CSRF-Token": csrf,
    },
  };
}
type Account = Awaited<ReturnType<typeof account>>;
const post = (actor: Account, path: string, body: object) =>
  request(app).post(`/api/v1/staff/refunds/${path}`).set(actor.headers).send(body);
const get = (actor: Account, query = "") =>
  request(app).get(`/api/v1/staff/refunds${query}`).set(actor.headers);
async function fixture(provider: "MANUAL" | "PAYSTACK" = "MANUAL") {
  const customer = await account("CUSTOMER"),
    requester = await account("ADMIN");
  const branch = await prisma.branch.create({
    data: {
      code: randomUUID().slice(0, 8),
      name: "Synthetic refunds",
      address: "Test",
      city: "Test",
      state: "Test",
    },
  });
  const order = await prisma.order.create({
    data: {
      branchId: branch.id,
      customerId: customer.user.profile!.id,
      orderNumber: randomUUID(),
      customerName: "Synthetic customer",
      customerEmail: customer.user.email,
      customerPhone: "+2348000000000",
      subtotalKobo: 100000n,
      totalKobo: 100000n,
    },
  });
  const payment = await prisma.payment.create({
    data: {
      orderId: order.id,
      customerId: customer.user.profile!.id,
      paymentNumber: randomUUID(),
      purpose: "ORDER_PAYMENT",
      amountKobo: 100000n,
      idempotencyKeyHash: randomUUID().replaceAll("-", "").repeat(2),
    },
  });
  const capturedAt = await prisma.$transaction((tx) => databaseClock(tx));
  const attempt = await prisma.paymentAttempt.create({
    data: {
      paymentId: payment.id,
      attemptNumber: 1,
      internalReference: randomUUID(),
      provider,
      amountKobo: 100000n,
      status: "SUCCESSFUL",
      verificationStatus: "VERIFIED",
      verifiedAmountKobo: 100000n,
      verifiedCurrency: "NGN",
      paidAt: capturedAt,
      verifiedAt: capturedAt,
      createdAt: new Date(Date.now() - 1000),
      initiatedAt: new Date(Date.now() - 1000),
    },
  });
  const refund = await prisma.refund.create({
    data: {
      paymentAttemptId: attempt.id,
      requestedByUserId: requester.user.id,
      refundNumber: randomUUID(),
      idempotencyKeyHash: randomUUID().replaceAll("-", "").repeat(2),
      amountKobo: 20000n,
      reason: "Synthetic refund for isolated verification",
    },
  });
  return { customer, requester, order, payment, attempt, refund };
}
describe.skipIf(process.env.RUN_DATABASE_TESTS !== "true")(
  "Delegated refund processing",
  () => {
    const originalDeployment = env.DEPLOYMENT_ENV;
    afterEach(() => {
      env.DEPLOYMENT_ENV = originalDeployment;
      vi.restoreAllMocks();
    });
    afterAll(() => prisma.$disconnect());
    it("publishes refund authority only through verified independent policy approval", async () => {
      await assertIsolatedLoopbackDatabase();
      const publisher = await account("SUPER_ADMIN");
      const supervisor = await account("STAFF");
      const director = await account("ADMIN");
      await testCapability(publisher.user.id, "FINANCE_POLICY_APPROVE");
      await testCapability(publisher.user.id, "REFUND_APPROVE");
      await testCapability(supervisor.user.id, "REFUND_APPROVE");
      await testCapability(director.user.id, "REFUND_APPROVE");
      const latest = await prisma.businessPolicyVersion.findFirst({
        where: { key: "refund_authority" },
        orderBy: { version: "desc" },
      });
      const body = {
        kind: "REFUND_AUTHORITY",
        expectedVersion: latest?.version ?? 0,
        effectiveAt: new Date().toISOString(),
        source: "Synthetic isolated management amendment",
        approvalEvidence: "Synthetic isolated policy publication acceptance",
        settings: {
          operationsSupervisorUserId: supervisor.user.id,
          managingDirectorUserId: director.user.id,
          supervisorLimitKobo: "10000000",
        },
      };
      const publish = (account: Account, input: object) =>
        request(app).post("/api/v1/admin/policies").set(account.headers).send(input);
      expect((await publish(supervisor, body)).status).toBe(403);
      expect(
        (
          await publish(publisher, {
            ...body,
            settings: { ...body.settings, operationsSupervisorUserId: publisher.user.id },
          })
        ).status,
      ).toBe(403);
      expect((await publish(publisher, body)).status).toBe(201);
      const published = await prisma.businessPolicyVersion.findFirstOrThrow({
        where: { key: "refund_authority" },
        orderBy: { version: "desc" },
      });
      expect(published).toMatchObject({
        version: body.expectedVersion + 1,
        approvalStatus: "APPROVED",
        approvedByUserId: publisher.user.id,
        settings: body.settings,
      });
    });

    it("permits narrowly delegated production publication without self-assignment", async () => {
      await assertIsolatedLoopbackDatabase();
      // Exercise production policy rules against the verified isolated test database only.
      env.DEPLOYMENT_ENV = "production";
      const publisher = await account("STAFF");
      const supervisor = await account("STAFF");
      const director = await account("SUPER_ADMIN");
      const noMfa = await account("STAFF", false);
      const financeOfficer = await account("STAFF");
      await testCapability(supervisor.user.id, "REFUND_APPROVE");
      await testCapability(director.user.id, "REFUND_APPROVE");
      await testCapability(noMfa.user.id, "REFUND_AUTHORITY_PUBLISH");
      await testCapability(financeOfficer.user.id, "FINANCE_POLICY_APPROVE");
      await prisma.workforceAccess.create({
        data: {
          userId: publisher.user.id,
          position: "ACCOUNTANT",
          updatedByUserId: director.user.id,
        },
      });
      const latest = await prisma.businessPolicyVersion.findFirst({
        where: { key: "refund_authority" },
        orderBy: { version: "desc" },
      });
      const body = {
        kind: "REFUND_AUTHORITY",
        expectedVersion: latest?.version ?? 0,
        effectiveAt: new Date().toISOString(),
        source: "Synthetic isolated management amendment",
        approvalEvidence: "Synthetic isolated delegated policy acceptance",
        settings: {
          operationsSupervisorUserId: supervisor.user.id,
          managingDirectorUserId: director.user.id,
          supervisorLimitKobo: "10000000",
        },
      };
      const publish = (account: Account, input: object) =>
        request(app).post("/api/v1/admin/policies").set(account.headers).send(input);
      expect((await publish(publisher, body)).status).toBe(403);
      expect((await publish(noMfa, body)).status).toBe(403);
      expect((await publish(financeOfficer, body)).status).toBe(403);
      const grantBody = {
        userId: publisher.user.id,
        capability: "REFUND_AUTHORITY_PUBLISH",
      };
      const grant = (actor: Account) =>
        request(app)
          .post("/api/v1/admin/capabilities")
          .set(actor.headers)
          .send(grantBody);
      expect((await grant(publisher)).status).toBe(403);
      const granted = await grant(director);
      expect(granted.status).toBe(201);
      expect(granted.body.data).toMatchObject({
        userId: publisher.user.id,
        capability: "REFUND_AUTHORITY_PUBLISH",
        revokedAt: null,
      });
      expect(
        (
          await publish(publisher, {
            ...body,
            settings: { ...body.settings, operationsSupervisorUserId: publisher.user.id },
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await publish(publisher, {
            ...body,
            kind: "FINANCE",
            settings: {
              vatBasisPoints: 750,
              pricesIncludeVat: false,
              rounding: "HALF_UP_MINOR_UNIT",
              discountTreatment: "BEFORE_VAT",
              deliveryTaxable: false,
              invoiceName: "Synthetic company",
              invoiceAddress: "Synthetic test address",
              paymentTerms: "Synthetic payment terms",
              applicability: "LINE_LEVEL",
              statutoryInvoiceReady: false,
            },
          })
        ).status,
      ).toBe(403);
      expect((await publish(publisher, body)).status).toBe(201);
      const published = await prisma.businessPolicyVersion.findFirstOrThrow({
        where: { key: "refund_authority" },
        orderBy: { version: "desc" },
      });
      expect(published).toMatchObject({
        version: body.expectedVersion + 1,
        approvalStatus: "APPROVED",
        approvedByUserId: publisher.user.id,
        settings: body.settings,
      });
      expect(
        (
          await request(app)
            .post(`/api/v1/admin/capabilities/${granted.body.data.id}/revoke`)
            .set(director.headers)
            .send({ reason: "Synthetic acceptance revocation" })
        ).status,
      ).toBe(200);
      expect((await publish(publisher, body)).status).toBe(403);
    });

    it("requires distinct owner and accountant statutory approvals for the identical evidence", async () => {
      await assertIsolatedLoopbackDatabase();
      env.DEPLOYMENT_ENV = "production";
      const director = await account("SUPER_ADMIN");
      const accountant = await account("STAFF");
      const other = await account("STAFF");
      const noMfa = await account("STAFF", false);
      for (const reviewer of [director, accountant, other, noMfa])
        await testCapability(reviewer.user.id, "FINANCE_POLICY_APPROVE");
      await prisma.workforceAccess.create({
        data: {
          userId: accountant.user.id,
          position: "ACCOUNTANT",
          updatedByUserId: director.user.id,
        },
      });
      const baseline = await prisma.businessPolicyVersion.findFirst({
        where: { key: "finance" },
        orderBy: { version: "desc" },
      });
      const reviewed = {
        vatBasisPoints: 750,
        pricesIncludeVat: false,
        rounding: "HALF_UP_MINOR_UNIT",
        discountTreatment: "BEFORE_VAT",
        deliveryTaxable: false,
        invoiceName: "Synthetic statutory acceptance",
        invoiceAddress: "Synthetic isolated address only",
        paymentTerms: "Synthetic written payment terms",
        invoiceTaxId: "TEST-TAX-STATUTORY",
        invoiceCacNumber: "TEST-CAC-STATUTORY",
        applicability: "LINE_LEVEL",
        statutoryEvidenceSha256: randomUUID().replaceAll("-", "").repeat(2),
        statutoryInvoiceReady: false,
      };
      let expectedVersion = baseline?.version ?? 0;
      const publish = (who: Account, settings: object, evidence: string) =>
        request(app).post("/api/v1/admin/policies").set(who.headers).send({
          kind: "FINANCE",
          expectedVersion,
          effectiveAt: new Date().toISOString(),
          source: "Synthetic statutory approval for isolated tests only",
          approvalEvidence: evidence,
          settings,
        });
      const initialEvidence = "Synthetic director evidence preparation";
      const finalEvidence = "Synthetic accountant independent verification";
      const ready = { ...reviewed, statutoryInvoiceReady: true };
      let changed = false;
      try {
        expect((await publish(accountant, ready, finalEvidence)).status).toBe(409);
        const prepared = await publish(director, reviewed, initialEvidence);
        expect(prepared.status).toBe(201);
        changed = true;
        expectedVersion++;
        expect(prepared.body.data.settings.statutoryInvoiceReady).toBe(false);
        expect((await publish(director, ready, finalEvidence)).status).toBe(403);
        expect((await publish(other, ready, finalEvidence)).status).toBe(403);
        expect((await publish(noMfa, ready, finalEvidence)).status).toBe(403);
        expect((await publish(accountant, ready, initialEvidence)).status).toBe(409);
        expect(
          (
            await publish(
              accountant,
              {
                ...ready,
                statutoryEvidenceSha256: "cd".repeat(32),
              },
              finalEvidence,
            )
          ).status,
        ).toBe(409);
        expect(
          (
            await publish(
              accountant,
              {
                ...ready,
                invoiceTaxId: "TEST-TAX-CHANGED",
              },
              finalEvidence,
            )
          ).status,
        ).toBe(409);
        env.DEPLOYMENT_ENV = "staging";
        expect((await publish(accountant, ready, finalEvidence)).status).toBe(403);
        env.DEPLOYMENT_ENV = "production";
        const approved = await publish(accountant, ready, finalEvidence);
        expect(approved.status).toBe(201);
        expect(approved.body.data).toMatchObject({
          version: expectedVersion + 1,
          approvedByUserId: accountant.user.id,
          settings: ready,
        });
      } finally {
        // Preserve every original row. Append the original terms, rather than
        // mutate or delete policy history on the disposable CI database.
        if (changed) {
          const current = await prisma.businessPolicyVersion.findFirstOrThrow({
            where: { key: "finance" },
            orderBy: { version: "desc" },
          });
          await prisma.businessPolicyVersion.create({
            data: {
              key: "finance",
              version: current.version + 1,
              approvalStatus: "APPROVED",
              source: "Synthetic fixture restoration after statutory acceptance",
              sourceQuestion: "Q7-Q8",
              approvedByUserId: director.user.id,
              effectiveAt: new Date(),
              approvalEvidence: "Synthetic isolated test restoration only",
              settings: (baseline?.settings ?? reviewed) as Prisma.InputJsonValue,
            },
          });
        }
      }
    });

    it("rejects transfer and check if the operator session was revoked after the request began", async () => {
      const f = await fixture(),
        transfer = await account(),
        checker = await account();
      await testCapability(transfer.user.id, "REFUND_TRANSFER");
      await testCapability(checker.user.id, "REFUND_CHECK");
      await prisma.session.updateMany({
        where: { id: { in: [transfer.sessionId, checker.sessionId] } },
        data: { revokedAt: new Date() },
      });
      vi.spyOn(objectStorage, "verifyObject").mockResolvedValue(true);
      const actor = (account: typeof transfer) => ({
        userId: account.user.id,
        sessionId: account.sessionId,
        role: account.user.role,
        email: account.user.email,
        mfaRequired: true,
        mfaVerifiedAt: new Date(),
      });
      const context = { requestId: randomUUID(), ipAddress: null, userAgent: null };
      const ticket = issuePaymentEvidenceTicket({
        actorUserId: transfer.user.id,
        paymentId: f.refund.id,
        mimeType: "application/pdf",
        sizeBytes: 1,
        checksumSha256: "a".repeat(64),
      });
      const service = new ManualRefundsService();
      await expect(
        service.recordTransfer(
          actor(transfer),
          f.refund.id,
          {
            bankReference: "synthetic-reference",
            transferredAt: (
              await prisma.$transaction((tx) => databaseClock(tx))
            ).toISOString(),
            evidenceToken: ticket.ticket,
            beneficiary: {
              bankName: "Synthetic bank",
              accountName: "Synthetic recipient",
              accountNumber: "0000000000",
            },
          },
          context,
        ),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        service.check(actor(checker), f.refund.id, true, "Synthetic check", context),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(
        await prisma.refund.findUniqueOrThrow({ where: { id: f.refund.id } }),
      ).toMatchObject({
        status: "REQUESTED",
        transferredByUserId: null,
        checkedByUserId: null,
      });
    });
    it(
      "limits queue discovery by active grant and stage, validates paging, and excludes private evidence",
      { timeout: 30000 },
      async () => {
        const f = await fixture(),
          approver = await account(),
          transfer = await account(),
          checker = await account();
        expect((await request(app).get("/api/v1/staff/refunds")).status).toBe(401);
        for (const actor of [f.customer, approver, f.requester])
          expect((await get(actor)).status).toBe(403);
        const unassured = await account("STAFF", false);
        await testCapability(unassured.user.id, "REFUND_APPROVE");
        expect((await get(unassured)).status).toBe(403);
        await testCapability(approver.user.id, "REFUND_APPROVE");
        await testRefundAuthority(approver.user.id);
        await testCapability(transfer.user.id, "REFUND_TRANSFER");
        await testCapability(checker.user.id, "REFUND_CHECK");
        for (const query of [
          "?limit=0",
          "?cursor=invalid",
          "?status=UNKNOWN",
          "?secret=true",
        ])
          expect((await get(approver, query)).status).toBe(422);
        const list = await get(approver, "?limit=1&status=REQUESTED");
        expect(list.status).toBe(200);
        expect(list.body.data.items).toHaveLength(1);
        expect(
          refundQueueRecordSchema.strict().safeParse(list.body.data.items[0]).success,
        ).toBe(true);
        expect(list.body.data.items[0].id).toBe(f.refund.id);
        const ownTransfer = await get(transfer);
        expect(
          ownTransfer.body.data.items.some((r: { id: string }) => r.id === f.refund.id),
        ).toBe(false);
        const ownChecker = await get(checker);
        expect(
          ownChecker.body.data.items.some((r: { id: string }) => r.id === f.refund.id),
        ).toBe(false);
        const approved = await post(approver, `${f.refund.id}/decision`, {
          decision: "APPROVED",
        });
        expect(approved.status).toBe(200);
        expect(approved.body.data.status).toBe("NEEDS_ATTENTION");
        expect(
          await prisma.refund.findUniqueOrThrow({ where: { id: f.refund.id } }),
        ).toMatchObject({
          status: "NEEDS_ATTENTION",
          providerStatus: "OFFLINE_PROCESSING_REQUIRED",
          approvedByUserId: approver.user.id,
        });
        expect(
          refundCurrentRecordSchema.strict().safeParse(approved.body.data).success,
        ).toBe(true);
        const transfers = await get(transfer);
        expect(
          transfers.body.data.items.some((r: { id: string }) => r.id === f.refund.id),
        ).toBe(true);
        const approvals = await get(approver, "?status=NEEDS_ATTENTION");
        expect(
          approvals.body.data.items.some((r: { id: string }) => r.id === f.refund.id),
        ).toBe(true);
        await prisma.userCapability.updateMany({
          where: { userId: transfer.user.id },
          data: { revokedAt: new Date() },
        });
        expect((await get(transfer)).status).toBe(403);
        expect(
          await prisma.auditLog.count({
            where: { userId: approver.user.id, action: "READ", entityType: "REFUND" },
          }),
        ).toBeGreaterThan(0);
      },
    );
    it(
      "requires separate approval, transfer and checking with private verified evidence and one ledger entry",
      { timeout: 30000 },
      async () => {
        const f = await fixture(),
          approver = await account(),
          transfer = await account(),
          checker = await account();
        await testCapability(f.requester.user.id, "REFUND_APPROVE");
        await testCapability(approver.user.id, "REFUND_APPROVE");
        await testRefundAuthority(approver.user.id);
        await testCapability(transfer.user.id, "REFUND_TRANSFER");
        await testCapability(checker.user.id, "REFUND_CHECK");
        expect(
          (await post(f.requester, `${f.refund.id}/decision`, { decision: "APPROVED" }))
            .status,
        ).toBe(409);
        expect(
          (
            await post(
              { ...approver, headers: { ...approver.headers, "X-CSRF-Token": "wrong" } },
              `${f.refund.id}/decision`,
              { decision: "APPROVED" },
            )
          ).status,
        ).toBe(403);
        expect(
          (await post(approver, `${f.refund.id}/decision`, { decision: "APPROVED" }))
            .status,
        ).toBe(200);
        const checked = {
          accepted: true,
          note: "Synthetic independently checked transfer and recipient",
          evidenceChecked: true,
        };
        expect((await post(checker, `${f.refund.id}/check`, checked)).status).toBe(409);
        const uploadMock = vi.spyOn(objectStorage, "createUpload").mockResolvedValue({
          method: "PUT",
          url: "https://private.example.test/upload",
          expiresAt: new Date(Date.now() + 60000),
          headers: {},
        });
        const verify = vi.spyOn(objectStorage, "verifyObject").mockResolvedValue(false);
        vi.spyOn(objectStorage, "createDownload").mockResolvedValue(
          "https://private.example.test/evidence",
        );
        const metadata = {
          mimeType: "application/pdf",
          sizeBytes: 20,
          checksumSha256: "a".repeat(64),
        };
        expect(
          (
            await post(transfer, `${f.refund.id}/evidence-upload`, {
              ...metadata,
              sizeBytes: 0,
            })
          ).status,
        ).toBe(422);
        const upload = await post(transfer, `${f.refund.id}/evidence-upload`, metadata);
        expect(upload.status).toBe(200);
        expect(uploadMock).toHaveBeenCalledTimes(1);
        const body = {
          bankReference: `SYNTHETIC-${randomUUID()}`,
          transferredAt: (
            await prisma.$transaction((tx) => databaseClock(tx))
          ).toISOString(),
          evidenceToken: upload.body.data.evidenceToken,
          beneficiary: {
            bankName: "Synthetic bank",
            accountName: "Synthetic customer",
            accountNumber: "0123456789",
          },
        };
        expect((await post(transfer, `${f.refund.id}/transfer`, body)).status).toBe(409);
        verify.mockResolvedValue(true);
        const saved = await post(transfer, `${f.refund.id}/transfer`, body);
        expect(saved.status, JSON.stringify(saved.body)).toBe(200);
        expect(saved.body.data).toMatchObject({
          id: f.refund.id,
          status: "PROCESSING",
          transferredAt: body.transferredAt,
          transferredByUserId: transfer.user.id,
          bankReference: body.bankReference,
        });
        expect(JSON.stringify(saved.body.data)).not.toContain(
          body.beneficiary.accountNumber,
        );
        expect((await post(transfer, `${f.refund.id}/transfer`, body)).status).toBe(200);
        expect(
          (
            await post(transfer, `${f.refund.id}/transfer`, {
              ...body,
              beneficiary: { ...body.beneficiary, accountNumber: "9876543210" },
            })
          ).status,
        ).toBe(409);
        const replacement = await post(
          transfer,
          `${f.refund.id}/evidence-upload`,
          metadata,
        );
        expect(
          (
            await post(transfer, `${f.refund.id}/transfer`, {
              ...body,
              evidenceToken: replacement.body.data.evidenceToken,
            })
          ).status,
        ).toBe(409);
        const checkQueue = await get(checker);
        const item = checkQueue.body.data.items.find(
          (r: { id: string }) => r.id === f.refund.id,
        );
        expect(refundQueueRecordSchema.strict().safeParse(item).success).toBe(true);
        expect(JSON.stringify(item)).not.toContain(body.beneficiary.accountNumber);
        expect((await post(transfer, `${f.refund.id}/evidence-access`, {})).status).toBe(
          403,
        );
        const access = await post(checker, `${f.refund.id}/evidence-access`, {});
        expect(access.status).toBe(200);
        expect(access.body.data).toMatchObject({
          id: f.refund.id,
          amountKobo: "20000",
          beneficiary: body.beneficiary,
          bankReference: body.bankReference,
          transferredAt: body.transferredAt,
        });
        await testCapability(transfer.user.id, "REFUND_CHECK");
        expect((await post(transfer, `${f.refund.id}/check`, checked)).status).toBe(409);
        expect(
          (
            await post(checker, `${f.refund.id}/check`, {
              ...checked,
              evidenceChecked: false,
            })
          ).status,
        ).toBe(422);
        const results = await Promise.all([
          post(checker, `${f.refund.id}/check`, checked),
          post(checker, `${f.refund.id}/check`, checked),
        ]);
        for (const result of results)
          expect(result.body.data).toMatchObject({
            id: f.refund.id,
            status: "SUCCEEDED",
            checkedByUserId: checker.user.id,
          });
        expect(
          await prisma.paymentLedgerEntry.count({
            where: { refundId: f.refund.id, type: "REFUND" },
          }),
        ).toBe(1);
        const settled = await prisma.refund.findUniqueOrThrow({
          where: { id: f.refund.id },
          select: refundSettlementSelect,
        });
        const proof = verifiedOrderRefundSettlement(f.order.id, f.refund.amountKobo, [
          settled,
        ]);
        expect(proof.amountKobo).toBe(f.refund.amountKobo.toString());
        expect(proof.refunds).toHaveLength(1);
        expect(JSON.stringify(proof)).not.toContain(body.bankReference);
        expect(await prisma.order.findUnique({ where: { id: f.order.id } })).toEqual(
          f.order,
        );
      },
    );
  },
);
