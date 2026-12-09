import type { OpenAPIRegistry } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
export function registerWhatsAppIntakeOpenApi(registry: OpenAPIRegistry) {
  registry.registerPath({
    method: "get",
    path: "/webhooks/whatsapp-vehicle-intake",
    tags: ["Vehicles"],
    summary: "Verify a WhatsApp intake subscription",
    description:
      "Disabled by default; configured provider verification token and challenge are required. No vehicle records are created.",
    request: {
      query: z.object({
        "hub.mode": z.string(),
        "hub.verify_token": z.string(),
        "hub.challenge": z.string(),
      }),
    },
    responses: {
      "200": {
        description: "Verified plain-text challenge",
        content: { "text/plain": { schema: z.string() } },
      },
      "403": { description: "Invalid subscription challenge" },
      "404": { description: "Integration disabled" },
    },
  });
  registry.registerPath({
    method: "post",
    path: "/webhooks/whatsapp-vehicle-intake",
    tags: ["Vehicles"],
    summary: "Receive a signed WhatsApp vehicle intake event",
    description:
      "Disabled by default. Requires exact raw-body signature and explicit sender allowlist; accepted events are encrypted and deduplicated before acknowledgment. Staff review is required and no vehicle is automatically created.",
    request: { headers: z.object({ "x-hub-signature-256": z.string() }) },
    responses: {
      "200": { description: "Verified event durably accepted or ignored" },
      "400": { description: "Invalid signed event" },
      "401": { description: "Invalid signature" },
      "404": { description: "Integration disabled" },
      "503": { description: "Storage failed; provider should retry" },
    },
  });
}
