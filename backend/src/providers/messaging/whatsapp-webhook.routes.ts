import { Router } from "express";
import {
  parseVerifiedWhatsAppWebhook,
  verifyWhatsAppChallenge,
  verifyWhatsAppSignature,
  type WhatsAppIntakePolicy,
} from "./whatsapp-webhook.js";
export type WhatsAppWebhookConfig = {
  appSecret: string;
  verifyToken: string;
  policy: WhatsAppIntakePolicy;
};
type Ingest = (
  raw: Buffer,
  signature: string,
  config: WhatsAppWebhookConfig,
) => Promise<unknown>;
/** Mount only after bounded raw-body middleware and explicit verified configuration. */
export function createWhatsAppWebhookRouter(
  config: WhatsAppWebhookConfig | null,
  ingest: Ingest,
): Router {
  const router = Router();
  router.get("/", (req, res) => {
    if (!config) {
      res.status(404).end();
      return;
    }
    const challenge = verifyWhatsAppChallenge(
      {
        mode: req.query["hub.mode"],
        token: req.query["hub.verify_token"],
        challenge: req.query["hub.challenge"],
      },
      config.verifyToken,
    );
    res.setHeader("Cache-Control", "no-store");
    if (challenge === undefined) {
      res.status(403).end();
      return;
    }
    res.status(200).type("text/plain").send(challenge);
  });
  router.post("/", async (req, res) => {
    if (!config) {
      res.status(404).end();
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    const signature = req.get("x-hub-signature-256") ?? "";
    const raw: unknown = req.body;
    if (
      !Buffer.isBuffer(raw) ||
      !verifyWhatsAppSignature(raw, signature, config.appSecret)
    ) {
      res.status(401).end();
      return;
    }
    try {
      parseVerifiedWhatsAppWebhook(raw, signature, config.appSecret, config.policy);
    } catch {
      res.status(400).end();
      return;
    }
    try {
      await ingest(raw, signature, config);
    } catch {
      res.status(503).end();
      return;
    }
    res.status(200).end();
  });
  return router;
}
