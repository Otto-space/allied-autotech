import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
  lstatSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { cleanupMigrationWorkspace } from "../../scripts/lib/database-safety.js";

describe("migration workspace cleanup", () => {
  let root: string;
  let workspace: string;
  let dependencies: string;
  let dependencyLink: string;
  let marker: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "aat-cleanup-test-"));
    workspace = join(root, "workspace");
    dependencies = join(root, "original-dependencies");
    dependencyLink = join(workspace, "node_modules");
    marker = join(dependencies, "preserve.txt");

    mkdirSync(workspace);
    mkdirSync(dependencies);

    writeFileSync(marker, "original dependency contents");
  });

  afterEach(() => {
    const entry = lstatSync(dependencyLink, {
      throwIfNoEntry: false,
    });

    if (entry?.isSymbolicLink()) {
      unlinkSync(dependencyLink);
    }

    rmSync(root, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    });
  });

  it("removes a workspace without a dependency junction", () => {
    writeFileSync(join(workspace, "temporary.txt"), "temporary");

    cleanupMigrationWorkspace(workspace);

    expect(existsSync(workspace)).toBe(false);
    expect(readFileSync(marker, "utf8")).toBe("original dependency contents");
  });

  it("removes a dependency junction without modifying its target", () => {
    symlinkSync(dependencies, dependencyLink, "junction");

    mkdirSync(join(workspace, "prisma"));
    writeFileSync(join(workspace, "prisma", "schema.prisma"), "temporary schema");

    cleanupMigrationWorkspace(workspace);

    expect(existsSync(workspace)).toBe(false);
    expect(existsSync(dependencies)).toBe(true);
    expect(readFileSync(marker, "utf8")).toBe("original dependency contents");
  });

  it("refuses to remove an unexpected real dependency directory", () => {
    mkdirSync(dependencyLink);

    const unexpectedFile = join(dependencyLink, "preserve.txt");

    writeFileSync(unexpectedFile, "unexpected dependency");

    expect(() => cleanupMigrationWorkspace(workspace)).toThrow(
      "Refusing to remove an unexpected migration workspace dependency directory.",
    );

    expect(existsSync(workspace)).toBe(true);
    expect(readFileSync(unexpectedFile, "utf8")).toBe("unexpected dependency");
    expect(readFileSync(marker, "utf8")).toBe("original dependency contents");
  });

  it("accepts an already-removed workspace", () => {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });

    expect(() => cleanupMigrationWorkspace(workspace)).not.toThrow();
    expect(existsSync(workspace)).toBe(false);
  });

  it("supports repeated cleanup while preserving dependencies", () => {
    symlinkSync(dependencies, dependencyLink, "junction");

    cleanupMigrationWorkspace(workspace);

    expect(() => cleanupMigrationWorkspace(workspace)).not.toThrow();
    expect(existsSync(workspace)).toBe(false);
    expect(readFileSync(marker, "utf8")).toBe("original dependency contents");
  });
});
