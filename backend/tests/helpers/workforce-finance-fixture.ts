import { randomUUID } from "node:crypto";
import { prisma } from "../../src/config/database.js";
import { assertRestrictedApplicationConnection } from "./database-safety-connection.js";
import { testOwner } from "./owner.js";
import {
  workforceTemplates,
  currentWorkforceTemplateVersion,
} from "../../src/modules/organization/workforce-catalogue.js";

export async function provisionWorkforceFinanceFixture() {
  const e = process.env;
  if (
    e.NODE_ENV !== "test" ||
    e.DEPLOYMENT_ENV !== "local" ||
    e.RUN_DATABASE_TESTS !== "true" ||
    e.RUN_WORKFORCE_FINANCE_TESTS !== "true" ||
    e.DB_HOST !== "127.0.0.1" ||
    e.DB_PORT !== "5432" ||
    e.DB_NAME !== e.TEST_DB_NAME ||
    !/^aat_reconciliation_[0-9]{8}_[0-9]{6}_[a-f0-9]{8}_test$/.test(e.DB_NAME ?? "")
  )
    throw new Error(
      "Workforce finance fixtures require explicit isolated local acceptance.",
    );
  await assertRestrictedApplicationConnection(prisma);
  if (
    (await prisma.payment.count()) ||
    (await prisma.order.count()) ||
    (await prisma.booking.count())
  )
    throw new Error(
      "Workforce finance baseline must be empty; existing records were retained.",
    );
  const owner = await testOwner("unusable-workforce-finance-owner");
  const branches = [];
  for (let n = 0; n < 2; n++)
    branches.push(
      await prisma.branch.create({
        data: {
          code: `WF-${randomUUID().slice(0, 8)}`,
          name: `Synthetic finance branch ${n}`,
          address: "Synthetic isolated address",
          city: "Test",
          state: "Test",
        },
      }),
    );
  const users: { userId: string }[] = [];
  const otherTemplates = [
    "OPERATIONS",
    "CUSTOMER_SERVICE",
    "SALES_SUPERVISOR",
    "SALES_CASHIER",
    "WORKSHOP_LEAD",
    "ELECTRICAL_TECHNICIAN",
    "MECHANICAL_TECHNICIAN",
  ] as const;
  for (let n = 0; n < 11; n++) {
    const user = await prisma.user.create({
      data: {
        email: `wf-finance-${randomUUID()}@example.test`,
        passwordHash: "unusable-synthetic-only",
        role: "STAFF",
        status: n === 9 ? "SUSPENDED" : "ACTIVE",
        emailVerifiedAt: new Date(),
        staffProfile: {
          create: { firstName: "Synthetic", lastName: `Finance actor ${n}` },
        },
      },
    });
    users.push({ userId: user.id });
    const template = n === 4 ? "ACCOUNTANT" : otherTemplates[n % otherTemplates.length]!;
    await prisma.workforceAccess.create({
      data: {
        userId: user.id,
        position: template,
        updatedByUserId: owner.id,
        delegationPolicyVersion: currentWorkforceTemplateVersion,
      },
    });
    await prisma.workforceAssignment.create({
      data: {
        userId: user.id,
        template,
        templateVersion: currentWorkforceTemplateVersion,
        branchId: branches[0]!.id,
        scope: workforceTemplates[template].scope,
        startsAt: new Date(Date.now() - 60000),
        reason: "Synthetic finance boundary fixture",
        assignedByUserId: owner.id,
      },
    });
  }
  const customer = await prisma.user.create({
    data: {
      email: `wf-customer-${randomUUID()}@example.test`,
      passwordHash: "unusable-synthetic-only",
      role: "CUSTOMER",
      emailVerifiedAt: new Date(),
      profile: {
        create: {
          firstName: "Synthetic",
          lastName: "Finance customer",
          phone: "+2348000000000",
        },
      },
    },
    include: { profile: true },
  });
  const owned: string[] = [];
  for (let n = 0; n < 34; n++)
    owned.push(
      (
        await prisma.order.create({
          data: {
            customerId: customer.profile!.id,
            branchId: branches[n === 33 ? 1 : 0]!.id,
            orderNumber: `WF-${randomUUID()}`,
            subtotalKobo: 2750050n,
            totalKobo: 2750050n,
            customerName: "Synthetic finance customer",
            customerEmail: customer.email,
            customerPhone: "+2348000000000",
          },
        })
      ).id,
    );
  const service = await prisma.service.create({
    data: {
      name: "Synthetic finance service",
      slug: `wf-${randomUUID()}`,
      priceKobo: 10000n,
    },
  });
  const bookingIds: string[] = [];
  for (let n = 0; n < 3; n++)
    bookingIds.push(
      (
        await prisma.booking.create({
          data: {
            customerId: customer.profile!.id,
            branchId: branches[n === 2 ? 1 : 0]!.id,
            serviceId: service.id,
            scheduledAt: new Date("2040-01-01T08:00:00Z"),
          },
        })
      ).id,
    );
  return {
    users,
    orders: { owned },
    jobs: { ownIds: bookingIds.slice(0, 2), foreignId: bookingIds[2]! },
  };
}
