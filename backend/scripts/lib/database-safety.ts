import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  cpSync,
  lstatSync,
  mkdirSync,
  unlinkSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  rmdirSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { recoverHistoricalMigration } from "./historical-migration.js";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import pg from "pg";
import { z } from "zod";
import {
  createNodePostgresSslConfiguration,
  parseDatabaseTlsEnvironment,
} from "../../src/config/database-tls.js";

export const backendDirectory = fileURLToPath(new URL("../../", import.meta.url));
export const migrationsDirectory = fileURLToPath(
  new URL("../../prisma/migrations/", import.meta.url),
);
const cli = fileURLToPath(
  new URL("../../node_modules/prisma/build/index.js", import.meta.url),
);

export function databaseSettings() {
  config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });
  return z
    .object({
      DB_HOST: z.string().min(1),
      DB_PORT: z.coerce.number().int().min(1).max(65535),
      DB_NAME: z.string().min(1),
      DB_USER: z.string().min(1),
      DB_PASSWORD: z.string().min(1),
    })
    .parse(process.env);
}

type Settings = ReturnType<typeof databaseSettings>;
interface AppliedMigration {
  migration_name: string;
  checksum: string;
  finished_at: Date | null;
  rolled_back_at: Date | null;
}

export function localMigrations(
  directory = migrationsDirectory,
): Map<string, { sql: string; checksum: string }> {
  return new Map(
    readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((entry) => {
        const bytes = readFileSync(`${directory}/${entry.name}/migration.sql`);
        return [
          entry.name,
          {
            sql: bytes.toString("utf8"),
            checksum: createHash("sha256").update(bytes).digest("hex"),
          },
        ];
      }),
  );
}

export function pendingMigrations(
  local: ReturnType<typeof localMigrations>,
  applied: readonly AppliedMigration[],
): string[] {
  const completed = new Set<string>();
  for (const row of applied) {
    if (row.rolled_back_at !== null) continue;
    if (row.finished_at === null)
      throw new Error(
        "An unresolved failed migration exists. Preserve its state and diagnose it; do not reset or auto-resolve.",
      );
    if (local.get(row.migration_name)?.checksum !== row.checksum)
      throw new Error(
        "Applied migration history differs from this checkout. Do not edit applied migrations or deploy the wrong release.",
      );
    completed.add(row.migration_name);
  }
  return [...local.keys()].filter((name) => !completed.has(name));
}

