import { createHash, createHmac, randomUUID } from "node:crypto";
import type { Express } from "express";
import request from "supertest";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { prisma } from "../../src/config/database.js";
import { sessionCookieName } from "../../src/common/security/cookies.js";
import {
  generateOpaqueToken,
  hashToken,
} from "../../src/common/security/session-tokens.js";

const secret = "synthetic-app-secret",
  sender = "2348000000001",
  webhook = "/api/v1/webhooks/whatsapp-vehicle-intake",
  inbox = "/api/v1/staff/vehicles/intake/messages";
const original = { ...env };
let app: Express;
async function account(role: "ADMIN" | "STAFF") {
  const user = await prisma.user.create({
    data: {
      email: `whatsapp-test-${randomUUID()}@example.test`,
      passwordHash: "unusable-test-only",
      role,
      emailVerifiedAt: new Date(),
      staffProfile: { create: { firstName: "Test", lastName: "Operator" } },
    },
  });
  const token = generateOpaqueToken(),
    expiry = new Date(Date.now() + 3600000);
  await prisma.session.create({
    data: {
      userId: user.id,
      createdAt: new Date(Date.now() - 1000),
      tokenHash: hashToken("session", token),
      csrfTokenHash: hashToken("csrf", generateOpaqueToken()),
      expiresAt: expiry,
      idleExpiresAt: expiry,
      mfaRequired: true,
      mfaVerifiedAt: new Date(),
    },
  });
  return { user, cookie: `${sessionCookieName}=${token}` };
}
describe.skipIf(process.env.RUN_DATABASE_TESTS !== "true")(
  "WhatsApp vehicle intake application journey",
  () => {
    beforeAll(async () => {
      const [actual] = await prisma.$queryRaw<
        { database: string; host: string; port: number }[]
      >`SELECT current_database() AS database, host(inet_server_addr()) AS host, inet_server_port() AS port`;
      expect(actual).toEqual({
        database: env.DB_NAME,
        host: env.DB_HOST,
        port: env.DB_PORT,
      });
      expect(actual?.database).toMatch(/_(test|ci)$/);
      Object.assign(env, {
        WHATSAPP_VEHICLE_INTAKE_ENABLED: true,
        WHATSAPP_APP_SECRET: secret,
        WHATSAPP_VERIFY_TOKEN: "synthetic-token",
        WHATSAPP_BUSINESS_ACCOUNT_ID: "12345",
        WHATSAPP_PHONE_NUMBER_ID: "45678",
        WHATSAPP_ALLOWED_SENDERS: sender,
        WHATSAPP_MEDIA_ACCESS_TOKEN: "synthetic-media-token",
        WHATSAPP_GRAPH_API_VERSION: "v27.0",
        WHATSAPP_VEHICLE_RETENTION_DAYS: 30,
      });
      app = createApp({ checkReadiness: async () => undefined });
    });
    afterAll(async () => {
      vi.restoreAllMocks();
      Object.assign(env, original);
      await prisma.$disconnect();
    });
    it("stores signed events once, restricts review, and returns an audited sanitized photo", async () => {
      const admin = await account("ADMIN"),
        staff = await account("STAFF");
      const image = await sharp({
        create: { width: 48, height: 48, channels: 3, background: "red" },
      })
        .jpeg()
        .toBuffer();
      const hash = createHash("sha256").update(image).digest("base64"),
        mediaId = "123456789";
      const content = JSON.stringify({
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
                  messages: [
                    {
                      id: `wamid.${randomUUID()}`,
                      from: sender,
                      timestamp: "1796256000",
                      type: "text",
                      text: { body: "PRIVATE VEHICLE TEXT" },
                    },
                    {
                      id: `wamid.${randomUUID()}`,
                      from: sender,
                      timestamp: "1796256000",
                      type: "image",
                      image: {
                        id: mediaId,
                        mime_type: "image/jpeg",
                        sha256: hash,
                        caption: "FRONT",
                      },
                    },
                  ],
                },
              },
            ],
          },
        ],
      });
      const signature = `sha256=${createHmac("sha256", secret).update(content).digest("hex")}`;
      const deliver = () =>
        request(app)
          .post(webhook)
          .set("Content-Type", "application/json")
          .set("X-Hub-Signature-256", signature)
          .send(content);
      expect((await deliver()).status).toBe(200);
      expect((await deliver()).status).toBe(200);
      const rows = await prisma.vehicleIntakeMessage.findMany();
      expect(rows).toHaveLength(2);
      expect(JSON.stringify(rows)).not.toContain("PRIVATE VEHICLE TEXT");
      expect(JSON.stringify(rows)).not.toContain(sender);
      expect((await request(app).get(inbox).set("Cookie", staff.cookie)).status).toBe(
        403,
      );
      const list = await request(app).get(inbox).set("Cookie", admin.cookie);
      expect(list.status).toBe(200);
      expect(list.headers["cache-control"]).toContain("no-store");
      expect(list.body.data.items).toHaveLength(2);
      expect(JSON.stringify(list.body)).not.toContain(sender);
      const text = list.body.data.items.find(
        (item: { kind: string }) => item.kind === "text",
      );
      const photo = list.body.data.items.find(
        (item: { kind: string }) => item.kind === "image",
      );
      const detail = await request(app)
        .get(`${inbox}/${text.id}`)
        .set("Cookie", admin.cookie);
      expect(detail.body.data.content).toEqual({
        kind: "text",
        text: "PRIVATE VEHICLE TEXT",
      });
      expect(JSON.stringify(detail.body)).not.toContain(sender);
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              id: mediaId,
              messaging_product: "whatsapp",
              url: "https://lookaside.fbsbx.com/whatsapp/media/123",
              mime_type: "image/jpeg",
              sha256: hash,
              file_size: String(image.length),
            }),
          ),
        )
        .mockResolvedValueOnce(new Response(image));
      const result = await request(app)
        .get(`${inbox}/${photo.id}/photo`)
        .set("Cookie", admin.cookie);
      expect(result.status).toBe(200);
      expect(result.headers["content-type"]).toMatch(/^image\/webp/);
      expect(result.headers["x-vehicle-intake-id"]).toBe(photo.id);
      expect(result.body.subarray(0, 4).toString()).toBe("RIFF");
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const audit = await prisma.auditLog.findMany({
        where: { userId: admin.user.id, action: "READ" },
      });
      expect(
        audit.some((row) =>
          JSON.stringify(row.newValues).includes("VEHICLE_INTAKE_PHOTO"),
        ),
      ).toBe(true);
      expect(JSON.stringify(audit)).not.toContain("PRIVATE VEHICLE TEXT");
    });
  },
);
