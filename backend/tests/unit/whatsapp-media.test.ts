import { createHash } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { fetchWhatsAppPhoto } from "../../src/providers/messaging/whatsapp-media.js";
const config = { token: "synthetic-token", phoneNumberId: "12345", apiVersion: "v27.0" };
async function setup() {
  const bytes = await sharp({
    create: { width: 48, height: 48, channels: 3, background: "red" },
  })
    .jpeg()
    .toBuffer();
  const sha = createHash("sha256").update(bytes).digest("base64");
  const input = { mediaId: "67890", mimeType: "image/jpeg", sha256: sha };
  const metadata = {
    id: input.mediaId,
    messaging_product: "whatsapp",
    url: "https://lookaside.fbsbx.com/whatsapp/media/123",
    mime_type: input.mimeType,
    sha256: sha,
    file_size: String(bytes.length),
  };
  return { bytes, input, metadata };
}
describe("WhatsApp media retrieval", () => {
  it("checks provider metadata and checksum and returns a sanitized image", async () => {
    const { bytes, input, metadata } = await setup();
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(metadata)))
      .mockResolvedValueOnce(new Response(bytes));
    const result = await fetchWhatsAppPhoto(input, config, fetcher);
    expect(result.mimeType).toBe("image/webp");
    expect(result.width).toBe(48);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(String(fetcher.mock.calls[0]![0])).toContain("phone_number_id=12345");
    expect(fetcher.mock.calls[1]![1].redirect).toBe("error");
  });
  it("never sends the token to an untrusted URL", async () => {
    const { input, metadata } = await setup();
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ...metadata,
            url: "https://lookaside.fbsbx.com.attacker.test/file",
          }),
        ),
      );
    await expect(fetchWhatsAppPhoto(input, config, fetcher)).rejects.toThrow(
      "unavailable",
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("rejects altered media and mismatched metadata", async () => {
    const { input, metadata } = await setup();
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(metadata)))
      .mockResolvedValueOnce(new Response("altered"));
    await expect(fetchWhatsAppPhoto(input, config, fetcher)).rejects.toThrow(
      "unavailable",
    );
    const wrong = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...metadata, id: "other" })));
    await expect(fetchWhatsAppPhoto(input, config, wrong)).rejects.toThrow("unavailable");
    expect(wrong).toHaveBeenCalledTimes(1);
  });
  it("rejects invalid media identifiers before network calls", async () => {
    const { input } = await setup();
    const fetcher = vi.fn();
    await expect(
      fetchWhatsAppPhoto({ ...input, mediaId: "../other" }, config, fetcher),
    ).rejects.toThrow("unavailable");
    expect(fetcher).not.toHaveBeenCalled();
  });
});
