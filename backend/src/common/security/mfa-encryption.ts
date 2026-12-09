import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

import { env } from "../../config/env.js";

export interface EncryptedEnvelope {
  version: 1;
  keyId: string;
  iv: string;
  ciphertext: string;
  tag: string;
}

type EncryptionPurpose =
  | "totp-secret"
  | "identity-outbox"
  | "notification-outbox"
  | "payment-checkout"
  | "refund-beneficiary"
  | "assistant-context"
  | "vehicle-intake";

function deriveKey(keyMaterial: string, purpose: EncryptionPurpose): Buffer {
  return Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(keyMaterial, "base64"),
      Buffer.from("allied-autotech:identity:v1", "utf8"),
      Buffer.from(purpose, "utf8"),
      32,
    ),
  );
}

function encrypt(
  plaintext: string,
  purpose: EncryptionPurpose,
  keyMaterial: string,
  keyId: string,
): EncryptedEnvelope {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(keyMaterial, purpose), iv);
  cipher.setAAD(Buffer.from(`${purpose}:${keyId}:v1`, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);

  return {
    version: 1,
    keyId,
    iv: iv.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
  };
}

function decrypt(
  envelope: EncryptedEnvelope,
  purpose: EncryptionPurpose,
  keyMaterial: string,
  expectedKeyId: string,
): string {
  if (envelope.version !== 1 || envelope.keyId !== expectedKeyId) {
    throw new Error("Unsupported encrypted identity payload");
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    deriveKey(keyMaterial, purpose),
    Buffer.from(envelope.iv, "base64"),
  );
  decipher.setAAD(Buffer.from(`${purpose}:${envelope.keyId}:v1`, "utf8"));
  decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));

  return Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

export function encryptTotpSecret(secret: string): EncryptedEnvelope {
  return encrypt(
    secret,
    "totp-secret",
    env.MFA_ENCRYPTION_KEY,
    env.MFA_ENCRYPTION_KEY_ID,
  );
}

export function decryptTotpSecret(envelope: EncryptedEnvelope): string {
  return decrypt(
    envelope,
    "totp-secret",
    env.MFA_ENCRYPTION_KEY,
    env.MFA_ENCRYPTION_KEY_ID,
  );
}

export function encryptIdentityPayload(payload: unknown): EncryptedEnvelope {
  return encrypt(
    JSON.stringify(payload),
    "identity-outbox",
    env.OUTBOX_ENCRYPTION_KEY,
    env.OUTBOX_ENCRYPTION_KEY_ID,
  );
}

export function decryptIdentityPayload<T>(envelope: EncryptedEnvelope): T {
  return JSON.parse(
    decrypt(
      envelope,
      "identity-outbox",
      env.OUTBOX_ENCRYPTION_KEY,
      env.OUTBOX_ENCRYPTION_KEY_ID,
    ),
  ) as T;
}

export function encryptNotificationPayload(payload: unknown): EncryptedEnvelope {
  return encrypt(
    JSON.stringify(payload),
    "notification-outbox",
    env.OUTBOX_ENCRYPTION_KEY,
    env.OUTBOX_ENCRYPTION_KEY_ID,
  );
}

export function decryptNotificationPayload<T>(envelope: EncryptedEnvelope): T {
  return JSON.parse(
    decrypt(
      envelope,
      "notification-outbox",
      env.OUTBOX_ENCRYPTION_KEY,
      env.OUTBOX_ENCRYPTION_KEY_ID,
    ),
  ) as T;
}

export function encryptAssistantContext(
  value: unknown,
  binding: string,
): EncryptedEnvelope {
  return encrypt(
    JSON.stringify({ binding, value }),
    "assistant-context",
    env.OUTBOX_ENCRYPTION_KEY,
    env.OUTBOX_ENCRYPTION_KEY_ID,
  );
}

