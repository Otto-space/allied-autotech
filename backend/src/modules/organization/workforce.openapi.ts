import type { OpenAPIRegistry } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import { workforceRouteDefinitions } from "./workforce.routes.js";
import { workforceResponseSchema } from "./workforce.schemas.js";

export function registerWorkforceOpenApi(registry: OpenAPIRegistry) {
  for (const [method, path, action, schema, params] of workforceRouteDefinitions)
    registry.registerPath({
      method,
      path: path.replace(/:([A-Za-z]+)/g, "{$1}"),
      tags: ["Workforce"],
      security: [{ sessionCookie: [] }],
      summary: `Responsibility-based workspace: ${action}`,
      description: action.startsWith("accounts")
        ? "Enrolled workforce with verified MFA, FINANCE_READ and current permitted branches only. Requires verified company provenance. Dates use Africa/Lagos. Excludes bank settlement where evidence is unavailable. Private and audited. No financial execution."
        : "Explicit enrollment required for operational queues. Current assignments, branch, field projections and state are enforced in a transaction. Access changes require MFA, current password, target/version review and an owner-configured delegation envelope. No financial execution, exports or collection release authority is conferred by a title." +
          (["work", "quality"].includes(action)
            ? " For staged service invoices, active work must match accepted scope and quoted materials must have verified settlement. Quality completion requires all agreed work, retains independent review, and does not confer vehicle-release authority. Financial holds or busy proof require rechecking; no financial details are exposed to technicians."
            : ""),
      request: {
        ...(method === "get"
          ? {}
          : { headers: z.object({ "x-csrf-token": z.string().min(32) }) }),
        params: params as never,
        ...(method === "get"
          ? { query: schema as never }
          : { body: { required: true, content: { "application/json": { schema } } } }),
      },
      responses: {
        "200": {
          description: "Current scoped result",
          content:
            action === "accountsCsv" || action === "accountsPdf"
              ? {
                  [action === "accountsCsv" ? "text/csv" : "application/pdf"]: {
                    schema: { type: "string", format: "binary" },
                  },
                }
              : {
                  "application/json": {
                    ...(action === "accountsReport"
                      ? {
                          example: {
                            success: true,
                            message: "Workspace request completed",
                            data: {
                              title: "Invoice register",
                              generatedAt: "2026-12-17T12:00:00.000Z",
                              columns: [],
                              rows: [],
                              totals: [],
                              count: 0,
                              exclusions: ["Verified company records only."],
                            },
                            meta: {
                              requestId: "example-accounts-report",
                              serverTime: "2026-12-17T12:00:00.000Z",
                            },
                          },
                        }
                      : {}),
                    schema: z.object({
                      success: z.literal(true),
                      message: z.string(),
                      data: workforceResponseSchema(action),
                      meta: z.object({ requestId: z.string(), serverTime: z.string() }),
                    }),
                  },
                },
        },
        "403": { description: "Current access does not permit this request" },
        "404": { description: "Record unavailable in permitted scope" },
        "409": { description: "Stale version or invalid state" },
        "422": { description: "Invalid fields" },
      },
    });
}
