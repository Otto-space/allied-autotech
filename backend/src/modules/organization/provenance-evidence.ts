import { createHash, timingSafeEqual } from "node:crypto";
import { AppError } from "../../common/errors/app-error.js";
import type { MediaStoragePort } from "../../providers/storage/media-storage.port.js";

/** Must be loaded from an authorized server-side registry, never request JSON. */
export interface RegisteredProvenanceEvidence {
  reference: string;
  objectKey: string;
  checksumSha256: string;
  sizeBytes: number;
  expiresAt: Date;
  revokedAt: Date | null;
  allowedReviewerIds: readonly string[];
  private: boolean;
}

const denied = () =>
  new AppError({
    code: "FORBIDDEN",
    statusCode: 403,
    message: "Financial evidence is unavailable for this review",
  });

/** Hash actual bounded object bytes, not client-supplied metadata or a signed URL. */
export async function verifyProvenanceEvidence(
  storage: Pick<MediaStoragePort, "read">,
  registered: RegisteredProvenanceEvidence | null,
  reviewerId: string,
  reference: string,
  expectedDigest: string,
  now = new Date(),
) {
  if (
    !registered ||
    !registered.private ||
    registered.reference !== reference ||
    registered.revokedAt ||
    !Number.isFinite(registered.expiresAt.getTime()) ||
    registered.expiresAt <= now ||
    !registered.allowedReviewerIds.includes(reviewerId) ||
    !registered.objectKey.startsWith("financial-provenance/") ||
    registered.objectKey.includes("..") ||
    registered.objectKey.includes("\\") ||
    !Number.isSafeInteger(registered.sizeBytes) ||
    registered.sizeBytes < 1 ||
    registered.sizeBytes > 10 * 1024 * 1024 ||
    !/^[a-f0-9]{64}$/.test(expectedDigest) ||
    registered.checksumSha256 !== expectedDigest
  )
    throw denied();
  const bytes = await storage.read(registered.objectKey, registered.sizeBytes);
  if (bytes.length !== registered.sizeBytes) throw denied();
  const digest = createHash("sha256").update(bytes).digest();
  if (!timingSafeEqual(digest, Buffer.from(expectedDigest, "hex"))) throw denied();
  // The caller must recheck the locked registry's ACL/expiry before commit.
  return {
    reference: registered.reference,
    checksumSha256: expectedDigest,
    sizeBytes: bytes.length,
  };
}
