import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "../../src/common/contracts/actor.js";
import { PaymentsService } from "../../src/modules/payments/payments.service.js";

const actor: AuthenticatedActor = {
  userId: randomUUID(),
  sessionId: randomUUID(),
  role: "ADMIN",
  email: "approver@example.test",
  mfaRequired: true,
  mfaVerifiedAt: new Date(),
};
const directorId = randomUUID();
const authorityPolicy = {
  id: randomUUID(),
  version: 1,
  approvalStatus: "APPROVED",
  approvalEvidence: "Synthetic unit test only",
  settings: {
    operationsSupervisorUserId: actor.userId,
    managingDirectorUserId: directorId,
    supervisorLimitKobo: "10000000",
  },
};
const context = { requestId: randomUUID(), ipAddress: null, userAgent: null };
const recordedAt = new Date("2026-11-02T12:00:00.000Z");

function refundWorkspace(
  provider: "MANUAL" | "PAYSTACK",
  gatewayTransactionId: string | null,
  sessionCurrent = true,
) {
  const id = randomUUID();
  let record = {
    id,
    requestedByUserId: randomUUID(),
    paymentAttemptId: randomUUID(),
    paymentAttempt: { provider, gatewayTransactionId, paymentId: randomUUID() },
    currency: "NGN",
    amountKobo: 20_000n,
    status: "REQUESTED",
    providerStatus: null as string | null,
    approvedByUserId: null as string | null,
    approvedAt: null as Date | null,
  };
  const authorization = {
    user: {
      findUnique: vi.fn().mockResolvedValue({
        role: "ADMIN",
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        passwordHash: "synthetic-hash",
      }),
    },
    userCapability: { findFirst: vi.fn().mockResolvedValue({ id: randomUUID() }) },
  };
  const transaction = {
    ...authorization,
    $executeRaw: vi.fn().mockResolvedValue(0),
    $queryRaw: vi.fn(async (query: TemplateStringsArray) =>
      query.join("?").includes("clock_timestamp()") ? [{ recordedAt }] : [{ id }],
    ),
    session: {
      findFirst: vi
        .fn()
        .mockResolvedValue(sessionCurrent ? { mfaVerifiedAt: new Date() } : null),
    },
    paymentDispute: { count: vi.fn().mockResolvedValue(0) },
    payment: {
      findUnique: vi.fn().mockResolvedValue({
        orderId: randomUUID(),
        invoiceId: null,
        bookingId: null,
        vehicleTransactionId: null,
        currency: "NGN",
      }),
    },
    refund: {
      aggregate: vi.fn().mockResolvedValue({ _sum: { amountKobo: 20_000n } }),
      findUnique: vi.fn(async () => record),
      findUniqueOrThrow: vi.fn(async () => record),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        record = { ...record, ...data } as typeof record;
        return record;
      }),
    },
    businessPolicyVersion: {
      findFirst: vi.fn(async ({ where }: { where: { key: string } }) =>
        where.key === "refund_authority" ? authorityPolicy : null,
      ),
    },
    auditLog: { create: vi.fn().mockResolvedValue({ id: randomUUID() }) },
  };
  const database = {
    ...authorization,
    $transaction: vi.fn(async (run: (tx: typeof transaction) => unknown) =>
      run(transaction),
    ),
    refund: {
      findUniqueOrThrow: vi.fn(async () => record),
      update: vi.fn(() => {
        throw new Error("A post-commit refund update is unsafe");
      }),
    },
  };
  return {
    id,
    database,
    transaction,
    service: new PaymentsService(database as never),
    current: () => record,
  };
}

