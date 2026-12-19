import type { OpenAPIRegistry } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import {
  provenanceBase,
  provenanceListQuery,
  provenanceHistoryQuery,
  provenanceRecordParams,
  provenanceEvidenceParams,
  provenanceEvidenceBody,
} from "./provenance.routes.js";
import { provenanceDecisionSchema } from "./provenance-decision.js";
export function registerProvenanceOpenApi(registry: OpenAPIRegistry) {
  const scope = z.enum(["UNCLASSIFIED", "SYNTHETIC_QA", "VERIFIED_COMPANY"]);
  const record = z.object({
    id: z.uuid(),
    reference: z.string(),
    reportingScope: scope,
    status: z.string(),
  });
  const evidence = z.object({
    id: z.uuid(),
    recordType: z.enum(["PAYMENT", "INVOICE"]),
    recordId: z.uuid(),
    ownerUserId: z.uuid(),
    checksumSha256: z.string().regex(/^[a-f0-9]{64}$/),
    sizeBytes: z.number().int(),
    mimeType: z.string(),
    createdAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
    verifiedAt: z.iso.datetime().nullable(),
    revokedAt: z.iso.datetime().nullable(),
  });
  const decision = z.object({
    id: z.uuid(),
    recordType: z.enum(["PAYMENT", "INVOICE"]),
    recordId: z.uuid(),
    recordVersion: z.number().int(),
    previousScope: scope,
    newScope: scope,
    decision: z.enum(["VERIFY", "REJECT", "REVERSE"]),
    reviewerUserId: z.uuid(),
    reviewerEmail: z.string(),
    createdAt: z.iso.datetime(),
    evidenceId: z.uuid(),
    evidenceSha256: z.string(),
    rationale: z.string(),
    commandId: z.uuid(),
    previousDecisionId: z.uuid().nullable(),
    auditId: z.uuid(),
    requestId: z.string(),
  });
  const listed = z.object({
    items: z.array(record.extend({ exclusionReason: z.string() })),
    page: z.number().int(),
    hasMore: z.boolean(),
  });
  const detail = z.object({
    record,
    exclusionReason: z.string(),
    latestDecisionId: z.uuid().nullable(),
    recordVersion: z.number().int(),
    history: z.array(decision),
    evidence: z.array(evidence),
    page: z.number().int(),
    hasMore: z.boolean(),
  });
  const registered = z.object({
    evidence,
    upload: z.object({
      method: z.literal("PUT"),
      url: z.url(),
      expiresAt: z.iso.datetime(),
      headers: z.record(z.string(), z.string()),
    }),
  });
  const definitions = [
    {
      method: "get",
      path: "/records",
      query: provenanceListQuery,
      summary: "List scoped records with provenance exclusion reasons",
    },
    {
      method: "get",
      path: "/records/{kind}/{id}",
      params: provenanceRecordParams,
      query: provenanceHistoryQuery,
      summary:
        "Read classification, private evidence metadata and paginated decision history",
    },
    {
      method: "post",
      path: "/evidence",
      body: provenanceEvidenceBody,
      summary: "Register a private evidence upload for one financial record",
    },
    {
      method: "post",
      path: "/evidence/{id}/confirm",
      params: provenanceEvidenceParams,
      body: z.strictObject({}),
      summary: "Verify actual uploaded bytes and seal evidence",
    },
    {
      method: "post",
      path: "/evidence/{id}/revoke",
      params: provenanceEvidenceParams,
      body: z.strictObject({}),
      summary: "Revoke evidence while retaining history",
    },
    {
      method: "get",
      path: "/evidence/{id}/content",
      params: provenanceEvidenceParams,
      summary:
        "Download private evidence through current authorization and digest verification",
    },
    {
      method: "post",
      path: "/decisions",
      body: provenanceDecisionSchema.extend({ evidenceReference: z.uuid() }),
      summary: "Atomically verify, reject or reverse one record with audit",
    },
  ] as const;
  for (const d of definitions)
    registry.registerPath({
      method: d.method,
      path: "/api/v1" + provenanceBase + d.path,
      tags: ["Workforce"],
      security: [{ sessionCookie: [] }],
      summary: d.summary,
      description:
        "Default-off publication gate. Session/MFA and FINANCE_READ branch scope are required. " +
        "Evidence submitters cannot approve or reject their own evidence. Verification and " +
        "rejection require FINANCIAL_PROVENANCE_REVIEW; reversals and evidence revocation " +
        "require the separately granted FINANCIAL_PROVENANCE_REVERSE capability and a " +
        "reviewer different from the original decision-maker. Evidence retention must be " +
        "explicitly configured from an approved company policy. Evidence is private; server " +
        "seals and hashes actual bytes. Synthetic QA cannot be promoted. Expected decision " +
        "identity prevents stale updates. A command UUID replays only for the same reviewer " +
        "and identical request.",
      request: {
        ...(d.method === "post"
          ? { headers: z.object({ "x-csrf-token": z.string().min(1) }) }
          : {}),
        ...("params" in d ? { params: d.params } : {}),
        ...("query" in d ? { query: d.query } : {}),
        ...("body" in d
          ? { body: { content: { "application/json": { schema: d.body } } } }
          : {}),
      },
      responses: {
        200: {
          description: d.path.endsWith("/content")
            ? "Verified private evidence bytes, attachment, no-store"
            : "Standard success envelope; authorized metadata only",
          content: d.path.endsWith("/content")
            ? { "application/octet-stream": { schema: z.string() } }
            : {
                "application/json": {
                  schema: z.object({
                    success: z.literal(true),
                    message: z.string(),
                    data:
                      d.path === "/records"
                        ? listed
                        : d.path === "/records/{kind}/{id}"
                          ? detail
                          : d.path === "/evidence"
                            ? registered
                            : d.path.endsWith("/confirm")
                              ? evidence
                              : d.path.endsWith("/revoke")
                                ? z.object({ revoked: z.literal(true) })
                                : decision,
                    meta: z.object({ requestId: z.string(), serverTime: z.string() }),
                  }),
                },
              },
        },
        401: { description: "Authentication required" },
        403: { description: "MFA, duty, branch or evidence access denied" },
        404: { description: "Unpublished feature or unavailable resource" },
        409: {
          description:
            "Stale state, command conflict, invalid transition, expired/revoked/mismatched evidence",
        },
        422: { description: "Input validation failed" },
        429: { description: "Sensitive review request limit exceeded" },
        503: { description: "Private storage unavailable" },
      },
    });
}
