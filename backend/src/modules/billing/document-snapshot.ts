import type { Prisma } from "../../generated/prisma/client.js";
import { companyIdentity } from "../../config/company-identity.js";
import { basisPoints } from "../policies/policy-money.js";
import { invoiceConflict } from "./billing.errors.js";
import { invoiceSnapshotSchema, type InvoiceSnapshot } from "./document.schemas.js";
import {
  assertServicePaymentPlanTotals,
  buildServicePaymentPlan,
} from "./service-payment-plan.js";

export const approvedIssuer = {
  name: "Allied AutoTech",
  address:
    "133 Stadium Road, beside Kilimanjaro Pizza Jungle Restaurant, Port Harcourt, Rivers State, Nigeria",
  paymentTerms: "",
};

export function issuerFromPolicy(
  policy: unknown,
  fallback: InvoiceSnapshot["issuer"] = approvedIssuer,
): InvoiceSnapshot["issuer"] {
  if (policy && typeof policy === "object" && "settings" in policy) {
    const settings = policy.settings;
    if (
      settings &&
      typeof settings === "object" &&
      "invoiceName" in settings &&
      "invoiceAddress" in settings &&
      "paymentTerms" in settings
    ) {
      const parsed = invoiceSnapshotSchema.shape.issuer.safeParse({
        name: settings.invoiceName,
        address: settings.invoiceAddress,
        paymentTerms: settings.paymentTerms,
        ...("invoiceTaxId" in settings ? { taxId: settings.invoiceTaxId } : {}),
        ...("invoiceCacNumber" in settings
          ? { cacNumber: settings.invoiceCacNumber }
          : {}),
      });
      if (parsed.success) return parsed.data;
    }
  }
  return { ...fallback };
}

type InvoiceSource = {
  customerId: string | null;
  guestId?: string | null;
  orderId?: string | null;
  bookingId?: string | null;
  additionalQuoteId?: string | null;
  vehicleTransactionId?: string | null;
  subtotalKobo: bigint | number;
  taxKobo: bigint | number;
  totalKobo: bigint | number;
  depositCreditKobo?: bigint | number;
  policySnapshot?: unknown;
};
type InvoiceTotalsSource = Pick<
  InvoiceSource,
  | "bookingId"
  | "additionalQuoteId"
  | "subtotalKobo"
  | "taxKobo"
  | "totalKobo"
  | "depositCreditKobo"
>;

