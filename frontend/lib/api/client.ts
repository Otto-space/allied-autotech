"use client";
import { redactResourcePolicyChanges } from "../admin/workshop-resource-pending";
import { clearBookingSignInDraft } from "../forms/booking-sign-in-draft";
import { redactRefundTimingPolicyChanges } from "../admin/work-refund-timing-pending";
import { redactFinancePolicyChanges } from "../admin/work-finance-policy-pending";
import { redactRetentionPolicyChanges } from "../admin/work-retention-policy-pending";
import { redactCapacityPolicyChanges } from "../admin/work-capacity-policy-pending";
import { redactReservationPolicyChanges } from "../admin/work-reservation-policy-pending";
import { redactDeliveryPolicyChanges } from "../admin/work-delivery-policy-pending";
import { redactDisputePolicyChanges } from "../admin/work-dispute-policy-pending";
import { redactComplaintPolicyChanges } from "../admin/work-complaint-policy-pending";
import { redactStaffChanges } from "../admin/work-staff-pending";
import { redactInvitationChanges } from "../admin/work-invitation-pending";
import { redactBranchChanges } from "../admin/work-branch-pending";

import type { ApiErrorBody, ApiSuccess } from "./types";
import { errorMessage, fieldErrors, isRecord } from "./errors";
import { retryAfterSeconds } from "./retry-after";
import { redactVehicleRetries } from "./vehicle-creation-retry";
import { redactReservationRetries } from "./reservation-terms";
import { redactPreferenceRecoveries } from "../notifications/preference-recovery";
import { redactAftercareRecoveries } from "../orders/aftercare-recovery";
import { redactPromotionCreations } from "../admin/promotion-creation";
import { redactStockCreations } from "../admin/vehicle-stock-creation";
import { redactVehicleBatches } from "../admin/vehicle-stock-batch-checkpoint";
import { redactStockDetailChanges } from "../admin/work-vehicle-detail";
import { redactInspectionChanges } from "../admin/work-inspections";
import { redactSaleChanges } from "../admin/work-vehicle-sale-detail";
import { redactThreadChanges } from "../admin/work-support-detail";
import { redactPrivacyChanges } from "../admin/work-privacy";
import { redactModerationChanges } from "../admin/work-review-moderation";
import { redactPaymentChanges } from "../admin/work-payment-pending";
import { redactInvoiceChanges } from "../admin/work-invoice-pending";
import { redactRefundChanges } from "../admin/work-refund-pending";
import { redactExceptionChanges } from "../admin/work-exception-pending";
import { redactJobRetries } from "../admin/work-job-pending";
import { redactWorkforceEnquiryPending } from "../admin/workforce-enquiry-pending";
import { redactWorkforceComplaintPending } from "../admin/workforce-complaint-pending";
import { redactWorkforceOrderPending } from "../admin/workforce-order-pending";
import { redactWorkforceJobPending } from "../admin/workforce-job-pending";
import { redactWorkforceBookingPending } from "../admin/workforce-booking-pending";
import { redactAftercarePending } from "../admin/workforce-aftercare-pending";
import { redactDisputeChanges } from "../admin/work-dispute-pending";
import { redactSupportReplyRecoveries } from "../support/reply-recovery";
import { redactSupportCreationRecoveries } from "../support/creation-recovery";
import { redactReviewRecoveries } from "../reviews/review-recovery";
import { redactHandoffPending } from "../learning/handoff-pending";
import { redactSupportCreateRecoveries } from "../support/support-recovery";
import { redactChannelPending } from "../support/channel-pending";
import { redactCoveragePending } from "../support/coverage-pending";
import {
  captureDraftSubmission,
  clearAccountDrafts,
  clearWorkforceDrafts,
  completeDraftSubmission,
  setDraftIdentity,
} from "../forms/drafts";
import { discardWorkforceReads, workforceReadGuard } from "../workforce-invalidation";

const API_ROOT = "/api/v1";
let csrfToken: string | null = null;
let csrfRequest: Promise<string> | null = null;
let sessionGeneration = 0;
let sessionEventSource: string | undefined;
export const SESSION_CHANGED = "aat:session-changed";

