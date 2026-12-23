import {
  resourceOptionsQuery,
  resourceOptionsResponse,
} from "./workshop-resource-options.js";
import {
  aftercareReturnBody,
  aftercareHeaders,
  aftercarePartialBody,
  aftercareReviewBody,
  fulfillmentEvidenceBody,
  customerAftercareResponse,
  staffAftercareResponse,
} from "../orders/order-aftercare.schemas.js";
import type { OpenAPIRegistry } from "@asteasolutions/zod-to-openapi";
import { retentionWorkspaceResponse } from "./retention-policy-workspace.js";
import { reservationWorkspaceResponse } from "./reservation-policy-workspace.js";
import { refundTimingWorkspaceResponse } from "./refund-timing-workspace.js";
import { deliveryWorkspaceResponse } from "./delivery-policy-workspace.js";
import {
  capacityBranchParams,
  capacityWorkspaceResponse,
} from "./capacity-policy-workspace.js";
import { disputeWorkspaceResponse } from "./dispute-policy-workspace.js";
import { complaintWorkspaceResponse } from "./complaint-policy-workspace.js";
import {
  financeEmptyQuery,
  policyVersionResponse,
  financeWorkspaceResponse,
} from "./finance-policy-workspace.js";
import {
  supplyTaxCategorySchema,
  taxClassificationEmptyQuerySchema,
  taxClassificationParamsSchema,
  taxClassificationUpdateSchema,
} from "./tax-classification.schemas.js";
import {
  bookingActionQuery,
  bookingActionBody,
} from "../service-operations/booking-actions.routes.js";
import { z } from "zod";
import { independentCapabilitySchema } from "./independent-capabilities.js";
import {
  capabilityListQuerySchema,
  publishPolicyBodySchema,
  publicFulfillmentOptionsSchema,
  publicCapabilitiesSchema,
} from "./policies.schemas.js";
import {
  intake,
  review,
  hold,
  privacyPageQuery,
  staffPrivacyPageQuery,
  holdQuery,
  releaseHold,
} from "./privacy.routes.js";
import { transfer, check } from "../payments/manual-refunds.routes.js";
import {
  refundQueueRecordSchema,
  refundCurrentRecordSchema,
  refundActionResponseSchema,
  refundEvidenceResponseSchema,
} from "../payments/refund-record.js";
import { refundListQuerySchema } from "../audit/audit.schemas.js";
import {
  refundDecisionBodySchema,
  paymentEvidenceUploadBodySchema,
} from "../payments/payments.schemas.js";
import {
  disputeAssignmentSchema,
  disputeEvidenceSchema,
  disputeSubmissionSchema,
  disputeAcknowledgementSchema,
  disputeListSchema,
  disputeRecordSchema,
  privateEvidenceUploadSchema,
  disputeIdParams,
  disputeEmptyQuery,
  disputeOperatorQuery,
  disputeOperatorPage,
} from "../payments/disputes.schemas.js";

