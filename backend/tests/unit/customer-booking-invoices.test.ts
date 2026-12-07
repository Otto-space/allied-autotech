import { expect, it, vi } from "vitest";
import type { PrismaClient } from "../../src/generated/prisma/client.js";
import { ServiceOperationsRepository } from "../../src/modules/service-operations/service-operations.repository.js";
import { ServiceOperationsService } from "../../src/modules/service-operations/service-operations.service.js";

it("requests issued original and supplemental invoices for the booking owner", async () => {
  const findMany = vi.fn().mockResolvedValue([]);
  const database = { invoice: { findMany } } as unknown as PrismaClient;
  await new ServiceOperationsRepository(database).issuedBookingInvoices(
    "booking",
    "customer",
  );
  expect(findMany).toHaveBeenCalledWith({
    where: {
      customerId: "customer",
      issuedAt: { not: null },
      status: { in: ["ISSUED", "PAID"] },
      OR: [
        { bookingId: "booking" },
        { additionalQuote: { is: { bookingId: "booking" } } },
      ],
    },
    select: { id: true, invoiceNumber: true },
    orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
  });
});

it("rejects another customer's booking before reading invoice references", async () => {
  vi.spyOn(
    ServiceOperationsRepository.prototype,
    "customerProfile",
  ).mockResolvedValueOnce({ id: "customer" } as never);
  vi.spyOn(
    ServiceOperationsRepository.prototype,
    "customerBooking",
  ).mockResolvedValueOnce({ id: "booking", customerId: "other-customer" } as never);
  const findMany = vi.fn();
  try {
    const service = new ServiceOperationsService({
      invoice: { findMany },
    } as unknown as PrismaClient);
    await expect(
      service.customerBooking(
        {
          userId: "user",
          sessionId: "session",
          email: "user@example.test",
          role: "CUSTOMER",
          mfaRequired: false,
          mfaVerifiedAt: null,
        },
        "booking",
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(findMany).not.toHaveBeenCalled();
  } finally {
    vi.restoreAllMocks();
  }
});
