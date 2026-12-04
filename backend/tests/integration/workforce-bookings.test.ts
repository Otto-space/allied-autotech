import { randomUUID, createHash } from "node:crypto";
import { workforceFixture } from "../fixtures/workforce.js";
import { assertIsolatedLoopbackDatabase } from "../helpers/isolated-database.js";
import request from "supertest";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/config/database.js";

import { workforceResponseSchema } from "../../src/modules/organization/workforce.schemas.js";

const app = createApp({ checkReadiness: async () => undefined, rateLimit: 10000 });
describe.skipIf(
  process.env.RUN_DATABASE_TESTS !== "true" ||
    process.env.RUN_WORKFORCE_DISCOVERY_TESTS !== "true",
)("managed bookings discovery contracts", () => {
  const sessions: string[] = [];
  const identities: Record<number, Record<string, string>> = {};
  let guarded = false,
    beforeHash = "",
    auditBefore = 0,
    reads = 0;
  let fixtures: {
    foreignId: string;
    branchId: string;
  };
  let users: { userId: string }[];

  const rows = () =>
    Promise.all([
      prisma.user.findMany({ orderBy: { id: "asc" } }),
      prisma.staffProfile.findMany({ orderBy: { id: "asc" } }),
      prisma.branch.findMany({ orderBy: { id: "asc" } }),
      prisma.workforceAccess.findMany({ orderBy: { userId: "asc" } }),
      prisma.workforceAssignment.findMany({ orderBy: { id: "asc" } }),
      prisma.booking.findMany({ orderBy: { id: "asc" } }),
      prisma.workOrder.findMany({ orderBy: { id: "asc" } }),
      prisma.service.findMany({ orderBy: { id: "asc" } }),
      prisma.customerVehicle.findMany({ orderBy: { id: "asc" } }),
      prisma.order.findMany({ orderBy: { id: "asc" } }),
      prisma.payment.findMany({ orderBy: { id: "asc" } }),
      prisma.refund.findMany({ orderBy: { id: "asc" } }),
      prisma.invoice.findMany({ orderBy: { id: "asc" } }),
      prisma.businessPolicyVersion.findMany({ orderBy: { id: "asc" } }),
    ]);
  const digest = (value: unknown) =>
    createHash("sha256")
      .update(JSON.stringify(value, (_, v) => (typeof v === "bigint" ? v.toString() : v)))
      .digest("hex");
  async function get(index: number, query: Record<string, string | number> = {}) {
    const result = await request(app)
      .get("/api/v1/staff/workforce/bookings")
      .query(query)
      .set(identities[index]!);
    if (result.status === 200) reads++;
    return result;
  }
  beforeAll(async () => {
    await assertIsolatedLoopbackDatabase();

    const [privileges] = await prisma.$queryRaw<
      {
        elevated: boolean;
        owns_database: boolean;
        unsafe_tables: boolean;
      }[]
    >`
        SELECT
          (
            rolsuper OR rolcreatedb OR rolcreaterole
            OR rolreplication OR rolbypassrls
          ) AS elevated,
          EXISTS (
            SELECT 1
            FROM pg_database
            WHERE datname = current_database()
              AND datdba = (
                SELECT oid FROM pg_roles
                WHERE rolname = current_user
              )
          ) AS owns_database,
          EXISTS (
            SELECT 1
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relkind IN ('r', 'p')
              AND (
                c.relowner = (
                  SELECT oid FROM pg_roles
                  WHERE rolname = current_user
                )
                OR has_table_privilege(
                  current_user, c.oid, 'TRUNCATE'
                )
              )
          ) AS unsafe_tables
        FROM pg_roles
        WHERE rolname = current_user
      `;

    expect(privileges).toEqual({
      elevated: false,
      owns_database: false,
      unsafe_tables: false,
    });

    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.booking.count()).toBe(0);
    expect(await prisma.session.count()).toBe(0);
    expect(await prisma.payment.count()).toBe(0);
    expect(await prisma.order.count()).toBe(0);
    expect(await prisma.invoice.count()).toBe(0);

    const f = await workforceFixture();

    const revoked = await f.account("CUSTOMER_SERVICE");
    const suspended = await f.account("CUSTOMER_SERVICE");

    await prisma.workforceAssignment.updateMany({
      where: { userId: revoked.user.id, revokedAt: null },
      data: {
        revokedAt: new Date(),
        revokedByUserId: f.owner.id,
        revocationReason: "Synthetic discovery authorization fixture",
      },
    });

    await prisma.user.update({
      where: { id: suspended.user.id },
      data: { status: "SUSPENDED" },
    });

    const actors = {
      0: f.operations,
      1: f.care,
      5: f.mechanical1,
      6: f.electrical,
      7: revoked,
      9: suspended,
      10: f.customer,
    };

    users = [];

    for (const [key, actor] of Object.entries(actors)) {
      const index = Number(key);
      identities[index] = actor.headers;
      users[index] = { userId: actor.user.id };
      sessions.push(actor.record.id);
    }

    sessions.push(
      f.mechanical2.record.id,
      f.lead.record.id,
      f.accountant.record.id,
      f.cashier.record.id,
      f.sales.record.id,
      f.scopedAdmin.record.id,
      f.stranger.record.id,
    );

    const vehicle = await prisma.customerVehicle.create({
      data: {
        customerId: f.customer.user.profile!.id,
        make: "Synthetic",
        model: "Discovery",
        year: 2020,
        registrationNumber: `QA-${randomUUID().slice(0, 8)}`,
      },
    });

    for (let index = 0; index < 10; index++) {
      await prisma.booking.create({
        data: {
          customerId: f.customer.user.profile!.id,
          branchId: f.home.id,
          serviceId: f.job1.serviceId!,
          vehicleId: vehicle.id,
          status: "REQUESTED",
          scheduledAt: new Date(Date.now() + (index + 2) * 86400000),
          customerNotes: "Synthetic discovery pagination fixture",
        },
      });
    }

    fixtures = {
      foreignId: f.foreignJob.id,
      branchId: f.other.id,
    };

    beforeHash = digest(await rows());
    auditBefore = await prisma.auditLog.count();
    guarded = true;
  }, 60000);

  it("returns scoped customer, vehicle and branch projections for both eligible responsibilities", async () => {
    for (const index of [0, 1]) {
      const response = await get(index);
      expect(response.status).toBe(200);
      expect(response.headers["cache-control"]).toContain("no-store");
      expect(
        workforceResponseSchema("bookings").safeParse(response.body.data).success,
      ).toBe(true);
      const data = response.body.data;
      expect(data.access.userId).toBe(users[index]!.userId);
      expect(data.items.length).toBeGreaterThan(0);
      const branches = data.access.assignments
        .filter((a: { template: string }) =>
          ["OPERATIONS", "CUSTOMER_SERVICE"].includes(a.template),
        )
        .map((a: { branchId: string }) => a.branchId);
      for (const item of data.items) {
        expect(branches).toContain(item.branchId);
        expect(item.branch.id).toBe(item.branchId);
        expect(Object.keys(item).sort()).toEqual(
          [
            "branch",
            "branchId",
            "customer",
            "id",
            "scheduledAt",
            "service",
            "status",
            "vehicle",
            "version",
          ].sort(),
        );
        expect(Object.keys(item.customer).sort()).toEqual([
          "firstName",
          "lastName",
          "phone",
        ]);
        expect(Object.keys(item.branch).sort()).toEqual(["id", "name"]);
        expect(Object.keys(item.service)).toEqual(["name"]);
        if (item.vehicle)
          expect(Object.keys(item.vehicle).sort()).toEqual([
            "make",
            "model",
            "registrationNumber",
            "year",
          ]);
        const actual = await prisma.booking.findUniqueOrThrow({
          where: { id: item.id },
          select: {
            customer: { select: { firstName: true, lastName: true, phone: true } },
            branch: { select: { id: true, name: true } },
            vehicle: {
              select: { make: true, model: true, year: true, registrationNumber: true },
            },
          },
        });
        expect({
          customer: item.customer,
          branch: item.branch,
          vehicle: item.vehicle,
        }).toEqual(actual);
      }
    }
  });
  it("pages the full branch scope and combines literal multi-term search with booking status", async () => {
    const first = await get(0, { limit: 50 });
    expect(first.status).toBe(200);
    const branchIds = first.body.data.access.assignments
      .filter((a: { template: string }) =>
        ["OPERATIONS", "CUSTOMER_SERVICE"].includes(a.template),
      )
      .map((a: { branchId: string }) => a.branchId);
    const expected = await prisma.booking.findMany({
      where: { branchId: { in: branchIds } },
      orderBy: { id: "asc" },
      include: { customer: true, service: true, vehicle: true },
    });
    expect(expected.length).toBeGreaterThan(7);
    const collected: string[] = [];
    let cursor: string | undefined;
    do {
      const response = await get(0, { limit: 7, ...(cursor ? { cursor } : {}) });
      expect(response.status).toBe(200);
      collected.push(...response.body.data.items.map((item: { id: string }) => item.id));
      cursor = response.body.data.nextCursor;
      expect(collected.length).toBeLessThanOrEqual(expected.length);
    } while (cursor);
    expect(collected).toEqual(expected.map((item) => item.id));
    expect(collected).not.toContain(fixtures.foreignId);
    const target = expected[0]!;
    const terms = [target.customer.firstName, target.customer.lastName];
    for (const q of [
      terms.join(" ").toUpperCase(),
      "%",
      "_",
      "\\",
      "no-such-booking-q106",
    ]) {
      const response = await get(0, { q, limit: 50, status: target.status });
      expect(response.status).toBe(200);
      const matches = expected.filter(
        (item) =>
          item.status === target.status &&
          q
            .toLowerCase()
            .split(/\s+/)
            .every((term) =>
              [
                item.service.name,
                item.customer.firstName,
                item.customer.lastName,
                item.customer.phone,
                item.vehicle?.make,
                item.vehicle?.model,
                item.vehicle?.registrationNumber,
              ].some((value) => value?.toLowerCase().includes(term)),
            ),
      );
      expect(response.body.data.items.map((item: { id: string }) => item.id)).toEqual(
        matches.slice(0, 50).map((item) => item.id),
      );
    }
    const vehicleTarget = expected.find((item) => item.vehicle?.registrationNumber);
    expect(vehicleTarget).toBeDefined();
    const vehicle = await get(0, {
      q: vehicleTarget!.vehicle!.registrationNumber!,
      limit: 50,
    });
    expect(vehicle.status).toBe(200);
    expect(vehicle.body.data.items.map((item: { id: string }) => item.id)).toContain(
      vehicleTarget!.id,
    );
  });
  it("denies technicians, revoked or suspended staff, customers and anonymous callers", async () => {
    for (const index of [5, 6, 7, 10]) expect((await get(index)).status).toBe(403);
    expect((await get(9)).status).toBe(401);
    expect((await request(app).get("/api/v1/staff/workforce/bookings")).status).toBe(401);
  });
  it("rejects branch overrides, unknown states, duplicate filters and invalid bounds", async () => {
    for (const query of [
      { branchId: fixtures.branchId },
      { status: "DRAFT" },
      { status: "toString" },
      { cursor: "bad" },
      { limit: 51 },
      { limit: 0 },
      { q: "x".repeat(121) },
      { q: "a\u0000b" },
    ])
      expect((await get(0, query)).status).toBe(422);
    const repeated = await request(app)
      .get("/api/v1/staff/workforce/bookings?q=a&q=b")
      .set(identities[0]!);
    expect(repeated.status).toBe(422);
  });
  afterAll(async () => {
    try {
      if (guarded) {
        await prisma.session.deleteMany({ where: { id: { in: sessions } } });
        const originalRowsUnchanged = digest(await rows()) === beforeHash;
        const auditDelta = (await prisma.auditLog.count()) - auditBefore;
        const remaining = await prisma.session.count({
          where: { id: { in: sessions } },
        });
        process.stdout.write(
          `Workforce discovery evidence: ${JSON.stringify({
            originalRowsUnchanged,
            successfulReads: reads,
            auditDelta,
            temporarySessionsRemaining: remaining,
          })}\n`,
        );
        expect(originalRowsUnchanged).toBe(true);
        expect(auditDelta).toBe(reads);
        expect(remaining).toBe(0);
      }
    } finally {
      await prisma.$disconnect();
    }
  });
});