describe("refund approval publication", () => {
  it("fails closed without an approved authority policy", async () => {
    const { id, service, transaction } = refundWorkspace("PAYSTACK", "captured-id");
    transaction.businessPolicyVersion.findFirst.mockResolvedValue(null);
    await expect(
      service.decideRefund(actor, id, { decision: "APPROVED" }, context),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(transaction.refund.update).not.toHaveBeenCalled();
    expect(transaction.auditLog.create).not.toHaveBeenCalled();
  });
  it.each([
    [10_000_000n, actor.userId, true],
    [10_000_001n, actor.userId, false],
    [10_000_001n, directorId, true],
    [10_000_000n, directorId, false],
    [20_000n, randomUUID(), false],
  ] as const)(
    "enforces cumulative amount %s and designated account %s",
    async (amount, userId, allowed) => {
      const { id, service, transaction } = refundWorkspace("PAYSTACK", "captured-id");
      transaction.refund.aggregate.mockResolvedValue({ _sum: { amountKobo: amount } });
      const decision = service.decideRefund(
        { ...actor, userId },
        id,
        { decision: "APPROVED" },
        context,
      );
      if (allowed) {
        await expect(decision).resolves.toMatchObject({ status: "APPROVED" });
        expect(transaction.refund.update).toHaveBeenCalledOnce();
      } else {
        await expect(decision).rejects.toMatchObject({ statusCode: 403 });
        expect(transaction.refund.update).not.toHaveBeenCalled();
        expect(transaction.auditLog.create).not.toHaveBeenCalled();
      }
    },
  );
  it("denies a revoked approver before reading or changing a refund", async () => {
    const { id, service, transaction, current } = refundWorkspace(
      "PAYSTACK",
      "captured-id",
      false,
    );

    await expect(
      service.decideRefund(actor, id, { decision: "APPROVED" }, context),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 });
    expect(transaction.session.findFirst).toHaveBeenCalledOnce();
    expect(transaction.refund.findUnique).not.toHaveBeenCalled();
    expect(transaction.refund.update).not.toHaveBeenCalled();
    expect(transaction.auditLog.create).not.toHaveBeenCalled();
    expect(current().status).toBe("REQUESTED");
  });

  it("refuses approval without a verified database clock before publishing any change", async () => {
    const { id, transaction, service, current } = refundWorkspace(
      "PAYSTACK",
      "captured-id",
    );
    transaction.$queryRaw.mockImplementation(async (query: TemplateStringsArray) =>
      query.join("?").includes("clock_timestamp()") ? [] : [{ id }],
    );

    await expect(
      service.decideRefund(actor, id, { decision: "APPROVED" }, context),
    ).rejects.toThrow("The authoritative database clock could not be verified");
    expect(transaction.refund.update).not.toHaveBeenCalled();
    expect(transaction.auditLog.create).not.toHaveBeenCalled();
    expect(current().status).toBe("REQUESTED");
  });

  it.each([
    { provider: "MANUAL" as const, gatewayTransactionId: null },
    { provider: "PAYSTACK" as const, gatewayTransactionId: null },
  ])(
    "commits $provider without a provider transaction directly to review",
    async ({ provider, gatewayTransactionId }) => {
      const { id, database, transaction, service, current } = refundWorkspace(
        provider,
        gatewayTransactionId,
      );

      await expect(
        service.decideRefund(actor, id, { decision: "APPROVED" }, context),
      ).resolves.toMatchObject({
        id,
        status: "NEEDS_ATTENTION",
        providerStatus: "OFFLINE_PROCESSING_REQUIRED",
      });
      expect(current()).toMatchObject({
        status: "NEEDS_ATTENTION",
        approvedByUserId: actor.userId,
        approvedAt: recordedAt,
      });
      expect(transaction.refund.update).toHaveBeenCalledOnce();
      expect(transaction.auditLog.create).toHaveBeenCalledOnce();
      expect(database.refund.update).not.toHaveBeenCalled();
    },
  );

  it("keeps a provider-ready refund approved for worker dispatch", async () => {
    const { id, database, service, current } = refundWorkspace("PAYSTACK", "captured-id");

    await expect(
      service.decideRefund(actor, id, { decision: "APPROVED" }, context),
    ).resolves.toMatchObject({ id, status: "APPROVED" });
    expect(current().providerStatus).toBeNull();
    expect(current().approvedAt).toEqual(recordedAt);
    expect(database.refund.update).not.toHaveBeenCalled();
  });
});
