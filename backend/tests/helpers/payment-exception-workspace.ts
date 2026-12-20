import { randomUUID } from "node:crypto";
import { prisma } from "../../src/config/database.js";
import { testOwner } from "./owner.js";
import { assertRestrictedApplicationConnection } from "./database-safety-connection.js";

export async function provisionPaymentExceptionWorkspace() {
  return provisionInspectionActors("RUN_PAYMENT_EXCEPTION_TESTS");
}

export async function provisionRefundInspectionWorkspace() {
  return provisionInspectionActors("RUN_REFUND_INSPECTION_TESTS");
}

async function provisionInspectionActors(
  flag: "RUN_PAYMENT_EXCEPTION_TESTS" | "RUN_REFUND_INSPECTION_TESTS",
) {
  const e = process.env;
  if (
    e.NODE_ENV !== "test" ||
    e.DEPLOYMENT_ENV !== "local" ||
    e.RUN_DATABASE_TESTS !== "true" ||
    e[flag] !== "true" ||
    e.DB_HOST !== "127.0.0.1" ||
    e.DB_PORT !== "5432" ||
    e.DB_NAME !== e.TEST_DB_NAME ||
    !/^aat_reconciliation_[0-9]{8}_[0-9]{6}_[a-f0-9]{8}_test$/.test(e.DB_NAME ?? "")
  )
    throw new Error(
      "Payment exception fixtures require explicit isolated local acceptance.",
    );
  await assertRestrictedApplicationConnection(prisma);
  const owner = await testOwner("unusable-synthetic-exception-owner");
  const account = (role: "ADMIN" | "STAFF" | "CUSTOMER") =>
    prisma.user.create({
      data: {
        email: `exception-${randomUUID()}@example.test`,
        passwordHash: "unusable-synthetic-only",
        role,
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        ...(role === "CUSTOMER"
          ? {
              profile: {
                create: {
                  firstName: "Synthetic",
                  lastName: "Exception customer",
                  phone: "+2348000000000",
                },
              },
            }
          : {
              staffProfile: {
                create: { firstName: "Synthetic", lastName: "Exception actor" },
              },
            }),
      },
      include: { profile: true },
    });
  const admin = await account("ADMIN");
  const staff = await account("STAFF");
  await prisma.userCapability.create({
    data: { userId: staff.id, capability: "REFUND_APPROVE", grantedByUserId: owner.id },
  });
  const customer = await account("CUSTOMER");
  const branch = await prisma.branch.create({
    data: {
      code: `EX-${randomUUID().slice(0, 8)}`,
      name: "Synthetic exception branch",
      address: "Synthetic isolated test address",
      city: "Test",
      state: "Test",
    },
  });
  const order = await prisma.order.create({
    data: {
      customerId: customer.profile!.id,
      branchId: branch.id,
      orderNumber: `EX-${randomUUID()}`,
      subtotalKobo: 10000n,
      totalKobo: 10000n,
      customerName: "Synthetic exception customer",
      customerEmail: customer.email,
      customerPhone: "+2348000000000",
    },
  });
  const payment = await prisma.payment.create({
    data: {
      customerId: customer.profile!.id,
      orderId: order.id,
      paymentNumber: `EX-${randomUUID()}`,
      purpose: "ORDER_PAYMENT",
      amountKobo: 10000n,
      idempotencyKeyHash: randomUUID().replaceAll("-", "").repeat(2),
    },
  });
  return {
    owner: owner.id,
    admin: admin.id,
    staff: staff.id,
    customer: customer.id,
    customerId: customer.profile!.id,
    branchId: branch.id,
    paymentId: payment.id,
  };
}
