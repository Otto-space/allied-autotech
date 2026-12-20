import { assertAdditionalWorkOpen } from "../service-operations/additional-service-quote.js";
import {
  assertSupplementalInvoiceCurrent,
  lockServiceInvoiceBooking,
} from "./service-invoice-context.js";
import {
  assertFinanceGate,
  assertStatutoryInvoiceGate,
  policySnapshot,
} from "../policies/policies.service.js";
import type { AuthenticatedActor } from "../../common/contracts/actor.js";
import type { RequestSecurityContext } from "../../common/contracts/request-security.js";
import { prisma } from "../../config/database.js";
import { env } from "../../config/env.js";
import { invoiceSnapshotSchema } from "./document.schemas.js";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { appendAuditEvent } from "../audit/audit.service.js";
import {
  invalidInvoiceTransition,
  invoiceConflict,
  invoiceForbidden,
  invoiceNotFound,
  invoiceStale,
} from "./billing.errors.js";
import { assertInvoiceCustomer, assertInvoiceOperator } from "./billing.policy.js";
import { BillingRepository, invoiceableVehicleStatuses } from "./billing.repository.js";
import type {
  CustomerInvoiceListQuery,
  InvoiceCreateInput,
  InvoiceTransitionInput,
  StaffInvoiceListQuery,
  InvoiceSourceListQuery,
} from "./billing.schemas.js";
import { invoiceJsonSafe, invoicePage } from "./billing.types.js";
import {
  assertIssuableInvoiceSnapshot,
  buildInvoiceSnapshot,
} from "./document-snapshot.js";
import { bookingDepositCredit } from "./booking-deposit-credit.js";

const invoiceSeriesPrefix = "INV-S-";
const invoiceSeriesWidth = 16;

async function allocateInvoiceNumber(transaction: Prisma.TransactionClient) {
  // Allocate after validation. The transaction retains this lock through insert
  // and audit, so a rollback does not consume the next reference.
  await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"invoice-series:INV-S"}, 0))`;
  const latest = await transaction.invoice.findFirst({
    where: { invoiceNumber: { startsWith: invoiceSeriesPrefix } },
    orderBy: { invoiceNumber: "desc" },
    select: { invoiceNumber: true },
  });
  const suffix = latest?.invoiceNumber.slice(invoiceSeriesPrefix.length);
  if (suffix !== undefined && !/^\d{16}$/.test(suffix))
    throw invoiceConflict("Invoice number series requires review");
  const next = ((suffix === undefined ? 0n : BigInt(suffix)) + 1n).toString();
  if (next.length > invoiceSeriesWidth)
    throw invoiceConflict("Invoice number series requires review");
  return invoiceSeriesPrefix + next.padStart(invoiceSeriesWidth, "0");
}
async function allocateStatutoryInvoiceNumber(transaction: Prisma.TransactionClient) {
  await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"statutory-invoice-sequence:NG-TAX"}, 0))`;
  const current = await transaction.statutoryInvoiceSequence.findUnique({
    where: { key: "NG-TAX" },
    select: { lastNumber: true },
  });
  if (current && (current.lastNumber < 0n || current.lastNumber >= 9_999_999_999n))
    throw invoiceConflict("Statutory invoice number series requires review");
  const sequence = await transaction.statutoryInvoiceSequence.upsert({
    where: { key: "NG-TAX" },
    create: { key: "NG-TAX", lastNumber: 1n, updatedAt: new Date() },
    update: { lastNumber: { increment: 1n } },
    select: { lastNumber: true },
  });
  return `INV-TAX-${sequence.lastNumber.toString().padStart(10, "0")}`;
}

