import { Router, type Request } from "express";
import { z } from "zod";
import { authenticate } from "../../common/middleware/authenticate.js";
import { requireStaff } from "../../common/middleware/authorize.js";
import { requireCsrf } from "../../common/middleware/csrf.js";
import { privateNoStore } from "../../common/middleware/private-no-store.js";
import { createSensitiveRateLimit } from "../../common/middleware/rate-limits.js";
import { validate } from "../../common/middleware/validate.js";
import { successResponse } from "../../common/http/api-response.js";
import { provenanceDecisionSchema } from "./provenance-decision.js";
import { ProvenanceService } from "./provenance.service.js";

export const provenanceBase = "/staff/workforce/finance/provenance";
export const provenanceKind = z.enum(["PAYMENT", "INVOICE"]);
const page = z.coerce.number().int().min(1).max(10000).default(1);
export const provenanceListQuery = z.strictObject({
  recordType: provenanceKind,
  scope: z.enum(["UNCLASSIFIED", "SYNTHETIC_QA", "VERIFIED_COMPANY"]).optional(),
  page,
});
export const provenanceHistoryQuery = z.strictObject({
  page,
  decision: z.enum(["VERIFY", "REJECT", "REVERSE"]).optional(),
});
export const provenanceRecordParams = z.strictObject({
  kind: provenanceKind,
  id: z.uuid(),
});
export const provenanceEvidenceParams = z.strictObject({ id: z.uuid() });
export const provenanceEvidenceBody = z.strictObject({
  recordType: provenanceKind,
  recordId: z.uuid(),
  checksumSha256: z.string().regex(/^[a-f0-9]{64}$/),
  sizeBytes: z.number().int().min(1).max(10485760),
  mimeType: z.enum(["application/pdf", "image/png", "image/jpeg"]),
});
const empty = z.strictObject({});
const context = (req: Request) => ({
  requestId: String(req.id),
  ipAddress: req.ip ?? null,
  userAgent: req.get("user-agent") ?? null,
});
export function provenanceRouter(service = new ProvenanceService()) {
  const router = Router();
  const send = (req: Request, res: import("express").Response, data: unknown) =>
    res.json(successResponse("Financial provenance request completed", req.id, data));
  router.use(
    provenanceBase,
    privateNoStore,
    authenticate(),
    requireStaff,
    createSensitiveRateLimit(30),
  );
  router.get(
    provenanceBase + "/records",
    validate({ query: provenanceListQuery }),
    async (req, res) => {
      const q = provenanceListQuery.parse(req.query);
      send(
        req,
        res,
        await service.records(req.actor!, q.recordType, q.scope, q.page, context(req)),
      );
    },
  );
  router.get(
    provenanceBase + "/records/:kind/:id",
    validate({ params: provenanceRecordParams, query: provenanceHistoryQuery }),
    async (req, res) => {
      const p = provenanceRecordParams.parse(req.params),
        q = provenanceHistoryQuery.parse(req.query);
      send(
        req,
        res,
        await service.record(req.actor!, p.kind, p.id, q.page, q.decision, context(req)),
      );
    },
  );
  router.post(
    provenanceBase + "/evidence",
    requireCsrf,
    validate({ body: provenanceEvidenceBody, query: empty }),
    async (req, res) => {
      send(
        req,
        res,
        await service.register(
          req.actor!,
          provenanceEvidenceBody.parse(req.body),
          context(req),
        ),
      );
    },
  );
  for (const action of ["confirm", "revoke"] as const)
    router.post(
      provenanceBase + `/evidence/:id/${action}`,
      requireCsrf,
      validate({ params: provenanceEvidenceParams, query: empty, body: empty }),
      async (req, res) => {
        const { id } = provenanceEvidenceParams.parse(req.params);
        send(
          req,
          res,
          await (action === "confirm"
            ? service.confirm(req.actor!, id, context(req))
            : service.evidenceAccess(req.actor!, id, true, context(req))),
        );
      },
    );
  router.get(
    provenanceBase + "/evidence/:id/content",
    validate({ params: provenanceEvidenceParams, query: empty }),
    async (req, res) => {
      const { id } = provenanceEvidenceParams.parse(req.params),
        file = await service.evidenceAccess(req.actor!, id, false, context(req));
      if ("bytes" in file) {
        res
          .type(file.mimeType ?? "application/octet-stream")
          .set("Content-Disposition", `attachment; filename="financial-evidence-${id}"`)
          .set("X-Content-Type-Options", "nosniff")
          .send(file.bytes);
      }
    },
  );
  router.post(
    provenanceBase + "/decisions",
    requireCsrf,
    validate({
      body: provenanceDecisionSchema.extend({ evidenceReference: z.uuid() }),
      query: empty,
    }),
    async (req, res) => {
      send(
        req,
        res,
        await service.decide(
          req.actor!,
          provenanceDecisionSchema.parse(req.body),
          context(req),
        ),
      );
    },
  );
  return router;
}
