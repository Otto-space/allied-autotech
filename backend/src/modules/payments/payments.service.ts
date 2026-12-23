import { databaseClock } from "../../common/database/clock.js";
import { assertRefundAuthority } from "../policies/refund-authority.js";
import { AppError } from "../../common/errors/app-error.js";
import { recordPaymentAttemptObservation } from "./payment-attempt-observation.js";
import {
  assertSupplyRefundBinding,
  preconfirmationSupplyCancellationBasis,
} from "../orders/order-supply-refund.js";
import {
  additionalInvoiceQuoteSelect,
  assertSupplementalInvoiceCurrent,
  serviceInvoiceBooking,
} from "../billing/service-invoice-context.js";
import {
  hasVerificationHold,
  holdUnallocatableProviderResult,
  recordConflictingProviderFacts,
} from "./provider-observation.js";
import {
  servicePaymentBinding,
  servicePaymentPlanFromSnapshot,
  serviceStagePaid,
  serviceStagePayable,
  hasServiceFinancialHold,
  type ServicePaymentBinding,
} from "../billing/service-payment-plan.js";
import { servicePaymentReadSelect } from "../billing/service-payment-summary.js";
import { snapshotRefundClock } from "../policies/refund-clock.js";
import { withTransactionRetry } from "../../common/database/transaction-retry.js";
import { assertReviewedPurchasePayable } from "../orders/purchase-review-payable.js";
import {
  purchaseReviewPaymentBindingSchema,
  type PurchaseOfferAcceptance,
} from "../orders/purchase-review.schemas.js";
import { enqueueLateOrderRefund } from "./refund-workflow.js";
import {
  approvedPolicy,
  assertFinanceGate,
  assertStatutoryInvoiceGate,
  assertCapability,
  policySnapshot,
} from "../policies/policies.service.js";
import { createHash, randomUUID } from "node:crypto";
import { lockRefundDispatch } from "./refund-dispatch.js";
import { disputeOutcome } from "../../providers/payments/paystack-dispute.js";
import { providerUnavailable } from "../../common/errors/provider-error-mapper.js";
import { z } from "zod";
import type { AuthenticatedActor } from "../../common/contracts/actor.js";
import type { RequestSecurityContext } from "../../common/contracts/request-security.js";
import { hashToken } from "../../common/security/session-tokens.js";
import {
  issuePaymentEvidenceTicket,
  readPaymentEvidenceTicket,
} from "../../common/security/payment-evidence-tickets.js";
import {
  openPaymentCheckoutState,
  sealPaymentCheckoutState,
} from "../../common/security/payment-checkout-state.js";
import { prisma } from "../../config/database.js";
import { env } from "../../config/env.js";
import { bookingDepositCheckoutEnabled } from "../../config/env.js";
import {
  bookingDepositBinding,
  bookingDepositCaptureWithinWindow,
  bookingDepositSettlementMatches,
} from "./booking-deposit-binding.js";
import {
  approvedQuoteDeposit,
  approvedQuoteDepositBasisPoints,
  approvedQuoteDepositConsentMatches,
  approvedQuoteDepositReady,
} from "../service-operations/booking-deposit-policy.js";
import { vehicleTransactionsEnabled } from "../../common/contracts/public-release.js";
import { PurchaseGuestAccessService } from "../orders/purchase-guest-access.service.js";
import { trustedPurchaseOrigin } from "../../common/security/purchase-origin.js";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import type { PaymentMethod } from "../../generated/prisma/enums.js";
import type {
  VerifiedPayment,
  VerifiedRefund,
} from "../../providers/payments/payment-provider.port.js";
import {
  paymentProviders,
  PaymentProviderRegistry,
  type OnlinePaymentProvider,
} from "../../providers/payments/payment-provider.registry.js";
import type { PaystackWebhookEvent } from "../../providers/payments/paystack-webhook.js";
import type { MonnifyWebhookEvent } from "../../providers/payments/monnify-webhook.js";
import type { ObjectStoragePort } from "../../providers/storage/object-storage.port.js";
import { objectStorage } from "../../providers/storage/s3-object-storage.adapter.js";
import { appendAuditEvent } from "../audit/audit.service.js";
import { lockAccessActor } from "../organization/team-access-security.js";
import { enqueueNotification } from "../notifications/notifications.service.js";
import {
  paymentConflict,
  paymentOfferChanged,
  paymentAttemptPending,
  paymentIdempotencyConflict,
  paymentNotFound,
  paymentVerificationFailed,
} from "./payments.errors.js";
import {
  assertPaymentApprover,
  assertPaymentCustomer,
  lockCurrentPaymentCustomer,
  assertPaymentOperator,
} from "./payments.policy.js";
import {
  PaymentsRepository,
  staffPaymentView,
  customerPaymentView,
} from "./payments.repository.js";
import type {
  BookingDepositIntentInput,
  ManualPaymentInput,
  ManualReviewInput,
  PaymentCreateInput,
  PaymentListQuery,
  PaymentEvidenceUploadInput,
  RefundCreateInput,
  RefundDecisionInput,
  StaffPaymentListQuery,
} from "./payments.schemas.js";
import { paymentFingerprint, paymentJsonSafe, paymentPage } from "./payments.types.js";
import {
  refundQueueSelect,
  refundCurrentSelect,
  refundCurrentRecord,
} from "./refund-record.js";
import {
  recordRefundObservationConflict,
  refundObservationMatches,
} from "./refund-observation.js";
import {
  LostWebhookClaim,
  writeWebhookResult,
  type WebhookClaim,
} from "./webhook-claim.js";
import {
  paymentCreateBodySchema,
  paymentIdempotencyHeadersSchema,
} from "./payments.schemas.js";
import {
  assertNoCompetingPayment,
  lockStoredTarget,
  lockTarget,
  paymentTarget,
} from "./payment-target.js";

const paymentNumber = () =>
  `PAY-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase()}`;
const refundNumber = () =>
  `REF-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase()}`;
const methodMap: Readonly<Record<string, PaymentMethod>> = {
  card: "CARD",
  bank: "BANK_TRANSFER",
  bank_transfer: "BANK_TRANSFER",
  ussd: "USSD",
  mobile_money: "MOBILE_MONEY",
  qr: "QR",
  pos: "POS",
  account_transfer: "BANK_TRANSFER",
};
const monnifyTransactionRetrySchema = z
  .object({
    kind: z.literal("transaction"),
    reference: z.string().min(1).max(120),
    gatewayTransactionId: z.string().min(1).max(160),
    status: z.enum(["success", "failed", "abandoned", "pending"]),
    amountKobo: z.string().regex(/^\d+$/),
    currency: z.string().length(3),
    paidAt: z.string().nullable(),
    providerFeeKobo: z.string().regex(/^\d+$/).nullable(),
    method: z.string().max(80).nullable(),
  })
  .strict();
const monnifyRefundRetrySchema = z
  .object({
    kind: z.literal("refund"),
    providerRefundId: z.string().min(1).max(160),
    status: z.enum(["pending", "succeeded", "failed"]),
    amountKobo: z.string().regex(/^\d+$/).nullable(),
    currency: z.string().length(3).nullable(),
  })
  .strict();

export type GuestPaymentCredentials = { sessionToken: string; csrfToken: string };
type PaymentBuyer =
  | { kind: "account"; actor: AuthenticatedActor }
  | ({ kind: "guest" } & GuestPaymentCredentials);
type PaymentBuyerIdentity = {
  customerId: string | null;
  guestId: string | null;
  actorUserId: string | null;
  email: string;
  name: string | null;
};
type PaymentSource = {
  amountKobo: bigint;
  expiresAt: Date | null;
  purchaseReview?: z.infer<typeof purchaseReviewPaymentBindingSchema>;
  servicePayment?: ServicePaymentBinding;
};

export class PaymentsService {
  private readonly repository: PaymentsRepository;
  private readonly guestAccess: PurchaseGuestAccessService;
  constructor(
    private readonly database: PrismaClient = prisma,
    private readonly providers: PaymentProviderRegistry = paymentProviders,
    private readonly storage: ObjectStoragePort = objectStorage,
  ) {
    this.repository = new PaymentsRepository(database);
    this.guestAccess = new PurchaseGuestAccessService(database);
  }

  async customerList(actor: AuthenticatedActor, query: PaymentListQuery) {
    assertPaymentCustomer(actor);
    const profile = await this.repository.customerProfile(actor.userId);
    if (!profile) throw paymentNotFound();
    if (
      query.vehicleTransactionId &&
      query.cursor &&
      !(await this.repository.customerCursor(
        profile.id,
        query.cursor,
        query.vehicleTransactionId,
        query.status,
      ))
    )
      throw paymentNotFound();
    const page = paymentPage(
      await this.repository.listCustomer(profile.id, query),
      query.limit,
    );
    return paymentJsonSafe({ ...page, items: page.items.map(customerPaymentView) });
  }
  async customerGet(actor: AuthenticatedActor, id: string) {
    assertPaymentCustomer(actor);
    const profile = await this.repository.customerProfile(actor.userId);
    if (!profile) throw paymentNotFound();
    const payment = await this.repository.owned(id, profile.id);
    if (!payment) throw paymentNotFound();
    return paymentJsonSafe({
      ...customerPaymentView(payment),
      // Availability is informational; initialization still enforces payable rules.
      checkoutProviders:
        payment.vehicleTransactionId && !vehicleTransactionsEnabled(env)
          ? []
          : payment.purpose === "BOOKING_DEPOSIT"
            ? bookingDepositCheckoutEnabled(env) &&
              this.providers.enabledProviders().includes("PAYSTACK")
              ? ["PAYSTACK"]
              : []
            : this.providers.enabledProviders(),
    });
  }
  async guestGet(sessionToken: string, id: string) {
    if (env.PUBLIC_LAUNCH_MODE === "catalogue") throw paymentNotFound();
    return this.database.$transaction(async (tx) => {
      const access = await this.guestAccess.lockAccess(tx, sessionToken, {
        kind: "read",
      });
      const payment = await this.repository.guestOwned(id, access.guestId, tx);
      if (!payment) throw paymentNotFound();
      return paymentJsonSafe({
        ...customerPaymentView(payment),
        checkoutProviders: this.providers.enabledProviders(),
      });
    });
  }
  async staffList(
    actor: AuthenticatedActor,
    query: StaffPaymentListQuery,
    context: RequestSecurityContext,
  ) {
    assertPaymentOperator(actor);
    const branchId = await this.allowedBranch(actor);
    const page = paymentPage(
      await this.repository.listStaff(query, branchId),
      query.limit,
    );
    await this.database.$transaction((tx) =>
      appendAuditEvent(tx, {
        actorUserId: actor.userId,
        action: "READ",
        entityType: "PAYMENT",
        entityId: null,
        newValues: { collection: "staff-payments", resultCount: page.items.length },
        context,
      }),
    );
    return paymentJsonSafe({
      ...page,
      items: page.items.map((payment) => staffPaymentView(payment, actor.userId)),
    });
  }

  async staffGet(actor: AuthenticatedActor, id: string, context: RequestSecurityContext) {
    assertPaymentOperator(actor);
    await this.assertBranch(actor, id);
    const payment = await this.repository.staffGet(id);
    if (!payment) throw paymentNotFound();
    await this.database.$transaction((tx) =>
      appendAuditEvent(tx, {
        actorUserId: actor.userId,
        action: "READ",
        entityType: "PAYMENT",
        entityId: id,
        newValues: { staffPaymentDetail: true },
        context,
      }),
    );
    return paymentJsonSafe(staffPaymentView(payment, actor.userId));
  }

  async createIntent(
    actor: AuthenticatedActor,
    input: PaymentCreateInput,
    rawKey: string,
    context: RequestSecurityContext,
  ) {
    assertPaymentCustomer(actor);
    return this.createBuyerIntent({ kind: "account", actor }, input, rawKey, context);
  }

