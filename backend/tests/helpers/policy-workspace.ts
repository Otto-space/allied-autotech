import { randomUUID } from "node:crypto";
import { prisma } from "../../src/config/database.js";
import { testOwner } from "./owner.js";
import { assertRestrictedApplicationConnection } from "./database-safety-connection.js";

/** Explicit synthetic actors for policy-only acceptance, never application setup. */
export async function provisionPolicyWorkspace() {
  if (
    process.env.NODE_ENV !== "test" ||
    process.env.DEPLOYMENT_ENV !== "local" ||
    process.env.DB_HOST !== "127.0.0.1" ||
    process.env.DB_PORT !== "5432" ||
    process.env.RUN_DATABASE_TESTS !== "true" ||
    process.env.RUN_POLICY_WORKSPACE_TESTS !== "true" ||
    process.env.DB_NAME !== process.env.TEST_DB_NAME ||
    !/^aat_reconciliation_[0-9]{8}_[0-9]{6}_[a-f0-9]{8}_test$/.test(
      process.env.DB_NAME ?? "",
    )
  )
    throw new Error("Policy fixtures require explicit isolated local policy acceptance.");
  await assertRestrictedApplicationConnection(prisma);
  const owner = await testOwner("unusable-synthetic-policy-owner");
  const admin = await prisma.user.create({
    data: {
      email: `policy-admin-${randomUUID()}@example.test`,
      passwordHash: "unusable-synthetic-only",
      role: "ADMIN",
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
      staffProfile: { create: { firstName: "Synthetic", lastName: "Policy admin" } },
    },
  });
  const customer = await prisma.user.create({
    data: {
      email: `policy-customer-${randomUUID()}@example.test`,
      passwordHash: "unusable-synthetic-only",
      role: "CUSTOMER",
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
      profile: {
        create: {
          firstName: "Synthetic",
          lastName: "Policy customer",
          phone: "+2348000000000",
        },
      },
    },
  });
  return { owner: owner.id, admin: admin.id, adminId: admin.id, customer: customer.id };
}
