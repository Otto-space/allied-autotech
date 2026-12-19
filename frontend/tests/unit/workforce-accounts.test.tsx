// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WorkforceAccounts } from "@/app/components/workforce-accounts";
import { apiRequest } from "@/lib/api/client";

vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  apiRequest: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("switches registers, applies Lagos filters, paginates, and requests an authorized export", async () => {
  vi.mocked(apiRequest).mockResolvedValue({
    success: true,
    message: "Pass",
    meta: { requestId: "fixture", serverTime: "2026-12-17T12:00:00Z" },
    data: {
      title: "Invoice register",
      generatedAt: "2026-12-17T12:00:00Z",
      columns: [{ key: "reference", label: "Reference" }],
      rows: [{ reference: "INV-01" }],
      totals: [],
      exclusions: [],
      count: 27,
    },
  });
  render(<WorkforceAccounts />);
  await screen.findByText("Bank receipts");
  fireEvent.click(screen.getByRole("button", { name: "Invoices" }));
  await screen.findByRole("cell", { name: "INV-01", exact: true });
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "INV-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  await waitFor(() =>
    expect(apiRequest).toHaveBeenLastCalledWith(
      expect.stringContaining("q=INV-01"),
      expect.anything(),
    ),
  );
  await screen.findByRole("cell", { name: "INV-01", exact: true });
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  await waitFor(() =>
    expect(apiRequest).toHaveBeenLastCalledWith(
      expect.stringContaining("page=2"),
      expect.anything(),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Reports" }));
  const exportButton = await screen.findByRole("button", { name: "Download CSV" });
  const fetch = vi.fn().mockResolvedValue(new Response("denied", { status: 403 }));
  vi.stubGlobal("fetch", fetch);
  fireEvent.click(exportButton);
  await screen.findByRole("alert");
  expect(fetch).toHaveBeenCalledWith(
    expect.stringContaining("/accounts/csv?"),
    expect.objectContaining({ credentials: "same-origin", cache: "no-store" }),
  );
});