export function decryptAssistantContext(
  envelope: EncryptedEnvelope,
  binding: string,
): unknown {
  try {
    const payload: unknown = JSON.parse(
      decrypt(
        envelope,
        "assistant-context",
        env.OUTBOX_ENCRYPTION_KEY,
        env.OUTBOX_ENCRYPTION_KEY_ID,
      ),
    );
    if (
      !payload ||
      typeof payload !== "object" ||
      !("binding" in payload) ||
      payload.binding !== binding ||
      !("value" in payload)
    )
      throw new Error("Assistant context is unavailable");
    return payload.value;
  } catch {
    // Decryption/JSON exception messages must never disclose transcript fragments.
    throw new Error("Assistant context is unavailable");
  }
}

export function encryptVehicleIntakePayload(
  value: unknown,
  binding: string,
): EncryptedEnvelope {
  return encrypt(
    JSON.stringify({ binding, value }),
    "vehicle-intake",
    env.OUTBOX_ENCRYPTION_KEY,
    env.OUTBOX_ENCRYPTION_KEY_ID,
  );
}
export function decryptVehicleIntakePayload(
  envelope: EncryptedEnvelope,
  binding: string,
): unknown {
  try {
    if (
      envelope.keyId !== env.OUTBOX_ENCRYPTION_KEY_ID &&
      (!env.WHATSAPP_PREVIOUS_ENCRYPTION_KEY ||
        !env.WHATSAPP_PREVIOUS_ENCRYPTION_KEY_ID ||
        envelope.keyId !== env.WHATSAPP_PREVIOUS_ENCRYPTION_KEY_ID)
    )
      throw new Error();
    const payload: unknown = JSON.parse(
      decrypt(
        envelope,
        "vehicle-intake",
        envelope.keyId === env.OUTBOX_ENCRYPTION_KEY_ID
          ? env.OUTBOX_ENCRYPTION_KEY
          : (env.WHATSAPP_PREVIOUS_ENCRYPTION_KEY ?? ""),
        envelope.keyId === env.OUTBOX_ENCRYPTION_KEY_ID
          ? env.OUTBOX_ENCRYPTION_KEY_ID
          : (env.WHATSAPP_PREVIOUS_ENCRYPTION_KEY_ID ?? ""),
      ),
    );
    if (
      !payload ||
      typeof payload !== "object" ||
      !("binding" in payload) ||
      payload.binding !== binding ||
      !("value" in payload)
    )
      throw new Error();
    return payload.value;
  } catch {
    throw new Error("Vehicle intake message is unavailable");
  }
}
export function encryptPaymentCheckoutState(payload: unknown): EncryptedEnvelope {
  return encrypt(
    JSON.stringify(payload),
    "payment-checkout",
    env.OUTBOX_ENCRYPTION_KEY,
    env.OUTBOX_ENCRYPTION_KEY_ID,
  );
}

export function decryptPaymentCheckoutState<T>(envelope: EncryptedEnvelope): T {
  return JSON.parse(
    decrypt(
      envelope,
      "payment-checkout",
      env.OUTBOX_ENCRYPTION_KEY,
      env.OUTBOX_ENCRYPTION_KEY_ID,
    ),
  ) as T;
}

export function serializeEncryptedEnvelope(
  envelope: EncryptedEnvelope,
): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(Buffer.from(JSON.stringify(envelope), "utf8"));
}

export function parseEncryptedEnvelope(value: Uint8Array): EncryptedEnvelope {
  return JSON.parse(Buffer.from(value).toString("utf8")) as EncryptedEnvelope;
}

export function encryptRefundBeneficiary(payload: unknown): EncryptedEnvelope {
  return encrypt(
    JSON.stringify(payload),
    "refund-beneficiary",
    env.OUTBOX_ENCRYPTION_KEY,
    env.OUTBOX_ENCRYPTION_KEY_ID,
  );
}

export function decryptRefundBeneficiary(envelope: EncryptedEnvelope): unknown {
  return JSON.parse(
    decrypt(
      envelope,
      "refund-beneficiary",
      env.OUTBOX_ENCRYPTION_KEY,
      env.OUTBOX_ENCRYPTION_KEY_ID,
    ),
  ) as unknown;
}
