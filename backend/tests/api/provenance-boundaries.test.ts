import express from "express";
import request from "supertest";
import { expect, it } from "vitest";
import {
  provenanceRouter,
  provenanceBase,
  provenanceEvidenceBody,
  provenanceHistoryQuery,
  provenanceListQuery,
} from "../../src/modules/organization/provenance.routes.js";
import { errorHandler } from "../../src/common/middleware/error-handler.js";
const app = express();
app.use(express.json());
app.use((req, res, next) => {
  req.id = "synthetic-provenance-boundary";
  res.locals.requestId = req.id;
  next();
});
app.use("/api/v1", provenanceRouter());
app.use(errorHandler);
it.each([
  "/records?recordType=PAYMENT",
  "/records/PAYMENT/11111111-1111-4111-8111-111111111111",
  "/evidence/11111111-1111-4111-8111-111111111111/content",
])("requires authentication for %s", async (path) => {
  const response = await request(app).get("/api/v1" + provenanceBase + path);
  expect(response.status).toBe(401);
  expect(response.body.success).toBe(false);
});
it("requires authentication before accepting evidence metadata", async () => {
  expect(
    (
      await request(app)
        .post("/api/v1" + provenanceBase + "/evidence")
        .send({})
    ).status,
  ).toBe(401);
});
it("rejects bulk uploads, private-key substitution and oversized evidence", () => {
  const body = {
    recordType: "PAYMENT",
    recordId: "11111111-1111-4111-8111-111111111111",
    checksumSha256: "a".repeat(64),
    sizeBytes: 100,
    mimeType: "application/pdf",
  };
  expect(provenanceEvidenceBody.safeParse(body).success).toBe(true);
  expect(provenanceEvidenceBody.safeParse([body]).success).toBe(false);
  expect(
    provenanceEvidenceBody.safeParse({ ...body, objectKey: "some-other-document" })
      .success,
  ).toBe(false);
  expect(provenanceEvidenceBody.safeParse({ ...body, sizeBytes: 10485761 }).success).toBe(
    false,
  );
});
it("bounds and validates history/report filters", () => {
  expect(provenanceHistoryQuery.safeParse({ page: 0 }).success).toBe(false);
  expect(provenanceHistoryQuery.safeParse({ decision: "DELETE" }).success).toBe(false);
  expect(
    provenanceListQuery.safeParse({ recordType: "PAYMENT", scope: "COMPANY", page: 1 })
      .success,
  ).toBe(false);
});