  /** Explicitly gated deposit intent. Provider checkout remains independently guarded. */
  async createBookingDepositIntent(
    actor: AuthenticatedActor,
    bookingId: string,
    input: BookingDepositIntentInput,
    rawKey: string,
    context: RequestSecurityContext,
  ) {
    assertPaymentCustomer(actor);
    if (!bookingDepositCheckoutEnabled(env))
      throw paymentConflict("Booking deposit checkout is not available");
    return withTransactionRetry(
      this.database,
      async (tx) => {
        const identity = await this.lockPaymentBuyer(tx, { kind: "account", actor });
        if (!identity.customerId) throw paymentNotFound();
        const keyHash = hashToken(
          "payment-intent-idempotency",
          `${actor.userId}:${bookingId}:${rawKey}`,
        );
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`booking-deposit:${bookingId}`}, 0))`;
        await tx.$queryRaw`SELECT "id" FROM "Booking" WHERE "id" = ${bookingId}::uuid AND "customerId" = ${identity.customerId}::uuid FOR UPDATE`;
        const booking = await tx.booking.findFirst({
          where: { id: bookingId, customerId: identity.customerId },
          select: {
            id: true,
            status: true,
            confirmedAt: true,
            branchId: true,
            assignedStaffId: true,
            capacityPolicyVersionId: true,
            depositPaidAt: true,
            quotedPriceKobo: true,
            currency: true,
            scheduledAt: true,
            version: true,
            scheduleVersion: true,
            depositPayment: {
              select: {
                id: true,
                idempotencyKeyHash: true,
                status: true,
                expiresAt: true,
                policySnapshot: true,
                amountKobo: true,
              },
            },
          },
        });
        if (!booking) throw paymentNotFound();
        const existing = booking.depositPayment;
        if (existing) {
          if (existing.idempotencyKeyHash !== keyHash)
            throw paymentConflict("A deposit payment already exists for this booking");
          if (
            existing.status === "EXPIRED" ||
            (existing.status === "REQUIRES_PAYMENT" &&
              existing.expiresAt !== null &&
              existing.expiresAt <= new Date())
          )
            throw paymentConflict(
              "This deposit request expired. Contact the workshop to review renewal; no new charge was created.",
            );
          const binding = bookingDepositBinding(existing.policySnapshot);
          const historicalReplay =
            binding?.policyVersion === "approved-quote-deposit-20-v1" &&
            input.acceptedDepositPolicyVersion === undefined &&
            input.acceptedDepositAmountKobo === undefined;
          if (
            !binding ||
            binding.quoteId !== input.acceptedQuoteId ||
            binding.quoteVersion !== input.acceptedQuoteVersion ||
            binding.depositAmountKobo !== existing.amountKobo.toString() ||
            (!historicalReplay &&
              (binding.policyVersion !== input.acceptedDepositPolicyVersion ||
                binding.depositAmountKobo !== input.acceptedDepositAmountKobo))
          ) {
            throw paymentConflict("Deposit agreement changed. Refresh the booking.");
          }
          const replay = await this.repository.get(existing.id, tx);
          if (!replay) throw paymentNotFound();
          return paymentJsonSafe({ payment: replay, replayed: true });
        }
        const quote = await tx.serviceQuote.findFirst({
          where: { bookingId },
          orderBy: { version: "desc" },
          select: {
            id: true,
            bookingId: true,
            version: true,
            status: true,
            acceptedAt: true,
            totalKobo: true,
            originalInvoiceId: true,
          },
        });
        if (
          !approvedQuoteDepositReady({
            bookingId,
            bookingStatus: booking.status,
            confirmedAt: booking.confirmedAt,
            branchId: booking.branchId,
            assignedStaffId: booking.assignedStaffId,
            capacityPolicyVersionId: booking.capacityPolicyVersionId,
            depositPaidAt: booking.depositPaidAt,
            latestQuoteVersion: quote?.version ?? null,
            quote,
          }) ||
          quote?.id !== input.acceptedQuoteId ||
          quote.version !== input.acceptedQuoteVersion ||
          booking.quotedPriceKobo !== quote.totalKobo ||
          booking.currency !== "NGN"
        )
          throw paymentConflict(
            "The approved booking or quotation changed. Refresh and review the deposit.",
          );

        const amount = approvedQuoteDeposit(quote.totalKobo);
        if (!approvedQuoteDepositConsentMatches(amount, input)) {
          throw paymentConflict(
            "Review and accept the current deposit amount and policy.",
          );
        }
        const now = new Date();
        const expiresAt = new Date(now.getTime() + 30 * 60_000);
        if (booking.scheduledAt <= expiresAt)
          throw paymentConflict("The appointment is too close for a deposit checkout");
        const finance =
          env.DEPLOYMENT_ENV === "production"
            ? (await assertStatutoryInvoiceGate(tx)).policy
            : await assertFinanceGate(tx);
        await tx.booking.update({
          where: { id: bookingId, version: booking.version },
          data: {
            depositBaseKobo: amount.approvedTotalKobo,
            depositBasisPoints: amount.depositBasisPoints,
            depositAmountKobo: amount.depositAmountKobo,
            depositPolicyVersion: amount.policyVersion,
            depositTermsAcceptedAt: now,
            paymentHoldExpiresAt: expiresAt,
            version: { increment: 1 },
          },
        });
        const payment = await this.repository.create(
          {
            customerId: identity.customerId,
            bookingId,
            paymentNumber: paymentNumber(),
            purpose: "BOOKING_DEPOSIT",
            amountKobo: amount.depositAmountKobo,
            currency: "NGN",
            idempotencyKeyHash: keyHash,
            expiresAt,
            description: `${amount.depositBasisPoints / 100}% of the accepted workshop quotation`,
            policySnapshot: {
              ...policySnapshot(finance),
              bookingDeposit: {
                policyVersion: amount.policyVersion,
                quoteId: quote.id,
                quoteVersion: quote.version,
                quoteTotalKobo: amount.approvedTotalKobo.toString(),
                depositAmountKobo: amount.depositAmountKobo.toString(),
                scheduleVersion: booking.scheduleVersion,
                assignedStaffId: booking.assignedStaffId,
              },
            },
          },
          tx,
        );
        await appendAuditEvent(tx, {
          actorUserId: actor.userId,
          action: "CREATE",
          entityType: "PAYMENT",
          entityId: payment.id,
          newValues: {
            bookingId,
            quoteId: quote.id,
            depositAmountKobo: amount.depositAmountKobo.toString(),
            policyVersion: amount.policyVersion,
          },
          context,
        });
        return paymentJsonSafe({ payment, replayed: false });
      },
      { isolationLevel: "Serializable" },
    );
  }

  async guestCreateIntent(
    credentials: GuestPaymentCredentials,
    orderId: string,
    rawKey: string,
    context: RequestSecurityContext,
    acceptedReview?: PurchaseOfferAcceptance,
  ) {
    this.assertGuestPurchasing();
    paymentIdempotencyHeadersSchema.parse({ "idempotency-key": rawKey });
    const input = paymentCreateBodySchema.parse({
      targetType: "ORDER",
      targetId: orderId,
      purpose: "ORDER_PAYMENT",
      acceptedReview,
    });
    return this.createBuyerIntent(
      { kind: "guest", ...credentials },
      input,
      rawKey,
      context,
    );
  }

  private async createBuyerIntent(
    buyer: PaymentBuyer,
    input: PaymentCreateInput,
    rawKey: string,
    context: RequestSecurityContext,
  ) {
    const fingerprint = paymentFingerprint(input);
    return withTransactionRetry(
      this.database,
      async (tx) => {
        const identity = await this.lockPaymentBuyer(tx, buyer);
        const keyHash = hashToken(
          "payment-intent-idempotency",
          buyer.kind === "account"
            ? `${buyer.actor.userId}:${rawKey}`
            : `guest:${identity.guestId}:${rawKey}`,
        );
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`payment:${keyHash}`}, 0))`;
        const existing = identity.guestId
          ? await this.repository.byGuestIdempotency(keyHash, identity.guestId, tx)
          : await this.repository.byIdempotency(keyHash, identity.customerId!, tx);
        if (existing) {
          const same =
            existing.purpose === input.purpose &&
            existing.orderId === (input.targetType === "ORDER" ? input.targetId : null) &&
            existing.invoiceId ===
              (input.targetType === "INVOICE" ? input.targetId : null) &&
            existing.vehicleTransactionId ===
              (input.targetType === "VEHICLE_TRANSACTION" ? input.targetId : null);
          if (!same) throw paymentIdempotencyConflict();
          if (input.targetType === "INVOICE") {
            const saved = await tx.payment.findUniqueOrThrow({
              where: { id: existing.id },
              select: { policySnapshot: true },
            });
            const binding = servicePaymentBinding(saved.policySnapshot);
            const accepted = input.acceptedServiceStage;
            if (
              Boolean(binding) !== Boolean(accepted) ||
              (binding &&
                accepted &&
                (binding.stage !== accepted.stage ||
                  binding.invoiceVersion !== accepted.invoiceVersion ||
                  binding.amountKobo !== accepted.amountKobo))
            )
              throw paymentIdempotencyConflict();
          }
          if (input.targetType === "ORDER" && input.acceptedReview) {
            const saved = await tx.payment.findUniqueOrThrow({
              where: { id: existing.id },
              select: { policySnapshot: true },
            });
            const snapshot = saved.policySnapshot;
            const binding = purchaseReviewPaymentBindingSchema.safeParse(
              snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
                ? snapshot["purchaseReview"]
                : undefined,
            );
            if (
              !binding.success ||
              binding.data.id !== input.acceptedReview.id ||
              binding.data.revision !== input.acceptedReview.revision
            )
              throw paymentIdempotencyConflict();
          }
          return paymentJsonSafe({ payment: existing, replayed: true });
        }
        const finance = await assertFinanceGate(tx);
        if (input.targetType === "VEHICLE_TRANSACTION") {
          if (!vehicleTransactionsEnabled(env))
            throw paymentConflict("Online vehicle payments are not available");
          await approvedPolicy(tx, "vehicle");
        }
        await lockTarget(tx, input);
        const source = await this.resolveBuyerSource(identity, input, tx);
        if (
          input.targetType === "ORDER" &&
          (!input.acceptedReview ||
            !source.purchaseReview ||
            input.acceptedReview.id !== source.purchaseReview.id ||
            input.acceptedReview.revision !== source.purchaseReview.revision)
        )
          throw paymentOfferChanged();
        await assertNoCompetingPayment(
          tx,
          input,
          undefined,
          Boolean(source.servicePayment),
        );
        const expiresAt =
          source.expiresAt ??
          new Date(Date.now() + env.PAYMENT_INTENT_TTL_SECONDS * 1_000);
        if (expiresAt <= new Date()) throw paymentConflict("The payable has expired");
        const payment = await this.repository.create(
          {
            customerId: identity.customerId,
            paymentNumber: paymentNumber(),
            purpose: input.purpose,
            amountKobo: source.amountKobo,
            currency: "NGN",
            idempotencyKeyHash: keyHash,
            expiresAt,
            description: `Payment ${fingerprint.slice(0, 12)}`,
            policySnapshot: {
              ...policySnapshot(finance),
              ...(source.purchaseReview ? { purchaseReview: source.purchaseReview } : {}),
              ...(source.servicePayment ? { servicePayment: source.servicePayment } : {}),
            },
            ...(input.targetType === "ORDER" ? { orderId: input.targetId } : {}),
            ...(input.targetType === "INVOICE" ? { invoiceId: input.targetId } : {}),
            ...(input.targetType === "VEHICLE_TRANSACTION"
              ? { vehicleTransactionId: input.targetId }
              : {}),
          },
          tx,
        );
        await appendAuditEvent(tx, {
          actorUserId: identity.actorUserId,
          action: "CREATE",
          entityType: "PAYMENT",
          entityId: payment.id,
          newValues: {
            purpose: payment.purpose,
            amountKobo: payment.amountKobo.toString(),
            currency: payment.currency,
          },
          context,
        });
        return paymentJsonSafe({ payment, replayed: false });
      },
      { isolationLevel: "Serializable" },
    );
  }

  async initializePaystack(
    actor: AuthenticatedActor,
    id: string,
    rawKey: string,
    context: RequestSecurityContext,
  ) {
    assertPaymentCustomer(actor);
    return this.initializeOnlineProvider(
      { kind: "account", actor },
      id,
      rawKey,
      context,
      "PAYSTACK",
    );
  }

  async initializeMonnify(
    actor: AuthenticatedActor,
    id: string,
    rawKey: string,
    context: RequestSecurityContext,
  ) {
    assertPaymentCustomer(actor);
    return this.initializeOnlineProvider(
      { kind: "account", actor },
      id,
      rawKey,
      context,
      "MONNIFY",
    );
  }

  async guestInitialize(
    credentials: GuestPaymentCredentials,
    id: string,
    rawKey: string,
    context: RequestSecurityContext,
    provider: OnlinePaymentProvider,
    returnOrigin?: string,
  ) {
    this.assertGuestPurchasing();
    paymentIdempotencyHeadersSchema.parse({ "idempotency-key": rawKey });
    z.enum(["PAYSTACK", "MONNIFY"]).parse(provider);
    return this.initializeOnlineProvider(
      { kind: "guest", ...credentials },
      id,
      rawKey,
      context,
      provider,
      returnOrigin,
    );
  }

  private async initializeOnlineProvider(
    buyer: PaymentBuyer,
    id: string,
    rawKey: string,
    context: RequestSecurityContext,
    provider: OnlinePaymentProvider,
    returnOrigin?: string,
  ) {
    const guestOrigin =
      buyer.kind === "guest" && returnOrigin
        ? trustedPurchaseOrigin(returnOrigin)
        : undefined;
    const attemptKey = hashToken(
      "payment-attempt-idempotency",
      `${provider}:${id}:${rawKey}`,
    );
    const reference = `AAT-${provider}-${attemptKey.slice(0, 32)}`;
    const prepared = await withTransactionRetry(
      this.database,
      async (tx) => {
        const identity = await this.lockPaymentBuyer(tx, buyer);
        await lockStoredTarget(tx, id);
        const payment = await this.repository.lockPayment(id, tx);
        if (!payment || !(await this.paymentBelongsTo(identity, payment, tx)))
          throw paymentNotFound();
        if (
          !env.PRODUCT_PURCHASES_ENABLED &&
          !(payment.purpose === "BOOKING_DEPOSIT" && bookingDepositCheckoutEnabled(env))
        )
          throw paymentConflict("Online purchasing is not available");
        const payer = await this.paymentPayer(identity, payment, tx);
        this.assertPayable(payment);
        if (
          payment.bookingId &&
          !(provider === "PAYSTACK" && bookingDepositCheckoutEnabled(env))
        )
          throw paymentConflict(
            "Booking deposits are disabled under the approved request-and-confirm policy",
          );
        await assertFinanceGate(tx);
        if (payment.vehicleTransactionId) {
          if (!vehicleTransactionsEnabled(env))
            throw paymentConflict("Online vehicle payments are not available");
          await approvedPolicy(tx, "vehicle");
        }
        const existing = await tx.paymentAttempt.findUnique({
          where: { internalReference: reference },
        });
        if (existing) {
          if (existing.provider !== provider) throw paymentConflict();
          if (hasVerificationHold(existing.redactedGatewayData))
            throw paymentConflict(
              "Payment requires manual reconciliation before continuing",
            );
          if (
            existing.status !== "INITIALIZED" &&
            existing.status !== "PENDING" &&
            existing.status !== "PROCESSING"
          )
            throw paymentConflict(
              "This checkout attempt has finished. Check the payment status before continuing.",
            );
          await this.assertCurrentPaymentSource(payment, tx);
          if (existing.encryptedCheckoutState && existing.authorizationExpiresAt) {
            let state;
            try {
              state = openPaymentCheckoutState(existing.encryptedCheckoutState);
            } catch {
              throw paymentConflict("Payment checkout state is unavailable");
            }
            if (
              state.provider === provider &&
              existing.authorizationExpiresAt > new Date() &&
              new Date(state.expiresAt) > new Date()
            )
              return { payment, existing, checkout: state, payer };
            throw paymentConflict(
              "The payment checkout has expired. Check its status before continuing.",
            );
          }
          throw paymentConflict("Payment initialization is already in progress");
        }
        await this.assertNoUnresolvedAttempt(id, tx);
        await this.assertCurrentPaymentSource(payment, tx);
        const latest = await tx.paymentAttempt.aggregate({
          where: { paymentId: id },
          _max: { attemptNumber: true },
        });
        const attempt = await this.repository.createAttempt(
          {
            paymentId: id,
            attemptNumber: (latest._max.attemptNumber ?? 0) + 1,
            internalReference: reference,
            provider,
            status: "INITIALIZED",
            amountKobo: payment.amountKobo,
            currency: payment.currency,
          },
          tx,
        );
        return { payment, existing: attempt, checkout: null, payer };
      },
      { isolationLevel: "Serializable" },
    );
    if (prepared.checkout)
      return {
        attemptId: prepared.existing.id,
        authorizationUrl: prepared.checkout.authorizationUrl,
        authorizationExpiresAt: prepared.checkout.expiresAt,
        ...(provider === "PAYSTACK" ? { accessCode: prepared.checkout.accessCode } : {}),
        replayed: true,
      };
    const callbackUrl =
      (provider === "PAYSTACK" ? env.PAYSTACK_CALLBACK_URL : env.MONNIFY_CALLBACK_URL) ??
      guestOrigin;
    const ownedCallbackUrl = callbackUrl
      ? (() => {
          const url = new URL(callbackUrl);
          if (buyer.kind === "guest") {
            url.pathname = "/purchase/complete";
            if (guestOrigin) {
              const origin = new URL(guestOrigin);
              url.protocol = origin.protocol;
              url.host = origin.host;
            }
          }
          url.searchParams.set("paymentId", id);
          url.searchParams.set("attemptId", prepared.existing.id);
          return url.toString();
        })()
      : undefined;
    const initialized = await this.providers.get(provider).initialize({
      ...prepared.payer,
      amountKobo: prepared.payment.amountKobo,
      currency: "NGN",
      reference,
      ...(ownedCallbackUrl ? { callbackUrl: ownedCallbackUrl } : {}),
    });
    if (initialized.providerReference !== reference) throw paymentVerificationFailed();
    const authorizationExpiresAt = new Date(
      Math.min(
        initialized.authorizationExpiresAt.getTime(),
        prepared.payment.expiresAt?.getTime() ??
          initialized.authorizationExpiresAt.getTime(),
      ),
    );
    if (authorizationExpiresAt <= new Date())
      throw paymentConflict("The payable expired during checkout initialization");
    await withTransactionRetry(
      this.database,
      async (tx) => {
        const identity = await this.lockPaymentBuyer(tx, buyer);
        await tx.$queryRaw`SELECT "id" FROM "PaymentAttempt" WHERE "id" = ${prepared.existing.id}::uuid FOR UPDATE`;
        await lockStoredTarget(tx, id);
        const current = await tx.paymentAttempt.findUnique({
          where: { id: prepared.existing.id },
          select: { status: true, redactedGatewayData: true },
        });
        const payment = await this.repository.lockPayment(id, tx);
        if (!current || !payment || !(await this.paymentBelongsTo(identity, payment, tx)))
          throw paymentNotFound();
        this.assertPayable(payment);
        await this.assertCurrentPaymentSource(payment, tx);
        if (
          payment.bookingId &&
          !(provider === "PAYSTACK" && bookingDepositCheckoutEnabled(env))
        )
          throw paymentConflict(
            "Booking deposits are disabled under the approved request-and-confirm policy",
          );
        await assertFinanceGate(tx);
        if (payment.vehicleTransactionId) {
          if (!vehicleTransactionsEnabled(env))
            throw paymentConflict("Online vehicle payments are not available");
          await approvedPolicy(tx, "vehicle");
        }
        if (
          hasVerificationHold(current.redactedGatewayData) ||
          !(["INITIALIZED", "PENDING", "PROCESSING"] as string[]).includes(current.status)
        )
          throw paymentConflict(
            "Payment status changed during checkout initialization. Refresh the payment before continuing.",
          );
        if (authorizationExpiresAt <= new Date())
          throw paymentConflict("The checkout expired during initialization");
        await tx.paymentAttempt.update({
          where: { id: prepared.existing.id },
          data: {
            status: current.status === "INITIALIZED" ? "PENDING" : current.status,
            providerReference: reference,
            encryptedCheckoutState: sealPaymentCheckoutState({
              provider,
              authorizationUrl: initialized.authorizationUrl,
              accessCode: initialized.accessCode,
              expiresAt: authorizationExpiresAt.toISOString(),
            }),
            authorizationExpiresAt,
            redactedGatewayData: {
              checkoutMethod: provider === "MONNIFY" ? "PAY_WITH_BANK" : "HOSTED",
            },
          },
        });
        await tx.payment.updateMany({
          where: { id, status: "REQUIRES_PAYMENT" },
          data: { status: "PROCESSING" },
        });
        await appendAuditEvent(tx, {
          actorUserId: identity.actorUserId,
          action: "PAYMENT_INITIALIZED",
          entityType: "PAYMENT_ATTEMPT",
          entityId: prepared.existing.id,
          newValues: { provider, paymentId: id },
          context,
        });
      },
      { isolationLevel: "Serializable" },
    );
    return {
      attemptId: prepared.existing.id,
      authorizationUrl: initialized.authorizationUrl,
      authorizationExpiresAt: authorizationExpiresAt.toISOString(),
      ...(provider === "PAYSTACK" ? { accessCode: initialized.accessCode } : {}),
      replayed: false,
    };
  }

  async verifyAttempt(
    actor: AuthenticatedActor,
    paymentId: string,
    attemptId: string,
    context: RequestSecurityContext,
  ) {
    assertPaymentCustomer(actor);
    const profile = await this.repository.customerProfile(actor.userId);
    const attempt = await this.repository.attempt(attemptId);
    if (
      !profile ||
      !attempt ||
      attempt.paymentId !== paymentId ||
      attempt.payment.customerId !== profile.id ||
      attempt.provider === "MANUAL"
    )
      throw paymentNotFound();
    const verified = await this.providers
      .get(attempt.provider as OnlinePaymentProvider)
      .verify(attempt.internalReference);
    await this.applyVerifiedAttempt(attempt.id, verified, context, actor.userId);
    return this.customerGet(actor, paymentId);
  }
  async guestVerifyAttempt(
    credentials: GuestPaymentCredentials,
    paymentId: string,
    attemptId: string,
    context: RequestSecurityContext,
  ) {
    this.assertGuestPurchasing();
    const attempt = await this.database.$transaction(async (tx) => {
      const identity = await this.lockPaymentBuyer(tx, { kind: "guest", ...credentials });
      const payment = await this.repository.guestOwned(paymentId, identity.guestId!, tx);
      const stored = await this.repository.attempt(attemptId, tx);
      if (
        !payment ||
        !stored ||
        stored.paymentId !== paymentId ||
        !["PAYSTACK", "MONNIFY"].includes(stored.provider)
      )
        throw paymentNotFound();
      return stored;
    });
    const verified = await this.providers
      .get(attempt.provider as OnlinePaymentProvider)
      .verify(attempt.internalReference);
    // Verified funds are reconciled even if the browser logs out while the
    // provider responds; the final private read still rechecks current access.
    await this.applyVerifiedAttempt(attempt.id, verified, context, null);
    return this.guestGet(credentials.sessionToken, paymentId);
  }

  async submitManual(
    actor: AuthenticatedActor,
    id: string,
    input: ManualPaymentInput,
    rawKey: string,
    context: RequestSecurityContext,
  ) {
    assertPaymentCustomer(actor);
    const profile = await this.repository.customerProfile(actor.userId);
    if (!profile) throw paymentNotFound();
    if (!(await this.repository.owned(id, profile.id))) throw paymentNotFound();
    const referenceHash = hashToken(
      "payment-attempt-idempotency",
      `MANUAL:${id}:${rawKey}`,
    );
    const reference = `AAT-MANUAL-${referenceHash.slice(0, 32)}`;
    const requestFingerprint = createHash("sha256")
      .update(JSON.stringify(input))
      .digest("hex");
    const replay = await this.manualReplay(
      this.database,
      profile.id,
      id,
      reference,
      requestFingerprint,
    );
    if (replay) {
      await this.database.$transaction((tx) => lockCurrentPaymentCustomer(tx, actor));
      return replay;
    }
    const evidence = input.evidenceToken
      ? this.readEvidence(input.evidenceToken, actor.userId, id)
      : null;
    if (
      evidence &&
      !(await this.storage.verifyObject({
        key: evidence.objectKey,
        mimeType: evidence.mimeType,
        sizeBytes: evidence.sizeBytes,
        checksumSha256: evidence.checksumSha256,
      }))
    )
      throw paymentConflict("Payment evidence could not be verified");
    return withTransactionRetry(
      this.database,
      async (tx) => {
        await lockCurrentPaymentCustomer(tx, actor);
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`manual-payment:${reference}`}, 0))`;
        await lockStoredTarget(tx, id);
        const payment = await this.repository.lockPayment(id, tx);
        if (!payment || payment.customerId !== profile.id) throw paymentNotFound();
        const committed = await this.manualReplay(
          tx,
          profile.id,
          id,
          reference,
          requestFingerprint,
        );
        if (committed) return committed;
        this.assertPayable(payment);
        if (payment.bookingId)
          throw paymentConflict(
            "Booking deposits are disabled under the approved request-and-confirm policy",
          );
        await assertFinanceGate(tx);
        if (payment.vehicleTransactionId) await approvedPolicy(tx, "vehicle");
        await this.assertNoUnresolvedAttempt(id, tx);
        await this.assertCurrentPaymentSource(payment, tx);
        const latest = await tx.paymentAttempt.aggregate({
          where: { paymentId: id },
          _max: { attemptNumber: true },
        });
        const attempt = await this.repository.createAttempt(
          {
            paymentId: id,
            attemptNumber: (latest._max.attemptNumber ?? 0) + 1,
            internalReference: reference,
            provider: "MANUAL",
            method: input.method,
            status: "PENDING",
            verificationStatus: "UNVERIFIED",
            amountKobo: payment.amountKobo,
            currency: payment.currency,
            redactedGatewayData: { requestFingerprint },
          },
          tx,
        );
        await tx.manualPaymentReview.create({
          data: {
            paymentAttemptId: attempt.id,
            submittedByUserId: actor.userId,
            ...(input.bankReference ? { bankReference: input.bankReference } : {}),
            payerName: input.payerName,
            transferredAt: new Date(input.transferredAt),
            ...(evidence
              ? {
                  evidenceObjectKey: evidence.objectKey,
                  evidenceSha256: evidence.checksumSha256,
                }
              : {}),
          },
        });
        await tx.payment.update({ where: { id }, data: { status: "REQUIRES_REVIEW" } });
        await appendAuditEvent(tx, {
          actorUserId: actor.userId,
          action: "CREATE",
          entityType: "PAYMENT_ATTEMPT",
          entityId: attempt.id,
          newValues: { provider: "MANUAL", paymentId: id },
          context,
        });
        return paymentJsonSafe({
          ...(await this.repository.get(id, tx)),
          replayed: false,
        });
      },
      { isolationLevel: "Serializable" },
    );
  }

  async createEvidenceUpload(
    actor: AuthenticatedActor,
    paymentId: string,
    input: PaymentEvidenceUploadInput,
  ) {
    assertPaymentCustomer(actor);
    const profile = await this.repository.customerProfile(actor.userId);
    if (!profile || !(await this.repository.owned(paymentId, profile.id)))
      throw paymentNotFound();
    const issued = issuePaymentEvidenceTicket({
      actorUserId: actor.userId,
      paymentId,
      ...input,
    });
    return {
      upload: await this.storage.createUpload({
        key: issued.payload.objectKey,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        checksumSha256: input.checksumSha256,
      }),
      evidenceToken: issued.ticket,
    };
  }

  async reviewManual(
    actor: AuthenticatedActor,
    attemptId: string,
    input: ManualReviewInput,
    context: RequestSecurityContext,
  ) {
    assertPaymentApprover(actor);
    return withTransactionRetry(this.database, async (tx) => {
      await lockAccessActor(tx, actor);
      const attempt = await tx.paymentAttempt.findUnique({
        where: { id: attemptId },
        include: { manualReview: true, payment: true },
      });
      if (!attempt?.manualReview || attempt.provider !== "MANUAL")
        throw paymentNotFound();
      if (attempt.manualReview.status !== "PENDING")
        throw paymentConflict("Manual payment was already reviewed");
      if (attempt.manualReview.submittedByUserId === actor.userId)
        throw paymentConflict("A different operator must approve this payment");
      const now = new Date();
      const decision = await tx.manualPaymentReview.updateMany({
        where: { id: attempt.manualReview.id, status: "PENDING" },
        data: {
          status: input.decision,
          reviewedByUserId: actor.userId,
          reviewedAt: now,
          reviewerNote: input.reviewerNote,
        },
      });
      if (decision.count !== 1)
        throw paymentConflict("Manual payment was already reviewed");
      if (input.decision === "APPROVED") {
        await tx.paymentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: "SUCCESSFUL",
            verificationStatus: "VERIFIED",
            verifiedAmountKobo: attempt.amountKobo,
            verifiedCurrency: attempt.currency,
            paidAt: attempt.manualReview.transferredAt ?? now,
            verifiedAt: now,
          },
        });
        await this.settle(
          tx,
          attempt.paymentId,
          attempt.id,
          attempt.manualReview.transferredAt ?? now,
        );
      } else {
        await tx.paymentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: "FAILED",
            failureCode: "MANUAL_REJECTED",
            failureMessage: "Manual payment evidence was rejected",
            failedAt: now,
          },
        });
        await tx.payment.updateMany({
          where: { id: attempt.paymentId, status: "REQUIRES_REVIEW" },
          data: { status: "REQUIRES_PAYMENT" },
        });
      }
      await appendAuditEvent(tx, {
        actorUserId: actor.userId,
        action:
          input.decision === "APPROVED" ? "MANUAL_PAYMENT_APPROVED" : "STATUS_CHANGE",
        entityType: "PAYMENT_ATTEMPT",
        entityId: attempt.id,
        newValues: { decision: input.decision },
        context,
      });
      const updated = await this.repository.staffGet(attempt.paymentId, tx);
      if (!updated) throw paymentNotFound();
      return paymentJsonSafe(staffPaymentView(updated, actor.userId));
    });
  }

  async manualEvidenceAccess(
    actor: AuthenticatedActor,
    attemptId: string,
    context: RequestSecurityContext,
  ) {
    assertPaymentOperator(actor);
    const objectKey = await this.database.$transaction(async (tx) => {
      await lockAccessActor(tx, actor);
      const attempt = await this.repository.attempt(attemptId, tx);
      if (!attempt?.manualReview?.evidenceObjectKey) throw paymentNotFound();
      await this.assertBranch(actor, attempt.paymentId, tx);
      await appendAuditEvent(tx, {
        actorUserId: actor.userId,
        action: "READ",
        entityType: "PAYMENT_ATTEMPT",
        entityId: attemptId,
        newValues: { privateEvidence: true },
        context,
      });
      return attempt.manualReview.evidenceObjectKey;
    });
    return {
      url: await this.storage.createView(objectKey),
      expiresInSeconds: env.ASSET_DOWNLOAD_TTL_SECONDS,
    };
  }

  async requestRefund(
    actor: AuthenticatedActor,
    input: RefundCreateInput,
    rawKey: string,
    context: RequestSecurityContext,
  ) {
    assertPaymentOperator(actor);
    const keyHash = hashToken(
      "refund-idempotency",
      `${input.paymentAttemptId}:${rawKey}`,
    );
    return withTransactionRetry(this.database, async (tx) => {
      await lockAccessActor(tx, actor);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`refund:${keyHash}`}, 0))`;
      const existing = await tx.refund.findUnique({
        where: { idempotencyKeyHash: keyHash },
        select: refundQueueSelect,
      });
      if (existing) {
        if (
          existing.requestedByUserId !== actor.userId ||
          existing.paymentAttemptId !== input.paymentAttemptId ||
          existing.amountKobo !== input.amountKobo ||
          (existing.supplyRemedyChoiceId ?? null) !==
            (input.supplyRemedyChoiceId ?? null) ||
          existing.reason !== input.reason
        )
          throw paymentIdempotencyConflict();
        await this.assertBranch(
          actor,
          (
            await tx.paymentAttempt.findUniqueOrThrow({
              where: { id: existing.paymentAttemptId },
            })
          ).paymentId,
          tx,
        );
        return paymentJsonSafe({ refund: existing, replayed: true });
      }
      const attempt = await this.repository.attempt(input.paymentAttemptId, tx);
      if (
        !attempt ||
        attempt.status !== "SUCCESSFUL" ||
        attempt.verificationStatus !== "VERIFIED"
      )
        throw paymentNotFound();
      await this.assertBranch(actor, attempt.paymentId, tx);
      const cancellationRecovery = !input.supplyRemedyChoiceId
        ? await preconfirmationSupplyCancellationBasis(tx, attempt.payment.orderId)
        : undefined;
      if (!cancellationRecovery)
        await assertSupplyRefundBinding(tx, {
          orderId: attempt.payment.orderId,
          choiceId: input.supplyRemedyChoiceId,
          amountKobo: input.amountKobo,
        });
      if (
        await tx.paymentDispute.count({
          where: { paymentAttemptId: attempt.id, status: { not: "WON" } },
        })
      )
        throw paymentConflict(
          "Reconcile the dispute and any chargeback before requesting a separate refund",
        );
      await tx.$queryRaw`SELECT "id" FROM "PaymentAttempt" WHERE "id" = ${input.paymentAttemptId}::uuid FOR UPDATE`;
      const committed =
        (
          await tx.refund.aggregate({
            where: {
              paymentAttemptId: input.paymentAttemptId,
              status: { notIn: ["FAILED", "CANCELLED"] },
            },
            _sum: { amountKobo: true },
          })
        )._sum.amountKobo ?? 0n;
      if (committed + input.amountKobo > attempt.amountKobo)
        throw paymentConflict("Refund total exceeds the captured amount");
      if (attempt.payment.orderId) {
        const cancelledGuestOrder = await tx.order.findFirst({
          where: {
            id: attempt.payment.orderId,
            guestId: { not: null },
            customerId: null,
            status: "CANCELLED",
            confirmedAt: null,
          },
          select: { id: true },
        });
        if (
          (cancelledGuestOrder || cancellationRecovery) &&
          input.amountKobo !== attempt.amountKobo - committed
        )
          throw paymentConflict(
            "Cancellation before confirmation is free. Request the full remaining verified amount; a separate operator must approve the refund.",
          );
      }
      const refundPolicy = await approvedPolicy(tx, "manual-refund");
      const refund = await tx.refund.create({
        select: refundQueueSelect,
        data: {
          policyVersionId: refundPolicy.id,
          policySnapshot: {
            ...policySnapshot(refundPolicy),
            ...(cancellationRecovery
              ? { preConfirmationCancellation: cancellationRecovery }
              : {}),
          },
          paymentAttemptId: input.paymentAttemptId,
          supplyRemedyChoiceId: input.supplyRemedyChoiceId ?? null,
          requestedByUserId: actor.userId,
          refundNumber: refundNumber(),
          idempotencyKeyHash: keyHash,
          amountKobo: input.amountKobo,
          currency: attempt.currency,
          reason: input.reason,
        },
      });
      await appendAuditEvent(tx, {
        actorUserId: actor.userId,
        action: "REFUND_REQUESTED",
        entityType: "REFUND",
        entityId: refund.id,
        newValues: {
          amountKobo: refund.amountKobo.toString(),
          ...(input.supplyRemedyChoiceId
            ? { supplyRemedyChoiceId: input.supplyRemedyChoiceId }
            : {}),
          paymentAttemptId: input.paymentAttemptId,
        },
        context,
      });
      return paymentJsonSafe({ refund, replayed: false });
    });
  }

  async recoverRefund(
    actor: AuthenticatedActor,
    attemptId: string,
    rawKey: string,
    context: RequestSecurityContext,
  ) {
    assertPaymentOperator(actor);
    const existing = await this.database.refund.findUnique({
      where: {
        idempotencyKeyHash: hashToken("refund-idempotency", `${attemptId}:${rawKey}`),
      },
      select: refundQueueSelect,
    });
    if (existing && existing.requestedByUserId !== actor.userId) throw paymentNotFound();
    if (existing) {
      const attempt = await this.repository.attempt(attemptId);
      if (!attempt) throw paymentNotFound();
      await this.assertBranch(actor, attempt.paymentId);
    }
    await this.database.$transaction((tx) =>
      appendAuditEvent(tx, {
        actorUserId: actor.userId,
        action: "READ",
        entityType: "REFUND",
        entityId: existing?.id ?? null,
        newValues: { originalRefundRequest: true, found: existing !== null },
        context,
      }),
    );
    // Absence is only a current observation, never proof an in-flight request failed.
    return paymentJsonSafe({ found: existing !== null, refund: existing });
  }

  async decideRefund(
    actor: AuthenticatedActor,
    id: string,
    input: RefundDecisionInput,
    context: RequestSecurityContext,
  ) {
    await assertCapability(this.database, actor, "REFUND_APPROVE");
    await withTransactionRetry(this.database, async (tx) => {
      await lockAccessActor(tx, actor);
      await assertCapability(tx, actor, "REFUND_APPROVE");
      const rows = await tx.$queryRaw<
        Array<{ id: string }>
      >`SELECT "id" FROM "Refund" WHERE "id" = ${id}::uuid FOR UPDATE`;
      if (!rows.length) throw paymentNotFound();
      const refund = await tx.refund.findUnique({
        where: { id },
        include: { paymentAttempt: true },
      });
      if (!refund || refund.status !== "REQUESTED")
        throw paymentConflict("Refund was already decided");
      if (refund.requestedByUserId === actor.userId)
        throw paymentConflict("A different operator must approve this refund");
      if (input.decision === "APPROVED") {
        await tx.$queryRaw`SELECT "id" FROM "PaymentAttempt" WHERE "id" = ${refund.paymentAttemptId}::uuid FOR UPDATE`;
        if (
          await tx.paymentDispute.count({
            where: { paymentAttemptId: refund.paymentAttemptId, status: { not: "WON" } },
          })
        )
          throw paymentConflict(
            "Reconcile the dispute and any chargeback before approving this refund",
          );
      }
      const now = await databaseClock(tx);
      const authority =
        input.decision === "APPROVED"
          ? await assertRefundAuthority(tx, actor, refund, now)
          : {};
      const requiresOfflineProcessing =
        input.decision === "APPROVED" &&
        (refund.paymentAttempt.provider === "MANUAL" ||
          !refund.paymentAttempt.gatewayTransactionId);
      await tx.refund.update({
        where: { id },
        data:
          input.decision === "APPROVED"
            ? {
                status: requiresOfflineProcessing ? "NEEDS_ATTENTION" : "APPROVED",
                approvedByUserId: actor.userId,
                approvedAt: now,
                ...(requiresOfflineProcessing
                  ? { providerStatus: "OFFLINE_PROCESSING_REQUIRED" }
                  : {}),
              }
            : {
                status: "CANCELLED",
                cancelledAt: now,
                ...(input.note ? { failureMessage: input.note } : {}),
              },
      });
      await appendAuditEvent(tx, {
        actorUserId: actor.userId,
        action: input.decision === "APPROVED" ? "REFUND_APPROVED" : "STATUS_CHANGE",
        entityType: "REFUND",
        entityId: id,
        newValues: {
          decision: input.decision,
          ...authority,
          ...(input.decision === "CANCELLED" ? { note: input.note ?? null } : {}),
        },
        context,
      });
      await snapshotRefundClock(tx, id);
    });
    // Dispatch is durable and owned by RefundWorker, including crash recovery.
    return paymentJsonSafe(
      refundCurrentRecord(
        await this.database.refund.findUniqueOrThrow({
          where: { id },
          select: refundCurrentSelect,
        }),
        input.decision === "CANCELLED" ? (input.note ?? null) : null,
      ),
    );
  }

  async ingestWebhook(
    event: PaystackWebhookEvent,
    payloadSha256: string,
    context: RequestSecurityContext,
    retryClaim?: WebhookClaim,
  ) {
    const deduplicationKey = createHash("sha256")
      .update(`${event.eventType}:${event.providerEventId ?? ""}:${payloadSha256}`)
      .digest("hex");
    let claim = retryClaim;
    if (!claim)
      try {
        const created = await this.database.paymentWebhookEvent.create({
          data: {
            provider: "PAYSTACK",
            providerEventId: event.providerEventId,
            deduplicationKey,
            eventType: event.eventType,
            payloadSha256,
            signatureVerifiedAt: new Date(),
            redactedPayload: {
              eventType: event.eventType,
              ...(event.domain ? { domain: event.domain } : {}),
              providerEventId: event.providerEventId,
              resourceId: event.resourceId,
              reference: event.reference,
              status: event.status,
              amountKobo: event.amountKobo?.toString() ?? null,
              currency: event.currency,
              gatewayTransactionId: event.gatewayTransactionId,
              paidAt: event.paidAt?.toISOString() ?? null,
              providerFeeKobo: event.providerFeeKobo?.toString() ?? null,
              method: event.method,
              category: event.category,
              responseDueAt: event.responseDueAt?.toISOString() ?? null,
              ...(event.disputeLookupRequired ? { disputeLookupRequired: true } : {}),
            },
          },
        });
        claim = {
          id: created.id,
          processingAttempts: created.processingAttempts,
          status: "RECEIVED",
        };
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          const existing = await this.database.paymentWebhookEvent.findFirst({
            where: {
              provider: "PAYSTACK",
              OR: [
                { deduplicationKey },
                ...(event.providerEventId
                  ? [{ providerEventId: event.providerEventId }]
                  : []),
              ],
            },
            select: { id: true },
          });
          if (!existing) throw error;
          // The durable event already owns retry timing and its budget. Provider
          // redelivery must not take over an active lease or bypass a dead letter.
          return { accepted: true, duplicate: true };
        } else {
          throw error;
        }
      }
    if (!claim) throw new LostWebhookClaim();
    if (
      retryClaim &&
      !(await this.database.paymentWebhookEvent.findFirst({
        where: { ...claim, provider: "PAYSTACK", deduplicationKey },
        select: { id: true },
      }))
    )
      return { accepted: true, duplicate: true };
    try {
      await this.processPaystackWebhook(event, context, claim);
    } catch (error) {
      if (!(error instanceof LostWebhookClaim)) throw error;
    }
    return { accepted: true, duplicate: retryClaim !== undefined };
  }

  private async processPaystackWebhook(
    event: PaystackWebhookEvent,
    context: RequestSecurityContext,
    claim: WebhookClaim,
  ) {
    if (event.eventType.startsWith("refund.")) {
      await this.applyRefundWebhook(event, claim);
      return;
    }
    if (event.eventType.startsWith("charge.dispute.")) {
      await this.applyDisputeWebhook(event, claim, context);
      return;
    }
    if (
      event.eventType !== "charge.success" ||
      !event.reference ||
      event.amountKobo === null ||
      !event.currency ||
      !event.gatewayTransactionId
    ) {
      await writeWebhookResult(this.database, claim, {
        status: "PROCESSED",
        processedAt: new Date(),
      });
      return;
    }
    const attempt = await this.repository.attemptByReference(event.reference);
    if (!attempt || attempt.provider !== "PAYSTACK") {
      await withTransactionRetry(this.database, async (tx) => {
        await writeWebhookResult(tx, claim, {
          status: "FAILED",
          failedAt: new Date(),
          nextAttemptAt: new Date(Date.now() + 60_000),
          lockedAt: null,
          lastErrorCode: "UNKNOWN_PAYMENT_REFERENCE",
          lastErrorMessage:
            "Signed event retained for reconciliation; payment reference not found",
        });
      });
      return;
    }
    // Disabling the provider pauses recovery; it must not silently accept a
    // stored event from a different environment after configuration changes.
    if (env.PAYSTACK_MODE === "disabled") throw providerUnavailable();
    if (
      event.status !== "success" ||
      (event.domain !== undefined && event.domain !== env.PAYSTACK_MODE)
    ) {
      await writeWebhookResult(this.database, claim, {
        status: "DEAD_LETTER",
        failedAt: new Date(),
        nextAttemptAt: null,
        lastErrorCode: "PAYSTACK_EVENT_FACTS_MISMATCH",
        lastErrorMessage: "Signed payment event status or environment does not match",
      });
      return;
    }
    if (event.domain === undefined) {
      // Older durable events did not retain the provider domain. Do not infer it:
      // recover from an authoritative lookup, which validates mode and reference.
      const verified = await this.providers.get("PAYSTACK").verify(event.reference);
      await this.applyVerifiedAttempt(attempt.id, verified, context, null, claim);
      return;
    }
    await this.applyVerifiedAttempt(
      attempt.id,
      {
        reference: event.reference,
        gatewayTransactionId: event.gatewayTransactionId,
        status: "success",
        amountKobo: event.amountKobo,
        currency: event.currency,
        paidAt: event.paidAt,
        providerFeeKobo: event.providerFeeKobo,
        method: event.method,
      },
      context,
      null,
      claim,
    );
  }

  async ingestMonnifyWebhook(
    event: MonnifyWebhookEvent,
    payloadSha256: string,
    signatureVerified: boolean,
    context: RequestSecurityContext,
  ) {
    if (event.kind === "ignored" && !signatureVerified)
      return { accepted: true, duplicate: false, ignored: true };

    const deduplicationKey = createHash("sha256")
      .update(`${event.eventType}:${event.providerEventId ?? ""}:${payloadSha256}`)
      .digest("hex");
    const existing = await this.database.paymentWebhookEvent.findFirst({
      where: {
        provider: "MONNIFY",
        OR: [
          { deduplicationKey },
          ...(event.providerEventId ? [{ providerEventId: event.providerEventId }] : []),
        ],
      },
      select: { id: true, status: true },
    });
    if (existing) {
      return { accepted: true, duplicate: true };
    }

    const now = new Date();
    if (event.kind === "ignored") {
      await this.database.paymentWebhookEvent.create({
        data: {
          provider: "MONNIFY",
          providerEventId: null,
          deduplicationKey,
          eventType: event.eventType,
          payloadSha256,
          signatureVerifiedAt: now,
          status: "PROCESSED",
          processedAt: now,
          redactedPayload: { kind: "ignored" },
        },
      });
      return { accepted: true, duplicate: false, ignored: true };
    }

    if (event.kind === "transaction") {
      const attempt = await this.repository.attemptByReference(event.reference);
      if (!attempt || attempt.provider !== "MONNIFY") {
        if (!signatureVerified)
          return { accepted: true, duplicate: false, ignored: true };
        await this.database.paymentWebhookEvent.create({
          data: {
            provider: "MONNIFY",
            providerEventId: event.providerEventId,
            deduplicationKey,
            eventType: event.eventType,
            payloadSha256,
            signatureVerifiedAt: now,
            status: "PROCESSED",
            processedAt: now,
            redactedPayload: { kind: "ignored", reason: "unknown-reference" },
          },
        });
        return { accepted: true, duplicate: false, ignored: true };
      }
      const verified = await this.providers.get("MONNIFY").verify(event.reference);
      const payload = {
        kind: "transaction" as const,
        reference: verified.reference,
        gatewayTransactionId: verified.gatewayTransactionId,
        status: verified.status,
        amountKobo: verified.amountKobo.toString(),
        currency: verified.currency,
        paidAt: verified.paidAt?.toISOString() ?? null,
        providerFeeKobo: verified.providerFeeKobo?.toString() ?? null,
        method: verified.method,
      };
      const eventMatchesProvider =
        !signatureVerified ||
        (event.reference === verified.reference &&
          event.gatewayTransactionId === verified.gatewayTransactionId &&
          event.amountKobo === verified.amountKobo &&
          event.currency === verified.currency);
      const webhookData = {
        paymentAttemptId: attempt.id,
        provider: "MONNIFY",
        providerEventId: event.providerEventId,
        deduplicationKey,
        eventType: event.eventType,
        payloadSha256,
        ...(signatureVerified ? { signatureVerifiedAt: now } : {}),
        providerVerifiedAt: now,
        redactedPayload: payload,
      } satisfies Prisma.PaymentWebhookEventUncheckedCreateInput;
      if (!eventMatchesProvider) {
        await withTransactionRetry(this.database, async (tx) => {
          // Publish the receipt and its review hold atomically. A retry worker
          // must never see this mismatched event as eligible for settlement.
          await tx.paymentWebhookEvent.create({
            data: {
              ...webhookData,
              status: "PROCESSED",
              processedAt: now,
              processingAttempts: 1,
            },
          });
          await tx.payment.updateMany({
            where: { id: attempt.paymentId, status: { not: "SUCCEEDED" } },
            data: { status: "REQUIRES_REVIEW", cancelledAt: null, expiredAt: null },
          });
          await tx.paymentAnomaly.create({
            data: {
              paymentId: attempt.paymentId,
              paymentAttemptId: attempt.id,
              type: "OTHER",
              summary: "Monnify webhook facts differed from provider verification",
            },
          });
        });
        return { accepted: true, duplicate: false };
      }
      const record = await this.database.paymentWebhookEvent.create({
        data: webhookData,
      });
      await this.retryMonnifyWebhook(record.id, context);
      return { accepted: true, duplicate: false };
    }

    const refund = await this.database.refund.findUnique({
      where: { providerRefundId: event.refundReference },
      include: { paymentAttempt: true },
    });
    if (!refund || refund.paymentAttempt.provider !== "MONNIFY") {
      if (!signatureVerified) return { accepted: true, duplicate: false, ignored: true };
      await this.database.paymentWebhookEvent.create({
        data: {
          provider: "MONNIFY",
          providerEventId: event.providerEventId,
          deduplicationKey,
          eventType: event.eventType,
          payloadSha256,
          signatureVerifiedAt: now,
          status: "PROCESSED",
          processedAt: now,
          redactedPayload: { kind: "ignored", reason: "unknown-refund" },
        },
      });
      return { accepted: true, duplicate: false, ignored: true };
    }
    const adapter = this.providers.get("MONNIFY");
    const verified = adapter.verifyRefund
      ? await adapter.verifyRefund(event.refundReference)
      : null;
    if (!verified && !signatureVerified) throw paymentVerificationFailed();
    const amountKobo =
      verified?.amountKobo ?? (signatureVerified ? event.amountKobo : null);
    const currency = verified?.currency ?? (signatureVerified ? event.currency : null);
    const status =
      verified?.status ??
      (event.eventType === "SUCCESSFUL_REFUND" ? "succeeded" : "failed");
    const record = await this.database.paymentWebhookEvent.create({
      data: {
        refundId: refund.id,
        provider: "MONNIFY",
        providerEventId: event.providerEventId,
        deduplicationKey,
        eventType: event.eventType,
        payloadSha256,
        ...(signatureVerified ? { signatureVerifiedAt: now } : {}),
        providerVerifiedAt: verified ? now : null,
        redactedPayload: {
          kind: "refund",
          providerRefundId: verified?.providerRefundId ?? event.refundReference,
          status,
          amountKobo: amountKobo?.toString() ?? null,
          currency,
        },
      },
    });
    await this.retryMonnifyWebhook(record.id, context);
    return { accepted: true, duplicate: false };
  }

  async retryMonnifyWebhook(
    id: string,
    context: RequestSecurityContext,
    retryClaim?: WebhookClaim,
  ): Promise<void> {
    const record = await this.database.paymentWebhookEvent.findUnique({
      where: { id },
      select: {
        provider: true,
        status: true,
        processingAttempts: true,
        paymentAttemptId: true,
        refundId: true,
        redactedPayload: true,
      },
    });
    if (!record || record.provider !== "MONNIFY") return;
    const claim = retryClaim ?? {
      id,
      status: "RECEIVED" as const,
      processingAttempts: record.processingAttempts,
    };
    if (
      claim.id !== id ||
      record.status !== claim.status ||
      record.processingAttempts !== claim.processingAttempts
    )
      return;
    try {
      if (record.paymentAttemptId) {
        const payload = monnifyTransactionRetrySchema.parse(record.redactedPayload);
        await this.applyVerifiedAttempt(
          record.paymentAttemptId,
          {
            reference: payload.reference,
            gatewayTransactionId: payload.gatewayTransactionId,
            status: payload.status,
            amountKobo: BigInt(payload.amountKobo),
            currency: payload.currency,
            paidAt: payload.paidAt ? new Date(payload.paidAt) : null,
            providerFeeKobo:
              payload.providerFeeKobo === null ? null : BigInt(payload.providerFeeKobo),
            method: payload.method,
          },
          context,
          null,
          claim,
        );
        return;
      }
      if (record.refundId) {
        const payload = monnifyRefundRetrySchema.parse(record.redactedPayload);
        await this.applyMonnifyRefund(record.refundId, claim, payload);
        return;
      }
      await writeWebhookResult(this.database, claim, {
        status: "PROCESSED",
        processedAt: new Date(),
      });
    } catch (error) {
      if (!(error instanceof LostWebhookClaim)) throw error;
    }
  }

  private async applyMonnifyRefund(
    refundId: string,
    claim: WebhookClaim,
    result: z.infer<typeof monnifyRefundRetrySchema>,
  ): Promise<void> {
    await withTransactionRetry(this.database, async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Refund" WHERE "id" = ${refundId}::uuid FOR UPDATE`;
      const refund = await tx.refund.findUniqueOrThrow({ where: { id: refundId } });
      const now = new Date();
      const observation: VerifiedRefund = {
        ...result,
        amountKobo: result.amountKobo === null ? null : BigInt(result.amountKobo),
      };
      const exact = refundObservationMatches(refund, observation);
      if (!exact || (refund.status === "SUCCEEDED" && result.status === "failed"))
        await recordRefundObservationConflict(tx, refund, observation, "MONNIFY_WEBHOOK");
      if (!exact) {
        if (refund.status !== "SUCCEEDED")
          await tx.refund.update({
            where: { id: refundId },
            data: {
              status: "NEEDS_ATTENTION",
              providerStatus: "REFUND_MISMATCH",
              nextReconcileAt: null,
              reconciliationToken: null,
              reconciliationLeaseUntil: null,
            },
          });
      } else if (result.status === "succeeded" && refund.status !== "SUCCEEDED") {
        await tx.refund.update({
          where: { id: refundId },
          data: {
            status: "SUCCEEDED",
            processedAt: now,
            providerStatus: result.status,
            nextReconcileAt: null,
            reconciliationToken: null,
            reconciliationLeaseUntil: null,
          },
        });
        await tx.paymentLedgerEntry.upsert({
          where: { sourceKey: `refund:${refundId}` },
          create: {
            refundId,
            sourceKey: `refund:${refundId}`,
            type: "REFUND",
            direction: "DEBIT",
            amountKobo: refund.amountKobo,
            currency: refund.currency,
            occurredAt: now,
          },
          update: {},
        });
      } else if (result.status === "failed") {
        await tx.refund.updateMany({
          where: { id: refundId, status: { notIn: ["SUCCEEDED", "NEEDS_ATTENTION"] } },
          data: {
            status: "FAILED",
            failedAt: now,
            providerStatus: result.status,
            nextReconcileAt: null,
            reconciliationToken: null,
            reconciliationLeaseUntil: null,
          },
        });
      }
      await writeWebhookResult(tx, claim, {
        status: "PROCESSED",
        processedAt: now,
      });
    });
  }

  private async applyRefundWebhook(event: PaystackWebhookEvent, claim: WebhookClaim) {
    const candidates = await this.database.refund.findMany({
      where: {
        paymentAttempt: {
          provider: "PAYSTACK",
          ...(event.resourceId || !event.reference
            ? {}
            : { internalReference: event.reference }),
        },
        ...(event.resourceId
          ? { providerRefundId: event.resourceId }
          : event.reference
            ? { amountKobo: event.amountKobo ?? -1n }
            : { id: "00000000-0000-0000-0000-000000000000" }),
      },
      take: 2,
    });
    const candidate = candidates.length === 1 ? candidates[0] : undefined;
    // A refund webhook can precede the POST response. Retain it for bounded retry.
    if (!candidate?.providerRefundId) {
      await writeWebhookResult(this.database, claim, {
        status: "FAILED",
        nextAttemptAt: new Date(Date.now() + 60_000),
        lockedAt: null,
        lastErrorCode: "REFUND_CORRELATION_PENDING",
        lastErrorMessage: "Awaiting unique provider refund correlation",
      });
      return;
    }
    const provider = this.providers.get("PAYSTACK");
    // Newer Paystack refund events omit the numeric refund id; fetch the stored id
    // before applying their state, rather than guessing which partial refund moved.
    const verified =
      event.resourceId === null && provider.verifyRefund
        ? await provider.verifyRefund(candidate.providerRefundId)
        : null;
    if (event.resourceId === null && !verified)
      throw paymentConflict("Refund requires authoritative provider verification");
    await this.database.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Refund" WHERE "id" = ${candidate.id}::uuid FOR UPDATE`;
      const refund = await tx.refund.findUniqueOrThrow({ where: { id: candidate.id } });
      const state =
        verified?.status ??
        (event.status === "processed"
          ? "succeeded"
          : ["failed", "needs-attention"].includes(event.status ?? "")
            ? "failed"
            : "pending");
      const now = new Date();
      const observation: VerifiedRefund = verified ?? {
        providerRefundId: event.resourceId!,
        status: state,
        amountKobo: event.amountKobo,
        currency: event.currency,
      };
      const exact = refundObservationMatches(refund, observation);
      if (!exact || (refund.status === "SUCCEEDED" && state === "failed"))
        await recordRefundObservationConflict(
          tx,
          refund,
          observation,
          "PAYSTACK_WEBHOOK",
        );
      // A later pending/failed event cannot release a review hold or erase its reason.
      if (
        refund.status !== "SUCCEEDED" &&
        !(refund.status === "NEEDS_ATTENTION" && exact && state !== "succeeded")
      ) {
        await tx.refund.update({
          where: { id: refund.id },
          data: {
            status:
              !exact || state === "failed"
                ? "NEEDS_ATTENTION"
                : state === "succeeded"
                  ? "SUCCEEDED"
                  : "PENDING",
            providerStatus: exact ? event.status : "REFUND_MISMATCH",
            reconciliationToken: null,
            reconciliationLeaseUntil: null,
            ...(!exact || state === "failed" ? { nextReconcileAt: null } : {}),
            ...(exact && state === "succeeded"
              ? { processedAt: now, nextReconcileAt: null }
              : {}),
          },
        });
        if (exact && state === "succeeded")
          await tx.paymentLedgerEntry.upsert({
            where: { sourceKey: `refund:${refund.id}` },
            update: {},
            create: {
              refundId: refund.id,
              sourceKey: `refund:${refund.id}`,
              type: "REFUND",
              direction: "DEBIT",
              amountKobo: refund.amountKobo,
              currency: refund.currency,
              occurredAt: now,
            },
          });
      }
      await writeWebhookResult(tx, claim, {
        refundId: refund.id,
        status: "PROCESSED",
        processedAt: now,
        lockedAt: null,
      });
    });
  }

  private async applyDisputeWebhook(
    event: PaystackWebhookEvent,
    claim: WebhookClaim,
    context: RequestSecurityContext,
  ) {
    const originalReference = event.reference;
    const adapter = event.disputeLookupRequired ? this.providers.get("PAYSTACK") : null;
    if (event.disputeLookupRequired && (!event.resourceId || !adapter?.verifyDispute))
      throw providerUnavailable();
    // Fetch outside the transaction: retries must observe the provider again and
    // must never hold a financial row lock across network I/O.
    const verified = adapter?.verifyDispute
      ? await adapter.verifyDispute(event.resourceId!)
      : null;
    if (verified && verified.providerDisputeId !== event.resourceId)
      throw providerUnavailable();
    const outcome = verified ? disputeOutcome(verified) : null;
    if (verified && outcome)
      event = {
        ...event,
        reference: verified.reference,
        gatewayTransactionId: verified.gatewayTransactionId,
        amountKobo: verified.transactionAmountKobo,
        currency: verified.currency,
        status: outcome.status,
        category: verified.category,
        responseDueAt: verified.responseDueAt,
      };
    await withTransactionRetry(this.database, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`dispute:${event.resourceId}`}, 0))`;
      const attempt = event.reference
        ? await tx.paymentAttempt.findUnique({
            where: { internalReference: event.reference },
          })
        : null;
      const now = new Date();
      if (
        !attempt ||
        attempt.provider !== "PAYSTACK" ||
        !event.resourceId ||
        event.amountKobo === null ||
        !event.currency
      ) {
        await writeWebhookResult(tx, claim, {
          status: "FAILED",
          failedAt: now,
          nextAttemptAt: new Date(Date.now() + 60_000),
          lockedAt: null,
          lastErrorCode: "UNMATCHED_DISPUTE",
          lastErrorMessage:
            "Signed dispute requires provider reconciliation; reference or required facts missing",
        });
        return;
      }
      const rawStatus =
        event.status?.toUpperCase().replaceAll(" ", "_") ?? "AWAITING_RESPONSE";
      await lockRefundDispatch(tx, attempt.id);
      if (
        verified &&
        ((originalReference !== null && originalReference !== verified.reference) ||
          attempt.status !== "SUCCESSFUL" ||
          attempt.gatewayTransactionId !== verified.gatewayTransactionId ||
          attempt.verifiedAmountKobo !== verified.transactionAmountKobo ||
          attempt.verifiedCurrency !== verified.currency ||
          verified.currency !== "NGN" ||
          (verified.resolvedAt !== null &&
            verified.resolvedAt.getTime() > now.getTime()) ||
          (verified.updatedAt !== null && verified.updatedAt.getTime() > now.getTime()))
      ) {
        await tx.paymentAnomaly.create({
          data: {
            paymentAttemptId: attempt.id,
            type: "OTHER",
            summary:
              "Verified dispute does not match the captured payment or has future timestamps",
            details: { source: "PAYSTACK_DISPUTE", providerDisputeId: event.resourceId },
          },
        });
        await writeWebhookResult(tx, claim, {
          status: "FAILED",
          failedAt: now,
          lockedAt: null,
          nextAttemptAt: new Date(now.getTime() + 60_000),
          lastErrorCode: "DISPUTE_VERIFICATION_CONFLICT",
          lastErrorMessage:
            "Dispute requires review of provider identity, capture or timestamps",
        });
        return;
      }
      const status =
        (
          [
            "AWAITING_RESPONSE",
            "UNDER_REVIEW",
            "WON",
            "LOST",
            "ACCEPTED",
            "EXPIRED",
          ] as const
        ).find((value) => value === rawStatus) ?? "UNDER_REVIEW";
      const rawCategory = event.category?.toUpperCase().replaceAll(" ", "_") ?? "OTHER";
      const category =
        (
          [
            "NOT_RECOGNIZED",
            "FRAUD",
            "NOT_RECEIVED",
            "NOT_AS_DESCRIBED",
            "DUPLICATE_CHARGE",
            "REFUND_NOT_RECEIVED",
            "OTHER",
          ] as const
        ).find((value) => value === rawCategory) ?? "OTHER";
      const terminal = ["WON", "LOST", "ACCEPTED", "EXPIRED"].includes(status);
      const providerDisputeId = event.resourceId;
      await tx.$queryRaw`SELECT "id" FROM "PaymentDispute" WHERE "provider" = 'PAYSTACK' AND "providerDisputeId" = ${providerDisputeId} FOR UPDATE`;
      const prior = await tx.paymentDispute.findUnique({
        where: {
          provider_providerDisputeId: { provider: "PAYSTACK", providerDisputeId },
        },
      });
      if (prior) {
        const identityConflict =
          prior.paymentAttemptId !== attempt.id ||
          prior.amountKobo !== event.amountKobo ||
          prior.currency !== event.currency;
        const resolved =
          prior.resolvedAt !== null ||
          ["WON", "LOST", "ACCEPTED", "EXPIRED"].includes(prior.status);
        const resolutionConflict =
          resolved &&
          terminal &&
          (prior.status !== status ||
            (verified !== null &&
              prior.chargebackAmountKobo !== outcome?.chargebackAmountKobo));
        if (identityConflict || resolved) {
          if (identityConflict || resolutionConflict)
            await tx.paymentAnomaly.create({
              data: {
                paymentAttemptId: prior.paymentAttemptId,
                disputeId: prior.id,
                type: "OTHER",
                summary:
                  "Provider dispute observation conflicts with the recorded dispute",
                details: {
                  source: "PAYSTACK_DISPUTE",
                  recordedStatus: prior.status,
                  observedStatus: status,
                  paymentIdentityMatched: prior.paymentAttemptId === attempt.id,
                  expectedAmountKobo: prior.amountKobo.toString(),
                  observedAmountKobo: event.amountKobo.toString(),
                  expectedCurrency: prior.currency,
                  observedCurrency: event.currency,
                  ...(verified && outcome
                    ? {
                        expectedChargebackAmountKobo:
                          prior.chargebackAmountKobo?.toString() ?? null,
                        observedChargebackAmountKobo:
                          outcome.chargebackAmountKobo?.toString() ?? null,
                        observedProviderStatus: verified.providerStatus,
                        observedProviderResolution: verified.resolution,
                      }
                    : {}),
                },
              },
            });
          // Preserve completed facts and retain conflicts without applying their
          // status, deadline or ledger effects to the original payment.
          await writeWebhookResult(tx, claim, {
            disputeId: prior.id,
            status: "PROCESSED",
            processedAt: now,
            lockedAt: null,
          });
          return;
        }
        if (
          verified &&
          prior.providerUpdatedAt &&
          (!verified.updatedAt || verified.updatedAt < prior.providerUpdatedAt)
        ) {
          await writeWebhookResult(tx, claim, {
            disputeId: prior.id,
            status: "PROCESSED",
            processedAt: now,
            lockedAt: null,
          });
          return;
        }
      }
      const providerFacts =
        verified && outcome
          ? {
              providerStatus: verified.providerStatus,
              providerResolution: verified.resolution,
              providerReviewReason: outcome.reviewReason,
              providerUpdatedAt: verified.updatedAt,
              chargebackAmountKobo: outcome.chargebackAmountKobo,
            }
          : {};
      const dispute = await tx.paymentDispute.upsert({
        where: {
          provider_providerDisputeId: { provider: "PAYSTACK", providerDisputeId },
        },
        create: {
          paymentAttemptId: attempt.id,
          provider: "PAYSTACK",
          providerDisputeId,
          status,
          category,
          amountKobo: event.amountKobo,
          currency: event.currency,
          openedAt: now,
          responseDueAt: event.responseDueAt,
          ...providerFacts,
          ...(terminal ? { resolvedAt: verified?.resolvedAt ?? now } : {}),
        },
        update: {
          status,
          ...(event.responseDueAt ? { responseDueAt: event.responseDueAt } : {}),
          ...providerFacts,
          ...(terminal ? { resolvedAt: verified?.resolvedAt ?? now } : {}),
        },
      });
      if (
        !terminal &&
        (event.amountKobo !== attempt.amountKobo || event.currency !== attempt.currency)
      )
        await tx.paymentAnomaly.create({
          data: {
            paymentAttemptId: attempt.id,
            disputeId: dispute.id,
            type: "OTHER",
            summary: "Dispute amount or currency differs from the captured attempt",
          },
        });
      if (["LOST", "ACCEPTED"].includes(dispute.status))
        await tx.paymentLedgerEntry.upsert({
          where: { sourceKey: `chargeback:${dispute.id}` },
          create: {
            disputeId: dispute.id,
            sourceKey: `chargeback:${dispute.id}`,
            type: "CHARGEBACK",
            direction: "DEBIT",
            amountKobo: dispute.chargebackAmountKobo ?? dispute.amountKobo,
            currency: dispute.currency,
            occurredAt: dispute.resolvedAt ?? now,
          },
          update: {},
        });
      await writeWebhookResult(tx, claim, {
        disputeId: dispute.id,
        status: "PROCESSED",
        processedAt: now,
      });
      await appendAuditEvent(tx, {
        actorUserId: null,
        action: "DISPUTE_UPDATED",
        entityType: "DISPUTE",
        entityId: dispute.id,
        newValues: { status: dispute.status },
        context,
      });
    });
  }

  private async applyVerifiedAttempt(
    attemptId: string,
    result: VerifiedPayment,
    context: RequestSecurityContext,
    actorUserId: string | null,
    webhook?: WebhookClaim,
  ) {
    await withTransactionRetry(this.database, async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{ id: string }>
      >`SELECT "id" FROM "PaymentAttempt" WHERE "id" = ${attemptId}::uuid FOR UPDATE`;
      if (!rows.length) throw paymentNotFound();
      const attempt = await tx.paymentAttempt.findUnique({
        where: { id: attemptId },
        include: { payment: true },
      });
      if (!attempt) throw paymentNotFound();
      await recordPaymentAttemptObservation(tx, attempt, result);
      const now = new Date();
      const exact =
        result.reference === attempt.internalReference &&
        result.amountKobo === attempt.amountKobo &&
        result.currency === attempt.currency;
      // Lock the provider's receipt identity before deciding who may record it.
      // Attempt-row locks alone cannot serialize two different references.
      const identity =
        attempt.status === "SUCCESSFUL"
          ? attempt.gatewayTransactionId
          : result.status === "success"
            ? result.gatewayTransactionId
            : null;
      let reusedIdentity = false;
      if (identity) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`provider-receipt:${attempt.provider}:${identity}`}, 0))`;
        reusedIdentity =
          (await tx.paymentAttempt.findFirst({
            where: {
              provider: attempt.provider,
              gatewayTransactionId: identity,
              status: "SUCCESSFUL",
              id: { not: attempt.id },
            },
            select: { id: true },
          })) !== null;
      }
      if (attempt.status === "SUCCESSFUL") {
        // The first successful report is immutable. Later observations must not
        // rewrite it, even if a provider now reports the originally expected amount.
        if (reusedIdentity)
          await recordConflictingProviderFacts(
            tx,
            attempt,
            result,
            "REUSED_PROVIDER_TRANSACTION",
          );
        else if (
          attempt.verificationStatus === "VERIFIED" ||
          attempt.verificationStatus === "MISMATCH"
        )
          await this.recordConfirmedCapture(tx, attempt.id, attempt.paidAt ?? now);
        if (
          result.status !== "success" ||
          result.reference !== attempt.internalReference ||
          result.gatewayTransactionId !== attempt.gatewayTransactionId ||
          result.amountKobo !== attempt.verifiedAmountKobo ||
          result.currency !== attempt.verifiedCurrency
        )
          await recordConflictingProviderFacts(tx, attempt, result);
      } else if (
        reusedIdentity ||
        hasVerificationHold(attempt.redactedGatewayData) ||
        result.reference !== attempt.internalReference ||
        (result.status === "success" &&
          (result.currency !== "NGN" ||
            result.amountKobo <= 0n ||
            !result.gatewayTransactionId.trim()))
      ) {
        await holdUnallocatableProviderResult(
          tx,
          attempt,
          result,
          reusedIdentity
            ? "REUSED_PROVIDER_TRANSACTION"
            : "UNALLOCATABLE_PROVIDER_RESULT",
        );
      } else if (result.status === "reversed") {
        // Reversal alone does not identify an approved refund or its amount.
        // Retain the observation and block allocation; never invent ledger money.
        await holdUnallocatableProviderResult(tx, attempt, result);
        await tx.paymentAttempt.update({
          where: { id: attemptId },
          data: { gatewayStatus: "reversed" },
        });
      } else if (result.status !== "success") {
        await tx.paymentAttempt.updateMany({
          where: { id: attemptId, status: { not: "SUCCESSFUL" } },
          data: {
            status:
              result.status === "abandoned"
                ? "ABANDONED"
                : result.status === "failed"
                  ? "FAILED"
                  : "PENDING",
            gatewayStatus: result.status,
            ...(result.status === "failed" ? { failedAt: now } : {}),
            ...(result.status === "abandoned" ? { abandonedAt: now } : {}),
          },
        });
      } else if (!exact) {
        await tx.paymentAttempt.update({
          where: { id: attemptId },
          data: {
            status: "SUCCESSFUL",
            verificationStatus: "MISMATCH",
            verifiedAmountKobo: result.amountKobo,
            verifiedCurrency: result.currency,
            providerReference: result.reference,
            gatewayTransactionId: result.gatewayTransactionId,
            gatewayStatus: result.status,
            paidAt: result.paidAt ?? now,
            verifiedAt: now,
          },
        });
        await this.recordConfirmedCapture(tx, attempt.id, result.paidAt ?? now);
        await tx.payment.updateMany({
          where: { id: attempt.paymentId, status: { not: "SUCCEEDED" } },
          data: { status: "REQUIRES_REVIEW", cancelledAt: null, expiredAt: null },
        });
        await tx.paymentAnomaly.create({
          data: {
            paymentId: attempt.paymentId,
            paymentAttemptId: attemptId,
            type:
              result.currency !== attempt.currency
                ? "CURRENCY_MISMATCH"
                : "AMOUNT_MISMATCH",
            summary: "Provider verification did not match the server-owned payment",
            details: {
              expectedAmountKobo: attempt.amountKobo.toString(),
              receivedAmountKobo: result.amountKobo.toString(),
              expectedCurrency: attempt.currency,
              receivedCurrency: result.currency,
            },
          },
        });
      } else {
        await tx.paymentAttempt.update({
          where: { id: attemptId },
          data: {
            status: "SUCCESSFUL",
            verificationStatus: "VERIFIED",
            verifiedAmountKobo: result.amountKobo,
            verifiedCurrency: result.currency,
            providerReference: result.reference,
            gatewayTransactionId: result.gatewayTransactionId,
            providerFeeKobo: result.providerFeeKobo,
            gatewayStatus: result.status,
            ...(result.method ? { method: methodMap[result.method] ?? "OTHER" } : {}),
            paidAt: result.paidAt ?? now,
            verifiedAt: now,
          },
        });
        await this.settle(tx, attempt.paymentId, attemptId, result.paidAt ?? now);
      }
      if (webhook)
        await writeWebhookResult(tx, webhook, {
          paymentAttemptId: attemptId,
          status: "PROCESSED",
          processedAt: now,
        });
      await appendAuditEvent(tx, {
        actorUserId,
        action: "PAYMENT_VERIFIED",
        entityType: "PAYMENT_ATTEMPT",
        entityId: attemptId,
        newValues: { matched: exact, providerStatus: result.status },
        context,
      });
    });
  }

  private async settle(
    tx: Prisma.TransactionClient,
    paymentId: string,
    attemptId: string,
    occurredAt: Date,
  ) {
    await lockStoredTarget(tx, paymentId);
    // The target is immutable once an attempt exists. Booking expiry and
    // cancellation lock the booking before its payment; settlement must agree.
    const target = await tx.payment.findUniqueOrThrow({
      where: { id: paymentId },
      select: { bookingId: true },
    });
    if (target.bookingId)
      await tx.$queryRaw`SELECT "id" FROM "Booking" WHERE "id" = ${target.bookingId}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "Payment" WHERE "id" = ${paymentId}::uuid FOR UPDATE`;
    const existingPayment = await tx.payment.findUniqueOrThrow({
      where: { id: paymentId },
      select: { status: true, settledAttemptId: true },
    });
    // Capture accounting precedes allocation: a second charge is real money,
    // even though it must never settle this obligation a second time.
    await this.recordConfirmedCapture(tx, attemptId, occurredAt);
    if (existingPayment.status === "SUCCEEDED") {
      if (existingPayment.settledAttemptId !== attemptId)
        await this.recordTargetCaptureAnomaly(
          tx,
          paymentId,
          attemptId,
          "DUPLICATE_SUCCESS",
          "An additional successful charge was received for a settled payment",
        );
      return;
    }
    const current = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (await this.hasSurplusTargetCapture(tx, current)) {
      await tx.payment.update({
        where: { id: paymentId },
        data: { status: "REQUIRES_REVIEW", cancelledAt: null, expiredAt: null },
      });
      await this.recordTargetCaptureAnomaly(
        tx,
        paymentId,
        attemptId,
        "DUPLICATE_SUCCESS",
        "Captured funds could not be allocated because this payable is already paid or the amount exceeds its remaining balance",
      );
      return;
    }
    const payment = await tx.payment.update({
      where: { id: paymentId },
      data: {
        status: "SUCCEEDED",
        settledAttemptId: attemptId,
        succeededAt: occurredAt,
        cancelledAt: null,
        expiredAt: null,
      },
      select: {
        id: true,
        orderId: true,
        invoiceId: true,
        vehicleTransactionId: true,
        bookingId: true,
        amountKobo: true,
        currency: true,
        policySnapshot: true,
        createdAt: true,
      },
    });
    if (payment.bookingId) {
      const booking = await tx.booking.findUniqueOrThrow({
        where: { id: payment.bookingId },
        select: {
          id: true,
          customerId: true,
          status: true,
          paymentHoldExpiresAt: true,
          depositTermsAcceptedAt: true,
          scheduledAt: true,
          scheduleVersion: true,
          depositAmountKobo: true,
          depositBaseKobo: true,
          depositBasisPoints: true,
          quotedPriceKobo: true,
          assignedStaffId: true,
          depositPolicyVersion: true,
          customer: { select: { userId: true } },
        },
      });
      const approvedQuoteDepositSettlement =
        approvedQuoteDepositBasisPoints(booking.depositPolicyVersion) !== null;
      const acceptedQuote = approvedQuoteDepositSettlement
        ? await tx.serviceQuote.findFirst({
            where: { bookingId: booking.id },
            orderBy: { version: "desc" },
            select: { id: true, version: true, status: true, totalKobo: true },
          })
        : null;
      const eligible =
        (approvedQuoteDepositSettlement
          ? booking.status === "CONFIRMED" &&
            bookingDepositSettlementMatches({
              binding: bookingDepositBinding(payment.policySnapshot),
              booking,
              quote: acceptedQuote,
              paymentAmountKobo: payment.amountKobo,
            })
          : booking.status === "AWAITING_DEPOSIT") &&
        (approvedQuoteDepositSettlement
          ? bookingDepositCaptureWithinWindow({
              capturedAt: occurredAt,
              paymentCreatedAt: payment.createdAt,
              termsAcceptedAt: booking.depositTermsAcceptedAt,
              holdExpiresAt: booking.paymentHoldExpiresAt,
            })
          : booking.paymentHoldExpiresAt !== null &&
            occurredAt <= booking.paymentHoldExpiresAt);
      if (!eligible) {
        await tx.paymentAnomaly.create({
          data: {
            paymentId: payment.id,
            paymentAttemptId: attemptId,
            type: "LATE_SUCCESS",
            summary:
              "Deposit was captured after its payment window or the approved booking terms changed",
            details: {
              payableType: "BOOKING",
              payableId: booking.id,
              bookingStatus: booking.status,
              amountKobo: payment.amountKobo.toString(),
              currency: payment.currency,
            },
          },
        });
        await enqueueNotification(tx, {
          userId: booking.customer.userId,
          type: "PAYMENT",
          category: "TRANSACTIONAL",
          title: "Deposit payment needs review",
          message:
            "A deposit payment was received, but the payment window or approved booking details changed. Your appointment was not automatically changed; our team will review the payment and any refund.",
          resourceType: "BOOKING",
          resourceId: booking.id,
          deduplicationKey: `booking:${booking.id}:late-deposit:${attemptId}`,
          channels: ["EMAIL"],
        });
        return;
      }
      await tx.booking.update({
        where: { id: booking.id },
        data: {
          ...(approvedQuoteDepositSettlement ? {} : { status: "REQUESTED" as const }),
          depositPaidAt: occurredAt,
          version: { increment: 1 },
        },
        select: { id: true, scheduledAt: true, scheduleVersion: true },
      });
      await enqueueNotification(tx, {
        userId: booking.customer.userId,
        type: "BOOKING",
        category: "TRANSACTIONAL",
        title: approvedQuoteDepositSettlement
          ? "Your booking deposit was received"
          : "Payment received; staff confirmation required",
        message: approvedQuoteDepositSettlement
          ? "Your booking deposit was verified. Your staff-approved appointment remains confirmed; the balance is settled at the workshop."
          : "Your existing booking payment was received. Staff must confirm availability after reviewing branch capacity and resources. No deposit is automatically forfeited.",
        resourceType: "BOOKING",
        resourceId: booking.id,
        deduplicationKey: `booking:${booking.id}:confirmed`,
        channels: ["EMAIL"],
      });
      return;
    }
    if (payment.orderId) {
      await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${payment.orderId}::uuid FOR UPDATE`;
      const order = await tx.order.findUniqueOrThrow({
        where: { id: payment.orderId },
        select: {
          status: true,
          paymentDueAt: true,
          paidAt: true,
        },
      });
      if (order.paidAt !== null) {
        await this.recordTargetCaptureAnomaly(
          tx,
          payment.id,
          attemptId,
          "DUPLICATE_SUCCESS",
          "Additional funds were captured for an already-paid order",
        );
        return;
      }
      if (
        order.status === "CANCELLED" ||
        (order.paymentDueAt !== null && new Date() >= order.paymentDueAt)
      ) {
        await tx.paymentAnomaly.create({
          data: {
            paymentId: payment.id,
            paymentAttemptId: attemptId,
            type: "LATE_SUCCESS",
            summary: "Payment was captured after the order commitment window ended",
            details: {
              payableType: "ORDER",
              payableId: payment.orderId,
              orderStatus: order.status,
              amountKobo: payment.amountKobo.toString(),
              currency: payment.currency,
            },
          },
        });
        await enqueueLateOrderRefund(tx, attemptId);
        return;
      }
      await tx.order.update({
        where: { id: payment.orderId },
        data: { paidAt: occurredAt },
      });
      await tx.invoice.updateMany({
        where: { orderId: payment.orderId, status: "ISSUED", issuedAt: { not: null } },
        data: { status: "PAID", paidAt: occurredAt, version: { increment: 1 } },
      });
    }
    if (payment.invoiceId) {
      const source = await tx.invoice.findUniqueOrThrow({
        where: { id: payment.invoiceId },
        select: {
          documentSnapshot: true,
          subtotalKobo: true,
          taxKobo: true,
          depositCreditKobo: true,
          totalKobo: true,
          payments: { select: { status: true, amountKobo: true, policySnapshot: true } },
        },
      });
      const plan = servicePaymentPlanFromSnapshot(source.documentSnapshot, source);
      const paid = plan ? serviceStagePaid(plan, source.payments) : null;
      const fullyPaid =
        !plan ||
        (paid!.MATERIALS === BigInt(plan.materials.totalKobo) &&
          paid!.WORKMANSHIP === BigInt(plan.workmanship.totalKobo));
      const updated = await tx.invoice.updateMany({
        where: { id: payment.invoiceId, status: "ISSUED" },
        data: {
          ...(fullyPaid ? { status: "PAID", paidAt: occurredAt } : {}),
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) {
        const invoice = await tx.invoice.findUniqueOrThrow({
          where: { id: payment.invoiceId },
          select: { status: true },
        });
        await this.recordTargetCaptureAnomaly(
          tx,
          payment.id,
          attemptId,
          invoice.status === "PAID" ? "DUPLICATE_SUCCESS" : "LATE_SUCCESS",
          "Funds were captured for an invoice that is no longer payable",
        );
      }
    }
    if (payment.vehicleTransactionId) {
      await tx.$queryRaw`SELECT "id" FROM "VehicleTransaction" WHERE "id" = ${payment.vehicleTransactionId}::uuid FOR UPDATE`;
      const vehicle = await tx.vehicleTransaction.findUnique({
        where: { id: payment.vehicleTransactionId },
        select: { status: true, agreedPriceKobo: true, reservationExpiresAt: true },
      });
      if (
        vehicle !== null &&
        (vehicle.status === "CANCELLED" ||
          vehicle.status === "EXPIRED" ||
          (vehicle.reservationExpiresAt !== null &&
            occurredAt > vehicle.reservationExpiresAt))
      ) {
        await tx.paymentAnomaly.create({
          data: {
            paymentId: payment.id,
            paymentAttemptId: attemptId,
            type: "LATE_SUCCESS",
            summary: "Payment was captured after the vehicle commitment window ended",
            details: {
              payableType: "VEHICLE_TRANSACTION",
              payableId: payment.vehicleTransactionId,
              transactionStatus: vehicle.status,
              amountKobo: payment.amountKobo.toString(),
              currency: payment.currency,
            },
          },
        });
        return;
      }
      if (vehicle?.agreedPriceKobo) {
        const total =
          (
            await tx.payment.aggregate({
              where: {
                vehicleTransactionId: payment.vehicleTransactionId,
                status: "SUCCEEDED",
              },
              _sum: { amountKobo: true },
            })
          )._sum.amountKobo ?? 0n;
        if (vehicle.status === "COMPLETED") return;
        const target = total >= vehicle.agreedPriceKobo ? "PAID" : "PARTIALLY_PAID";
        if (vehicle.status !== target) {
          await tx.vehicleTransaction.update({
            where: { id: payment.vehicleTransactionId },
            data: {
              status: target,
              ...(target === "PAID" ? { paidAt: occurredAt } : {}),
              version: { increment: 1 },
            },
          });
          await tx.vehicleTransactionStatusHistory.create({
            data: {
              vehicleTransactionId: payment.vehicleTransactionId,
              fromStatus: vehicle.status,
              toStatus: target,
            },
          });
        }
      }
    }
  }

  private async recordConfirmedCapture(
    tx: Prisma.TransactionClient,
    attemptId: string,
    occurredAt: Date,
  ) {
    const attempt = await tx.paymentAttempt.findUniqueOrThrow({
      where: { id: attemptId },
      select: {
        status: true,
        verificationStatus: true,
        verifiedAmountKobo: true,
        verifiedCurrency: true,
      },
    });
    if (
      attempt.status !== "SUCCESSFUL" ||
      (attempt.verificationStatus !== "VERIFIED" &&
        attempt.verificationStatus !== "MISMATCH") ||
      attempt.verifiedAmountKobo === null ||
      attempt.verifiedCurrency !== "NGN"
    )
      throw paymentConflict("Capture requires confirmed NGN payment facts");
    await tx.paymentLedgerEntry.upsert({
      where: { sourceKey: `capture:${attemptId}` },
      create: {
        paymentAttemptId: attemptId,
        sourceKey: `capture:${attemptId}`,
        type: "CAPTURE",
        direction: "CREDIT",
        amountKobo: attempt.verifiedAmountKobo,
        currency: "NGN",
        occurredAt,
      },
      update: {},
    });
  }

  private async hasSurplusTargetCapture(
    tx: Prisma.TransactionClient,
    payment: {
      id: string;
      orderId: string | null;
      invoiceId: string | null;
      vehicleTransactionId: string | null;
      amountKobo: bigint;
      policySnapshot?: unknown;
    },
  ) {
    if (payment.orderId) {
      await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${payment.orderId}::uuid FOR UPDATE`;
      const order = await tx.order.findUniqueOrThrow({
        where: { id: payment.orderId },
        select: { paidAt: true },
      });
      return (
        order.paidAt !== null ||
        (await tx.payment.count({
          where: {
            orderId: payment.orderId,
            status: "SUCCEEDED",
            id: { not: payment.id },
          },
        })) > 0
      );
    }
    if (payment.invoiceId) {
      await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${payment.invoiceId}::uuid FOR UPDATE`;
      const invoice = await tx.invoice.findUniqueOrThrow({
        where: { id: payment.invoiceId },
        select: {
          status: true,
          documentSnapshot: true,
          subtotalKobo: true,
          taxKobo: true,
          depositCreditKobo: true,
          totalKobo: true,
          booking: { select: { status: true, completedAt: true } },
          additionalQuote: { select: additionalInvoiceQuoteSelect },
          payments: {
            where: { id: { not: payment.id } },
            select: servicePaymentReadSelect,
          },
        },
      });
      // A verified capture remains real money even if a stage was revoked or
      // already settled. Hold it for reconciliation instead of throwing and
      // rolling back the capture ledger, or marking workmanship paid early.
      try {
        await assertSupplementalInvoiceCurrent(tx, payment.invoiceId);
        const booking = serviceInvoiceBooking(invoice);
        const plan = servicePaymentPlanFromSnapshot(invoice.documentSnapshot, invoice);
        if (plan) {
          if (hasServiceFinancialHold(invoice.payments)) return true;
          if (invoice.status !== "ISSUED" || booking?.status === "CANCELLED") return true;
          const binding = servicePaymentBinding(payment.policySnapshot);
          if (
            !binding ||
            binding.quoteId !== plan.quoteId ||
            binding.quoteVersion !== plan.quoteVersion ||
            BigInt(binding.amountKobo) !== payment.amountKobo
          )
            return true;
          return (
            serviceStagePayable(
              plan,
              serviceStagePaid(plan, invoice.payments),
              binding.stage,
              booking?.status === "COMPLETED" && booking.completedAt !== null,
            ) !== payment.amountKobo
          );
        }
      } catch {
        return true;
      }
      return invoice.status === "PAID";
    }
    if (payment.vehicleTransactionId) {
      await tx.$queryRaw`SELECT "id" FROM "VehicleTransaction" WHERE "id" = ${payment.vehicleTransactionId}::uuid FOR UPDATE`;
      const vehicle = await tx.vehicleTransaction.findUniqueOrThrow({
        where: { id: payment.vehicleTransactionId },
        select: { agreedPriceKobo: true },
      });
      const paid =
        (await this.repository.settledVehicleAmount(payment.vehicleTransactionId, tx))
          ._sum.amountKobo ?? 0n;
      return (
        vehicle.agreedPriceKobo !== null &&
        paid + payment.amountKobo > vehicle.agreedPriceKobo
      );
    }
    return false;
  }

  private async recordTargetCaptureAnomaly(
    tx: Prisma.TransactionClient,
    paymentId: string,
    paymentAttemptId: string,
    type: "DUPLICATE_SUCCESS" | "LATE_SUCCESS",
    summary: string,
  ) {
    await tx.paymentAnomaly.create({
      data: { paymentId, paymentAttemptId, type, summary },
    });
  }

  private assertPayable(payment: { status: string; expiresAt: Date | null }) {
    if (["SUCCEEDED", "CANCELLED", "EXPIRED"].includes(payment.status))
      throw paymentConflict("Payment is no longer payable");
    if (payment.expiresAt && payment.expiresAt <= new Date())
      throw paymentConflict("Payment has expired");
  }

  private assertGuestPurchasing() {
    throw new AppError({
      code: "FORBIDDEN",
      statusCode: 410,
      message:
        "Guest purchasing has been retired. Contact support about an existing guest payment.",
    });
  }

  private async lockPaymentBuyer(
    tx: Prisma.TransactionClient,
    buyer: PaymentBuyer,
  ): Promise<PaymentBuyerIdentity> {
    if (buyer.kind === "account") {
      await lockCurrentPaymentCustomer(tx, buyer.actor);
      const profile = await this.repository.customerProfile(buyer.actor.userId, tx);
      if (!profile) throw paymentNotFound();
      return {
        customerId: profile.id,
        guestId: null,
        actorUserId: buyer.actor.userId,
        email: profile.user.email,
        name: `${profile.firstName} ${profile.lastName}`,
      };
    }
    this.assertGuestPurchasing();
    const guest = await this.guestAccess.lockAccess(tx, buyer.sessionToken, {
      kind: "write",
      csrfToken: buyer.csrfToken,
    });
    return {
      customerId: null,
      guestId: guest.guestId,
      actorUserId: null,
      email: guest.email,
      name: null,
    };
  }

  private async paymentBelongsTo(
    owner: Pick<PaymentBuyerIdentity, "customerId" | "guestId">,
    payment: { customerId: string | null; orderId: string | null },
    tx: Prisma.TransactionClient,
  ) {
    if (owner.customerId) return payment.customerId === owner.customerId;
    if (!owner.guestId || payment.customerId !== null || !payment.orderId) return false;
    return (
      (await tx.order.count({
        where: { id: payment.orderId, guestId: owner.guestId, customerId: null },
      })) === 1
    );
  }

  private async paymentPayer(
    owner: PaymentBuyerIdentity,
    payment: { orderId: string | null },
    tx: Prisma.TransactionClient,
  ) {
    if (owner.customerId) return { email: owner.email, customerName: owner.name! };
    if (!owner.guestId || !payment.orderId) throw paymentNotFound();
    const order = await tx.order.findFirst({
      where: { id: payment.orderId, guestId: owner.guestId, customerId: null },
      select: { customerName: true, customerEmail: true },
    });
    if (!order) throw paymentNotFound();
    return { email: order.customerEmail, customerName: order.customerName };
  }

  private async resolveBuyerSource(
    owner: Pick<PaymentBuyerIdentity, "customerId" | "guestId">,
    input: PaymentCreateInput,
    tx: Prisma.TransactionClient,
  ): Promise<PaymentSource> {
    if (owner.customerId) return this.resolveSource(owner.customerId, input, tx);
    if (
      !owner.guestId ||
      input.targetType !== "ORDER" ||
      input.purpose !== "ORDER_PAYMENT"
    )
      throw paymentNotFound();
    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${input.targetId}::uuid AND "guestId" = ${owner.guestId}::uuid AND "customerId" IS NULL FOR UPDATE`;
    const order = await tx.order.findFirst({
      where: { id: input.targetId, guestId: owner.guestId, customerId: null },
      select: {
        currency: true,
        status: true,
        paidAt: true,
        totalKobo: true,
        paymentDueAt: true,
      },
    });
    if (
      !order ||
      order.currency !== "NGN" ||
      !["PENDING", "CONFIRMED"].includes(order.status)
    )
      throw paymentNotFound();
    if (order.paidAt !== null) throw paymentConflict("This order is already paid");
    return this.reviewedOrderSource(input.targetId, tx);
  }

  private async reviewedOrderSource(
    id: string,
    tx: Prisma.TransactionClient,
  ): Promise<PaymentSource> {
    const { order, review } = await assertReviewedPurchasePayable(tx, id);
    return {
      amountKobo: order.totalKobo,
      expiresAt: order.paymentDueAt,
      purchaseReview: {
        id: review.id,
        revision: review.revision,
        payableFingerprint: review.payableFingerprint!,
      },
    };
  }

  private async assertCurrentPaymentSource(
    payment: NonNullable<Awaited<ReturnType<PaymentsRepository["get"]>>>,
    tx: Prisma.TransactionClient,
  ) {
    if (payment.bookingId) {
      if (!bookingDepositCheckoutEnabled(env) || payment.purpose !== "BOOKING_DEPOSIT")
        throw paymentConflict("Booking deposit checkout is not available");
      if (env.DEPLOYMENT_ENV === "production") await assertStatutoryInvoiceGate(tx);
      const saved = await tx.payment.findUniqueOrThrow({
        where: { id: payment.id },
        select: { policySnapshot: true },
      });
      const binding = bookingDepositBinding(saved.policySnapshot);
      if (!binding || !payment.customerId) throw paymentConflict("Deposit terms changed");
      const booking = await tx.booking.findFirst({
        where: { id: payment.bookingId, customerId: payment.customerId },
        select: {
          id: true,
          status: true,
          confirmedAt: true,
          branchId: true,
          assignedStaffId: true,
          capacityPolicyVersionId: true,
          depositPaidAt: true,
          depositBaseKobo: true,
          depositBasisPoints: true,
          depositAmountKobo: true,
          depositPolicyVersion: true,
          depositTermsAcceptedAt: true,
          paymentHoldExpiresAt: true,
          quotedPriceKobo: true,
          scheduleVersion: true,
          currency: true,
        },
      });
      const quote = await tx.serviceQuote.findFirst({
        where: { bookingId: payment.bookingId },
        orderBy: { version: "desc" },
        select: {
          id: true,
          bookingId: true,
          version: true,
          status: true,
          acceptedAt: true,
          totalKobo: true,
          originalInvoiceId: true,
        },
      });
      if (
        !booking ||
        !approvedQuoteDepositReady({
          bookingId: payment.bookingId,
          bookingStatus: booking.status,
          confirmedAt: booking.confirmedAt,
          branchId: booking.branchId,
          assignedStaffId: booking.assignedStaffId,
          capacityPolicyVersionId: booking.capacityPolicyVersionId,
          depositPaidAt: booking.depositPaidAt,
          latestQuoteVersion: quote?.version ?? null,
          quote,
        }) ||
        !quote ||
        !bookingDepositSettlementMatches({
          binding,
          booking,
          quote,
          paymentAmountKobo: payment.amountKobo,
        }) ||
        booking.depositTermsAcceptedAt === null ||
        !booking.paymentHoldExpiresAt ||
        !payment.expiresAt ||
        booking.paymentHoldExpiresAt.getTime() !== payment.expiresAt.getTime() ||
        booking.paymentHoldExpiresAt <= new Date() ||
        booking.currency !== "NGN" ||
        payment.currency !== "NGN"
      )
        throw paymentConflict(
          "The approved booking or quotation changed. Refresh the deposit request.",
        );
      return;
    }
    const target = paymentTarget(payment);
    if (!target) throw paymentNotFound();
    const savedService =
      target.targetType === "INVOICE"
        ? servicePaymentBinding(
            (
              await tx.payment.findUniqueOrThrow({
                where: { id: payment.id },
                select: { policySnapshot: true },
              })
            ).policySnapshot,
          )
        : null;
    const input = paymentCreateBodySchema.safeParse({
      ...target,
      purpose: payment.purpose,
      ...(savedService
        ? {
            acceptedServiceStage: {
              stage: savedService.stage,
              invoiceVersion: savedService.invoiceVersion,
              amountKobo: savedService.amountKobo,
            },
          }
        : {}),
    });
    if (!input.success) throw paymentConflict();
    await assertNoCompetingPayment(tx, target, payment.id, Boolean(savedService));
    const guestOrder =
      !payment.customerId && payment.orderId
        ? await tx.order.findUnique({
            where: { id: payment.orderId },
            select: { guestId: true },
          })
        : null;
    const source = await this.resolveBuyerSource(
      { customerId: payment.customerId, guestId: guestOrder?.guestId ?? null },
      input.data,
      tx,
    );
    if (target.targetType === "ORDER") {
      const saved = await tx.payment.findUnique({
        where: { id: payment.id },
        select: { policySnapshot: true },
      });
      const snapshot = saved?.policySnapshot;
      const binding = purchaseReviewPaymentBindingSchema.safeParse(
        snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
          ? snapshot["purchaseReview"]
          : undefined,
      );
      if (
        !binding.success ||
        !source.purchaseReview ||
        binding.data.id !== source.purchaseReview.id ||
        binding.data.revision !== source.purchaseReview.revision ||
        binding.data.payableFingerprint !== source.purchaseReview.payableFingerprint
      )
        throw paymentConflict(
          "This payment is not bound to the current approved offer. Review its status before continuing.",
        );
    }
    if (source.amountKobo !== payment.amountKobo || payment.currency !== "NGN")
      throw paymentConflict(
        "The amount due changed. Review the existing payment before continuing.",
      );
    if (
      savedService &&
      (!source.servicePayment ||
        JSON.stringify(savedService) !== JSON.stringify(source.servicePayment))
    )
      throw paymentConflict(
        "The service payment stage changed. Review the existing request before continuing.",
      );
    if (source.expiresAt && source.expiresAt <= new Date())
      throw paymentConflict("The payable has expired");
    if (
      target.targetType === "ORDER" &&
      (!payment.expiresAt || !source.expiresAt || payment.expiresAt > source.expiresAt)
    )
      throw paymentConflict(
        "The payment window does not match the approved offer. Review the existing payment before continuing.",
      );
  }

  // Both creation paths hold the same Payment row lock before this check.
  // Original-key replays are resolved first. A timed-out initialization remains
  // unresolved until verification; even a mismatched capture must block another charge.
  private async assertNoUnresolvedAttempt(
    paymentId: string,
    tx: Prisma.TransactionClient,
  ) {
    const unresolved = await tx.paymentAttempt.findFirst({
      where: { paymentId, status: { notIn: ["FAILED", "ABANDONED", "CANCELLED"] } },
      select: { id: true },
    });
    if (unresolved) throw paymentAttemptPending();
  }

  private async manualReplay(
    client: PrismaClient | Prisma.TransactionClient,
    customerId: string,
    paymentId: string,
    reference: string,
    fingerprint: string,
  ) {
    const existing = await client.paymentAttempt.findFirst({
      where: { internalReference: reference, paymentId, payment: { customerId } },
      select: { provider: true, redactedGatewayData: true },
    });
    if (!existing) return null;
    const metadata =
      existing.redactedGatewayData !== null &&
      typeof existing.redactedGatewayData === "object" &&
      !Array.isArray(existing.redactedGatewayData)
        ? existing.redactedGatewayData
        : {};
    if (existing.provider !== "MANUAL" || metadata["requestFingerprint"] !== fingerprint)
      throw paymentIdempotencyConflict();
    return paymentJsonSafe({
      ...(await this.repository.get(paymentId, client)),
      replayed: true,
    });
  }

  private readEvidence(ticket: string, actorUserId: string, paymentId: string) {
    try {
      const evidence = readPaymentEvidenceTicket(ticket);
      if (
        evidence.actorUserId !== actorUserId ||
        evidence.paymentId !== paymentId ||
        evidence.expiresAt <= Date.now()
      )
        throw new Error("Evidence ticket mismatch");
      return evidence;
    } catch {
      throw paymentConflict("Payment evidence token is invalid or expired");
    }
  }

  private async allowedBranch(
    actor: AuthenticatedActor,
    client: PrismaClient | Prisma.TransactionClient = this.database,
  ) {
    if (actor.role !== "STAFF") return null;
    const staff = await this.repository.staffProfile(actor.userId, client);
    if (!staff?.branchId || staff.branch?.isActive !== true) throw paymentNotFound();
    return staff.branchId;
  }

  private async assertBranch(
    actor: AuthenticatedActor,
    paymentId: string,
    client: PrismaClient | Prisma.TransactionClient = this.database,
  ) {
    const allowed = await this.allowedBranch(actor, client);
    if (allowed === null) return;
    const source = await this.repository.paymentBranch(paymentId, client);
    const branch =
      source?.order?.branchId ??
      source?.invoice?.order?.branchId ??
      source?.invoice?.booking?.branchId ??
      source?.invoice?.additionalQuote?.booking.branchId ??
      source?.invoice?.vehicleTransaction?.vehicleListing.branchId ??
      source?.vehicleTransaction?.vehicleListing.branchId ??
      source?.booking?.branchId ??
      null;
    if (branch !== allowed) throw paymentNotFound();
  }

  private async resolveSource(
    customerId: string,
    input: PaymentCreateInput,
    tx: Prisma.TransactionClient,
  ): Promise<PaymentSource> {
    if (input.targetType === "ORDER") {
      // Expiry and cancellation lock the source row. Read its payable state only
      // after taking the same lock, so a concurrent cancellation cannot commit
      // between source validation and intent/attempt creation.
      await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${input.targetId}::uuid AND "customerId" = ${customerId}::uuid FOR UPDATE`;
      const source = await this.repository.order(input.targetId, customerId, tx);
      if (
        !source ||
        source.currency !== "NGN" ||
        !["PENDING", "CONFIRMED"].includes(source.status)
      )
        throw paymentNotFound();
      if (source.paidAt !== null) throw paymentConflict("This order is already paid");
      return this.reviewedOrderSource(input.targetId, tx);
    }
    if (input.targetType === "INVOICE") {
      await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${input.targetId}::uuid AND "customerId" = ${customerId}::uuid FOR UPDATE`;
      const source = await this.repository.invoice(input.targetId, customerId, tx);
      if (
        !source ||
        source.currency !== "NGN" ||
        source.status !== "ISSUED" ||
        (source.bookingId === null && !source.additionalQuote)
      )
        throw paymentNotFound();
      await assertSupplementalInvoiceCurrent(tx, input.targetId);
      const booking = serviceInvoiceBooking(source);
      const plan = servicePaymentPlanFromSnapshot(source.documentSnapshot, source);
      if (!plan) {
        if (input.acceptedServiceStage)
          throw paymentConflict(
            "This historical invoice does not have a staged payment plan",
          );
        return { amountKobo: source.totalKobo, expiresAt: source.dueAt };
      }
      const accepted = input.acceptedServiceStage;
      if (hasServiceFinancialHold(source.payments))
        throw paymentConflict(
          "A service payment adjustment needs staff review before another payment",
        );
      if (
        !accepted ||
        accepted.invoiceVersion !== source.version ||
        booking?.status === "CANCELLED"
      )
        throw paymentConflict(
          "Refresh the invoice and review the current service payment stage",
        );
      const amountKobo = serviceStagePayable(
        plan,
        serviceStagePaid(plan, source.payments),
        accepted.stage,
        booking?.status === "COMPLETED" && booking.completedAt !== null,
      );
      if (amountKobo.toString() !== accepted.amountKobo)
        throw paymentConflict("The service amount due changed. Refresh the invoice.");
      return {
        amountKobo,
        expiresAt: source.dueAt,
        servicePayment: {
          ...accepted,
          quoteId: plan.quoteId,
          quoteVersion: plan.quoteVersion,
        },
      };
    }
    await tx.$queryRaw`SELECT "id" FROM "VehicleTransaction" WHERE "id" = ${input.targetId}::uuid AND "customerId" = ${customerId}::uuid FOR UPDATE`;
    const source = await this.repository.vehicleTransaction(
      input.targetId,
      customerId,
      tx,
    );
    if (
      !source ||
      source.currency !== "NGN" ||
      source.agreedPriceKobo === null ||
      ["CANCELLED", "EXPIRED", "COMPLETED"].includes(source.status)
    )
      throw paymentNotFound();
    const paid =
      (await this.repository.settledVehicleAmount(source.id, tx))._sum.amountKobo ?? 0n;
    const remaining = source.agreedPriceKobo - paid;
    if (remaining <= 0n) throw paymentConflict("Vehicle transaction is fully paid");
    if (input.purpose === "VEHICLE_FULL_PAYMENT" && paid !== 0n)
      throw paymentConflict("Full payment is unavailable after a partial payment");
    const amountKobo =
      input.purpose === "VEHICLE_RESERVATION" ||
      input.purpose === "VEHICLE_PARTIAL_PAYMENT"
        ? source.reservationRequiredKobo
        : remaining;
    if (amountKobo === null || amountKobo <= 0n || amountKobo > remaining)
      throw paymentConflict("A server-approved payment amount is not available");
    return { amountKobo, expiresAt: source.reservationExpiresAt };
  }
}

export const paymentsService = new PaymentsService();
