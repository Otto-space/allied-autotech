import { describe, expect, it } from "vitest";
import {
  provenanceDecisionSchema,
  nextProvenanceScope,
} from "../../src/modules/organization/provenance-decision.js";
const input = provenanceDecisionSchema.parse({
  recordType: "PAYMENT",
  recordId: "11111111-1111-4111-8111-111111111111",
  commandId: "22222222-2222-4222-8222-222222222222",
  expectedDecisionId: null,
  expectedScope: "UNCLASSIFIED",
  decision: "VERIFY",
  evidenceReference: "approved-evidence/document-123",
  evidenceSha256: "a".repeat(64),
  rationale: "Reviewed against the original authorized source evidence.",
});
describe("financial provenance decision boundary", () => {
  it("never promotes synthetic QA", () =>
    expect(() => nextProvenanceScope("SYNTHETIC_QA", input)).toThrow("Synthetic"));
  it("rejects stale classification", () =>
    expect(() => nextProvenanceScope("VERIFIED_COMPANY", input)).toThrow("changed"));
  it("verifies only an unclassified record", () =>
    expect(nextProvenanceScope("UNCLASSIFIED", input)).toBe("VERIFIED_COMPANY"));
  it("requires an explicit prior decision for reversal", () =>
    expect(() =>
      nextProvenanceScope("VERIFIED_COMPANY", {
        ...input,
        expectedScope: "VERIFIED_COMPANY",
        decision: "REVERSE",
      }),
    ).toThrow("prior decision"));
  it("returns verified records to unclassified without deleting history", () =>
    expect(
      nextProvenanceScope("VERIFIED_COMPANY", {
        ...input,
        expectedScope: "VERIFIED_COMPANY",
        decision: "REVERSE",
        expectedDecisionId: input.commandId,
      }),
    ).toBe("UNCLASSIFIED"));
  it("cannot use rejection as an implicit reversal", () =>
    expect(() =>
      nextProvenanceScope("VERIFIED_COMPANY", {
        ...input,
        expectedScope: "VERIFIED_COMPANY",
        decision: "REJECT",
      }),
    ).toThrow("silently"));
  it("rejects bulk input and incomplete evidence", () => {
    expect(provenanceDecisionSchema.safeParse([input]).success).toBe(false);
    expect(
      provenanceDecisionSchema.safeParse({ ...input, rationale: "", evidenceSha256: "" })
        .success,
    ).toBe(false);
  });
});
