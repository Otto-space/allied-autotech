import { createHmac, randomBytes } from "node:crypto";

import { env } from "../../config/env.js";

export type TokenPurpose =
  | "rate-limit"
  | "assistant-owner"
  | "assistant-session"
  | "assistant-idempotency"
  | "assistant-handoff-review"
  | "session"
  | "csrf"
  | "email-verification"
  | "purchase-guest-proof"
  | "purchase-guest-browser"
  | "purchase-guest-session"
  | "password-reset"
  | "privileged-invitation"
  | "recovery-code"
  | "webauthn-challenge"
  | "inventory-idempotency"
  | "parts-quote-issue"
  | "order-checkout-idempotency"
  | "order-reservation"
  | "order-inventory"
  | "order-pickup"
  | "workforce-aftercare-review"
  | "vehicle-reservation-idempotency"
  | "vehicle-creation-idempotency"
  | "vehicle-stock-creation-idempotency"
  | "vehicle-intake-message"
  | "saved-vehicle-cursor"
  | "catalogue-cursor"
  | "operational-jobs-cursor"
  | "support-channel-cursor"
  | "booking-idempotency"
  | "payment-intent-idempotency"
  | "payment-attempt-idempotency"
  | "refund-idempotency"
  | "throttle-email-ip"
  | "throttle-ip";

const tokenHashKey = Buffer.from(env.TOKEN_HASH_KEY, "base64");

export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function hashToken(purpose: TokenPurpose, rawValue: string): string {
  return hashTokenWithKey(purpose, rawValue, tokenHashKey, env.TOKEN_HASH_KEY_ID);
}

export function hashTokenWithKey(
  purpose: TokenPurpose,
  rawValue: string,
  key: Buffer,
  keyId: string,
): string {
  return createHmac("sha256", key)
    .update("allied-autotech:identity:v1\0", "utf8")
    .update(keyId, "utf8")
    .update("\0", "utf8")
    .update(purpose, "utf8")
    .update("\0", "utf8")
    .update(rawValue, "utf8")
    .digest("hex");
}
