// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WorkforceProvenance } from "@/app/components/workforce-provenance";
import { apiRequest } from "@/lib/api/client";
vi.mock("@/lib/api/client", () => ({ apiRequest: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const response = (data: unknown) => ({
  success: true,
  message: "Synthetic",
  meta: { requestId: "synthetic", serverTime: "2026-12-18T00:00:00Z" },
  data,
});
function setup(qa = false) {
  const row = {
    id: "11111111-1111-4111-8111-111111111111",
    reference: "PAY-TEST",
    reportingScope: qa ? "SYNTHETIC_QA" : "UNCLASSIFIED",
    status: "REQUIRES_PAYMENT",
    exclusionReason: "Excluded pending review",
  };
  vi.mocked(apiRequest).mockImplementation(async (path, options) => {
    if (options?.method === "POST") throw Error("Stale record");
    return response(
      path.includes("/records/PAYMENT/")
        ? {
            record: row,
            exclusionReason: row.exclusionReason,
            latestDecisionId: null,
            recordVersion: 0,
            page: 1,
            hasMore: false,
            history: [],
            evidence: [
              {
                id: "22222222-2222-4222-8222-222222222222",
                checksumSha256: "a".repeat(64),
                sizeBytes: 100,
                verifiedAt: "2026-12-18T00:00:00Z",
                expiresAt: "2040-01-01T00:00:00Z",
                revokedAt: null,
              },
            ],
          }
        : { items: [row], hasMore: false },
    ) as never;
  });
  render(<WorkforceProvenance />);
}
it("requires rationale, selected verified evidence and explicit confirmation", async () => {
  setup();
  fireEvent.click(await screen.findByRole("button", { name: "PAY-TEST" }));
  await screen.findByRole("heading", { name: "PAY-TEST" });
  expect(
    (screen.getByRole("button", { name: "Save decision" }) as HTMLButtonElement).disabled,
  ).toBe(true);
  fireEvent.change(screen.getByLabelText("Verified evidence"), {
    target: { value: "22222222-2222-4222-8222-222222222222" },
  });
  fireEvent.change(screen.getByLabelText(/Rationale/), {
    target: { value: "Reviewed against the actual authorized source evidence." },
  });
  fireEvent.click(screen.getByLabelText(/I have reviewed/));
  expect(
    (screen.getByRole("button", { name: "Save decision" }) as HTMLButtonElement).disabled,
  ).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Save decision" }));
  await screen.findByRole("alert");
  expect(screen.getByRole("alert").textContent).toContain("Refresh the record");
});
it("does not offer classification mutations for synthetic QA", async () => {
  setup(true);
  fireEvent.click(await screen.findByRole("button", { name: "PAY-TEST" }));
  await screen.findByRole("heading", { name: "PAY-TEST" });
  expect(screen.queryByRole("button", { name: "Save decision" })).toBeNull();
  expect(screen.queryByText("Upload and verify evidence")).toBeNull();
});
it("shows authorization failures with retry and no invented records", async () => {
  vi.mocked(apiRequest).mockRejectedValue(new Error("Permission denied"));
  render(<WorkforceProvenance />);
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toContain("Permission denied"),
  );
  expect(screen.queryByText("PAY-TEST")).toBeNull();
  expect(screen.getByRole("button", { name: "Refresh / retry" })).toBeTruthy();
});