export function assertIssuableInvoiceSnapshot(
  snapshot: InvoiceSnapshot,
  invoice: InvoiceTotalsSource,
): void {
  if (snapshot.detailBasis !== "SNAPSHOT")
    throw invoiceConflict("Issuance requires the original invoice snapshot");
  let standardBase = 0n;
  for (const line of snapshot.lines) {
    const {
      taxCategory,
      taxRateBasisPoints,
      taxableBaseKobo,
      discountAllocationKobo,
      taxKobo,
      grossKobo,
    } = line;
    if (
      !taxCategory ||
      taxCategory === "UNCLASSIFIED" ||
      taxableBaseKobo === undefined ||
      discountAllocationKobo === undefined ||
      taxKobo === undefined ||
      grossKobo === undefined
    )
      throw invoiceConflict(
        "Every invoice line requires recorded VAT classification and amounts",
      );
    const net = BigInt(line.subtotalKobo) - BigInt(discountAllocationKobo);
    const standardRated = taxCategory === "STANDARD_7_5";
    if (
      net < 0n ||
      taxRateBasisPoints !== (standardRated ? 750 : 0) ||
      BigInt(taxableBaseKobo) !== (taxCategory === "EXEMPT" ? 0n : net) ||
      (!standardRated && BigInt(taxKobo) !== 0n) ||
      BigInt(grossKobo) !== net + BigInt(taxKobo)
    )
      throw invoiceConflict("Invoice line VAT and gross amounts are inconsistent");
    if (standardRated) standardBase += net;
  }
  if (basisPoints(standardBase, 750) !== BigInt(invoice.taxKobo))
    throw invoiceConflict("Standard-rated VAT does not reconcile to the invoice");
  assertDocumentTotals(snapshot, invoice);
}
export function assertDocumentTotals(
  snapshot: InvoiceSnapshot,
  invoice: InvoiceTotalsSource,
): void {
  if (
    invoice.additionalQuoteId &&
    (!snapshot.servicePaymentPlan ||
      snapshot.source.type !== "SERVICE_ADDITION" ||
      snapshot.source.id !== invoice.additionalQuoteId ||
      !snapshot.source.originalInvoiceNumber ||
      !snapshot.source.amendmentReason ||
      BigInt(invoice.depositCreditKobo ?? 0) !== 0n)
  )
    throw invoiceConflict("The separate additional invoice context is incomplete");
  let subtotal = 0n;
  for (const line of snapshot.lines) {
    if (BigInt(line.unitPriceKobo) * BigInt(line.quantity) !== BigInt(line.subtotalKobo))
      throw invoiceConflict("Invoice line amounts are inconsistent");
    subtotal += BigInt(line.subtotalKobo);
  }
  const classifiedLines = snapshot.lines.every(
    (line) =>
      line.taxCategory !== undefined &&
      line.taxCategory !== "UNCLASSIFIED" &&
      line.discountAllocationKobo !== undefined &&
      line.taxKobo !== undefined &&
      line.grossKobo !== undefined,
  );
  if (classifiedLines) {
    const lineDiscount = snapshot.lines.reduce(
      (sum, line) => sum + BigInt(line.discountAllocationKobo!),
      0n,
    );
    const lineTax = snapshot.lines.reduce((sum, line) => sum + BigInt(line.taxKobo!), 0n);
    const lineGross = snapshot.lines.reduce(
      (sum, line) => sum + BigInt(line.grossKobo!),
      0n,
    );
    if (
      lineDiscount !== BigInt(snapshot.discountKobo) ||
      lineTax !== BigInt(invoice.taxKobo) ||
      lineGross + BigInt(snapshot.deliveryKobo) !==
        BigInt(invoice.subtotalKobo) + BigInt(invoice.taxKobo)
    )
      throw invoiceConflict(
        "Line-level VAT allocation does not reconcile to the invoice",
      );
  }
  if (
    subtotal - BigInt(snapshot.discountKobo) + BigInt(snapshot.deliveryKobo) !==
      BigInt(invoice.subtotalKobo) ||
    BigInt(invoice.subtotalKobo) +
      BigInt(invoice.taxKobo) -
      BigInt(invoice.depositCreditKobo ?? 0) !==
      BigInt(invoice.totalKobo)
  )
    throw invoiceConflict("Invoice document totals are inconsistent");
  if (snapshot.servicePaymentPlan) {
    if (
      (!(invoice.bookingId && snapshot.source.type === "BOOKING") &&
        !(
          invoice.additionalQuoteId &&
          snapshot.source.type === "SERVICE_ADDITION" &&
          snapshot.servicePaymentPlan.quoteId === invoice.additionalQuoteId
        )) ||
      snapshot.servicePaymentPlan.lines.length !== snapshot.lines.length ||
      snapshot.lines.some(
        (line, index) =>
          line.subtotalKobo !== snapshot.servicePaymentPlan!.lines[index]!.subtotalKobo,
      )
    ) {
      throw invoiceConflict("Service payment stages do not match the invoice lines");
    }
    assertServicePaymentPlanTotals(snapshot.servicePaymentPlan, {
      subtotalKobo: BigInt(invoice.subtotalKobo),
      taxKobo: BigInt(invoice.taxKobo),
      depositCreditKobo: BigInt(invoice.depositCreditKobo ?? 0),
      totalKobo: BigInt(invoice.totalKobo),
    });
  }
}

