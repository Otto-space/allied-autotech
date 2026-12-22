import { randomUUID } from "node:crypto";
import { prisma } from "../../src/config/database.js";
import { assertIsolatedLoopbackDatabase } from "./isolated-database.js";
import { testCapability } from "./owner-policy.js";

/** Synthetic authority configuration only; no real operator privileges are changed. */
export async function testRefundAuthority(approverId: string) {
  await assertIsolatedLoopbackDatabase();
  const director = await prisma.user.create({
    data: {
      email: `refund-director-${randomUUID()}@example.test`,
      passwordHash: "unusable-synthetic-hash",
      role: "ADMIN",
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
    },
  });
  await testCapability(director.id, "REFUND_APPROVE");
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('organization-access', 0))`;
    const key = "refund_authority";
    const prior = await tx.businessPolicyVersion.findFirst({
      where: { key },
      orderBy: { version: "desc" },
    });
    return tx.businessPolicyVersion.create({
      data: {
        key,
        version: (prior?.version ?? 0) + 1,
        approvalStatus: "APPROVED",
        source: "Synthetic isolated refund fixture, not management approval",
        sourceQuestion: "Q4",
        approvedByUserId: director.id,
        approvalEvidence: "Synthetic isolated test fixture",
        effectiveAt: await tx.$queryRaw<
          { now: Date }[]
        >`SELECT clock_timestamp() AS now`.then((rows) => rows[0]!.now),
        settings: {
          operationsSupervisorUserId: approverId,
          managingDirectorUserId: director.id,
          supervisorLimitKobo: "10000000",
        },
      },
    });
  });
}
