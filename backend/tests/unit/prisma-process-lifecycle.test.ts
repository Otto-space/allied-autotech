import { EventEmitter } from "node:events";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock("node:child_process", () => ({ spawn: mocks.spawn }));
import { runPrisma, backendDirectory } from "../../scripts/lib/database-safety.js";

let child: EventEmitter;
beforeEach(() => {
  child = new EventEmitter();
  mocks.spawn.mockReturnValue(child);
});

describe("Prisma process lifecycle before workspace cleanup", () => {
  it("keeps the process cwd outside the disposable snapshot and selects its config explicitly", async () => {
    const snapshot = join(backendDirectory, ".tmp", "synthetic-snapshot");
    const pending = runPrisma(["validate"], process.env, snapshot);
    const [, args, options] = mocks.spawn.mock.calls.at(-1)!;
    expect(options.cwd).toBe(backendDirectory);
    expect(args.slice(-2)).toEqual(["--config", join(snapshot, "prisma.config.ts")]);
    child.emit("close", 0);
    await pending;
  });
  it("waits for streams to close after successful process exit", async () => {
    let complete = false;
    const pending = runPrisma(["validate"]).then(() => {
      complete = true;
    });
    child.emit("exit", 0);
    await Promise.resolve();
    expect(complete).toBe(false);
    child.emit("close", 0);
    await pending;
    expect(complete).toBe(true);
  });
  it("rejects a failed CLI after close", async () => {
    const pending = runPrisma(["validate"]);
    const assertion = expect(pending).rejects.toThrow("Database verification failed");
    child.emit("close", 1);
    await assertion;
  });
  it("rejects a spawn error without waiting for a close event", async () => {
    const pending = runPrisma(["validate"]);
    const assertion = expect(pending).rejects.toThrow("Unable to run");
    child.emit("error", new Error("synthetic executable failure"));
    await assertion;
  });
});
