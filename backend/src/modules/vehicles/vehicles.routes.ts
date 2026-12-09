import {
  getVehicleIntake,
  getVehicleIntakePhoto,
  intakeParamsSchema,
  intakeQuerySchema,
  listVehicleIntake,
} from "./vehicle-intake-review.js";
import { successResponse } from "../../common/http/api-response.js";
import { vehiclesService } from "./vehicles.service.js";
import {
  vehicleDiscoveryQuerySchema,
  vehicleFacetQuerySchema,
} from "./vehicle-discovery.schemas.js";
import { stockImageParams, stockImageUpdateSchema } from "./stock-media.schemas.js";
import { mediaVersionSchema } from "../media/media.schemas.js";
import { createSensitiveRateLimit } from "../../common/middleware/rate-limits.js";
import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate.js";
import { requireCustomer, requireStaff } from "../../common/middleware/authorize.js";
import { requireCsrf } from "../../common/middleware/csrf.js";
import { validate } from "../../common/middleware/validate.js";
import { VehiclesController } from "./vehicles.controller.js";
import {
  assetUploadBodySchema,
  conditionReportBodySchema,
  documentCreateBodySchema,
  documentParamsSchema,
  documentReviewBodySchema,
  imageCreateBodySchema,
  imageParamsSchema,
  listingCreateBodySchema,
  listingParamsSchema,
  listingPriceBodySchema,
  listingStatusBodySchema,
  listingUpdateBodySchema,
  publicVehicleListQuerySchema,
  savedVehiclePageQuerySchema,
  staffVehicleListQuerySchema,
  vehicleCreateBodySchema,
  stockCreationHeadersSchema,
  vehicleEmptySchema,
  vehicleParamsSchema,
  vehicleUpdateBodySchema,
} from "./vehicles.schemas.js";

