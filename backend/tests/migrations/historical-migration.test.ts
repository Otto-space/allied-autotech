import { describe, expect, it } from "vitest";
import {
  migrationChecksum,
  recoverHistoricalMigration,
} from "../../scripts/lib/historical-migration.js";

describe("historical migration recovery", () => {
  const original = Buffer.from("SELECT 1;\nSELECT 2;\n");
  it.each([
    "SELECT 1;\nSELECT 2;\n",
    "SELECT 1;\r\nSELECT 2;\r\n",
    "SELECT 1;\nSELECT 2;\r\n",
  ])("recovers exact historical bytes", (text) => {
    const expected = Buffer.from(text);
    expect(recoverHistoricalMigration(original, migrationChecksum(expected))).toEqual(
      expected,
    );
  });
  it("rejects changed SQL", () => {
    expect(() =>
      recoverHistoricalMigration(original, migrationChecksum(Buffer.from("SELECT 3;\n"))),
    ).toThrow();
  });
  it("rejects malformed checksums and unsupported byte sequences", () => {
    expect(() => recoverHistoricalMigration(original, "invalid")).toThrow();
    expect(() =>
      recoverHistoricalMigration(Buffer.from([255]), migrationChecksum(original)),
    ).toThrow();
  });
});
