import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  existsSync,
  rmSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({ rm: vi.fn() }));
vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  mocked.rm.mockImplementation(fs.rmSync);
  return { ...fs, rmSync: mocked.rm };
});
import { cleanupMigrationWorkspace } from "../../scripts/lib/database-safety.js";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "aat-cleanup-fallback-"));
  roots.push(root);
  const workspace = join(root, "copied-workspace");
  mkdirSync(join(workspace, "prisma", "migrations"), { recursive: true });
  writeFileSync(join(workspace, "prisma", "migrations", "fixture.sql"), "SELECT 1;");
  const preserved = join(root, "preserve.txt");
  writeFileSync(preserved, "unrelated data");
  return { workspace, preserved };
}

describe("Windows recursive remover fallback", () => {
  it.skipIf(process.platform !== "win32")(
    "removes the copied tree after native EPERM and preserves its sibling",
    () => {
      const { workspace, preserved } = fixture();
      mocked.rm.mockImplementationOnce(() => {
        throw Object.assign(new Error("synthetic native EPERM"), { code: "EPERM" });
      });
      cleanupMigrationWorkspace(workspace);
      expect(existsSync(workspace)).toBe(false);
      expect(readFileSync(preserved, "utf8")).toBe("unrelated data");
    },
  );
  it("does not mask other filesystem failures", () => {
    const { workspace, preserved } = fixture();
    mocked.rm.mockImplementationOnce(() => {
      throw Object.assign(new Error("synthetic I/O failure"), { code: "EIO" });
    });
    expect(() => cleanupMigrationWorkspace(workspace)).toThrow("synthetic I/O failure");
    expect(existsSync(workspace)).toBe(true);
    expect(readFileSync(preserved, "utf8")).toBe("unrelated data");
  });
});
