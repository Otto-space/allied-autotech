import { additionalInvoiceQuoteSelect } from "./service-invoice-context.js";
import { prisma } from "../../config/database.js";
import { env } from "../../config/env.js";
import { newFinancialReportingScope } from "../organization/financial-reporting-scope.js";
import { z } from "zod";
import { servicePaymentReadSelect } from "./service-payment-summary.js";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import type {
  CustomerInvoiceListQuery,
  StaffInvoiceListQuery,
  InvoiceSourceListQuery,
} from "./billing.schemas.js";
type DatabaseClient = PrismaClient | Prisma.TransactionClient;
export const invoiceableVehicleStatuses = [
  "PAYMENT_PENDING",
  "RESERVED",
  "PARTIALLY_PAID",
  "PAID",
  "HANDOVER_PENDING",
  "COMPLETED",
] as const;
const branchSelect = { id: true, code: true, name: true } as const;
const literalPattern = (value: string) => value.replace(/[\\%_]/g, "\\$&");
export const invoiceSelect = {
  additionalQuote: { select: additionalInvoiceQuoteSelect },
  id: true,
  invoiceNumber: true,
  statutoryInvoiceNumber: true,
  statutorySequenceAllocatedAt: true,
  supplyAt: true,
  supplyEventBasis: true,
  currency: true,
  subtotalKobo: true,
  taxKobo: true,
  depositCreditKobo: true,
  totalKobo: true,
  documentSnapshot: true,
  status: true,
  version: true,
  issuedAt: true,
  dueAt: true,
  paidAt: true,
  voidedAt: true,
  createdAt: true,
  updatedAt: true,
  order: {
    select: {
      id: true,
      orderNumber: true,
      status: true,
      branch: { select: { id: true, code: true, name: true } },
    },
  },
  booking: {
    select: {
      id: true,
      status: true,
      completedAt: true,
      branch: { select: { id: true, code: true, name: true } },
    },
  },
  vehicleTransaction: {
    select: {
      id: true,
      transactionNumber: true,
      status: true,
      vehicleListing: {
        select: { branch: { select: { id: true, code: true, name: true } } },
      },
    },
  },
  payments: {
    select: {
      id: true,
      paymentNumber: true,
      currency: true,
      succeededAt: true,
      ...servicePaymentReadSelect,
    },
    orderBy: { createdAt: "desc" as const },
  },
} satisfies Prisma.InvoiceSelect;

