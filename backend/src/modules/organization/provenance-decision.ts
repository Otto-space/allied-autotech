import { z } from "zod";

export const provenanceDecisionSchema = z.strictObject({
  recordType: z.enum(["PAYMENT", "INVOICE"]),
  recordId: z.uuid(),
  commandId: z.uuid(),
  expectedDecisionId: z.uuid().nullable(),
  expectedScope: z.enum(["UNCLASSIFIED", "VERIFIED_COMPANY"]),
  decision: z.enum(["VERIFY", "REJECT", "REVERSE"]),
  evidenceReference: z
    .string()
    .trim()
    .min(10)
    .max(200)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]+$/),
  evidenceSha256: z.string().regex(/^[a-f0-9]{64}$/),
  rationale: z.string().trim().min(20).max(1000),
});
export type ProvenanceDecisionInput = z.infer<typeof provenanceDecisionSchema>;

/** No environment can turn synthetic history into company financial records. */
export function nextProvenanceScope(current: string, input: ProvenanceDecisionInput) {
  if (current === "SYNTHETIC_QA")
    throw new Error("Synthetic QA records cannot enter company provenance review");
  if (current !== input.expectedScope)
    throw new Error("Financial provenance changed; refresh before reviewing");
  if (input.decision === "VERIFY") {
    if (current !== "UNCLASSIFIED")
      throw new Error("Verification requires an unclassified record");
    return "VERIFIED_COMPANY" as const;
  }
  if (input.decision === "REVERSE") {
    if (current !== "VERIFIED_COMPANY" || !input.expectedDecisionId)
      throw new Error("Reversal requires a verified record and its prior decision");
    return "UNCLASSIFIED" as const;
  }
  if (current !== "UNCLASSIFIED")
    throw new Error("Rejection cannot silently reverse a verified classification");
  return "UNCLASSIFIED" as const;
}