/** Conservative gate; it is not a substitute for reviewing migration SQL. */
export function assertNonDestructiveMigration(sql: string, migrationName?: string): void {
  // Exact, source-reviewed migrations. Concern intake expands nullability only;
  // see docs/booking-concern-migration-20261030.md. Derived-field backfills have a preservation/rehearsal
  // plan in docs/shop-vehicles-search-r2.md. No environment flag can approve SQL.
  // A changed byte or renamed migration must undergo a new review. All ordinary
  // migration history, target, backup and post-migration checks still apply.
  // Vehicle actor attribution expands nullability only; see
  // docs/vehicle-operator-access-20261102.md for preservation and rehearsal.
  // Guest ownership expands nullability with unchanged financial checks;
  // preservation/rollout requirements: docs/LIVE_AUDIT_IMPLEMENTATION_20261102.md.
  const reviewed: Record<string, string> = {
    "20261102224000_purchase_guest_order_ownership":
      "3c0a545d0a2ab0f6cda2e2f09da368d755dd72f4cede4369b07d4c32aeeddd15",
    "20261102090000_vehicle_operator_actor_history":
      "f20ccbd5764db6c657fa73e73b7cfd7cb345f0c76e6370d6f59b95f9a7bb7e0c",
    "20261030190000_booking_concern_intake":
      "269654ebfa2f8b39453c4355e6d5a20aab9c4f2373168fe56db41958891eaa2b",
    "20261025132000_catalogue_word_search":
      "4740f38e0d45255a3b1c1eaf7977970a07434f87a8f0584f21ce8af4e249e0e1",
    "20261025133000_catalogue_brand_options":
      "d097ca56e11f4b044743e3981f58f6dfe25e7904adda337e088116c43ef349db",
    "20261025134000_preserve_alphabetic_search_codes":
      "3ea93d2f4a86628b59b81eda9c35048ec6d8e6c6c31a087abd4300c57d131c32",
  };
  const approved = migrationName && reviewed[migrationName];
  if (approved) {
    if (createHash("sha256").update(sql).digest("hex") !== approved)
      throw new Error(
        "Reviewed derived-field migration changed. Stop for a new SQL and preservation-plan review.",
      );
    return;
  }
  const text = sql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\r\n]*/g, " ")
    // Registering a statement trigger for TRUNCATE does not execute TRUNCATE.
    // Recognize only complete, argument-free DDL. Executable commands and
    // function bodies still pass through the destructive-operation checks.
    .replace(
      /\bCREATE\s+TRIGGER\s+(?:"(?:[^";]|"")+"|[a-z_][a-z0-9_]*)\s+(?:BEFORE|AFTER)\s+TRUNCATE\s+ON\s+(?:(?:"(?:[^";]|"")+"|[a-z_][a-z0-9_]*)\s*\.\s*)?(?:"(?:[^";]|"")+"|[a-z_][a-z0-9_]*)\s+FOR\s+EACH\s+STATEMENT\s+EXECUTE\s+FUNCTION\s+(?:(?:"(?:[^";]|"")+"|[a-z_][a-z0-9_]*)\s*\.\s*)?(?:"(?:[^";]|"")+"|[a-z_][a-z0-9_]*)\s*\(\s*\)\s*;/gi,
      " ",
    );
  if (
    /\b(?:DROP\s+(?:TABLE|DATABASE|SCHEMA|TYPE)|DROP\s+(?:COLUMN\s+)?(?:IF\s+EXISTS\s+)?\w+\s+CASCADE|TRUNCATE\b|DELETE\s+FROM|ALTER\s+COLUMN\b|DROP\s+COLUMN\b|DO\s+\$|EXECUTE\s+(?:FORMAT\b|['"]))/i.test(
      text,
    ) ||
    /(?:^|;)\s*UPDATE\s+/i.test(text)
  )
    throw new Error(
      "A pending migration contains potentially destructive operations. Stop for a separate reviewed data-preservation plan; the safe migrator will not execute it.",
    );
}

const workspaceRecovery = Symbol("private migration workspace");

export async function inspectMigrationHistory(
  settings: Settings,
  directory = migrationsDirectory,
  recoverHistoricalBytes?: symbol,
) {
  let local = localMigrations(directory);
  const client = new pg.Client({
    host: settings.DB_HOST,
    port: settings.DB_PORT,
    database: settings.DB_NAME,
    user: settings.DB_USER,
    password: settings.DB_PASSWORD,
    ssl: createNodePostgresSslConfiguration(parseDatabaseTlsEnvironment(process.env)),
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
    options: "-c timezone=UTC",
  });
  await client.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const identity = await client.query<{ database: string; username: string }>(
      "SELECT current_database() AS database, current_user AS username",
    );
    if (
      identity.rows[0]?.database !== settings.DB_NAME ||
      identity.rows[0]?.username !== settings.DB_USER
    )
      throw new Error("Migration database identity mismatch.");
    const tables = await client.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'",
    );
    let empty = tables.rows[0]?.count === 0;
    const applied = empty
      ? []
      : (
          await client.query<AppliedMigration>(
            'SELECT migration_name, checksum, finished_at, rolled_back_at FROM public."_prisma_migrations" ORDER BY started_at',
          )
        ).rows;
    if (recoverHistoricalBytes === workspaceRecovery) {
      const completed = new Set<string>();
      for (const row of applied) {
        if (row.rolled_back_at !== null) continue;
        if (row.finished_at === null || completed.has(row.migration_name))
          throw new Error("Unresolved or duplicate completed migration history.");
        completed.add(row.migration_name);
        if (!local.has(row.migration_name))
          throw new Error("Historical migration is missing.");
        const path = join(directory, row.migration_name, "migration.sql");
        const bytes = readFileSync(path);
        const recovered = recoverHistoricalMigration(bytes, row.checksum);
        if (!bytes.equals(recovered)) writeFileSync(path, recovered);
      }
      local = localMigrations(directory);
    }
    // A reviewed first-statement recovery retains its failed attempt as history.
    // Only that exact rolled-back, unchanged initial attempt can still represent
    // an empty initial deployment. Never treat a populated/partially run schema
    // or an unresolved failure as an initial replay.
    if (
      tables.rows[0]?.count === 1 &&
      applied.length === 1 &&
      applied[0]?.migration_name === "20260831203155_init" &&
      applied[0].rolled_back_at !== null &&
      applied[0].finished_at === null &&
      applied[0].checksum === local.get("20260831203155_init")?.checksum
    ) {
      const clean = await client.query<{ empty: boolean }>(`
        SELECT NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' AND t.typtype='e')
          AND NOT EXISTS (SELECT 1 FROM information_schema.routines WHERE routine_schema='public')
          AND NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname='citext')
          AND (SELECT applied_steps_count = 0 FROM public._prisma_migrations LIMIT 1) AS empty
      `);
      empty = clean.rows[0]?.empty === true;
    }
    return { local, pending: pendingMigrations(local, applied), empty };
  } finally {
    await client.end();
  }
}

export async function runPrisma(
  args: string[],
  environment = process.env,
  workspace = backendDirectory,
): Promise<void> {
  // Do not make a disposable directory the engine process's current directory:
  // a surviving Windows directory handle can prevent removing even an empty copy.
  // Keep the exact snapshot selected explicitly instead.
  const child = spawn(
    process.execPath,
    [cli, ...args, "--config", join(workspace, "prisma.config.ts")],
    {
      cwd: backendDirectory,
      env: environment,
      stdio: "inherit",
      shell: false,
      windowsHide: true,
    },
  );
  await new Promise<void>((resolve, reject) => {
    child.once("error", () =>
      reject(new Error("Unable to run the installed Prisma CLI.")),
    );
    // Streams can remain open after `exit`. Wait for `close` before removing
    // the CLI's working directory, particularly on Windows.
    child.once("close", (code) =>
      code === 0
        ? resolve()
        : reject(
            new Error(
              "Database verification failed. Stop and review migration status/schema drift; no automatic repair was attempted.",
            ),
          ),
    );
  });
}

