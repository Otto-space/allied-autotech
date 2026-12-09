"use client";

export class VehicleCreationLockError extends Error {}

/** Serialize vehicle creation and batch recovery for the same account across tabs. */
export async function withVehicleCreationLock<T>(
  owner: string,
  work: () => Promise<T>,
  locks: LockManager | undefined = typeof navigator === "undefined"
    ? undefined
    : navigator.locks,
): Promise<T> {
  if (!owner || !locks)
    throw new VehicleCreationLockError(
      "Vehicle creation requires a browser with cross-tab locking.",
    );
  return locks.request(
    `aat:vehicle-create:${owner}`,
    { mode: "exclusive", ifAvailable: true },
    async (lock) => {
      if (!lock)
        throw new VehicleCreationLockError(
          "Vehicle creation is already active in another tab.",
        );
      return work();
    },
  );
}
