import { createHash } from "node:crypto";

export function migrationChecksum(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Only byte-identical historical SQL is accepted; no semantic normalization. */
export function recoverHistoricalMigration(bytes: Buffer, checksum: string): Buffer {
  if (!/^[a-f0-9]{64}$/.test(checksum)) throw new Error("Invalid historical checksum.");
  if (migrationChecksum(bytes) === checksum) return bytes;
  const text = bytes.toString("utf8");
  if (!Buffer.from(text, "utf8").equals(bytes) || /\r(?!\n)/.test(text))
    throw new Error("Unsupported historical SQL encoding.");
  const lf = text.replace(/\r\n/g, "\n");
  const candidates = [lf, lf.replace(/\n/g, "\r\n"), lf.replace(/\n$/, "\r\n")];
  for (const candidate of candidates) {
    const recovered = Buffer.from(candidate, "utf8");
    if (migrationChecksum(recovered) === checksum) return recovered;
  }
  throw new Error("Historical migration checksum cannot be recovered; stop deployment.");
}
