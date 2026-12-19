import { createHash } from "node:crypto";
import { expect, it, vi } from "vitest";
import {
  verifyProvenanceEvidence,
  type RegisteredProvenanceEvidence,
} from "../../src/modules/organization/provenance-evidence.js";
const bytes = Buffer.from("synthetic private evidence");
const checksum = createHash("sha256").update(bytes).digest("hex");
const fixture = (): RegisteredProvenanceEvidence => ({
  reference: "evidence-123",
  objectKey: "financial-provenance/123/document",
  checksumSha256: checksum,
  sizeBytes: bytes.length,
  expiresAt: new Date("2040-01-01"),
  revokedAt: null,
  allowedReviewerIds: ["reviewer"],
  private: true,
});
it("hashes actual stored bytes", async () => {
  const read = vi.fn().mockResolvedValue(bytes);
  expect(
    await verifyProvenanceEvidence(
      { read },
      fixture(),
      "reviewer",
      "evidence-123",
      checksum,
    ),
  ).toMatchObject({ checksumSha256: checksum });
  expect(read).toHaveBeenCalledWith(fixture().objectKey, bytes.length);
});
it.each([
  null,
  { ...fixture(), private: false },
  { ...fixture(), allowedReviewerIds: [] },
  { ...fixture(), expiresAt: new Date("2000-01-01") },
  { ...fixture(), revokedAt: new Date() },
  { ...fixture(), objectKey: "public/photo.jpg" },
  { ...fixture(), checksumSha256: "0".repeat(64) },
])("rejects unavailable/unauthorized evidence before storage", async (evidence) => {
  const read = vi.fn();
  await expect(
    verifyProvenanceEvidence({ read }, evidence, "reviewer", "evidence-123", checksum),
  ).rejects.toMatchObject({ statusCode: 403 });
  expect(read).not.toHaveBeenCalled();
});
it("rejects tampered object bytes despite matching registry metadata", async () => {
  await expect(
    verifyProvenanceEvidence(
      { read: vi.fn().mockResolvedValue(Buffer.alloc(bytes.length)) },
      fixture(),
      "reviewer",
      "evidence-123",
      checksum,
    ),
  ).rejects.toMatchObject({ statusCode: 403 });
});
it("does not turn storage outages into evidence approval", async () => {
  await expect(
    verifyProvenanceEvidence(
      { read: vi.fn().mockRejectedValue(new Error("storage unavailable")) },
      fixture(),
      "reviewer",
      "evidence-123",
      checksum,
    ),
  ).rejects.toThrow("storage unavailable");
});
