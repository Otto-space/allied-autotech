import { createHmac } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createWhatsAppWebhookRouter } from "../../src/providers/messaging/whatsapp-webhook.routes.js";
const config = {
  appSecret: "synthetic-app-secret",
  verifyToken: "synthetic-verification-token",
  policy: {
    businessAccountId: "12345",
    phoneNumberId: "45678",
    allowedSenders: ["2348000000001"],
  },
};
const event = Buffer.from(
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
              messages: [
                {
                  id: "wamid.test",
                  from: "2348000000001",
                  timestamp: "1796256000",
                  type: "text",
                  text: { body: "synthetic car" },
                },
              ],
            },
          },
        ],
      },
    ],
  }),
);
const sign = (raw: Buffer) =>
  `sha256=${createHmac("sha256", config.appSecret).update(raw).digest("hex")}`;
function fixture() {
  const app = express(),
    ingest = vi.fn(
      async (_raw: Buffer, _signature: string, _config: typeof config) => undefined,
    );
  app.use(
    "/",
    express.raw({ type: "application/json", limit: "256kb" }),
    createWhatsAppWebhookRouter(config, ingest),
  );
  return { app, ingest };
}
describe("WhatsApp webhook transport", () => {
  it("returns only a valid subscription challenge", async () => {
    const { app } = fixture();
    const ok = await request(app).get("/").query({
      "hub.mode": "subscribe",
      "hub.verify_token": config.verifyToken,
      "hub.challenge": "123456",
    });
    expect(ok.status).toBe(200);
    expect(ok.text).toBe("123456");
    expect(ok.headers["cache-control"]).toBe("no-store");
    expect(
      (
        await request(app).get("/").query({
          "hub.mode": "subscribe",
          "hub.verify_token": "wrong",
          "hub.challenge": "123456",
        })
      ).status,
    ).toBe(403);
  });
  it("accepts exact signed bytes only after durable ingest succeeds", async () => {
    const { app, ingest } = fixture();
    const result = await request(app)
      .post("/")
      .set("Content-Type", "application/json")
      .set("X-Hub-Signature-256", sign(event))
      .send(event.toString("utf8"));
    expect(result.status).toBe(200);
    expect(ingest).toHaveBeenCalledOnce();
    expect(ingest.mock.calls[0]![0]).toEqual(event);
  });
  it("rejects tampering and malformed signed events before ingest", async () => {
    const { app, ingest } = fixture();
    expect(
      (
        await request(app)
          .post("/")
          .set("Content-Type", "application/json")
          .set("X-Hub-Signature-256", sign(event))
          .send("{}")
      ).status,
    ).toBe(401);
    const invalid = Buffer.from("{}");
    expect(
      (
        await request(app)
          .post("/")
          .set("Content-Type", "application/json")
          .set("X-Hub-Signature-256", sign(invalid))
          .send(invalid.toString("utf8"))
      ).status,
    ).toBe(400);
    expect(ingest).not.toHaveBeenCalled();
  });
  it("does not acknowledge a storage failure", async () => {
    const { app, ingest } = fixture();
    ingest.mockRejectedValueOnce(new Error("synthetic storage failure"));
    expect(
      (
        await request(app)
          .post("/")
          .set("Content-Type", "application/json")
          .set("X-Hub-Signature-256", sign(event))
          .send(event.toString("utf8"))
      ).status,
    ).toBe(503);
  });
});
