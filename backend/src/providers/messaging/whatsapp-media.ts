import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { validateAndTransformImage } from "../../modules/media/media-validation.js";

const MAX_IMAGE = 5 * 1024 * 1024;
const metadataSchema = z.object({
  id: z.string(),
  messaging_product: z.literal("whatsapp"),
  url: z.string().max(4096),
  mime_type: z.enum(["image/jpeg", "image/png", "image/webp"]),
  sha256: z.string(),
  file_size: z
    .union([z.string().regex(/^\d{1,8}$/), z.number().int()])
    .transform(Number)
    .pipe(z.number().int().min(1).max(MAX_IMAGE)),
});
function digest(value: string): Buffer {
  if (/^[a-f0-9]{64}$/i.test(value)) return Buffer.from(value, "hex");
  if (/^[A-Za-z0-9+/]{43}=$/.test(value)) return Buffer.from(value, "base64");
  throw new Error("WhatsApp photo is unavailable");
}
function same(a: Buffer, b: Buffer) {
  return a.length === b.length && timingSafeEqual(a, b);
}
function safeMediaUrl(value: string): URL {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    !["graph.facebook.com", "lookaside.fbsbx.com"].includes(url.hostname)
  )
    throw new Error("WhatsApp photo is unavailable");
  return url;
}
async function bounded(response: Response, max: number): Promise<Buffer> {
  if (!response.ok || !response.body) throw new Error("WhatsApp photo is unavailable");
  const length = response.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > max))
    throw new Error("WhatsApp photo is unavailable");
  const reader = response.body.getReader(),
    chunks: Buffer[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel();
        throw new Error("WhatsApp photo is unavailable");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  if (!size) throw new Error("WhatsApp photo is unavailable");
  return Buffer.concat(chunks, size);
}
export async function fetchWhatsAppPhoto(
  input: { mediaId: string; mimeType: string; sha256: string },
  config: { token: string; phoneNumberId: string; apiVersion: string },
  fetcher: typeof fetch = fetch,
) {
  if (
    !/^\d{1,32}$/.test(input.mediaId) ||
    !/^\d{1,32}$/.test(config.phoneNumberId) ||
    !/^v\d{1,3}\.0$/.test(config.apiVersion) ||
    !config.token ||
    /[\r\n]/.test(config.token)
  )
    throw new Error("WhatsApp photo is unavailable");
  const url = new URL(`https://graph.facebook.com/${config.apiVersion}/${input.mediaId}`);
  url.searchParams.set("phone_number_id", config.phoneNumberId);
  const options = {
    headers: { Authorization: `Bearer ${config.token}` },
    redirect: "error" as const,
    signal: AbortSignal.timeout(15000),
  };
  try {
    const metadataBytes = await bounded(await fetcher(url, options), 32768);
    const metadata = metadataSchema.parse(JSON.parse(metadataBytes.toString("utf8")));
    if (
      metadata.id !== input.mediaId ||
      metadata.mime_type !== input.mimeType ||
      !same(digest(metadata.sha256), digest(input.sha256))
    )
      throw new Error();
    const mediaUrl = safeMediaUrl(metadata.url);
    const bytes = await bounded(await fetcher(mediaUrl, options), MAX_IMAGE);
    const sha = createHash("sha256").update(bytes).digest();
    if (bytes.length !== metadata.file_size || !same(sha, digest(input.sha256)))
      throw new Error();
    return await validateAndTransformImage(
      bytes,
      {
        mimeType: metadata.mime_type,
        sizeBytes: bytes.length,
        checksumSha256: sha.toString("hex"),
      },
      "STOCK",
    );
  } catch {
    throw new Error("WhatsApp photo is unavailable");
  }
}
