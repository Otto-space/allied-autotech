import {
  readResourceOptions,
  resourceOptionsQuery,
} from "./workshop-resource-options.js";
import { readWorkshopResourcePolicy } from "./capacity-policy-workspace.js";
import {
  capabilityListQuerySchema,
  publishPolicyBodySchema,
  type PublishPolicyInput,
} from "./policies.schemas.js";
import { Router } from "express";
import { z } from "zod";
import { independentCapabilitySchema } from "./independent-capabilities.js";
import { authenticate } from "../../common/middleware/authenticate.js";
import {
  requireStaff,
  requireSuperAdministrator,
} from "../../common/middleware/authorize.js";
import { requireCsrf } from "../../common/middleware/csrf.js";
import { validate } from "../../common/middleware/validate.js";
import { successResponse } from "../../common/http/api-response.js";
import {
  grantCapability,
  safeCapabilities,
  publishPolicy,
  publicFulfillmentOptions,
} from "./policies.service.js";
import { prisma } from "../../config/database.js";
import { appendAuditEvent } from "../audit/audit.service.js";
import { financeEmptyQuery, readFinancePolicy } from "./finance-policy-workspace.js";
import { lockAccessActor } from "../organization/team-access-security.js";
import { readRetentionPolicy } from "./retention-policy-workspace.js";
import { readReservationPolicy } from "./reservation-policy-workspace.js";
import { readRefundTimingPolicy } from "./refund-timing-workspace.js";
import { readDeliveryPolicy } from "./delivery-policy-workspace.js";
import { capacityBranchParams, readCapacityPolicy } from "./capacity-policy-workspace.js";
import { readDisputePolicy } from "./dispute-policy-workspace.js";
import { readComplaintPolicy } from "./complaint-policy-workspace.js";
import {
  taxClassificationEmptyQuerySchema,
  taxClassificationParamsSchema,
  taxClassificationUpdateSchema,
} from "./tax-classification.schemas.js";
import {
  readTaxClassificationWorkspace,
  updateTaxClassification,
} from "./tax-classification-workspace.js";

