import { describe, expect, it, vi } from "vitest";
import { withVehicleCreationLock } from "@/lib/admin/vehicle-creation-lock";
describe("vehicle creation cross-tab lock", () => {
  it("runs within an exclusive account-scoped lock", async () => {
    const request = vi.fn(async (_name, _options, callback) =>
      callback({ name: "held" }),
    );
    const work = vi.fn(async () => "saved");
    await expect(
      withVehicleCreationLock("owner", work, { request } as unknown as LockManager),
    ).resolves.toBe("saved");
    expect(request).toHaveBeenCalledWith(
      "aat:vehicle-create:owner",
      { mode: "exclusive", ifAvailable: true },
      expect.any(Function),
    );
    expect(work).toHaveBeenCalledOnce();
  });
  it("fails closed when another tab holds the lock or locking is unavailable", async () => {
    const request = vi.fn(async (_name, _options, callback) => callback(null));
    const work = vi.fn();
    await expect(
      withVehicleCreationLock("owner", work, { request } as unknown as LockManager),
    ).rejects.toThrow("another tab");
    await expect(
      withVehicleCreationLock("owner", work, null as unknown as LockManager),
    ).rejects.toThrow("cross-tab locking");
    expect(work).not.toHaveBeenCalled();
  });
});
