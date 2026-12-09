import { describe, expect, it } from "vitest";
import { invoiceQuery } from "@/lib/admin/work-invoices";
import { paymentQuery } from "@/lib/admin/work-payments";
import { jobQuery } from "@/lib/admin/work-processing-jobs";

describe.each([
  ["invoices", invoiceQuery, "status=DRAFT"],
  ["payments", paymentQuery, "provider=PAYSTACK"],
  ["jobs", jobQuery, "status=FAILED"],
] as const)("%s tracking parameters", (_, parse, filter) => {
  it("keeps the default or selected filter and drops recognized tracking", () => {
    for (const clean of ["", filter]) {
      const tracking = new URLSearchParams(clean);
      tracking.append("utm_source", "chatgpt.com");
      tracking.append("utm_source", "campaign");
      tracking.append("utm_campaign", "review");
      const baseline = parse(new URLSearchParams(clean));
      const result = parse(tracking);
      expect(result.invalid).toBe(false);
      expect(result.params.toString()).toBe(baseline.params.toString());
      expect(result.path).toBe(baseline.path);
      expect(tracking.getAll("utm_source")).toHaveLength(2);
    }
  });

  it("still rejects unsupported keys, malformed cursors and duplicate filters", () => {
    for (const query of [
      "utm_source=x&utm_fake=x",
      "utm_source=x&cursor=bad",
      `utm_source=x&${filter}&${filter}`,
    ]) {
      expect(parse(new URLSearchParams(query)).path).toBeNull();
    }
  });
});