export function cleanupMigrationWorkspace(workspace: string): void {
  const dependencyLink = join(workspace, "node_modules");

  for (let attempt = 0; ; attempt++) {
    try {
      const entry = lstatSync(dependencyLink, {
        throwIfNoEntry: false,
      });

      if (entry) {
        if (!entry.isSymbolicLink())
          throw new Error(
            "Refusing to remove an unexpected migration workspace dependency directory.",
          );

        unlinkSync(dependencyLink);
      }

      break;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;

      if (attempt >= 4 || !["EPERM", "EBUSY", "EACCES"].includes(code ?? "")) throw error;

      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100 * (attempt + 1));
    }
  }

  try {
    rmSync(workspace, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    });
  } catch (error) {
    if (process.platform !== "win32" || (error as NodeJS.ErrnoException).code !== "EPERM")
      throw error;
    // Some Windows filesystems reject Node's native recursive remover at the
    // directory root. Walk this task-created copy explicitly; never follow links.
    const removeCopy = (path: string): void => {
      const entry = lstatSync(path, { throwIfNoEntry: false });
      if (!entry) return;
      if (entry.isSymbolicLink())
        throw new Error("Refusing to follow a link during migration workspace cleanup.");
      if (entry.isDirectory()) {
        for (const name of readdirSync(path)) removeCopy(join(path, name));
        for (let attempt = 0; ; attempt++) {
          try {
            rmdirSync(path);
            break;
          } catch (removeError) {
            const code = (removeError as NodeJS.ErrnoException).code;
            if (attempt >= 7 || !["EBUSY", "EPERM", "EACCES"].includes(code ?? ""))
              throw removeError;
            Atomics.wait(
              new Int32Array(new SharedArrayBuffer(4)),
              0,
              0,
              100 * (attempt + 1),
            );
          }
        }
      } else if (entry.isFile()) {
        unlinkSync(path);
      } else {
        throw new Error("Unexpected entry in migration workspace cleanup.");
      }
    };
    removeCopy(workspace);
  }
}

export async function withMigrationWorkspace<T>(
  settings: Settings,
  action: (workspace: string, directory: string) => Promise<T>,
): Promise<T> {
  const workspace = mkdtempSync(join(tmpdir(), "aat-migrations-"));
  let result: T;
  try {
    const directory = join(workspace, "prisma", "migrations");
    mkdirSync(join(workspace, "src", "config"), { recursive: true });
    mkdirSync(join(workspace, "prisma"), { recursive: true });
    cpSync(migrationsDirectory, directory, {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
    for (const file of [
      "prisma.config.ts",
      "package.json",
      "prisma/schema.prisma",
      "src/config/database-tls.ts",
      "src/config/database-url.ts",
      "src/config/prisma-command-safety.ts",
    ])
      copyFileSync(join(backendDirectory, file), join(workspace, file));
    symlinkSync(
      join(backendDirectory, "node_modules"),
      join(workspace, "node_modules"),
      "junction",
    );
    await inspectMigrationHistory(settings, directory, workspaceRecovery);
    result = await action(workspace, directory);
  } catch (error) {
    try {
      cleanupMigrationWorkspace(workspace);
    } catch {
      process.stderr.write(
        "Temporary migration workspace cleanup also failed; the original operation error is preserved.\n",
      );
    }

    throw error;
  }

  try {
    cleanupMigrationWorkspace(workspace);
  } catch (cleanupError) {
    throw new Error(
      "Migration workspace operation completed, but temporary workspace cleanup failed. Verify database state before retrying.",
      { cause: cleanupError },
    );
  }

  return result;
}

export async function checkDatabase(settings = databaseSettings()): Promise<void> {
  await withMigrationWorkspace(settings, async (workspace, directory) => {
    await checkPreparedDatabase(settings, workspace, directory);
  });
}

export async function checkPreparedDatabase(
  settings: Settings,
  workspace: string,
  directory: string,
): Promise<void> {
  const history = await inspectMigrationHistory(settings, directory);
  if (history.pending.length)
    throw new Error(
      `${history.pending.length} pending migrations. Run npm run db:migrate before starting the updated backend.`,
    );
  await runPrisma(["validate"], process.env, workspace);
  await runPrisma(["migrate", "status"], process.env, workspace);
  await runPrisma(
    [
      "migrate",
      "diff",
      "--from-config-datasource",
      "--to-schema",
      join(workspace, "prisma", "schema.prisma"),
      "--exit-code",
    ],
    process.env,
    workspace,
  );
}