export function createPublicVehiclesRouter(service = vehiclesService): Router {
  const router = Router();
  const controller = new VehiclesController(service);
  router.get(
    "/discovery",
    validate({ query: vehicleDiscoveryQuerySchema }),
    controller.publicDiscovery,
  );
  router.get(
    "/facets",
    validate({ query: vehicleFacetQuerySchema }),
    controller.publicFacets,
  );
  router.get(
    "/",
    validate({ query: publicVehicleListQuerySchema }),
    controller.publicList,
  );
  router.get(
    "/images/:imageId",
    validate({ params: imageParamsSchema, query: vehicleEmptySchema }),
    controller.publicImage,
  );
  router.get(
    "/:listingId",
    validate({ params: listingParamsSchema, query: vehicleEmptySchema }),
    controller.publicGet,
  );
  return router;
}
export function createCustomerVehiclesDiscoveryRouter(): Router {
  const router = Router();
  const controller = new VehiclesController();
  router.use(authenticate(), requireCustomer);
  router.get(
    "/saved-vehicles/page",
    validate({ query: savedVehiclePageQuerySchema }),
    controller.savedPage,
  );
  router.get(
    "/saved-vehicles",
    validate({ query: vehicleEmptySchema }),
    controller.saved,
  );
  router.put(
    "/saved-vehicles/:listingId",
    requireCsrf,
    validate({
      params: listingParamsSchema,
      query: vehicleEmptySchema,
      body: vehicleEmptySchema,
    }),
    controller.save,
  );
  router.delete(
    "/saved-vehicles/:listingId",
    requireCsrf,
    validate({
      params: listingParamsSchema,
      query: vehicleEmptySchema,
      body: vehicleEmptySchema,
    }),
    controller.unsave,
  );
  return router;
}
export function createStaffVehiclesRouter(service = vehiclesService): Router {
  const router = Router();
  const controller = new VehiclesController(service);
  router.use(authenticate(), requireStaff, (_req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store");
    next();
  });
  const intakeContext = (req: import("express").Request) => ({
    requestId: String(req.id),
    ipAddress: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
  });
  router.get(
    "/intake/messages",
    validate({ query: intakeQuerySchema }),
    async (req, res) => {
      const data = await listVehicleIntake(
        req.actor!,
        res.locals.validated!["query"] as { limit: number; cursor?: string },
        intakeContext(req),
      );
      res.json(successResponse("Vehicle intake messages retrieved", req.id, data));
    },
  );
  router.get(
    "/intake/messages/:intakeId",
    validate({ params: intakeParamsSchema, query: vehicleEmptySchema }),
    async (req, res) => {
      const data = await getVehicleIntake(
        req.actor!,
        (res.locals.validated!["params"] as { intakeId: string }).intakeId,
        intakeContext(req),
      );
      res.json(successResponse("Vehicle intake message retrieved", req.id, data));
    },
  );
  router.get(
    "/intake/messages/:intakeId/photo",
    createSensitiveRateLimit(20, 60000),
    validate({ params: intakeParamsSchema, query: vehicleEmptySchema }),
    async (req, res) => {
      const bytes = await getVehicleIntakePhoto(
        req.actor!,
        (res.locals.validated!["params"] as { intakeId: string }).intakeId,
        intakeContext(req),
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader(
        "X-Vehicle-Intake-Id",
        (res.locals.validated!["params"] as { intakeId: string }).intakeId,
      );
      res.type("image/webp").send(bytes);
    },
  );
  router.get("/", validate({ query: staffVehicleListQuerySchema }), controller.staffList);
  router.post(
    "/",
    requireCsrf,
    validate({
      query: vehicleEmptySchema,
      body: vehicleCreateBodySchema,
      headers: stockCreationHeadersSchema,
    }),
    controller.createVehicle,
  );
  router.post(
    "/listings",
    requireCsrf,
    validate({ query: vehicleEmptySchema, body: listingCreateBodySchema }),
    controller.createListing,
  );
  router.patch(
    "/listings/:listingId",
    requireCsrf,
    validate({
      params: listingParamsSchema,
      query: vehicleEmptySchema,
      body: listingUpdateBodySchema,
    }),
    controller.updateListing,
  );
  router.post(
    "/listings/:listingId/status",
    requireCsrf,
    validate({
      params: listingParamsSchema,
      query: vehicleEmptySchema,
      body: listingStatusBodySchema,
    }),
    controller.transitionListing,
  );
  router.post(
    "/listings/:listingId/price",
    requireCsrf,
    validate({
      params: listingParamsSchema,
      query: vehicleEmptySchema,
      body: listingPriceBodySchema,
    }),
    controller.changePrice,
  );
  router.get(
    "/:vehicleId",
    validate({ params: vehicleParamsSchema, query: vehicleEmptySchema }),
    controller.staffGet,
  );
  router.patch(
    "/:vehicleId",
    requireCsrf,
    validate({
      params: vehicleParamsSchema,
      query: vehicleEmptySchema,
      body: vehicleUpdateBodySchema,
    }),
    controller.updateVehicle,
  );
  router.post(
    "/:vehicleId/assets/upload",
    requireCsrf,
    createSensitiveRateLimit(20, 60000),
    validate({
      params: vehicleParamsSchema,
      query: vehicleEmptySchema,
      body: assetUploadBodySchema,
    }),
    controller.createUpload,
  );
  router.post(
    "/:vehicleId/images",
    requireCsrf,
    createSensitiveRateLimit(20, 60000),
    validate({
      params: vehicleParamsSchema,
      query: vehicleEmptySchema,
      body: imageCreateBodySchema,
    }),
    controller.addImage,
  );
  router.patch(
    "/:vehicleId/images/:imageId",
    requireCsrf,
    validate({
      params: stockImageParams,
      query: vehicleEmptySchema,
      body: stockImageUpdateSchema,
    }),
    controller.updateImage,
  );
  router.delete(
    "/:vehicleId/images/:imageId",
    requireCsrf,
    validate({
      params: stockImageParams,
      query: vehicleEmptySchema,
      body: mediaVersionSchema,
    }),
    controller.removeImage,
  );
  router.get(
    "/:vehicleId/images/:imageId/content",
    validate({ params: stockImageParams, query: vehicleEmptySchema }),
    controller.previewImage,
  );
  router.post(
    "/:vehicleId/documents",
    requireCsrf,
    validate({
      params: vehicleParamsSchema,
      query: vehicleEmptySchema,
      body: documentCreateBodySchema,
    }),
    controller.addDocument,
  );
  router.post(
    "/:vehicleId/condition-reports",
    requireCsrf,
    validate({
      params: vehicleParamsSchema,
      query: vehicleEmptySchema,
      body: conditionReportBodySchema,
    }),
    controller.addConditionReport,
  );
  router.post(
    "/:vehicleId/documents/:documentId/review",
    requireCsrf,
    validate({
      params: documentParamsSchema,
      query: vehicleEmptySchema,
      body: documentReviewBodySchema,
    }),
    controller.reviewDocument,
  );
  router.post(
    "/:vehicleId/documents/:documentId/access",
    requireCsrf,
    validate({
      params: documentParamsSchema,
      query: vehicleEmptySchema,
      body: vehicleEmptySchema,
    }),
    controller.documentAccess,
  );
  return router;
}
