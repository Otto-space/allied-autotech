import { createHmac } from "node:crypto";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  ingest: vi.fn(async () => ({ accepted: 1, inserted: 1, duplicates: 0 })),
}));
vi.mock("../../src/providers/messaging/whatsapp-intake-store.js", () => ({
  storeVerifiedWhatsAppIntake: mock.ingest,
}));
import { env } from "../../src/config/env.js";
import { createApp } from "../../src/app.js";
const previous = { ...env };
afterEach(() => {
  Object.assign(env, previous);
  mock.ingest.mockClear();
});
const endpoint = "/api/v1/webhooks/whatsapp-vehicle-intake";
const event = JSON.stringify({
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
                id: "wamid.test",
                from: "2348000000001",
                timestamp: "1796256000",
                type: "text",
                text: { body: "synthetic" },
              },
            ],
          },
        },
      ],
    },
  ],
});
describe("WhatsApp vehicle intake application wiring", () => {
  it("is absent when disabled", async () => {
    env.WHATSAPP_VEHICLE_INTAKE_ENABLED = false;
    const app = createApp({ checkReadiness: async () => undefined });
    expect((await request(app).get(endpoint)).status).toBe(404);
    expect(
      (
        await request(app)
          .post(endpoint)
          .set("Content-Type", "application/json")
          .send(event)
      ).status,
    ).toBe(404);
    expect(mock.ingest).not.toHaveBeenCalled();
  });
  it("accepts only verified provider traffic through the exact private-testing exception", async () => {
    env.WHATSAPP_VEHICLE_INTAKE_ENABLED = true;
    env.WHATSAPP_APP_SECRET = "test-secret";
    env.WHATSAPP_VERIFY_TOKEN = "test-token";
    env.WHATSAPP_BUSINESS_ACCOUNT_ID = "12345";
    env.WHATSAPP_PHONE_NUMBER_ID = "45678";
    env.WHATSAPP_ALLOWED_SENDERS = "2348000000001";
    env.PRIVATE_TESTING_ENABLED = true;
    env.PRIVATE_TESTING_PASSWORD = "a".repeat(64);
    env.PUBLIC_LAUNCH_MODE = "catalogue";
    const app = createApp({ checkReadiness: async () => undefined });
    const challenge = await request(app)
      .get(endpoint)
      .query({
        "hub.mode": "subscribe",
        "hub.verify_token": "test-token",
        "hub.challenge": "123",
      });
    expect(challenge.status).toBe(200);
    expect(challenge.text).toBe("123");
    expect((await request(app).get(`${endpoint}/extra`)).status).toBe(401);
    expect((await request(app).get("/api/v1/staff/vehicles")).status).toBe(401);
    expect(
      (
        await request(app)
          .post(endpoint)
          .set("Content-Type", "application/json")
          .send(event)
      ).status,
    ).toBe(401);
    const signature = `sha256=${createHmac("sha256", "test-secret").update(event).digest("hex")}`;
    expect(
      (
        await request(app)
          .post(endpoint)
          .set("Content-Type", "application/json")
          .set("X-Hub-Signature-256", signature)
          .send(event)
      ).status,
    ).toBe(200);
    expect(mock.ingest).toHaveBeenCalledOnce();
    expect(mock.ingest.mock.calls[0]![1]).toEqual(Buffer.from(event));
  });
});
