import { env } from "../../src/config/env.js";
import { hashTokenWithKey } from "../../src/common/security/session-tokens.js";
import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../../src/generated/prisma/client.js";
import {
  decryptVehicleIntakePayload,
  encryptVehicleIntakePayload,
  type EncryptedEnvelope,
} from "../../src/common/security/mfa-encryption.js";
import { storeVerifiedWhatsAppIntake } from "../../src/providers/messaging/whatsapp-intake-store.js";
const secret = "synthetic-app-secret",
  policy = {
    businessAccountId: "12345",
    phoneNumberId: "45678",
    allowedSenders: ["2348000000001"],
  };
function raw(messages: unknown[]) {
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
              },
            },
          ],
        },
      ],
    }),
  );
}
const message = (id: string, text: string) => ({
  id,
  from: "2348000000001",
  timestamp: "1796256000",
  type: "text",
  text: { body: text },
});
const sign = (value: Buffer) =>
  `sha256=${createHmac("sha256", secret).update(value).digest("hex")}`;
function fakeDatabase() {
  let stored = new Map<string, Record<string, unknown>>();
  const transaction = vi.fn(async (work: (tx: unknown) => Promise<unknown>) => {
    const draft = new Map(stored);
    const result = await work({
      vehicleIntakeMessage: {
        createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
          let count = 0;
          for (const row of data) {
            const key = String(row.providerKeyHash);
            if (!draft.has(key)) {
              draft.set(key, row);
              count++;
            }
          }
          return { count };
        },
        updateMany: async ({
          where,
          data,
        }: {
          where: {
            providerKeyHash: string;
            fingerprintKeyId: string;
            payloadFingerprint: string;
          };
          data: Record<string, unknown>;
        }) => {
          const row = draft.get(where.providerKeyHash);
          if (
            !row ||
            row.fingerprintKeyId !== where.fingerprintKeyId ||
            row.payloadFingerprint !== where.payloadFingerprint
          )
            return { count: 0 };
          draft.set(where.providerKeyHash, { ...row, ...data });
          return { count: 1 };
        },
        findMany: async ({ where }: { where: { providerKeyHash: { in: string[] } } }) =>
          where.providerKeyHash.in.map((key) => draft.get(key)).filter(Boolean),
      },
    });
    stored = draft;
    return result;
  });
  return {
    db: { $transaction: transaction } as unknown as PrismaClient,
    transaction,
    rows: () => [...stored.values()],
  };
}
describe("encrypted WhatsApp intake storage", () => {
  it("deduplicates signed messages and keeps message content encrypted and bound to its identifier", async () => {
    const fake = fakeDatabase(),
      data = raw([
        message("wamid.one", "PRIVATE VEHICLE DETAILS"),
        message("wamid.one", "PRIVATE VEHICLE DETAILS"),
      ]);
    expect(
      await storeVerifiedWhatsAppIntake(fake.db, data, sign(data), secret, policy),
    ).toEqual({ accepted: 2, inserted: 1, duplicates: 1 });
    expect(
      await storeVerifiedWhatsAppIntake(fake.db, data, sign(data), secret, policy),
    ).toEqual({ accepted: 2, inserted: 0, duplicates: 2 });
    const row = fake.rows()[0],
      hash = String(row.providerKeyHash);
    expect(JSON.stringify(row)).not.toContain("PRIVATE VEHICLE DETAILS");
    expect(JSON.stringify(row)).not.toContain("2348000000001");
    expect(
      decryptVehicleIntakePayload(row.encryptedPayload as EncryptedEnvelope, hash),
    ).toMatchObject({ text: "PRIVATE VEHICLE DETAILS", messageId: "wamid.one" });
    expect(() =>
      decryptVehicleIntakePayload(
        row.encryptedPayload as EncryptedEnvelope,
        "wrong-binding",
      ),
    ).toThrow("unavailable");
  });
  it("rejects conflicting replays and rolls back other inserts in the same envelope", async () => {
    const fake = fakeDatabase(),
      first = raw([message("wamid.one", "original")]);
    await storeVerifiedWhatsAppIntake(fake.db, first, sign(first), secret, policy);
    const changed = raw([message("wamid.two", "new"), message("wamid.one", "changed")]);
    await expect(
      storeVerifiedWhatsAppIntake(fake.db, changed, sign(changed), secret, policy),
    ).rejects.toThrow("Conflicting");
    expect(fake.rows()).toHaveLength(1);
    const within = raw([message("wamid.same", "one"), message("wamid.same", "two")]);
    await expect(
      storeVerifiedWhatsAppIntake(fake.db, within, sign(within), secret, policy),
    ).rejects.toThrow("Conflicting");
    expect(fake.rows()).toHaveLength(1);
  });
  it("accepts an unchanged previous-key replay, upgrades its fingerprint and rejects altered data", async () => {
    const fake = fakeDatabase(),
      data = raw([message("wamid.rotate", "original")]);
    await storeVerifiedWhatsAppIntake(fake.db, data, sign(data), secret, policy);
    const oldKey = Buffer.alloc(32, 42),
      oldId = "previous-test-key";
    const normalized = {
      messageId: "wamid.rotate",
      sender: "2348000000001",
      timestamp: "1796256000",
      kind: "text",
      text: "original",
    };
    const row = fake.rows()[0]!;
    row.fingerprintKeyId = oldId;
    row.payloadFingerprint = hashTokenWithKey(
      "vehicle-intake-message",
      JSON.stringify(normalized),
      oldKey,
      oldId,
    );
    env.WHATSAPP_PREVIOUS_FINGERPRINT_KEY = oldKey.toString("base64");
    env.WHATSAPP_PREVIOUS_FINGERPRINT_KEY_ID = oldId;
    try {
      const changed = raw([message("wamid.rotate", "changed")]);
      await expect(
        storeVerifiedWhatsAppIntake(fake.db, changed, sign(changed), secret, policy),
      ).rejects.toThrow("Conflicting");
      expect(
        (await storeVerifiedWhatsAppIntake(fake.db, data, sign(data), secret, policy))
          .duplicates,
      ).toBe(1);
      expect(fake.rows()[0]!.fingerprintKeyId).toBe(env.TOKEN_HASH_KEY_ID);
    } finally {
      env.WHATSAPP_PREVIOUS_FINGERPRINT_KEY = undefined;
      env.WHATSAPP_PREVIOUS_FINGERPRINT_KEY_ID = undefined;
    }
  });
  it("reads a previous encrypted message only with the matching previous key and binding", () => {
    const oldKey = env.OUTBOX_ENCRYPTION_KEY,
      oldId = env.OUTBOX_ENCRYPTION_KEY_ID;
    const old = encryptVehicleIntakePayload({ text: "private" }, "binding");
    env.OUTBOX_ENCRYPTION_KEY = Buffer.alloc(32, 77).toString("base64");
    env.OUTBOX_ENCRYPTION_KEY_ID = "new-test-key";
    env.WHATSAPP_PREVIOUS_ENCRYPTION_KEY = oldKey;
    env.WHATSAPP_PREVIOUS_ENCRYPTION_KEY_ID = oldId;
    try {
      expect(decryptVehicleIntakePayload(old, "binding")).toEqual({ text: "private" });
      expect(() => decryptVehicleIntakePayload(old, "wrong")).toThrow("unavailable");
      env.WHATSAPP_PREVIOUS_ENCRYPTION_KEY_ID = "wrong-id";
      expect(() => decryptVehicleIntakePayload(old, "binding")).toThrow("unavailable");
    } finally {
      env.OUTBOX_ENCRYPTION_KEY = oldKey;
      env.OUTBOX_ENCRYPTION_KEY_ID = oldId;
      env.WHATSAPP_PREVIOUS_ENCRYPTION_KEY = undefined;
      env.WHATSAPP_PREVIOUS_ENCRYPTION_KEY_ID = undefined;
    }
  });
  it("does not write unverified or unauthorized messages", async () => {
    const fake = fakeDatabase(),
      data = raw([message("wamid.one", "private")]);
    await expect(
      storeVerifiedWhatsAppIntake(fake.db, data, "bad", secret, policy),
    ).rejects.toThrow();
    expect(fake.transaction).not.toHaveBeenCalled();
    const other = raw([{ ...message("wamid.other", "private"), from: "2348000000002" }]);
    expect(
      await storeVerifiedWhatsAppIntake(fake.db, other, sign(other), secret, policy),
    ).toEqual({ accepted: 0, inserted: 0, duplicates: 0 });
    expect(fake.transaction).not.toHaveBeenCalled();
  });
});
