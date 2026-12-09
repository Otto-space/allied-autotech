import { purgeVehicleIntakePayloads } from "../../src/providers/messaging/whatsapp-intake-retention.js";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/config/database.js";
import {
  decryptVehicleIntakePayload,
  type EncryptedEnvelope,
} from "../../src/common/security/mfa-encryption.js";
import { storeVerifiedWhatsAppIntake } from "../../src/providers/messaging/whatsapp-intake-store.js";
const secret = "synthetic-app-secret",
  policy = {
    businessAccountId: "12345",
    phoneNumberId: "45678",
    allowedSenders: ["2348000000001"],
  };
const message = (id: string, text: string) => ({
  id,
  from: "2348000000001",
  timestamp: "1796256000",
  type: "text",
  text: { body: text },
});
function payload(messages: unknown[]) {
  return Buffer.from(
    JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          id: policy.businessAccountId,
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                metadata: { phone_number_id: policy.phoneNumberId },
                messages,
              },
            },
          ],
        },
      ],
    }),
  );
}
function send(raw: Buffer) {
  return storeVerifiedWhatsAppIntake(
    prisma,
    raw,
    `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`,
    secret,
    policy,
  );
}
function key(id: string) {
  return createHash("sha256")
    .update("allied-autotech:whatsapp-message:v1\0")
    .update(JSON.stringify([policy.businessAccountId, policy.phoneNumberId, id]))
    .digest("hex");
}
describe.skipIf(process.env.RUN_DATABASE_TESTS !== "true")(
  "WhatsApp intake persistence",
  () => {
    afterAll(() => prisma.$disconnect());
    it("deduplicates concurrent deliveries and rolls back an envelope with a conflicting replay", async () => {
      const id = `wamid.${randomUUID()}`,
        extra = `wamid.${randomUUID()}`;
      const input = payload([message(id, "PRIVATE VEHICLE SOURCE")]);
      const results = await Promise.all(Array.from({ length: 4 }, () => send(input)));
      expect(results.reduce((sum, row) => sum + row.inserted, 0)).toBe(1);
      const stored = await prisma.vehicleIntakeMessage.findUniqueOrThrow({
        where: { providerKeyHash: key(id) },
      });
      expect(JSON.stringify(stored)).not.toContain("PRIVATE VEHICLE SOURCE");
      expect(JSON.stringify(stored)).not.toContain("2348000000001");
      expect(
        decryptVehicleIntakePayload(
          stored.encryptedPayload as unknown as EncryptedEnvelope,
          stored.providerKeyHash,
        ),
      ).toMatchObject({ messageId: id, text: "PRIVATE VEHICLE SOURCE" });
      const conflict = payload([message(extra, "NEW"), message(id, "CHANGED")]);
      await expect(send(conflict)).rejects.toThrow("Conflicting");
      expect(
        await prisma.vehicleIntakeMessage.findUnique({
          where: { providerKeyHash: key(extra) },
        }),
      ).toBeNull();
      expect(
        await prisma.vehicleIntakeMessage.count({ where: { providerKeyHash: key(id) } }),
      ).toBe(1);
      await prisma.vehicleIntakeMessage.update({
        where: { providerKeyHash: key(id) },
        data: { fingerprintKeyId: "old-key-id" },
      });
      await expect(send(input)).rejects.toThrow("Conflicting");
    });
    it("redacts expired payloads and keeps a replay tombstone", async () => {
      const id = `wamid.${randomUUID()}`,
        freshId = `wamid.${randomUUID()}`;
      const raw = payload([message(id, "EXPIRED PRIVATE CONTENT")]);
      await send(raw);
      await send(payload([message(freshId, "FRESH CONTENT")]));
      await prisma.vehicleIntakeMessage.update({
        where: { providerKeyHash: key(id) },
        data: { receivedAt: new Date(Date.now() - 3 * 86400000) },
      });
      expect(await purgeVehicleIntakePayloads(1, 100)).toBeGreaterThanOrEqual(1);
      const expired = await prisma.vehicleIntakeMessage.findUniqueOrThrow({
        where: { providerKeyHash: key(id) },
      });
      expect(expired.purgedAt).not.toBeNull();
      expect(expired.encryptedPayload).toEqual({ redacted: true });
      expect(JSON.stringify(expired)).not.toContain("EXPIRED PRIVATE CONTENT");
      expect((await send(raw)).duplicates).toBe(1);
      expect(
        (
          await prisma.vehicleIntakeMessage.findUniqueOrThrow({
            where: { providerKeyHash: key(id) },
          })
        ).encryptedPayload,
      ).toEqual({ redacted: true });
      expect(
        (
          await prisma.vehicleIntakeMessage.findUniqueOrThrow({
            where: { providerKeyHash: key(freshId) },
          })
        ).purgedAt,
      ).toBeNull();
    });
  },
);