const capabilityGrant = z.object({
  id: z.uuid(),
  userId: z.uuid(),
  capability: z.string(),
  grantedByUserId: z.uuid(),
  grantedAt: z.iso.datetime({ offset: true }),
  revokedAt: z.iso.datetime({ offset: true }).nullable(),
});
const id = z.object({ id: z.uuid() });
const refundId = z.object({ refundId: z.uuid() });
const privacyRecord = z.object({
  id: z.uuid(),
  userId: z.uuid(),
  kind: z.enum(["ANONYMIZATION", "DELETION"]),
  reason: z.string(),
  status: z.enum([
    "REQUESTED",
    "UNDER_REVIEW",
    "ON_HOLD",
    "APPROVED_PENDING_POLICY",
    "REJECTED",
  ]),
  createdAt: z.iso.datetime(),
  reviewedAt: z.iso.datetime().nullable(),
  reviewNote: z.string().nullable(),
});
const staffPrivacyRecord = privacyRecord.extend({
  reviewedByUserId: z.uuid().nullable(),
});
const retentionHoldRecord = z.object({
  id: z.uuid(),
  userId: z.uuid(),
  recordType: z.enum(["ALL", "ACCOUNT", "PAYMENT", "INVOICE", "AUDIT", "SUPPORT"]),
  recordId: z.uuid().nullable(),
  reason: z.string(),
  createdByUserId: z.uuid(),
  createdAt: z.iso.datetime(),
  releasedAt: z.iso.datetime().nullable(),
  releasedByUserId: z.uuid().nullable(),
});
const capabilities = independentCapabilitySchema;
const taxClassificationItem = z.object({
  id: z.uuid(),
  name: z.string(),
  taxCategory: z.literal("UNCLASSIFIED"),
  updatedAt: z.iso.datetime(),
});
const taxClassificationRegister = z.object({
  activeCount: z.number().int().nonnegative(),
  classifiedCount: z.number().int().nonnegative(),
  unclassifiedCount: z.number().int().nonnegative(),
  truncated: z.boolean(),
});
const taxClassificationWorkspace = z.object({
  generatedAt: z.iso.datetime(),
  policy: z.object({
    categories: z.array(supplyTaxCategorySchema),
    standardRateBasisPoints: z.literal(750),
    pricesIncludeVat: z.literal(false),
  }),
  products: taxClassificationRegister.extend({
    items: z.array(taxClassificationItem.extend({ sku: z.string() })).max(100),
  }),
  services: taxClassificationRegister.extend({
    items: z.array(taxClassificationItem.extend({ slug: z.string() })).max(100),
  }),
});
const envelope = z.object({
  success: z.boolean(),
  message: z.string(),
  data: z.unknown(),
  meta: z.object({ requestId: z.string(), serverTime: z.iso.datetime() }),
});
type Route = {
  method: "get" | "post";
  path: string;
  summary: string;
  body?: z.ZodType;
  query?: z.ZodObject;
  params?: z.ZodObject;
  created?: boolean;
  capability?: string;
  roles?: string[];
  data?: z.ZodType;
  description?: string;
};