/** Called inside invoice creation's existing transaction; never accepts client prices. */
export async function buildInvoiceSnapshot(
  database: Prisma.TransactionClient,
  invoice: InvoiceSource,
  legacy = false,
): Promise<InvoiceSnapshot> {
  if (
    Boolean(invoice.customerId) === Boolean(invoice.guestId) ||
    (invoice.guestId &&
      (!invoice.orderId ||
        invoice.bookingId ||
        invoice.vehicleTransactionId ||
        invoice.additionalQuoteId))
  )
    throw invoiceConflict("Invoice purchase ownership is inconsistent");
  const customer = invoice.customerId
    ? await database.customerProfile.findUnique({
        where: { id: invoice.customerId },
        select: {
          firstName: true,
          lastName: true,
          address: true,
          city: true,
          state: true,
          country: true,
        },
      })
    : null;
  if (invoice.customerId && !customer)
    throw invoiceConflict("Invoice account is unavailable");
  const reference =
    invoice.orderId ??
    invoice.bookingId ??
    invoice.additionalQuoteId ??
    invoice.vehicleTransactionId;
  if (!reference) throw invoiceConflict("Invoice source is unavailable");
  const snapshot: InvoiceSnapshot = {
    schemaVersion: 1,
    issuer: issuerFromPolicy(
      invoice.policySnapshot,
      legacy
        ? approvedIssuer
        : {
            name: companyIdentity.legalName,
            address: companyIdentity.registeredAddress,
            cacNumber: companyIdentity.cacNumber,
            taxId: companyIdentity.taxId,
            paymentTerms: "",
          },
    ),
    billTo: {
      name: legacy
        ? "Account holder"
        : customer
          ? `${customer.firstName} ${customer.lastName}`.trim()
          : "",
      address: legacy
        ? null
        : customer
          ? [customer.address, customer.city, customer.state, customer.country]
              .filter(Boolean)
              .join(", ") || null
          : null,
      reference: invoice.customerId ?? invoice.guestId!,
    },
    source: {
      type: invoice.orderId
        ? "ORDER"
        : invoice.bookingId
          ? "BOOKING"
          : invoice.additionalQuoteId
            ? "SERVICE_ADDITION"
            : "VEHICLE_TRANSACTION",
      id: reference,
      reference,
      description: "Vehicle purchase",
    },
    lines: [],
    discountKobo: "0",
    deliveryKobo: "0",
    detailBasis: legacy ? "SOURCE_RECORDS" : "SNAPSHOT",
  };
  if (invoice.orderId) {
    const order = await database.order.findUnique({
      where: { id: invoice.orderId },
      select: {
        customerId: true,
        guestId: true,
        orderNumber: true,
        customerName: true,
        discountAmountKobo: true,
        deliveryFeeKobo: true,
        items: {
          take: 201,
          orderBy: { id: "asc" },
          select: {
            productName: true,
            quantity: true,
            unitPriceKobo: true,
            subtotalKobo: true,
            taxCategory: true,
            taxRateBasisPoints: true,
            discountAllocationKobo: true,
            taxableBaseKobo: true,
            taxKobo: true,
            grossKobo: true,
          },
        },
      },
    });
    if (
      !order ||
      order.customerId !== invoice.customerId ||
      (order.guestId ?? null) !== (invoice.guestId ?? null)
    )
      throw invoiceConflict("Invoice source is unavailable");
    snapshot.billTo.name = order.customerName;
    snapshot.source.reference = order.orderNumber;
    snapshot.source.description = "Parts order";
    snapshot.discountKobo = order.discountAmountKobo.toString();
    snapshot.deliveryKobo = order.deliveryFeeKobo.toString();
    snapshot.lines = order.items.map((item) => ({
      description: item.productName,
      quantity: item.quantity,
      unitPriceKobo: item.unitPriceKobo.toString(),
      subtotalKobo: item.subtotalKobo.toString(),
      ...(item.taxCategory !== "UNCLASSIFIED"
        ? {
            taxCategory: item.taxCategory,
            taxRateBasisPoints: item.taxRateBasisPoints,
            discountAllocationKobo: item.discountAllocationKobo.toString(),
            taxableBaseKobo: item.taxableBaseKobo.toString(),
            taxKobo: item.taxKobo.toString(),
            grossKobo: item.grossKobo.toString(),
          }
        : {}),
    }));
  } else if (invoice.bookingId || invoice.additionalQuoteId) {
    if (!invoice.customerId) throw invoiceConflict("Invoice account is unavailable");
    const quote = await database.serviceQuote.findFirst({
      where: {
        ...(invoice.additionalQuoteId
          ? { id: invoice.additionalQuoteId, originalInvoiceId: { not: null } }
          : { bookingId: invoice.bookingId!, originalInvoiceId: null }),
        status: "ACCEPTED",
        booking: { customerId: invoice.customerId },
      },
      orderBy: { version: "desc" },
      select: {
        id: true,
        version: true,
        quoteNumber: true,
        amendmentReason: true,
        originalInvoice: { select: { invoiceNumber: true } },
        items: {
          take: 201,
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: {
            id: true,
            type: true,
            description: true,
            quantity: true,
            unitPriceKobo: true,
            subtotalKobo: true,
            taxCategory: true,
            taxRateBasisPoints: true,
            discountAllocationKobo: true,
            taxableBaseKobo: true,
            taxKobo: true,
            grossKobo: true,
          },
        },
      },
    });
    snapshot.source.description = invoice.additionalQuoteId
      ? "Additional service work"
      : "Service booking";
    if (invoice.additionalQuoteId) {
      if (!quote?.originalInvoice || !quote.amendmentReason)
        throw invoiceConflict("Additional service invoice context is unavailable");
      snapshot.source.originalInvoiceNumber = quote.originalInvoice.invoiceNumber;
      snapshot.source.amendmentReason = quote.amendmentReason;
    }
    if (quote) {
      snapshot.source.reference = quote.quoteNumber;
      snapshot.lines = quote.items.map((item) => ({
        description: item.description,
        quantity: item.quantity,
        unitPriceKobo: item.unitPriceKobo.toString(),
        subtotalKobo: item.subtotalKobo.toString(),
        ...(item.taxCategory !== "UNCLASSIFIED"
          ? {
              taxCategory: item.taxCategory,
              taxRateBasisPoints: item.taxRateBasisPoints,
              discountAllocationKobo: item.discountAllocationKobo.toString(),
              taxableBaseKobo: item.taxableBaseKobo.toString(),
              taxKobo: item.taxKobo.toString(),
              grossKobo: item.grossKobo.toString(),
            }
          : {}),
      }));
      if (!legacy)
        snapshot.servicePaymentPlan = buildServicePaymentPlan(quote, {
          subtotalKobo: BigInt(invoice.subtotalKobo),
          taxKobo: BigInt(invoice.taxKobo),
          depositCreditKobo: BigInt(invoice.depositCreditKobo ?? 0),
          totalKobo: BigInt(invoice.totalKobo),
        });
    }
  } else {
    const purchase = await database.vehicleTransaction.findUnique({
      where: { id: reference },
      select: {
        customerId: true,
        transactionNumber: true,
        vehicleListing: { select: { title: true } },
      },
    });
    if (!purchase || purchase.customerId !== invoice.customerId)
      throw invoiceConflict("Invoice source is unavailable");
    snapshot.source.reference = purchase.transactionNumber;
    snapshot.lines = [
      {
        description: legacy
          ? `Vehicle purchase ${purchase.transactionNumber}`
          : purchase.vehicleListing.title,
        quantity: 1,
        unitPriceKobo: invoice.subtotalKobo.toString(),
        subtotalKobo: invoice.subtotalKobo.toString(),
      },
    ];
  }
  if (legacy) {
    // Never present current customer details as historic invoice identity. Only
    // source records that still reconcile may supply a historic breakdown.
    try {
      assertDocumentTotals(invoiceSnapshotSchema.parse(snapshot), invoice);
    } catch {
      snapshot.detailBasis = "LEGACY_SUMMARY";
      snapshot.discountKobo = "0";
      snapshot.deliveryKobo = "0";
      snapshot.lines = [
        {
          description: "Recorded invoice subtotal",
          quantity: 1,
          unitPriceKobo: invoice.subtotalKobo.toString(),
          subtotalKobo: invoice.subtotalKobo.toString(),
        },
      ];
    }
  }
  const parsed = invoiceSnapshotSchema.safeParse(snapshot);
  if (!parsed.success) throw invoiceConflict("Invoice document details are incomplete");
  assertDocumentTotals(parsed.data, invoice);
  return parsed.data;
}
