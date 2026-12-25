import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { prisma } from "../src/config/database.js";
import { assertWorkspaceAcceptanceDatabase } from "../tests/helpers/workspace-acceptance-database.js";

const manifestPath = process.env["WORK_STAFF_WORKFORCE_FIXTURES"];
if (!manifestPath)
  throw new Error("WORK_STAFF_WORKFORCE_FIXTURES must point to a new manifest path.");
if (
  process.env["NODE_ENV"] !== "test" ||
  process.env["RUN_DATABASE_TESTS"] !== "true" ||
  process.env["RUN_PROVISIONED_WORKSPACE_TESTS"] !== "true"
) {
  throw new Error(
    "Workforce fixtures may only be provisioned by the explicit isolated acceptance harness.",
  );
}

try {
  const [identity] = await prisma.$queryRawUnsafe<
    import("../tests/helpers/workspace-acceptance-database.js").WorkspaceAcceptanceDatabaseIdentity[]
  >(
    "SELECT current_database() AS database, host(inet_server_addr()) AS host, inet_server_port() AS port, current_user AS role, r.rolsuper AS is_superuser, r.rolcreatedb AS can_create_database, r.rolcreaterole AS can_create_role, r.rolreplication AS can_replicate, r.rolbypassrls AS can_bypass_rls, COALESCE((SELECT token_hash FROM public._workspace_acceptance_harness WHERE id=1), '') AS harness_token_hash, pg_has_role(current_user, d.datdba, 'MEMBER') OR d.datdba = r.oid AS owns_database_or_is_member, has_database_privilege(current_user, current_database(), 'CREATE') AS can_create_database_objects, has_schema_privilege(current_user, 'public', 'CREATE') AS can_create_schema, EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relowner=r.oid) AS owns_tables, EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND has_table_privilege(r.oid, c.oid, 'TRUNCATE')) AS can_truncate FROM pg_roles r JOIN pg_database d ON d.datname=current_database() WHERE r.rolname=current_user",
  );
  assertWorkspaceAcceptanceDatabase(identity);

  if (
    (await prisma.user.count()) !== 0 ||
    (await prisma.branch.count()) !== 0 ||
    (await prisma.session.count()) !== 0
  ) {
    throw new Error(
      "Workforce fixture provisioning requires an empty isolated user, branch and session baseline.",
    );
  }

  const branchIds: string[] = [];
  for (const name of ["Stadium synthetic workshop", "GRA synthetic workshop"]) {
    const branch = await prisma.branch.create({
      data: {
        name,
        code: "WF-" + randomUUID().slice(0, 8),
        address: "Synthetic test address",
        city: "Port Harcourt",
        state: "Rivers",
      },
      select: { id: true },
    });
    branchIds.push(branch.id);
  }

  const created: string[] = [];
  for (let index = 0; index < 5; index += 1) {
    const user = await prisma.user.create({
      data: {
        email: "processing-jobs-" + randomUUID() + "@example.test",
        passwordHash: "unusable-isolated-acceptance-password",
        role: index === 0 ? "SUPER_ADMIN" : index === 2 ? "ADMIN" : "STAFF",
        status: index === 3 ? "SUSPENDED" : "ACTIVE",
        emailVerifiedAt: new Date(),
        ...(index === 4
          ? {}
          : {
              staffProfile: {
                create: {
                  firstName: "Synthetic",
                  lastName: "Processing " + String(index),
                  branchId: branchIds[0]!,
                },
              },
            }),
      },
      select: { id: true },
    });
    created.push(user.id);
  }

  const manifest = {
    owner: created[0],
    staffId: created[1],
    adminId: created[2],
    inactiveId: created[3],
    missingId: created[4],
    branchId: branchIds[0],
    secondBranch: branchIds[1],
    created,
  };
  const verifiedUsers = await prisma.user.findMany({
    where: { id: { in: created } },
    select: {
      id: true,
      role: true,
      status: true,
      staffProfile: { select: { id: true } },
    },
    orderBy: { id: "asc" },
  });
  if (verifiedUsers.length !== 5 || branchIds.length !== 2) {
    throw new Error(
      "Provisioned workforce identities did not reconcile to their generated records.",
    );
  }
  if (
    !verifiedUsers.some(
      (user) => user.id === manifest.owner && user.role === "SUPER_ADMIN",
    )
  ) {
    throw new Error("Synthetic workforce owner identity did not verify.");
  }
  if (
    !verifiedUsers.some(
      (user) =>
        user.id === manifest.staffId && user.role === "STAFF" && user.staffProfile,
    )
  ) {
    throw new Error("Synthetic workforce staff identity did not verify.");
  }
  if (
    !verifiedUsers.some(
      (user) => user.id === manifest.inactiveId && user.status === "SUSPENDED",
    )
  ) {
    throw new Error("Synthetic suspended workforce identity did not verify.");
  }
  if (
    !verifiedUsers.some((user) => user.id === manifest.missingId && !user.staffProfile)
  ) {
    throw new Error("Synthetic no-profile workforce identity did not verify.");
  }

  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
  process.stdout.write(
    "Generated and verified five synthetic workforce identities and two branches.\n",
  );
} finally {
  await prisma.$disconnect();
}
