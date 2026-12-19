import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../src/config/database.js";
import { publishPolicy } from "../../src/modules/policies/policies.service.js";
import { lockAccessActor } from "../../src/modules/organization/team-access-security.js";
import type { AuthenticatedActor } from "../../src/common/contracts/actor.js";
vi.mock("../../src/modules/organization/team-access-security.js", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  lockAccessActor: vi.fn(),
}));
describe("financial policy publication session revalidation", () => {
  afterEach(() => vi.restoreAllMocks());
  it("refuses a revoked session before capability or policy persistence", async () => {
    const actor: AuthenticatedActor = {
      userId: "00000000-0000-4000-8000-000000000001",
      sessionId: "00000000-0000-4000-8000-000000000002",
      role: "STAFF",
      email: "synthetic@example.test",
      mfaRequired: true,
      mfaVerifiedAt: new Date(),
    };
    const tx = {
      user: { findUnique: vi.fn() },
      businessPolicyVersion: { create: vi.fn() },
    };
    vi.mocked(lockAccessActor).mockRejectedValueOnce(
      new Error("revoked persisted session"),
    );
    vi.spyOn(prisma, "$transaction").mockImplementationOnce(async (callback) => {
      if (typeof callback !== "function") throw Error("Unexpected transaction");
      return callback(tx as never);
    });
    await expect(
      publishPolicy(actor, { kind: "FINANCE" } as Parameters<typeof publishPolicy>[1], {
        requestId: "synthetic-policy-review",
        ipAddress: null,
        userAgent: null,
      }),
    ).rejects.toThrow("revoked persisted session");
    expect(lockAccessActor).toHaveBeenCalledWith(tx, actor);
    expect(tx.user.findUnique).not.toHaveBeenCalled();
    expect(tx.businessPolicyVersion.create).not.toHaveBeenCalled();
  });
});