export function isExternalSessionChange(value: unknown): boolean {
  return (
    value === "changed" ||
    (isRecord(value) && value.type === "changed" && value.source !== sessionEventSource)
  );
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly requestId?: string;
  readonly fields?: ApiErrorBody["error"]["fields"];
  readonly retryAfterSeconds?: number;

  constructor(status: number, body: unknown, retryAfter?: string | null) {
    const record = isRecord(body) ? body : {};
    const error = isRecord(record.error) ? record.error : {};
    const code =
      typeof error.code === "string" && /^[A-Z_]{1,80}$/.test(error.code)
        ? error.code
        : "REQUEST_FAILED";
    super(errorMessage(code, status));
    this.name = "ApiError";
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds(retryAfter ?? null);
    this.code = code;
    this.fields = fieldErrors(error.fields);
    const meta = isRecord(record.meta) ? record.meta : undefined;
    this.requestId =
      typeof meta?.requestId === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(meta.requestId)
        ? meta.requestId
        : undefined;
  }
}

export type RequestOptions = Omit<RequestInit, "body" | "credentials" | "headers"> & {
  body?: unknown;
  csrf?: boolean;
  idempotencyKey?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  // Public navigation can check for a session without treating an anonymous visitor
  // as a sign-out. This applies only to GET /auth/session, never protected actions.
  optionalSession?: true;
};

async function decode(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) return undefined;
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<ApiSuccess<T>> {
  if (!path.startsWith("/") || path.startsWith("//") || /[\\\r\n#]/.test(path))
    throw new Error("API path must be root-relative");
  const destination = new URL(`${API_ROOT}${path}`, "https://api.invalid");
  if (
    destination.origin !== "https://api.invalid" ||
    !destination.pathname.startsWith(`${API_ROOT}/`) ||
    /(?:^|\/)(?:\.|%2e){1,2}(?:\/|$)/i.test(path.split("?")[0]) ||
    /%2f|%5c/i.test(path.split("?")[0])
  )
    throw new Error("Invalid API path");
  const generation = sessionGeneration;
  const method = (options.method ?? "GET").toUpperCase();
  const workGuard = method === "GET" ? workforceReadGuard(path) : undefined;
  const draft = captureDraftSubmission(path, method);
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...options.headers,
  };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.csrf) {
    if (!csrfToken) await refreshCsrf();
    if (!csrfToken) throw new Error("A CSRF token could not be obtained");
    headers["X-CSRF-Token"] = csrfToken;
  }
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;

  if (generation !== sessionGeneration)
    throw new DOMException("Session changed", "AbortError");
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 20_000);
  const signal = AbortSignal.any([
    timeout,
    ...(options.signal ? [options.signal] : []),
    ...(workGuard ? [workGuard.signal] : []),
  ]);
  const response = await fetch(`${API_ROOT}${path}`, {
    ...options,
    method,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    headers,
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    signal,
  }).catch((error: unknown) => {
    if (options.signal?.aborted || workGuard?.signal.aborted) throw error;
    throw new ApiError(0, {
      error: { code: timeout.aborted ? "REQUEST_TIMEOUT" : "NETWORK_ERROR" },
    });
  });
  const body = await decode(response);
  options.signal?.throwIfAborted();
  workGuard?.signal.throwIfAborted();
  if (generation !== sessionGeneration)
    throw new DOMException("Session changed", "AbortError");
  if (!response.ok) {
    const error = new ApiError(
      response.status,
      body,
      response.headers.get("Retry-After"),
    );
    if (error.code === "CSRF_INVALID") clearCsrfToken();
    if (
      response.status === 401 &&
      !(options.optionalSession && method === "GET" && path === "/auth/session") &&
      !(
        error.code === "AUTHENTICATION_FAILED" &&
        (path === "/auth/password/change" ||
          /^\/auth\/mfa\/factors\/[a-f0-9-]+$/i.test(path))
      ) &&
      (options.csrf ||
        /^\/(customers|staff|admin)\//.test(path) ||
        path === "/auth/sessions" ||
        path === "/auth/mfa/factors" ||
        path === "/auth/session")
    )
      invalidateSession();
    throw error;
  }
  if (
    !isRecord(body) ||
    body.success !== true ||
    typeof body.message !== "string" ||
    !isRecord(body.meta) ||
    typeof body.meta.requestId !== "string"
  ) {
    throw new ApiError(502, {
      message: "The server returned an invalid response.",
      error: { code: "INVALID_RESPONSE" },
    });
  }
  if (
    path === "/auth/session" &&
    isRecord(body.data) &&
    isRecord(body.data.user) &&
    typeof body.data.user.id === "string" &&
    typeof body.data.user.role === "string" &&
    ["CUSTOMER", "STAFF", "ADMIN", "SUPER_ADMIN"].includes(body.data.user.role) &&
    typeof body.data.mfaRequired === "boolean" &&
    (!body.data.mfaRequired || body.data.mfaVerifiedAt)
  )
    setDraftIdentity(`${body.data.user.id}:${body.data.user.role}`);
  completeDraftSubmission(draft);
  return body as ApiSuccess<T>;
}

