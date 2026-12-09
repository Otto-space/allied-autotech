import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  parseVerifiedWhatsAppWebhook,
  verifyWhatsAppChallenge,
  verifyWhatsAppSignature,
} from "../../src/providers/messaging/whatsapp-webhook.js";
const secret = "synthetic-app-secret";
const policy = {
  businessAccountId: "12345",
  phoneNumberId: "45678",
  allowedSenders: ["2348000000001"],
};
const message = (fields: Record<string, unknown> = {}) => ({
  id: "wamid.synthetic",
  from: "2348000000001",
  timestamp: "1796256000",
  type: "text",
  text: { body: "Make: Toyota\nModel: Camry" },
  ...fields,
});
function payload(messages: unknown[], overrides: Record<string, unknown> = {}) {
  return Buffer.from(
    JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          id: "12345",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                metadata: { phone_number_id: "45678" },
                messages,
                ...overrides,
              },
            },
          ],
        },
      ],
    }),
  );
}
const sign = (raw: Buffer) =>
  `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;
describe("WhatsApp webhook verification adapter", () => {
  it("validates exact signed bytes and refuses missing, malformed or tampered signatures", () => {
    const raw = payload([message()]);
    expect(verifyWhatsAppSignature(raw, sign(raw), secret)).toBe(true);
    for (const signature of [
      "",
      "sha256=short",
      sign(raw) + "0",
      sign(raw).replace("sha256=", "sha1="),
    ])
      expect(verifyWhatsAppSignature(raw, signature, secret)).toBe(false);
    expect(
      verifyWhatsAppSignature(Buffer.concat([raw, Buffer.from(" ")]), sign(raw), secret),
    ).toBe(false);
    expect(verifyWhatsAppSignature(raw, sign(raw), "different")).toBe(false);
    expect(() => parseVerifiedWhatsAppWebhook(raw, "", secret, policy)).toThrow();
  });
  it("validates the subscription challenge without accepting mismatched or oversized tokens", () => {
    expect(
      verifyWhatsAppChallenge(
        { mode: "subscribe", token: "verify-token", challenge: "12345" },
        "verify-token",
      ),
    ).toBe("12345");
    for (const query of [
      { mode: "subscribe", token: "wrong", challenge: "123" },
      { mode: "wrong", token: "verify-token", challenge: "123" },
      { mode: "subscribe", token: "verify-token", challenge: "bad" },
      { mode: "subscribe", token: "x".repeat(1025), challenge: "1" },
    ])
      expect(verifyWhatsAppChallenge(query, "verify-token")).toBeUndefined();
  });
  it("returns authorized text and image metadata while omitting unrelated provider data", () => {
    const raw = payload(
      [
        message(),
        message({
          id: "wamid.image",
          type: "image",
          text: undefined,
          image: {
            id: "123456",
            mime_type: "image/jpeg",
            sha256: "digest",
            caption: "Front",
          },
        }),
        message({ id: "wamid.video", type: "video", text: undefined }),
      ],
      { contacts: [{ profile: { name: "private-name" } }] },
    );
    const result = parseVerifiedWhatsAppWebhook(raw, sign(raw), secret, policy);
    expect(result).toEqual([
      {
        messageId: "wamid.synthetic",
        sender: "2348000000001",
        timestamp: "1796256000",
        kind: "text",
        text: "Make: Toyota\nModel: Camry",
      },
      {
        messageId: "wamid.image",
        sender: "2348000000001",
        timestamp: "1796256000",
        kind: "image",
        mediaId: "123456",
        mimeType: "image/jpeg",
        sha256: "digest",
        caption: "Front",
      },
      {
        messageId: "wamid.video",
        sender: "2348000000001",
        timestamp: "1796256000",
        kind: "unsupported",
        messageType: "video",
      },
    ]);
    expect(JSON.stringify(result)).not.toContain("private-name");
  });
  it("filters messages from unapproved senders and wrong phone or business accounts", () => {
    const raw = payload([
      message(),
      message({ id: "unapproved", from: "2348000000002" }),
    ]);
    expect(parseVerifiedWhatsAppWebhook(raw, sign(raw), secret, policy)).toHaveLength(1);
    expect(
      parseVerifiedWhatsAppWebhook(raw, sign(raw), secret, {
        ...policy,
        phoneNumberId: "999",
      }),
    ).toEqual([]);
    expect(
      parseVerifiedWhatsAppWebhook(raw, sign(raw), secret, {
        ...policy,
        businessAccountId: "999",
      }),
    ).toEqual([]);
    expect(() =>
      parseVerifiedWhatsAppWebhook(raw, sign(raw), secret, {
        ...policy,
        allowedSenders: [],
      }),
    ).toThrow();
  });
  it("fails closed for malformed message content and oversized requests", () => {
    const missing = payload([message({ text: undefined })]);
    expect(() =>
      parseVerifiedWhatsAppWebhook(missing, sign(missing), secret, policy),
    ).toThrow();
    const large = Buffer.alloc(256 * 1024 + 1, 0x20);
    expect(() =>
      parseVerifiedWhatsAppWebhook(large, sign(large), secret, policy),
    ).toThrow();
    const invalid = Buffer.from([0xff]);
    expect(() =>
      parseVerifiedWhatsAppWebhook(invalid, sign(invalid), secret, policy),
    ).toThrow();
  });
});