export function registerOwnerPolicyOpenApi(registry: OpenAPIRegistry) {
  const routes: Route[] = [
    {
      method: "get",
      path: "/public/fulfillment-options",
      summary: "Read collection-only ordering availability and collection details",
      data: publicFulfillmentOptionsSchema,
    },
    {
      method: "get",
      path: "/public/capabilities",
      summary: "Read current public release and effective policy availability",
      description:
        "Informational only, not transaction authorization or a price quote. Release mode and enabled account, enquiry, booking and inspection actions come from the same runtime mode as the backend write guard. Checkout also requires full mode and the existing finance gate. New orders are collection only; delivery remains disabled even when historical delivery policies exist. Missing finance is represented by null approvalStatus and disabled checkout; private local/staging draft finance follows the existing finance gate. No private policy provenance is exposed. Refresh on use; responses are no-store.",
      data: publicCapabilitiesSchema,
    },
    {
      method: "get",
      path: "/staff/finance-policy",
      summary: "Read the latest 100 financial policy versions for approval review",
      query: financeEmptyQuery,
      data: z.array(policyVersionResponse).max(100),
      roles: ["STAFF", "ADMIN", "SUPER_ADMIN"],
      capability: "FINANCE_POLICY_APPROVE; SUPER_ADMIN may read without a grant",
    },
    {
      method: "get",
      path: "/staff/finance-policy/current",
      summary:
        "Read effective, next scheduled and latest financial policy with bounded history",
      query: financeEmptyQuery,
      data: financeWorkspaceResponse,
      roles: ["STAFF", "ADMIN", "SUPER_ADMIN"],
      capability: "FINANCE_POLICY_APPROVE; SUPER_ADMIN may read without a grant",
      description:
        "Private, no-store and atomically audited. Current and next scheduled policy are selected from all versions using effective time then descending version; history contains at most 100 latest recorded versions. evaluatedAt is the server selection time. Existing finance gate rules determine operational availability.",
    },
    {
      method: "get",
      path: "/staff/finance/tax-classifications",
      summary: "Read the Accounts VAT classification workspace",
      query: taxClassificationEmptyQuerySchema,
      data: taxClassificationWorkspace,
      roles: ["STAFF", "ADMIN", "SUPER_ADMIN"],
      capability: "FINANCE_POLICY_APPROVE",
      description:
        "Private, no-store and audited. Each register lists up to 100 active unclassified records and reports whether the full list was truncated.",
    },
    {
      method: "post",
      path: "/staff/finance/tax-classifications/{kind}/{id}",
      summary: "Record an Accounts-reviewed VAT classification",
      params: taxClassificationParamsSchema,
      query: taxClassificationEmptyQuerySchema,
      body: taxClassificationUpdateSchema,
      data: taxClassificationParamsSchema.extend({
        name: z.string(),
        reference: z.string(),
        previousCategory: supplyTaxCategorySchema,
        category: supplyTaxCategorySchema,
        reviewedAt: z.iso.datetime().nullable(),
      }),
      roles: ["STAFF", "ADMIN", "SUPER_ADMIN"],
      capability: "FINANCE_POLICY_APPROVE",
      description:
        "Private, no-store and audited. The expected update time must match the current catalogue record.",
    },
    {
      method: "get",
      path: "/admin/policies/complaints/current",
      summary:
        "Read effective, next scheduled and latest complaint policy with bounded history",
      query: financeEmptyQuery,
      data: complaintWorkspaceResponse,
      roles: ["SUPER_ADMIN"],
      description:
        "Private, no-store and atomically audited after a transaction-bound current actor/session check. A consistent snapshot selects current and next scheduled versions across all complaint policies by effective time and descending version, independently from the latest 100 recorded versions. evaluatedAt is the server selection time. Publication does not replace existing complaint deadline snapshots.",
    },
    {
      method: "get",
      path: "/admin/policies/disputes/current",
      summary:
        "Read effective, next scheduled and latest dispute policy with bounded history",
      query: financeEmptyQuery,
      data: disputeWorkspaceResponse,
      roles: ["SUPER_ADMIN"],
      description:
        "Private, no-store and atomically audited after a transaction-bound current actor/session check. A consistent snapshot selects current and next scheduled versions across all dispute policies by effective time and descending version, independently from the latest 100 recorded versions. evaluatedAt is the server selection time. Publication itself does not modify individual disputes; operational processing uses the effective defaults where acknowledgement deadlines are missing. Provider response deadlines remain authoritative.",
    },
    {
      method: "get",
      path: "/admin/policies/retention/current",
      summary:
        "Read effective, next scheduled and latest retention policy with bounded history",
      query: financeEmptyQuery,
      data: retentionWorkspaceResponse,
      roles: ["SUPER_ADMIN"],
      description:
        "Private, no-store and atomically audited after a transaction-bound current actor/session check. A consistent snapshot selects current and next scheduled versions across all retention policies by effective time and descending version, independently from the latest 100 recorded versions. evaluatedAt is the server selection time. Deletion and anonymization remain disabled. Publication does not remove records, release holds or approve privacy requests.",
    },
    {
      method: "get",
      path: "/admin/policies/reservation-terms/current",
      summary:
        "Read effective reservation agreement, scheduled revision and bounded history",
      query: financeEmptyQuery,
      data: reservationWorkspaceResponse,
      roles: ["SUPER_ADMIN"],
      description:
        "Private/no-store and atomically audited after current actor/session validation in a repeatable snapshot. Effective and next scheduled revisions are selected independently from the latest 100 recorded revisions. Withdrawals remain visible as effective policies; they do not remove prior acceptance. Later scheduled revisions still take effect. Publication rechecks the actor before immutable Q3 policy/audit creation and preserves the shared customer acceptance lock. Payment readiness is separate.",
    },
    {
      method: "get",
      path: "/admin/policies/refund-timing/current",
      summary:
        "Read current bank refund calendar, next applicable revision and bounded history",
      query: financeEmptyQuery,
      data: refundTimingWorkspaceResponse,
      roles: ["SUPER_ADMIN"],
      description:
        "Private/no-store and atomically audited after current actor/session validation in a repeatable snapshot. Current is the highest APPROVED version effective at evaluatedAt, matching refund-request-time selection. Next scheduled is the earliest future approved revision with a higher version than current; equal effective times select the highest version. History contains the latest 100 revisions of all approval statuses, independently of current selection. Publication rechecks the actor before immutable Q6 policy/audit creation. Existing deadlines are never recalculated; publication does not transfer money or confirm receipt.",
    },
    {
      method: "get",
      path: "/admin/policies/delivery/current",
      summary:
        "Read effective delivery policy, scheduled version and checkout availability",
      query: financeEmptyQuery,
      data: deliveryWorkspaceResponse,
      roles: ["SUPER_ADMIN"],
      description:
        "Private/no-store, current actor/session checked and atomically audited in a repeatable snapshot. Effective and next scheduled policies are selected independently from the latest 100 history entries. Availability uses the existing finance/delivery fulfillment rules at the same evaluation time. Publication rechecks the actor before immutable Q1 policy/audit creation; existing orders retain their saved delivery fees and addresses.",
    },
    {
      method: "get",
      path: "/admin/policies/booking-resources/{branchId}/options",
      summary:
        "Find actual service and eligible technician references for a resource plan",
      params: capacityBranchParams,
      query: resourceOptionsQuery,
      data: resourceOptionsResponse,
      roles: ["SUPER_ADMIN"],
      description:
        "Private/no-store and atomically audited under current actor/session checks. Eligibility filtering precedes cursor pagination. Exact-ID lookup retains unavailable references honestly; it grants no work permission and exposes no contact, login or financial fields.",
    },
    {
      method: "get",
      path: "/admin/policies/booking-resources/{branchId}/current",
      summary: "Read approved workshop resources, upcoming version and immutable history",
      params: capacityBranchParams,
      query: financeEmptyQuery,
      data: capacityWorkspaceResponse,
      roles: ["SUPER_ADMIN"],
      description:
        "Private/no-store, current actor/session checked, repeatable snapshot and atomic minimal branch READ audit. Resource policy publication validates actual active services and verified technicians with current scoped work permission. Managed technicians need current branch duties; legacy technicians retain the existing verified role/branch work boundary. Explicit service eligibility never grants work access. Resource configuration alone does not reserve an appointment; confirmation and reviewed changes record immutable allocations atomically.",
    },
    {
      method: "get",
      path: "/admin/policies/booking-capacity/{branchId}/current",
      summary: "Read current branch capacity, scheduled version and bounded history",
      params: capacityBranchParams,
      query: financeEmptyQuery,
      data: capacityWorkspaceResponse,
      roles: ["SUPER_ADMIN"],
      description:
        "Private/no-store, current actor/session checked, repeatable snapshot and atomic minimal branch READ audit. Current and next are selected across all versions independently of the latest 100 recorded entries. Minimal branch metadata includes active state and revision; inactive branches remain inspectable but cannot be approved. Publication rechecks and locks actor and branch before immutable Q5 version/audit creation. Existing bookings are neither confirmed nor rescheduled by publication.",
    },
    {
      method: "get",
      path: "/admin/policies",
      summary: "Read immutable policy history",
      query: z.object({
        key: z.string(),
        limit: z.coerce.number().int().min(1).max(100).default(25),
      }),
      roles: ["SUPER_ADMIN"],
    },
    {
      method: "post",
      path: "/admin/policies",
      summary: "Publish an approved policy version with written provenance",
      data: policyVersionResponse,
      body: publishPolicyBodySchema,
      created: true,
      roles: ["STAFF", "ADMIN", "SUPER_ADMIN"],
      capability:
        "FINANCE_POLICY_APPROVE for FINANCE; SUPER_ADMIN plus FINANCE_POLICY_APPROVE or independently delegated REFUND_AUTHORITY_PUBLISH for REFUND_AUTHORITY; SUPER_ADMIN for other policy kinds. Statutory FINANCE readiness requires an effective prior evidence version with identical settings and distinct owner/accountant approval in production; the evidence SHA-256 is recorded, not the document itself.",
      description:
        "RETENTION rechecks the current actor/session under the organization access lock. COMPLAINTS and DISPUTES additionally recheck the current actor/session under the organization access lock and lock selected contact accounts in stable order before eligibility validation. Expected-version checking, immutable version creation and the audit are atomic. BRANCH_RESOURCES acquires the workforce/actor locks before validating real branch, service and scoped technician references. Resources, shifts and exceptions remain versioned configuration; publication neither fabricates employees nor confirms appointments. REFUND_AUTHORITY requires distinct verified active existing REFUND_APPROVE holders; a publisher cannot designate themselves. No grants are created. Other policy kinds retain their existing authorization and publication rules.",
    },
    {
      method: "get",
      path: "/admin/capabilities",
      summary:
        "Read the latest 100 grants and revocations, or all active grants with activeOnly=true",
      query: capabilityListQuerySchema,
      data: z.array(capabilityGrant),
      roles: ["SUPER_ADMIN"],
    },
    {
      method: "post",
      path: "/admin/capabilities",
      summary: "Grant a narrow duty to a verified existing account",
      body: z.object({ userId: z.uuid(), capability: capabilities }).strict(),
      data: capabilityGrant,
      created: true,
      roles: ["SUPER_ADMIN"],
    },
    {
      method: "post",
      path: "/admin/capabilities/{id}/revoke",
      summary: "Revoke a duty immediately with an audit reason",
      params: id,
      body: z.object({ reason: z.string().min(10).max(1000) }).strict(),
      data: z.object({ id: z.uuid(), revoked: z.literal(true) }),
      roles: ["SUPER_ADMIN"],
    },
    {
      method: "get",
      path: "/customers/privacy-requests",
      summary: "List own privacy requests",
      query: privacyPageQuery,
      data: z.object({ items: z.array(privacyRecord), nextCursor: z.uuid().nullable() }),
    },
    {
      method: "post",
      path: "/customers/privacy-requests",
      summary:
        "Request reviewed anonymization or deletion without scheduling destruction",
      body: intake,
      created: true,
      data: privacyRecord,
    },
    {
      method: "get",
      path: "/staff/privacy-requests",
      summary: "List privacy review queue",
      query: staffPrivacyPageQuery,
      data: z.object({
        items: z.array(staffPrivacyRecord),
        nextCursor: z.uuid().nullable(),
      }),
      capability: "PRIVACY_REVIEW",
    },
    {
      method: "post",
      path: "/staff/privacy-requests/{id}/review",
      summary:
        "Review a privacy request subject to retention and dispute holds; optional expectedReviewedAt rejects stale decisions",
      body: review,
      params: id,
      data: staffPrivacyRecord,
      capability: "PRIVACY_REVIEW",
    },
    {
      method: "get",
      path: "/staff/retention-holds",
      summary: "Read retention holds for one account",
      query: holdQuery,
      data: z.array(retentionHoldRecord),
      capability: "PRIVACY_REVIEW",
    },
    {
      method: "post",
      path: "/staff/retention-holds",
      summary: "Record a legal or accounting retention hold",
      body: hold,
      created: true,
      data: retentionHoldRecord,
      capability: "PRIVACY_REVIEW",
    },
    {
      method: "post",
      path: "/staff/retention-holds/{id}/release",
      summary: "Release a hold with written justification; destruction stays disabled",
      body: releaseHold,
      params: id,
      data: z.object({
        id: z.uuid(),
        userId: z.uuid(),
        releasedAt: z.iso.datetime(),
        releaseReason: z.string(),
      }),
      capability: "PRIVACY_REVIEW",
    },
    {
      method: "get",
      path: "/customers/orders/{id}/aftercare",
      summary:
        "Read latest 100 own cancellation and return requests without internal approval data",
      params: id,
      data: z.array(customerAftercareResponse),
    },
    {
      method: "get",
      path: "/staff/orders/{id}/aftercare",
      summary: "Read latest 100 branch-authorized order review requests",
      params: id,
      data: z.array(staffAftercareResponse),
    },
    {
      method: "get",
      path: "/staff/order-requests/{id}",
      summary: "Read one branch-authorized aftercare request for explicit recovery",
      description:
        "Private no-store direct read, independent of the latest-100 history window. Requires staff MFA and an active assigned branch for STAFF. Does not replay a review or change order, stock or refunds.",
      params: id,
      data: staffAftercareResponse,
    },
    {
      method: "post",
      path: "/customers/orders/{id}/returns",
      summary: "Request a whole-order return for timing and condition review",
      params: id,
      description:
        "Requires an aftercare-v1.<13-digit timestamp>.<UUIDv4> Idempotency-Key. Original normalized body and endpoint are bound to the customer and order for 24 hours. Explicit same-key recovery returns the current owned request, including later rejection, without new audit, request, stock, order or refund changes. Mismatched keys return 409 IDEMPOTENCY_CONFLICT; expired/future keys return 409 IDEMPOTENCY_EXPIRED even after receipt cleanup. Fresh keys retain existing non-rejected same-kind request deduplication.",
      body: aftercareReturnBody,
      created: true,
      data: customerAftercareResponse.extend({ replayed: z.boolean() }),
    },
    {
      method: "post",
      path: "/customers/orders/{id}/aftercare",
      summary:
        "Request selected-line cancellation or return; existing active requests retain their original details",
      params: id,
      description:
        "Same 24-hour original-request recovery contract as /returns. Selected items are normalized by order-line ID. Endpoint, kind, reason and quantities must match the original submission. Current ownership is required on every recovery.",
      body: aftercarePartialBody,
      created: true,
      data: customerAftercareResponse.extend({ replayed: z.boolean() }),
    },
    {
      method: "post",
      path: "/staff/orders/{id}/fulfillment-evidence",
      summary: "Record delivery or collection evidence once",
      params: id,
      body: fulfillmentEvidenceBody,
      data: z.object({
        id: z.uuid(),
        fulfillmentEvidenceAt: z.iso.datetime(),
        fulfillmentEvidenceReference: z.string(),
      }),
    },
    {
      method: "post",
      path: "/staff/order-requests/{id}/review",
      summary:
        "Record receipt, inspection or fee decision; optional expectedStatus prevents stale stage review",
      params: id,
      body: aftercareReviewBody,
      data: staffAftercareResponse,
      capability:
        "FINANCE_POLICY_APPROVE for APPROVED/REJECTED; branch-authorized staff for receipt/inspection",
    },
    {
      method: "post",
      path: "/staff/support/complaints/{supportId}/acknowledge",
      summary:
        "Acknowledge a complaint with a customer-visible message without resolving it",
      params: z.object({ supportId: z.uuid() }),
      body: z.object({ message: z.string().min(10).max(2000) }).strict(),
    },
    {
      method: "post",
      path: "/staff/refunds/{refundId}/decision",
      summary: "Independently approve or reject a refund; approval is not payment",
      params: refundId,
      body: refundDecisionBodySchema,
      capability: "REFUND_APPROVE",
      data: refundCurrentRecordSchema,
    },
    {
      method: "get",
      path: "/staff/refunds/{refundId}",
      summary:
        "Read a current refund independently of paging, with private audit and safe cancellation facts",
      params: refundId.strict(),
      query: z.object({}).strict(),
      capability:
        "Verified active ADMIN/SUPER_ADMIN may inspect; STAFF requires a live refund capability and matching delegated queue scope",
      data: refundCurrentRecordSchema,
    },
    {
      method: "get",
      path: "/staff/refunds",
      summary:
        "Read refunds relevant to an active refund approval, transfer or checking grant; no private evidence or beneficiary details",
      query: refundListQuerySchema,
      capability:
        "Any of REFUND_APPROVE, REFUND_TRANSFER, REFUND_CHECK; company-scoped grants, queue limited to the granted stage",
      data: z.object({
        items: z.array(refundQueueRecordSchema),
        nextCursor: z.uuid().optional(),
      }),
    },
    {
      method: "post",
      path: "/staff/refunds/{refundId}/evidence-upload",
      summary: "Issue a private bank-transfer evidence upload",
      params: refundId,
      body: paymentEvidenceUploadBodySchema,
      capability: "REFUND_TRANSFER",
      data: z.object({
        evidenceToken: z.string().min(80).max(4096),
        upload: z.object({
          method: z.literal("PUT"),
          url: z.url(),
          expiresAt: z.iso.datetime({ offset: true }),
          headers: z.record(z.string(), z.string()),
        }),
      }),
    },
    {
      method: "post",
      path: "/staff/refunds/{refundId}/transfer",
      summary: "Record an independent bank transfer and verified private evidence",
      params: refundId,
      body: transfer,
      capability: "REFUND_TRANSFER",
      data: refundActionResponseSchema,
    },
    {
      method: "post",
      path: "/staff/refunds/{refundId}/evidence-access",
      summary: "Issue short-lived private evidence access with audit",
      params: refundId,
      body: z.object({}).strict(),
      capability: "REFUND_CHECK",
      data: refundEvidenceResponseSchema,
    },
    {
      method: "post",
      path: "/staff/refunds/{refundId}/check",
      summary: "Independently check or dispute bank evidence before completion",
      params: refundId,
      body: check,
      capability: "REFUND_CHECK",
      data: refundActionResponseSchema,
    },
    {
      method: "get",
      path: "/staff/disputes",
      summary: "List assigned disputes and authoritative provider deadlines",
      query: disputeListSchema,
      data: z.object({
        items: z.array(disputeRecordSchema),
        nextCursor: z.uuid().nullable(),
      }),
      capability: "DISPUTE_MANAGE",
    },
    {
      method: "get",
      path: "/staff/disputes/operators",
      summary: "Find verified active operators eligible for dispute assignment",
      query: disputeOperatorQuery,
      data: disputeOperatorPage,
      capability: "DISPUTE_MANAGE; ADMIN or SUPER_ADMIN only",
    },
    {
      method: "get",
      path: "/staff/disputes/{id}",
      summary: "Read an audited current dispute within the actor's assignment scope",
      params: disputeIdParams,
      query: disputeEmptyQuery,
      data: disputeRecordSchema,
      capability: "DISPUTE_MANAGE; STAFF must be a primary or backup assignee",
    },
  ];
  for (const [action, body, summary] of [
    [
      "assign",
      disputeAssignmentSchema,
      "Assign two verified primary and backup accounts",
    ],
    [
      "acknowledge",
      disputeAcknowledgementSchema,
      "Record dispute acknowledgement separately from resolution",
    ],
    [
      "evidence-upload",
      paymentEvidenceUploadBodySchema,
      "Issue a private dispute evidence upload",
    ],
    [
      "evidence",
      disputeEvidenceSchema,
      "Verify and preserve the dispute evidence bundle",
    ],
    [
      "evidence-access",
      z.object({}).strict(),
      "Issue audited short-lived dispute evidence access",
    ],
    [
      "submission",
      disputeSubmissionSchema,
      "Record a provider dashboard submission receipt without claiming acceptance",
    ],
  ] as const)
    routes.push({
      method: "post",
      path: `/staff/disputes/{id}/${action}`,
      query: disputeEmptyQuery,
      data:
        action === "evidence-upload"
          ? privateEvidenceUploadSchema
          : action === "evidence-access"
            ? z.object({ id: z.uuid(), url: z.url() })
            : disputeRecordSchema,
      summary,
      params: id,
      body,
      capability:
        "DISPUTE_MANAGE; STAFF must be an assignee; assignment requires ADMIN or SUPER_ADMIN",
    });
  for (const route of routes) {
    const secured = !route.path.startsWith("/public/");
    registry.registerPath({
      method: route.method,
      path: route.path,
      tags: ["Owner policy operations"],
      summary: route.summary,
      ...(route.description ? { description: route.description } : {}),
      ...(route.capability
        ? {
            description: `Required duty: ${route.capability}. Capability is checked against the current active verified account on every action.`,
          }
        : {}),
      ...(route.roles ? { "x-required-roles": route.roles } : {}),
      security: secured ? [{ sessionCookie: [] }] : [],
      request: {
        ...(route.params ? { params: route.params as never } : {}),
        ...(route.query ? { query: route.query as never } : {}),
        ...(route.method === "post" && secured
          ? {
              headers: z.object({
                "x-csrf-token": z.string().min(32),
                ...([
                  "/customers/orders/{id}/aftercare",
                  "/customers/orders/{id}/returns",
                ].includes(route.path)
                  ? aftercareHeaders.shape
                  : {}),
              }) as never,
            }
          : {}),
        ...(route.body
          ? {
              body: {
                required: true,
                content: { "application/json": { schema: route.body } },
              },
            }
          : {}),
      },
      responses: {
        [route.created ? "201" : "200"]: {
          description: route.summary,
          content: {
            "application/json": {
              schema: route.data ? envelope.extend({ data: route.data }) : envelope,
            },
          },
        },
      },
    });
  }
  for (const method of ["get", "post"] as const)
    registry.registerPath({
      method,
      path: "/public/booking-response",
      tags: ["Owner policy operations"],
      summary:
        method === "get"
          ? "Render a read-only attendance confirmation screen"
          : "Confirm attendance or cancel using a purpose-bound expiring token",
      description:
        "Private, no-store, noindex HTML. GET never mutates. HEAD is also read-only; current status determines available controls. POST validates the exact trusted Origin, active verified customer and current booking schedule version. Cancellation is repeat-safe and attendance confirmation is repeat-safe while confirmed. Tokens are private and must not be logged. Invalid/expired or changed links render recovery HTML; uncertain server errors direct the customer to check their account before another action.",
      security: [],
      request:
        method === "get"
          ? { query: bookingActionQuery as never }
          : {
              body: {
                required: true,
                content: {
                  "application/x-www-form-urlencoded": {
                    schema: bookingActionBody,
                  },
                },
              },
            },
      responses: {
        "403": {
          description:
            "Untrusted origin; recovery HTML (global CORS denial may use JSON)",
        },
        "409": {
          description:
            "Invalid, expired, changed or unavailable appointment link; recovery HTML",
        },
        "413": { description: "Form exceeds 4 KiB; recovery HTML" },
        "422": { description: "Invalid query or form; recovery HTML" },
        "500": {
          description: "Result unavailable; recovery HTML without exception details",
        },
        "200": {
          description: "Private HTML confirmation screen",
          content: {
            "text/html": {
              schema: z.string(),
              example: "<!doctype html><title>Appointment confirmation</title>",
            },
          },
        },
      },
    });
}