export class BillingRepository {
  constructor(private readonly database: PrismaClient = prisma) {}
  customerProfile(userId: string, client: DatabaseClient = this.database) {
    return client.customerProfile.findUnique({ where: { userId }, select: { id: true } });
  }
  staffBranch(userId: string, client: DatabaseClient = this.database) {
    return client.staffProfile.findUnique({
      where: { userId },
      select: { branchId: true, branch: { select: { isActive: true } } },
    });
  }
  listCustomer(customerId: string, query: CustomerInvoiceListQuery) {
    return this.database.invoice.findMany({
      where: { customerId, status: query.status ?? { not: "DRAFT" } },
      select: invoiceSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
      ...(query.cursor === undefined ? {} : { cursor: { id: query.cursor }, skip: 1 }),
    });
  }
  listStaff(query: StaffInvoiceListQuery, allowedBranchId: string | null) {
    const branchId = allowedBranchId ?? query.branchId;
    return this.database.invoice.findMany({
      where: {
        ...(query.status === undefined ? {} : { status: query.status }),
        ...(query.customerId === undefined ? {} : { customerId: query.customerId }),
        ...(query.invoiceNumber === undefined
          ? {}
          : { invoiceNumber: query.invoiceNumber }),
        ...(query.sourceType === "ORDER"
          ? { orderId: query.sourceId ?? { not: null } }
          : query.sourceType === "BOOKING"
            ? { bookingId: query.sourceId ?? { not: null } }
            : query.sourceType === "SERVICE_ADDITION"
              ? { additionalQuoteId: query.sourceId ?? { not: null } }
              : query.sourceType === "VEHICLE_TRANSACTION"
                ? { vehicleTransactionId: query.sourceId ?? { not: null } }
                : {}),
        ...(branchId === undefined || branchId === null
          ? {}
          : {
              OR: [
                { order: { branchId } },
                { booking: { branchId } },
                { additionalQuote: { booking: { branchId } } },
                { vehicleTransaction: { vehicleListing: { branchId } } },
              ],
            }),
      },
      select: invoiceSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
      ...(query.cursor === undefined ? {} : { cursor: { id: query.cursor }, skip: 1 }),
    });
  }
  invoice(id: string, client: DatabaseClient = this.database) {
    return client.invoice.findUnique({ where: { id }, select: invoiceSelect });
  }
  async invoiceSources(query: InvoiceSourceListQuery) {
    const pagination = {
      orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    };
    const exact =
      query.search && z.uuid().safeParse(query.search).success ? query.search : undefined;
    if (query.sourceId && exact && query.sourceId.toLowerCase() !== exact.toLowerCase())
      return [];
    const reference = query.sourceId ?? exact;
    const text =
      query.search && !exact
        ? { startsWith: literalPattern(query.search), mode: "insensitive" as const }
        : undefined;
    if (query.sourceType === "SERVICE_ADDITION") {
      const rows = await this.database.serviceQuote.findMany({
        where: {
          status: "ACCEPTED",
          acceptedAdditionalContext: { not: Prisma.DbNull },
          originalInvoice: {
            status: { in: ["ISSUED", "PAID"] },
            documentSnapshot: { path: ["servicePaymentPlan", "version"], equals: 1 },
          },
          booking: {
            status: { notIn: ["CANCELLED", "COMPLETED"] },
            OR: [
              { workOrder: null },
              { workOrder: { status: { not: "COMPLETED" }, completedAt: null } },
            ],
          },
          supplementalInvoice: null,
          ...(reference ? { id: reference } : {}),
          ...(text ? { quoteNumber: text } : {}),
        },
        select: {
          id: true,
          quoteNumber: true,
          amendmentReason: true,
          createdAt: true,
          updatedAt: true,
          originalInvoice: { select: { invoiceNumber: true } },
          booking: { select: { branch: { select: branchSelect } } },
        },
        ...pagination,
      });
      return rows.map((row) => ({
        id: row.id,
        sourceType: query.sourceType,
        reference: row.quoteNumber,
        label: `${row.quoteNumber} ? Additional work for ${row.originalInvoice!.invoiceNumber} ? ${row.amendmentReason}`,
        branch: row.booking.branch,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      }));
    }
    if (query.sourceType === "ORDER") {
      const rows = await this.database.order.findMany({
        where: {
          status: { not: "CANCELLED" },
          invoice: null,
          ...(reference ? { id: reference } : {}),
          ...(text ? { orderNumber: text } : {}),
        },
        select: {
          id: true,
          orderNumber: true,
          createdAt: true,
          updatedAt: true,
          branch: { select: branchSelect },
        },
        ...pagination,
      });
      return rows.map((r) => ({
        id: r.id,
        sourceType: query.sourceType,
        reference: r.orderNumber,
        label: `${r.orderNumber} · ${r.branch?.name ?? "Unassigned branch"}`,
        branch: r.branch,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }));
    }
    if (query.sourceType === "BOOKING") {
      const rows = await this.database.booking.findMany({
        where: {
          status: { not: "CANCELLED" },
          quotes: { some: { status: "ACCEPTED", originalInvoiceId: null } },
          invoice: null,
          ...(reference ? { id: reference } : {}),
          ...(text ? { service: { name: text } } : {}),
        },
        select: {
          id: true,
          createdAt: true,
          updatedAt: true,
          service: { select: { name: true } },
          branch: { select: branchSelect },
        },
        ...pagination,
      });
      return rows.map((r) => ({
        id: r.id,
        sourceType: query.sourceType,
        reference: r.id,
        label: `${r.service?.name ?? "Vehicle concern"} · ${r.branch?.name ?? "Unassigned branch"} · ${r.id}`,
        branch: r.branch,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }));
    }
    const rows = await this.database.vehicleTransaction.findMany({
      where: {
        customerId: { not: null },
        agreedPriceKobo: { not: null },
        status: { in: [...invoiceableVehicleStatuses] },
        invoice: null,
        ...(reference ? { id: reference } : {}),
        ...(text
          ? { OR: [{ transactionNumber: text }, { vehicleListing: { title: text } }] }
          : {}),
      },
      select: {
        id: true,
        transactionNumber: true,
        createdAt: true,
        updatedAt: true,
        vehicleListing: { select: { title: true, branch: { select: branchSelect } } },
      },
      ...pagination,
    });
    return rows.map((r) => ({
      id: r.id,
      sourceType: query.sourceType,
      reference: r.transactionNumber,
      label: `${r.transactionNumber} · ${r.vehicleListing.title}`,
      branch: r.vehicleListing.branch,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  }
  ownedInvoice(id: string, customerId: string) {
    return this.database.invoice.findFirst({
      where: { id, customerId, status: { not: "DRAFT" } },
      select: invoiceSelect,
    });
  }
  async lockInvoice(id: string, client: Prisma.TransactionClient) {
    const rows = await client.$queryRaw<
      Array<{ id: string }>
    >`SELECT "id" FROM "Invoice" WHERE "id" = ${id}::uuid FOR UPDATE`;
    return rows.length === 0 ? null : this.invoice(id, client);
  }
  orderSource(id: string, client: DatabaseClient) {
    return client.order.findUnique({
      where: { id },
      select: {
        id: true,
        customerId: true,
        guestId: true,
        branchId: true,
        status: true,
        currency: true,
        totalKobo: true,
        taxKobo: true,
        invoice: { select: { id: true } },
      },
    });
  }
  bookingSource(id: string, client: DatabaseClient) {
    return client.booking.findUnique({
      where: { id },
      select: {
        id: true,
        customerId: true,
        branchId: true,
        status: true,
        bookingSlotId: true,
        depositPolicyVersion: true,
        depositBaseKobo: true,
        depositBasisPoints: true,
        depositAmountKobo: true,
        depositPaidAt: true,
        depositForfeitedAt: true,
        invoice: { select: { id: true } },
        depositPayment: {
          select: {
            status: true,
            settledAttempt: {
              select: {
                refunds: { select: { amountKobo: true, status: true } },
              },
            },
          },
        },
        quotes: {
          where: { status: "ACCEPTED", originalInvoiceId: null },
          orderBy: { version: "desc" },
          select: { subtotalKobo: true, taxKobo: true, totalKobo: true, currency: true },
          take: 1,
        },
      },
    });
  }
  vehicleSource(id: string, client: DatabaseClient) {
    return client.vehicleTransaction.findUnique({
      where: { id },
      select: {
        id: true,
        customerId: true,
        status: true,
        agreedPriceKobo: true,
        currency: true,
        invoice: { select: { id: true } },
        vehicleListing: { select: { branchId: true } },
      },
    });
  }
  create(data: Prisma.InvoiceUncheckedCreateInput, client: DatabaseClient) {
    return client.invoice.create({
      data: { ...data, reportingScope: newFinancialReportingScope(env.DEPLOYMENT_ENV) },
      select: invoiceSelect,
    });
  }
  transition(
    id: string,
    expectedVersion: number,
    from: Array<"DRAFT" | "ISSUED">,
    data: Prisma.InvoiceUpdateManyMutationInput,
    client: DatabaseClient,
  ) {
    return client.invoice.updateMany({
      where: { id, version: expectedVersion, status: { in: from } },
      data: { ...data, version: { increment: 1 } },
    });
  }
}
