import { beforeEach, expect, it, vi } from "vitest";
import { WorkforceWorkService } from "../../src/modules/organization/workforce-work.service.js";
import type { AuthenticatedActor } from "../../src/common/contracts/actor.js";

const mocks = vi.hoisted(() => ({
  snapshot: vi.fn(),
  audit: vi.fn(),
  invoice: vi.fn().mockResolvedValue([]),
}));
vi.mock("../../src/config/database.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/config/database.js")>()),
  prisma: {
    $transaction: (run: (tx: unknown) => unknown) =>
      run({ invoice: { findMany: mocks.invoice } }),
  },
}));
vi.mock("../../src/modules/organization/workforce.policy.js", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/modules/organization/workforce.policy.js")
  >()),
  workforceSnapshot: mocks.snapshot,
  branchesFor: () => ["branch-a"],
}));
vi.mock(
  "../../src/modules/organization/workforce-access.service.js",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("../../src/modules/organization/workforce-access.service.js")
    >()),
    lockWorkforce: vi.fn(),
  }),
);
vi.mock(
  "../../src/modules/organization/team-access-security.js",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("../../src/modules/organization/team-access-security.js")
    >()),
    lockAccessActor: vi.fn(),
  }),
);
vi.mock("../../src/modules/audit/audit.service.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/modules/audit/audit.service.js")>()),
  appendAuditEvent: mocks.audit,
}));

const actor: AuthenticatedActor = {
  userId: "f7000000-0000-4000-8000-000000000001",
  sessionId: "session",
  role: "ADMIN",
  email: "accounts@example.test",
  mfaRequired: true,
  mfaVerifiedAt: new Date(),
};
const query = {
  section: "invoices",
  from: "2026-12-01",
  to: "2026-12-17",
  page: 1,
  format: "csv",
} as const;
const context = { requestId: "accounts-test", ipAddress: null, userAgent: null };
beforeEach(() => vi.clearAllMocks());

it("denies an enrolled administrator lacking finance permission and records failure", async () => {
  mocks.snapshot.mockResolvedValue({ managed: true, permissions: [] });
  await expect(
    new WorkforceWorkService().accountsReport(actor, query, context),
  ).rejects.toMatchObject({ statusCode: 403 });
  expect(mocks.invoice).not.toHaveBeenCalled();
  expect(mocks.audit).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      actorUserId: actor.userId,
      context,
      newValues: expect.objectContaining({
        workforceAction: "ACCOUNTS_EXPORT",
        outcome: "FAILED",
        format: "csv",
      }),
    }),
  );
});

it("exports the permitted company scope and audits actor, filters and success", async () => {
  mocks.snapshot.mockResolvedValue({ managed: true, permissions: ["FINANCE_READ"] });
  const result = await new WorkforceWorkService().accountsReport(actor, query, context);
  expect(result.file).toContain("Record type");
  expect(mocks.invoice).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({
        AND: expect.arrayContaining([
          expect.objectContaining({
            reportingScope: "VERIFIED_COMPANY",
            OR: expect.arrayContaining([{ order: { branchId: { in: ["branch-a"] } } }]),
          }),
        ]),
      }),
    }),
  );
  expect(mocks.audit).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      actorUserId: actor.userId,
      context,
      action: "READ",
      newValues: expect.objectContaining({
        filterFrom: query.from,
        filterTo: query.to,
        outcome: "SUCCEEDED",
        resultCount: 0,
      }),
    }),
  );
});
