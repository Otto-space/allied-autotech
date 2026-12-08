import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const identifier = z
  .string()
  .min(1)
  .max(256)
  .refine((value) =>
    Array.from(value).every((character) => {
      const code = character.codePointAt(0)!;
      return code >= 32 && code !== 127;
    }),
  );
const phoneId = z.string().regex(/^\d{1,32}$/u);
const media = z.object({
  id: identifier,
  mime_type: z.string().min(1).max(100),
  sha256: z.string().min(1).max(128),
  caption: z.string().max(16384).optional(),
});
const message = z.object({
  id: identifier,
  from: phoneId,
  timestamp: z.string().regex(/^\d{1,13}$/u),
  type: z.string().min(1).max(80),
  text: z.object({ body: z.string().min(1).max(16384) }).optional(),
  image: media.optional(),
});
const envelope = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z
    .array(
      z.object({
        id: phoneId,
        changes: z
          .array(
            z.object({
              field: z.string().max(80),
              value: z.object({
                messaging_product: z.string().optional(),
                metadata: z.object({ phone_number_id: phoneId }).optional(),
                messages: z.array(message).max(1000).optional(),
              }),
            }),
          )
          .max(1000),
      }),
    )
    .max(1000),
});

export type WhatsAppIntakeMessage = {
  messageId: string;
  sender: string;
  timestamp: string;
} & (
  | { kind: "text"; text: string }
  | { kind: "image"; mediaId: string; mimeType: string; sha256: string; caption?: string }
  | { kind: "unsupported"; messageType: string }
);
export type WhatsAppIntakePolicy = {
  businessAccountId: string;
  phoneNumberId: string;
  allowedSenders: readonly string[];
};

/** Verify Meta's exact raw bytes before decoding or using message data. */
export function verifyWhatsAppSignature(
  raw: Buffer,
  signature: string,
  appSecret: string,
): boolean {
  if (!appSecret || !/^sha256=[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", appSecret).update(raw).digest();
  const supplied = Buffer.from(signature.slice(7), "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

/** Return only a bounded challenge after constant-time verification; never log tokens. */
export function verifyWhatsAppChallenge(
  query: { mode?: unknown; token?: unknown; challenge?: unknown },
  expectedToken: string,
): string | undefined {
  if (
    !expectedToken ||
    query.mode !== "subscribe" ||
    typeof query.token !== "string" ||
    typeof query.challenge !== "string" ||
    !/^\d{1,32}$/u.test(query.challenge) ||
    query.token.length > 1024
  )
    return;
  const provided = createHash("sha256").update(query.token).digest();
  const expected = createHash("sha256").update(expectedToken).digest();
  return timingSafeEqual(provided, expected) ? query.challenge : undefined;
}

/** No route calls this adapter until durable, deduplicated inbox storage exists. */
export function parseVerifiedWhatsAppWebhook(
  raw: Buffer,
  signature: string,
  appSecret: string,
  policy: WhatsAppIntakePolicy,
): WhatsAppIntakeMessage[] {
  if (
    !raw.length ||
    raw.length > 256 * 1024 ||
    !verifyWhatsAppSignature(raw, signature, appSecret)
  )
    throw new Error("Invalid WhatsApp webhook");
  if (
    !phoneId.safeParse(policy.businessAccountId).success ||
    !phoneId.safeParse(policy.phoneNumberId).success ||
    !policy.allowedSenders.length ||
    policy.allowedSenders.some((sender) => !phoneId.safeParse(sender).success)
  )
    throw new Error("Invalid WhatsApp intake policy");
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
  } catch {
    throw new Error("Invalid WhatsApp webhook");
  }
  const data = envelope.safeParse(parsed);
  if (!data.success) throw new Error("Invalid WhatsApp webhook");
  const allowed = new Set(policy.allowedSenders),
    result: WhatsAppIntakeMessage[] = [];
  let count = 0;
  for (const entry of data.data.entry)
    for (const change of entry.changes) {
      const value = change.value;
      for (const item of value.messages ?? []) {
        if (++count > 1000) throw new Error("Invalid WhatsApp webhook");
        if (
          entry.id !== policy.businessAccountId ||
          change.field !== "messages" ||
          value.messaging_product !== "whatsapp" ||
          value.metadata?.phone_number_id !== policy.phoneNumberId ||
          !allowed.has(item.from)
        )
          continue;
        const common = {
          messageId: item.id,
          sender: item.from,
          timestamp: item.timestamp,
        };
        if (item.type === "text") {
          if (!item.text) throw new Error("Invalid WhatsApp webhook");
          result.push({ ...common, kind: "text", text: item.text.body });
        } else if (item.type === "image") {
          if (!item.image) throw new Error("Invalid WhatsApp webhook");
          result.push({
            ...common,
            kind: "image",
            mediaId: item.image.id,
            mimeType: item.image.mime_type,
            sha256: item.image.sha256,
            ...(item.image.caption === undefined ? {} : { caption: item.image.caption }),
          });
        } else result.push({ ...common, kind: "unsupported", messageType: item.type });
      }
    }
  return result;
}