export function createPoliciesRouter() {
  const router = Router();
  router.get(
    "/admin/policies/refund-timing/current",
    authenticate(),
    requireSuperAdministrator,
    validate({ query: financeEmptyQuery }),
    async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      const result = await readRefundTimingPolicy(req.actor!, {
        requestId: String(req.id),
        ipAddress: req.ip ?? null,
        userAgent: req.get("user-agent") ?? null,
      });
      res.json(successResponse("Current bank refund timing", req.id, result));
    },
  );
  router.get(
    "/admin/policies/delivery/current",
    authenticate(),
    requireSuperAdministrator,
    validate({ query: financeEmptyQuery }),
    async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      const result = await readDeliveryPolicy(req.actor!, {
        requestId: String(req.id),
        ipAddress: req.ip ?? null,
        userAgent: req.get("user-agent") ?? null,
      });
      res.json(successResponse("Current delivery policy", req.id, result));
    },
  );
  router.get(
    "/admin/policies/reservation-terms/current",
    authenticate(),
    requireSuperAdministrator,
    validate({ query: financeEmptyQuery }),
    async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      const result = await readReservationPolicy(req.actor!, {
        requestId: String(req.id),
        ipAddress: req.ip ?? null,
        userAgent: req.get("user-agent") ?? null,
      });
      res.json(successResponse("Current reservation-terms policy", req.id, result));
    },
  );
  router.get("/public/fulfillment-options", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(
      successResponse(
        "Collection and available delivery zones",
        req.id,
        await publicFulfillmentOptions(),
      ),
    );
  });
  router.get("/public/capabilities", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(
      successResponse("Policy availability summary", req.id, await safeCapabilities()),
    );
  });
  for (const historyOnly of [true, false])
    router.get(
      historyOnly ? "/staff/finance-policy" : "/staff/finance-policy/current",
      authenticate(),
      requireStaff,
      validate({ query: financeEmptyQuery }),
      async (req, res) => {
        res.set("Cache-Control", "private, no-store");
        const result = await readFinancePolicy(
          req.actor!,
          {
            requestId: String(req.id),
            ipAddress: req.ip ?? null,
            userAgent: req.get("user-agent") ?? null,
          },
          historyOnly,
        );
        res.json(
          successResponse(
            historyOnly ? "Financial policy history" : "Current financial policy",
            req.id,
            historyOnly ? result.history : result,
          ),
        );
      },
    );
  router.get(
    "/admin/policies/complaints/current",
    authenticate(),
    requireSuperAdministrator,
    validate({ query: financeEmptyQuery }),
    async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      const result = await readComplaintPolicy(req.actor!, {
        requestId: String(req.id),
        ipAddress: req.ip ?? null,
        userAgent: req.get("user-agent") ?? null,
      });
      res.json(successResponse("Current complaint policy", req.id, result));
    },
  );
  router.get(
    "/admin/policies/disputes/current",
    authenticate(),
    requireSuperAdministrator,
    validate({ query: financeEmptyQuery }),
    async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      const result = await readDisputePolicy(req.actor!, {
        requestId: String(req.id),
        ipAddress: req.ip ?? null,
        userAgent: req.get("user-agent") ?? null,
      });
      res.json(successResponse("Current dispute policy", req.id, result));
    },
  );
  router.get(
    "/admin/policies/retention/current",
    authenticate(),
    requireSuperAdministrator,
    validate({ query: financeEmptyQuery }),
    async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      const result = await readRetentionPolicy(req.actor!, {
        requestId: String(req.id),
        ipAddress: req.ip ?? null,
        userAgent: req.get("user-agent") ?? null,
      });
      res.json(successResponse("Current retention policy", req.id, result));
    },
  );
  router.get(
    "/admin/policies/booking-resources/:branchId/options",
    authenticate(),
    requireSuperAdministrator,
    validate({ params: capacityBranchParams, query: resourceOptionsQuery }),
    async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      const { branchId } = capacityBranchParams.parse(req.params);
      const result = await readResourceOptions(
        req.actor!,
        branchId,
        resourceOptionsQuery.parse(req.query),
        {
          requestId: String(req.id),
          ipAddress: req.ip ?? null,
          userAgent: req.get("user-agent") ?? null,
        },
      );
      res.json(successResponse("Workshop resource record choices", req.id, result));
    },
  );
  router.get(
    "/admin/policies/booking-resources/:branchId/current",
    authenticate(),
    requireSuperAdministrator,
    validate({ params: capacityBranchParams, query: financeEmptyQuery }),
    async (req, res) => {
      const { branchId } = capacityBranchParams.parse(req.params);
      res.set("Cache-Control", "private, no-store");
      const result = await readWorkshopResourcePolicy(req.actor!, branchId, {
        requestId: String(req.id),
        ipAddress: req.ip ?? null,
        userAgent: req.get("user-agent") ?? null,
      });
      res.json(
        successResponse("Current workshop resource configuration", req.id, result),
      );
    },
  );
  router.get(
    "/admin/policies/booking-capacity/:branchId/current",
    authenticate(),
    requireSuperAdministrator,
    validate({ params: capacityBranchParams, query: financeEmptyQuery }),
    async (req, res) => {
      const { branchId } = capacityBranchParams.parse(req.params);
      res.set("Cache-Control", "private, no-store");
      const result = await readCapacityPolicy(req.actor!, branchId, {
        requestId: String(req.id),
        ipAddress: req.ip ?? null,
        userAgent: req.get("user-agent") ?? null,
      });
      res.json(successResponse("Current branch booking capacity", req.id, result));
    },
  );
  router.get(
    "/admin/policies",
    authenticate(),
    requireSuperAdministrator,
    async (req, res) => {
      const query = z
        .object({
          key: z.string().min(1).max(100),
          limit: z.coerce.number().int().min(1).max(100).default(25),
        })
        .strict()
        .parse(req.query);
      res.json(
        successResponse(
          "Policy history",
          req.id,
          await prisma.businessPolicyVersion.findMany({
            where: { key: query.key },
            orderBy: { version: "desc" },
            take: query.limit,
          }),
        ),
      );
    },
  );
  router.get(
    "/admin/capabilities",
    authenticate(),
    requireSuperAdministrator,
    async (req, res) => {
      const { userId, activeOnly } = capabilityListQuerySchema.parse(req.query);
      res.set("Cache-Control", "private, no-store");
      const grants = await prisma.$transaction(async (tx) => {
        await lockAccessActor(tx, req.actor!);
        const items = await tx.userCapability.findMany({
          where: { userId, ...(activeOnly === "true" ? { revokedAt: null } : {}) },
          select: {
            id: true,
            userId: true,
            capability: true,
            grantedByUserId: true,
            grantedAt: true,
            revokedAt: true,
          },
          orderBy: [{ grantedAt: "desc" }, { id: "desc" }],
          ...(activeOnly === "true" ? {} : { take: 100 }),
        });
        await appendAuditEvent(tx, {
          actorUserId: req.actor!.userId,
          action: "READ",
          entityType: "USER",
          entityId: userId,
          newValues: {
            resource: "CAPABILITIES",
            activeOnly: activeOnly === "true",
            resultCount: items.length,
          },
          context: {
            requestId: String(req.id),
            ipAddress: req.ip ?? null,
            userAgent: req.get("user-agent") ?? null,
          },
        });
        return items;
      });
      res.json(
        successResponse(
          activeOnly === "true"
            ? "Active account capabilities"
            : "Account capability history",
          req.id,
          grants,
        ),
      );
    },
  );
  router.post(
    "/admin/capabilities/:id/revoke",
    authenticate(),
    requireSuperAdministrator,
    requireCsrf,
    async (req, res) => {
      const id = z.uuid().parse(req.params["id"]);
      res.set("Cache-Control", "private, no-store");
      const { reason } = z
        .object({ reason: z.string().trim().min(10).max(1000) })
        .strict()
        .parse(req.body);
      const result = await prisma.$transaction(async (tx) => {
        await lockAccessActor(tx, req.actor!);
        const grant = await tx.userCapability.findUniqueOrThrow({ where: { id } });
        await tx.userCapability.updateMany({
          where: { id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await appendAuditEvent(tx, {
          actorUserId: req.actor!.userId,
          action: "UPDATE",
          entityType: "USER",
          entityId: grant.userId,
          newValues: { revokedCapabilityGrantId: id, reason },
          context: {
            requestId: String(req.id),
            ipAddress: req.ip ?? null,
            userAgent: req.get("user-agent") ?? null,
          },
        });
        return { id, revoked: true };
      });
      res.json(successResponse("Capability revoked immediately", req.id, result));
    },
  );
  router.post(
    "/admin/capabilities",
    authenticate(),
    requireSuperAdministrator,
    requireCsrf,
    validate({
      body: z
        .object({
          userId: z.uuid(),
          capability: independentCapabilitySchema,
        })
        .strict(),
    }),
    async (req, res) => {
      const input = res.locals.validated!["body"] as {
        userId: string;
        capability: string;
      };
      const result = await grantCapability(req.actor!, input.userId, input.capability, {
        requestId: String(req.id),
        ipAddress: req.ip ?? null,
        userAgent: req.get("user-agent") ?? null,
      });
      res.set("Cache-Control", "private, no-store");
      res.status(201).json(successResponse("Capability granted", req.id, result));
    },
  );
  router.post(
    "/admin/policies",
    authenticate(),
    requireStaff,
    requireCsrf,
    validate({ body: publishPolicyBodySchema }),
    async (req, res) => {
      const result = await publishPolicy(
        req.actor!,
        res.locals.validated!["body"] as PublishPolicyInput,
        {
          requestId: String(req.id),
          ipAddress: req.ip ?? null,
          userAgent: req.get("user-agent") ?? null,
        },
      );
      res
        .status(201)
        .json(successResponse("Approved policy version recorded", req.id, result));
    },
  );
  router.get(
    "/staff/finance/tax-classifications",
    authenticate(),
    requireStaff,
    validate({ query: taxClassificationEmptyQuerySchema }),
    async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      const result = await readTaxClassificationWorkspace(req.actor!, {
        requestId: String(req.id),
        ipAddress: req.ip ?? null,
        userAgent: req.get("user-agent") ?? null,
      });
      res.json(successResponse("Accounts tax-classification workspace", req.id, result));
    },
  );
  router.post(
    "/staff/finance/tax-classifications/:kind/:id",
    authenticate(),
    requireStaff,
    requireCsrf,
    validate({
      params: taxClassificationParamsSchema,
      query: taxClassificationEmptyQuerySchema,
      body: taxClassificationUpdateSchema,
    }),
    async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      const params = taxClassificationParamsSchema.parse(req.params);
      const body = taxClassificationUpdateSchema.parse(req.body);
      const result = await updateTaxClassification(
        req.actor!,
        params.kind,
        params.id,
        body,
        {
          requestId: String(req.id),
          ipAddress: req.ip ?? null,
          userAgent: req.get("user-agent") ?? null,
        },
      );
      res.json(successResponse("Tax classification recorded", req.id, result));
    },
  );
  return router;
}