export class BillingService {
  private readonly repository: BillingRepository;
  constructor(private readonly database: PrismaClient = prisma) {
    this.repository = new BillingRepository(database);
  }
  async customerList(actor: AuthenticatedActor, query: CustomerInvoiceListQuery) {
    assertInvoiceCustomer(actor);
    const profile = await this.repository.customerProfile(actor.userId);
    if (profile === null) throw invoiceNotFound();
    return invoiceJsonSafe(
      invoicePage(await this.repository.listCustomer(profile.id, query), query.limit),
    );
  }
  async customerGet(actor: AuthenticatedActor, id: string) {
    assertInvoiceCustomer(actor);
    const profile = await this.repository.customerProfile(actor.userId);
    if (profile === null) throw invoiceNotFound();
    const invoice = await this.repository.ownedInvoice(id, profile.id);
    if (invoice === null) throw invoiceNotFound();
    return invoiceJsonSafe(invoice);
  }
  async staffList(
    actor: AuthenticatedActor,
    query: StaffInvoiceListQuery,
    context: RequestSecurityContext,
  ) {
    assertInvoiceOperator(actor);
    const branchId = await this.allowedBranch(actor);
    const page = invoicePage(
      await this.repository.listStaff(query, branchId),
      query.limit,
    );
    await this.database.$transaction((tx) =>
      appendAuditEvent(tx, {
        actorUserId: actor.userId,
        action: "READ",
        entityType: "INVOICE",
        entityId: null,
        newValues: { collection: "staff-invoices", resultCount: page.items.length },
        context,
      }),
    );
    return invoiceJsonSafe(page);
  }
  async invoiceSources(
    actor: AuthenticatedActor,
    query: InvoiceSourceListQuery,
    context: RequestSecurityContext,
  ) {
    assertInvoiceOperator(actor);
    const page = invoicePage(await this.repository.invoiceSources(query), query.limit);
    await this.database.$transaction((tx) =>
      appendAuditEvent(tx, {
        actorUserId: actor.userId,
        action: "READ",
        entityType: "INVOICE",
        entityId: null,
        newValues: {
          collection: "invoice-sources",
          sourceType: query.sourceType,
          resultCount: page.items.length,
        },
        context,
      }),
    );
    return invoiceJsonSafe(page);
  }
  async staffGet(actor: AuthenticatedActor, id: string, context: RequestSecurityContext) {
    assertInvoiceOperator(actor);
    const invoice = await this.repository.invoice(id);
    if (invoice === null) throw invoiceNotFound();
    await this.assertBranch(actor, this.branchId(invoice));
    await this.database.$transaction((transaction) =>
      appendAuditEvent(transaction, {
        actorUserId: actor.userId,
        action: "READ",
        entityType: "INVOICE",
        entityId: id,
        newValues: { privilegedRead: true },
        context,
      }),
    );
    return invoiceJsonSafe(invoice);
  }
  async create(
    actor: AuthenticatedActor,
    input: InvoiceCreateInput,
    context: RequestSecurityContext,
  ) {
    assertInvoiceOperator(actor);
    const dueAt = input.dueAt === undefined ? null : new Date(input.dueAt);
    if (dueAt !== null && dueAt <= new Date())
      throw invoiceConflict("Invoice due date must be in the future");
    return this.database.$transaction(async (transaction) => {
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`invoice-source:${input.sourceType}:${input.sourceId}`}, 0))`;
      const finance = await assertFinanceGate(transaction);
      let data: Omit<Prisma.InvoiceUncheckedCreateInput, "invoiceNumber">;
      let branchId: string | null;
      if (input.sourceType === "ORDER") {
        const source = await this.repository.orderSource(input.sourceId, transaction);
        if (source === null || source.status === "CANCELLED") throw invoiceNotFound();
        if (source.invoice !== null)
          throw invoiceConflict("An invoice already exists for this source");
        branchId = source.branchId;
        data = {
          customerId: source.customerId,
          guestId: source.guestId,
          orderId: source.id,
          currency: source.currency,
          subtotalKobo: source.totalKobo - source.taxKobo,
          taxKobo: source.taxKobo,
          totalKobo: source.totalKobo,
          dueAt,
        };
      } else if (input.sourceType === "SERVICE_ADDITION") {
        const reference = await transaction.serviceQuote.findUnique({
          where: { id: input.sourceId },
          select: { bookingId: true },
        });
        if (!reference) throw invoiceNotFound();
        await transaction.$queryRaw`SELECT "id" FROM "Booking" WHERE "id"=${reference.bookingId}::uuid FOR UPDATE`;
        await assertAdditionalWorkOpen(transaction, reference.bookingId);
        const quote = await transaction.serviceQuote.findUnique({
          where: { id: input.sourceId },
          include: {
            booking: true,
            originalInvoice: true,
            supplementalInvoice: { select: { id: true } },
          },
        });
        if (
          !quote ||
          quote.status !== "ACCEPTED" ||
          !quote.originalInvoice ||
          !quote.acceptedAdditionalContext ||
          quote.booking.status === "CANCELLED"
        )
          throw invoiceNotFound();
        if (quote.supplementalInvoice)
          throw invoiceConflict("An invoice already exists for this accepted addition");
        branchId = quote.booking.branchId;
        data = {
          customerId: quote.booking.customerId,
          additionalQuoteId: quote.id,
          currency: quote.currency,
          subtotalKobo: quote.subtotalKobo,
          taxKobo: quote.taxKobo,
          totalKobo: quote.totalKobo,
          depositCreditKobo: 0n,
          dueAt,
        };
      } else if (input.sourceType === "BOOKING") {
        // Deposit settlement takes this advisory lock before locking Booking.
        // Serialize invoice creation with settlement so a paid deposit cannot
        // be omitted by a concurrent invoice snapshot.
        await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`booking-deposit:${input.sourceId}`}, 0))`;
        await transaction.$queryRaw`SELECT "id" FROM "Booking" WHERE "id" = ${input.sourceId}::uuid FOR UPDATE`;
        const source = await this.repository.bookingSource(input.sourceId, transaction);
        const quote = source?.quotes[0];
        if (source === null || quote === undefined || source.status === "CANCELLED")
          throw invoiceNotFound();
        if (source.invoice !== null)
          throw invoiceConflict("An invoice already exists for this source");
        const refunds = source.depositPayment?.settledAttempt?.refunds ?? [];
        if (
          refunds.some((refund) =>
            [
              "REQUESTED",
              "APPROVED",
              "PENDING",
              "PROCESSING",
              "NEEDS_ATTENTION",
            ].includes(refund.status),
          )
        )
          throw invoiceConflict(
            "Resolve the booking deposit refund before creating an invoice",
          );
        const refundedKobo = refunds
          .filter((refund) => refund.status === "SUCCEEDED")
          .reduce((sum, refund) => sum + refund.amountKobo, 0n);
        let depositCreditKobo: bigint;
        try {
          depositCreditKobo = bookingDepositCredit({
            bookingSlotId: source.bookingSlotId,
            depositPolicyVersion: source.depositPolicyVersion,
            depositBaseKobo: source.depositBaseKobo,
            depositBasisPoints: source.depositBasisPoints,
            depositAmountKobo: source.depositAmountKobo,
            depositPaidAt: source.depositPaidAt,
            depositForfeitedAt: source.depositForfeitedAt,
            depositPaymentStatus: source.depositPayment?.status ?? null,
            refundedKobo,
            acceptedQuoteTotalKobo: quote.totalKobo,
          });
        } catch {
          throw invoiceConflict("The booking deposit credit is inconsistent");
        }
        branchId = source.branchId;
        data = {
          customerId: source.customerId,
          bookingId: source.id,
          currency: quote.currency,
          subtotalKobo: quote.subtotalKobo,
          taxKobo: quote.taxKobo,
          depositCreditKobo,
          totalKobo: quote.totalKobo - depositCreditKobo,
          dueAt,
        };
      } else {
        const source = await this.repository.vehicleSource(input.sourceId, transaction);
        if (
          source === null ||
          source.customerId === null ||
          source.agreedPriceKobo === null ||
          !invoiceableVehicleStatuses.includes(
            source.status as (typeof invoiceableVehicleStatuses)[number],
          )
        )
          throw invoiceNotFound();
        if (source.invoice !== null)
          throw invoiceConflict("An invoice already exists for this source");
        branchId = source.vehicleListing.branchId;
        data = {
          customerId: source.customerId,
          vehicleTransactionId: source.id,
          currency: source.currency,
          subtotalKobo: source.agreedPriceKobo,
          taxKobo: 0n,
          totalKobo: source.agreedPriceKobo,
          dueAt,
        };
      }
      await this.assertBranch(actor, branchId, transaction);
      data.policySnapshot = policySnapshot(finance);
      data.documentSnapshot = await buildInvoiceSnapshot(transaction, {
        customerId: data.customerId ?? null,
        guestId: data.guestId ?? null,
        orderId: data.orderId ?? null,
        bookingId: data.bookingId ?? null,
        additionalQuoteId: data.additionalQuoteId ?? null,
        vehicleTransactionId: data.vehicleTransactionId ?? null,
        subtotalKobo: BigInt(data.subtotalKobo),
        taxKobo: BigInt(data.taxKobo ?? 0),
        depositCreditKobo: BigInt(data.depositCreditKobo ?? 0),
        totalKobo: BigInt(data.totalKobo),
        policySnapshot: data.policySnapshot,
      });
      const invoiceNumber = await allocateInvoiceNumber(transaction);
      const invoice = await this.repository.create(
        { ...data, invoiceNumber },
        transaction,
      );
      if (data.additionalQuoteId)
        await assertSupplementalInvoiceCurrent(transaction, invoice.id);
      await appendAuditEvent(transaction, {
        actorUserId: actor.userId,
        action: "CREATE",
        entityType: "INVOICE",
        entityId: invoice.id,
        newValues: {
          sourceType: input.sourceType,
          sourceId: input.sourceId,
          totalKobo: invoice.totalKobo.toString(),
          status: invoice.status,
        },
        context,
      });
      return invoiceJsonSafe(invoice);
    });
  }
  async issue(
    actor: AuthenticatedActor,
    id: string,
    input: InvoiceTransitionInput,
    context: RequestSecurityContext,
  ) {
    return this.transition(actor, id, input, "ISSUED", context);
  }
  async void(
    actor: AuthenticatedActor,
    id: string,
    input: InvoiceTransitionInput,
    context: RequestSecurityContext,
  ) {
    return this.transition(actor, id, input, "VOID", context);
  }
  private async transition(
    actor: AuthenticatedActor,
    id: string,
    input: InvoiceTransitionInput,
    target: "ISSUED" | "VOID",
    context: RequestSecurityContext,
  ) {
    assertInvoiceOperator(actor);
    return this.database.$transaction(async (transaction) => {
      if (target === "ISSUED") {
        await assertFinanceGate(transaction);
        await assertStatutoryInvoiceGate(transaction);
      }
      await lockServiceInvoiceBooking(transaction, id);
      const invoice = await this.repository.lockInvoice(id, transaction);
      if (invoice === null) throw invoiceNotFound();
      await this.assertBranch(actor, this.branchId(invoice), transaction);
      if (target === "ISSUED") await assertSupplementalInvoiceCurrent(transaction, id);
      const from: Array<"DRAFT" | "ISSUED"> =
        target === "ISSUED" ? ["DRAFT"] : ["DRAFT", "ISSUED"];
      if (
        !from.includes(invoice.status as "DRAFT" | "ISSUED") ||
        (target === "VOID" &&
          invoice.payments.some((payment) => payment.status === "SUCCEEDED"))
      )
        throw invalidInvoiceTransition();
      const snapshot = invoiceSnapshotSchema.safeParse(invoice.documentSnapshot);
      if (target === "ISSUED") {
        if (!snapshot.success)
          throw invoiceConflict("Invoice document details are incomplete");
        assertIssuableInvoiceSnapshot(snapshot.data, {
          ...invoice,
          bookingId: invoice.booking?.id ?? null,
          additionalQuoteId: invoice.additionalQuote?.id ?? null,
        });
      }
      const now = new Date();
      const statutoryNumber =
        target === "ISSUED" && env.DEPLOYMENT_ENV === "production"
          ? await allocateStatutoryInvoiceNumber(transaction)
          : null;
      const supplyEventBasis =
        target === "ISSUED"
          ? env.DEPLOYMENT_ENV === "staging"
            ? "STAGING_OPERATIONAL_ISSUE_PENDING_TAX_POINT"
            : statutoryNumber
              ? "VERIFIED_INVOICE_ISSUE_TAX_POINT"
              : "LOCAL_OPERATIONAL_ISSUE_PENDING_TAX_POINT"
          : null;
      const result = await this.repository.transition(
        id,
        input.expectedVersion,
        from,
        target === "ISSUED"
          ? {
              status: target,
              issuedAt: now,
              supplyAt: now,
              supplyEventBasis,
              statutoryInvoiceNumber: statutoryNumber,
              statutorySequenceAllocatedAt: statutoryNumber ? now : null,
            }
          : { status: target, voidedAt: now },
        transaction,
      );
      if (result.count !== 1) throw invoiceStale();
      const updated = await this.repository.invoice(id, transaction);
      if (updated === null) throw invoiceNotFound();
      await appendAuditEvent(transaction, {
        actorUserId: actor.userId,
        action: "STATUS_CHANGE",
        entityType: "INVOICE",
        entityId: id,
        oldValues: { status: invoice.status, version: invoice.version },
        newValues: {
          status: updated.status,
          version: updated.version,
          supplyAt: updated.supplyAt?.toISOString() ?? null,
          supplyEventBasis: updated.supplyEventBasis,
          statutoryInvoiceNumber: updated.statutoryInvoiceNumber,
        },
        context,
      });
      return invoiceJsonSafe(updated);
    });
  }
  private branchId(
    invoice: NonNullable<Awaited<ReturnType<BillingRepository["invoice"]>>>,
  ) {
    return (
      invoice.order?.branch?.id ??
      invoice.booking?.branch?.id ??
      invoice.additionalQuote?.booking.branch?.id ??
      invoice.vehicleTransaction?.vehicleListing.branch.id ??
      null
    );
  }
  private async allowedBranch(
    actor: AuthenticatedActor,
    client: PrismaClient | Prisma.TransactionClient = this.database,
  ) {
    if (actor.role !== "STAFF") return null;
    const profile = await this.repository.staffBranch(actor.userId, client);
    if (profile?.branchId == null || profile.branch?.isActive !== true)
      throw invoiceForbidden();
    return profile.branchId;
  }
  private async assertBranch(
    actor: AuthenticatedActor,
    sourceBranchId: string | null,
    client: PrismaClient | Prisma.TransactionClient = this.database,
  ) {
    const branchId = await this.allowedBranch(actor, client);
    if (actor.role === "STAFF" && (branchId === null || sourceBranchId !== branchId))
      throw invoiceForbidden();
  }
}
export const billingService = new BillingService();
