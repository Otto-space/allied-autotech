import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { env } from "../../config/env.js";
import { encryptVehicleIntakePayload } from "../../common/security/mfa-encryption.js";
import { hashToken, hashTokenWithKey } from "../../common/security/session-tokens.js";
import {
  parseVerifiedWhatsAppWebhook,
  type WhatsAppIntakePolicy,
} from "./whatsapp-webhook.js";

/** Verify first, then commit all accepted messages atomically before any acknowledgement. */
export async function storeVerifiedWhatsAppIntake(
  database: PrismaClient,
  raw: Buffer,
  signature: string,
  appSecret: string,
  policy: WhatsAppIntakePolicy,
): Promise<{ accepted: number; inserted: number; duplicates: number }> {
  const messages = parseVerifiedWhatsAppWebhook(raw, signature, appSecret, policy);
  const unique = new Map<
    string,
    {
      providerKeyHash: string;
      payloadFingerprint: string;
      fingerprintKeyId: string;
      kind: string;
      encryptedPayload: Prisma.InputJsonValue;
      previousFingerprint?: string;
    }
  >();
  for (const message of messages) {
    const providerKeyHash = createHash("sha256")
      .update("allied-autotech:whatsapp-message:v1\0")
      .update(
        JSON.stringify([
          policy.businessAccountId,
          policy.phoneNumberId,
          message.messageId,
        ]),
      )
      .digest("hex");
    const payloadFingerprint = hashToken(
      "vehicle-intake-message",
      JSON.stringify(message),
    );
    const previous = unique.get(providerKeyHash);
    if (previous) {
      if (previous.payloadFingerprint !== payloadFingerprint)
        throw new Error("Conflicting WhatsApp message replay");
      continue;
    }
    unique.set(providerKeyHash, {
      providerKeyHash,
      payloadFingerprint,
      fingerprintKeyId: env.TOKEN_HASH_KEY_ID,
      ...(env.WHATSAPP_PREVIOUS_FINGERPRINT_KEY &&
      env.WHATSAPP_PREVIOUS_FINGERPRINT_KEY_ID
        ? {
            previousFingerprint: hashTokenWithKey(
              "vehicle-intake-message",
              JSON.stringify(message),
              Buffer.from(env.WHATSAPP_PREVIOUS_FINGERPRINT_KEY, "base64"),
              env.WHATSAPP_PREVIOUS_FINGERPRINT_KEY_ID,
            ),
          }
        : {}),
      kind: message.kind,
      encryptedPayload: encryptVehicleIntakePayload(
        message,
        providerKeyHash,
      ) as unknown as Prisma.InputJsonValue,
    });
  }
  if (!unique.size) return { accepted: 0, inserted: 0, duplicates: 0 };
  const rows = [...unique.values()];
  const inserted = await database.$transaction(async (transaction) => {
    const created = await transaction.vehicleIntakeMessage.createMany({
      data: rows.map(({ previousFingerprint: _previous, ...row }) => {
        void _previous;
        return row;
      }),
      skipDuplicates: true,
    });
    const existing = await transaction.vehicleIntakeMessage.findMany({
      where: { providerKeyHash: { in: rows.map((row) => row.providerKeyHash) } },
      select: { providerKeyHash: true, payloadFingerprint: true, fingerprintKeyId: true },
    });
    if (existing.length !== rows.length)
      throw new Error("WhatsApp intake could not be verified");
    const expected = new Map(rows.map((row) => [row.providerKeyHash, row]));
    for (const stored of existing) {
      const row = expected.get(stored.providerKeyHash);
      if (
        !row ||
        !(
          (stored.fingerprintKeyId === row.fingerprintKeyId &&
            stored.payloadFingerprint === row.payloadFingerprint) ||
          (stored.fingerprintKeyId === env.WHATSAPP_PREVIOUS_FINGERPRINT_KEY_ID &&
            stored.payloadFingerprint === row.previousFingerprint)
        )
      )
        throw new Error("Conflicting WhatsApp message replay");
      if (stored.fingerprintKeyId !== row.fingerprintKeyId) {
        const updated = await transaction.vehicleIntakeMessage.updateMany({
          where: {
            providerKeyHash: stored.providerKeyHash,
            fingerprintKeyId: stored.fingerprintKeyId,
            payloadFingerprint: stored.payloadFingerprint,
          },
          data: {
            fingerprintKeyId: row.fingerprintKeyId,
            payloadFingerprint: row.payloadFingerprint,
          },
        });
        if (updated.count !== 1) throw new Error("WhatsApp intake could not be verified");
      }
    }
    return created.count;
  });
  return { accepted: messages.length, inserted, duplicates: messages.length - inserted };
}
