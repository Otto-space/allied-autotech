import { describe, expect, it } from "vitest";

import { prisma } from "../../src/config/database.js";

describe.skipIf(process.env.RUN_DATABASE_TESTS !== "true")(
  "approved booking deposit required fields",
  () => {
    it("rejects incomplete 20% deposit snapshots while preserving older policies", async () => {
      const constraints = await prisma.$queryRaw<
        Array<{ expression: string; validated: boolean }>
      >`
        SELECT pg_get_expr(conbin, conrelid) AS expression,
               convalidated AS validated
        FROM pg_constraint
        WHERE conname = 'aat_booking_approved_deposit_required_fields'
          AND conrelid = 'public."Booking"'::regclass
      `;

      expect(constraints).toHaveLength(1);
      expect(constraints[0]!.validated).toBe(true);

      const expression = constraints[0]!.expression;

      const results = await prisma.$queryRawUnsafe<
        Array<{ name: string; expected: boolean; accepted: boolean }>
      >(`
        WITH snapshots(
          name,
          "depositPolicyVersion",
          "depositBaseKobo",
          "depositBasisPoints",
          expected
        ) AS (
          VALUES
            ('complete', 'approved-quote-deposit-20-v1', 10000000::bigint, 2000, true),
            ('missing base', 'approved-quote-deposit-20-v1', NULL, 2000, false),
            ('missing rate', 'approved-quote-deposit-20-v1', 10000000, NULL, false),
            ('missing both', 'approved-quote-deposit-20-v1', NULL, NULL, false),
            ('legacy', 'legacy-policy', 10000000, 3000, true),
            ('no deposit', 'owner-booking-request-v2', NULL, NULL, true),
            ('no policy', NULL, NULL, NULL, true)
        )
        SELECT name, expected,
               (${expression}) IS NOT FALSE AS accepted
        FROM snapshots
      `);

      expect(results).toHaveLength(7);

      for (const result of results) {
        expect(result.accepted, result.name).toBe(result.expected);
      }
    });
  },
);