async function obtainCsrf(): Promise<string> {
  const generation = sessionGeneration;
  const result = await apiRequest<{ csrfToken: string }>("/auth/csrf", {
    method: "POST",
    body: {},
  });
  const token = result.data?.csrfToken;
  if (typeof token !== "string" || token.length < 32 || token.length > 256)
    throw new Error("Invalid CSRF response");
  if (generation !== sessionGeneration)
    throw new DOMException("Session changed", "AbortError");
  csrfToken = token;
  return token;
}

export function refreshCsrf(): Promise<string> {
  if (csrfRequest) return csrfRequest;
  const pending = obtainCsrf().finally(() => {
    if (csrfRequest === pending) csrfRequest = null;
  });
  csrfRequest = pending;
  return pending;
}

export function invalidateSession(reason?: "password-changed" | "sign-in"): void {
  void import("../notifications/browser-push")
    .then(({ clearBrowserPush }) => clearBrowserPush())
    .catch(() => undefined);
  clearAccountDrafts();
  if (reason !== "sign-in") clearBookingSignInDraft();
  redactVehicleRetries();
  redactReservationRetries();
  redactReviewRecoveries();
  redactHandoffPending();
  redactChannelPending();
  redactCoveragePending();
  redactSupportCreateRecoveries();
  redactSupportCreationRecoveries();
  redactSupportReplyRecoveries();
  redactAftercareRecoveries();
  redactPromotionCreations();
  redactStockCreations();
  redactVehicleBatches();
  redactStockDetailChanges();
  redactInspectionChanges();
  redactSaleChanges();
  redactThreadChanges();
  redactPrivacyChanges();
  redactModerationChanges();
  redactPaymentChanges();
  redactInvoiceChanges();
  redactRefundChanges();
  redactExceptionChanges();
  redactJobRetries();
  redactWorkforceJobPending();
  redactWorkforceBookingPending();
  redactAftercarePending();
  redactWorkforceEnquiryPending();
  redactWorkforceComplaintPending();
  redactWorkforceOrderPending();
  redactDisputeChanges();
  redactFinancePolicyChanges();
  redactComplaintPolicyChanges();
  redactDisputePolicyChanges();
  redactRetentionPolicyChanges();
  redactCapacityPolicyChanges();
  redactResourcePolicyChanges();
  redactDeliveryPolicyChanges();
  redactReservationPolicyChanges();
  redactRefundTimingPolicyChanges();
  redactStaffChanges();
  redactInvitationChanges();
  redactBranchChanges();
  redactPreferenceRecoveries();
  sessionGeneration += 1;
  csrfToken = null;
  csrfRequest = null;
  if (typeof window !== "undefined")
    window.dispatchEvent(new CustomEvent(SESSION_CHANGED, { detail: reason }));
}

// Share only an invalidation event, never account data or credentials.
export function announceSessionChange(reason?: "password-changed" | "sign-in"): void {
  invalidateSession(reason);
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel("aat-session");
    sessionEventSource ??= crypto.randomUUID();
    channel.postMessage({ type: "changed", source: sessionEventSource });
    channel.close();
  }
}

export function setCsrfToken(value: unknown): void {
  csrfToken = typeof value === "string" && value.length >= 32 ? value : null;
}

export function clearCsrfToken(): void {
  csrfToken = null;
}

export function invalidateWorkforceAccess(userId: string) {
  clearWorkforceDrafts(userId);
  redactRefundChanges();
  redactDisputeChanges();
  redactPrivacyChanges();
  redactFinancePolicyChanges();
  redactWorkforceJobPending();
  redactWorkforceBookingPending();
  redactAftercarePending();
  redactWorkforceEnquiryPending();
  redactWorkforceComplaintPending();
  redactWorkforceOrderPending();
  discardWorkforceReads();
}

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

const checkoutHosts = new Set([
  "checkout.paystack.com",
  "standard.paystack.co",
  "sdk.monnify.com",
  "sandbox.sdk.monnify.com",
]);

export function trustedCheckoutUrl(value: unknown): string {
  if (typeof value !== "string" || value.length > 2_048)
    throw new Error("Invalid checkout URL");
  const parsed = new URL(value);
  if (
    parsed.protocol !== "https:" ||
    !checkoutHosts.has(parsed.hostname) ||
    parsed.port ||
    parsed.username ||
    parsed.password
  ) {
    throw new Error("The payment provider returned an untrusted checkout destination");
  }
  return parsed.href;
}

export function openTrustedCheckout(value: unknown): void {
  window.location.assign(trustedCheckoutUrl(value));
}
