import { env } from "../../src/config/env.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "../../src/common/contracts/actor.js";
import { encryptVehicleIntakePayload } from "../../src/common/security/mfa-encryption.js";
const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  findUnique: vi.fn(),
  audit: vi.fn(),
  lock: vi.fn(),
  photo: vi.fn(),
}));
vi.mock("../../src/providers/messaging/whatsapp-media.js", () => ({
  fetchWhatsAppPhoto: mocks.photo,
}));
vi.mock("../../src/config/database.js", () => ({
  prisma: {
    $transaction: (fn: (tx: unknown) => unknown) =>
      fn({
        vehicleIntakeMessage: { findMany: mocks.findMany, findFirst: mocks.findUnique },
      }),
  },
}));
vi.mock("../../src/modules/audit/audit.service.js", () => ({
  appendAuditEvent: mocks.audit,
}));
vi.mock("../../src/modules/organization/team-access-security.js", () => ({
  lockAccessActor: mocks.lock,
}));
import {
  getVehicleIntake,
  getVehicleIntakePhoto,
  listVehicleIntake,
} from "../../src/modules/vehicles/vehicle-intake-review.js";
const actor: AuthenticatedActor = {
  userId: "user",
  sessionId: "session",
  role: "ADMIN",
  email: "synthetic@example.test",
  mfaRequired: true,
  mfaVerifiedAt: new Date(),
};
const context = { requestId: "test", ipAddress: null, userAgent: null };
const id = "00000000-0000-4000-8000-000000000001";
beforeEach(() => vi.clearAllMocks());
describe("vehicle intake review", () => {
  it("denies staff and administrators without MFA before reading data", async () => {
    await expect(
      listVehicleIntake({ ...actor, role: "STAFF" }, { limit: 20 }, context),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      getVehicleIntake({ ...actor, mfaVerifiedAt: null }, id, context),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(mocks.findUnique).not.toHaveBeenCalled();
  });
  it("audits a metadata-only list after rechecking access", async () => {
    mocks.findMany.mockResolvedValue([
      { id, kind: "text", receivedAt: new Date("2026-12-03T00:00:00Z") },
    ]);
    const result = await listVehicleIntake(actor, { limit: 20 }, context);
    expect(result.items).toEqual([
      { id, kind: "text", receivedAt: "2026-12-03T00:00:00.000Z" },
    ]);
    expect(mocks.lock).toHaveBeenCalled();
    expect(mocks.audit).toHaveBeenCalled();
    expect(mocks.findMany.mock.calls[0]![0].where).toMatchObject({ purgedAt: null });
    expect(mocks.findMany.mock.calls[0]![0].select).toEqual({
      id: true,
      kind: true,
      receivedAt: true,
    });
  });
  it("returns only reviewable text and audits without recording private content", async () => {
    const providerKeyHash = "synthetic-binding";
    mocks.findUnique.mockResolvedValue({
      id,
      kind: "text",
      receivedAt: new Date("2026-12-03T00:00:00Z"),
      providerKeyHash,
      encryptedPayload: encryptVehicleIntakePayload(
        {
          kind: "text",
          text: "PRIVATE TEXT",
          sender: "PRIVATE SENDER",
          messageId: "PRIVATE ID",
        },
        providerKeyHash,
      ),
    });
    const result = await getVehicleIntake(actor, id, context);
    expect(result.content).toEqual({ kind: "text", text: "PRIVATE TEXT" });
    expect(JSON.stringify(result)).not.toContain("PRIVATE SENDER");
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toContain("PRIVATE TEXT");
  });
  it("fails closed if encrypted content is bound to a different message", async () => {
    mocks.findUnique.mockResolvedValue({
      id,
      kind: "text",
      receivedAt: new Date(),
      providerKeyHash: "wrong",
      encryptedPayload: encryptVehicleIntakePayload(
        { kind: "text", text: "PRIVATE" },
        "right",
      ),
    });
    await expect(getVehicleIntake(actor, id, context)).rejects.toThrow();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("rechecks access and message state after a photo download before auditing", async () => {
    const original = { ...env };
    env.WHATSAPP_VEHICLE_INTAKE_ENABLED = true;
    env.WHATSAPP_MEDIA_ACCESS_TOKEN = "synthetic";
    env.WHATSAPP_GRAPH_API_VERSION = "v27.0";
    env.WHATSAPP_PHONE_NUMBER_ID = "12345";
    const row = {
      providerKeyHash: "binding",
      encryptedPayload: encryptVehicleIntakePayload(
        { kind: "image", mediaId: "123", mimeType: "image/jpeg", sha256: "hash" },
        "binding",
      ),
    };
    try {
      mocks.findUnique.mockResolvedValue(row);
      mocks.photo.mockResolvedValue({ bytes: Buffer.from("sanitized") });
      expect(await getVehicleIntakePhoto(actor, id, context)).toEqual(
        Buffer.from("sanitized"),
      );
      expect(mocks.lock).toHaveBeenCalledTimes(2);
      expect(mocks.audit).toHaveBeenCalledOnce();
      vi.clearAllMocks();
      mocks.findUnique.mockResolvedValueOnce(row).mockResolvedValueOnce(null);
      mocks.photo.mockResolvedValue({ bytes: Buffer.from("sanitized") });
      await expect(getVehicleIntakePhoto(actor, id, context)).rejects.toMatchObject({
        statusCode: 404,
      });
      expect(mocks.audit).not.toHaveBeenCalled();
      vi.clearAllMocks();
      mocks.findUnique.mockResolvedValue(row);
      mocks.photo.mockResolvedValue({ bytes: Buffer.from("sanitized") });
      mocks.lock
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error("revoked"));
      await expect(getVehicleIntakePhoto(actor, id, context)).rejects.toThrow("revoked");
      expect(mocks.audit).not.toHaveBeenCalled();
    } finally {
      Object.assign(env, original);
    }
  });
});
