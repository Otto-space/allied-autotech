import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createReviewedVehicleBatch,
  type ReviewedBatchVehicle,
} from "@/lib/admin/vehicle-stock-batch";

const state = vi.hoisted(() => ({
  identity: "owner:ADMIN",
  marker: undefined as undefined | { token: string; kind: string; vehicleId?: string },
  sequence: 0,
}));
const send = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/client", () => ({ apiRequest: send }));
vi.mock("@/lib/forms/drafts", () => ({ draftIdentity: () => state.identity }));
vi.mock("@/lib/admin/vehicle-stock-creation", () => ({
  readStockCreation: () => state.marker,
  markStockCreation: () =>
    (state.marker = { token: `token-${++state.sequence}`, kind: "pending" }),
  confirmStockCreation: (
    _owner: string,
    _role: string,
    pending: { token: string },
    vehicleId: string,
  ) => (state.marker = { token: pending.token, kind: "confirmed", vehicleId }),
  clearStockCreation: (_owner: string, _role: string, token: string) => {
    if (state.marker?.token !== token) throw Error("changed");
    state.marker = undefined;
  },
  parseCreatedStock: (data: { id: string }) => data,
}));
function item(stockNumber: string): ReviewedBatchVehicle {
  return {
    body: { branchId: "branch", stockNumber } as ReviewedBatchVehicle["body"],
    photos: [],
  };
}
describe("reviewed vehicle batches", () => {
  beforeEach(() => {
    state.identity = "owner:ADMIN";
    state.marker = undefined;
    state.sequence = 0;
    send.mockReset();
  });
  it("sends one request at a time and checkpoints each confirmed result before continuing", async () => {
    const order: string[] = [];
    send.mockImplementation(async (_url, options) => {
      order.push(`send:${options.body.stockNumber}:${options.idempotencyKey}`);
      return { data: { id: options.body.stockNumber } };
    });
    const result = await createReviewedVehicleBatch({
      owner: "owner",
      role: "ADMIN",
      items: [item("A"), item("B")],
      signal: new AbortController().signal,
      checkAccess: async () => {
        order.push("access");
      },
      recordConfirmed: async (saved) => {
        expect(state.marker?.kind).toBe("confirmed");
        order.push(`checkpoint:${saved.vehicleId}`);
      },
    });
    expect(order).toEqual([
      "access",
      "send:A:token-1",
      "checkpoint:A",
      "access",
      "send:B:token-2",
      "checkpoint:B",
    ]);
    expect(result.confirmed.map((row) => row.vehicleId)).toEqual(["A", "B"]);
    expect(state.marker).toBeUndefined();
  });
  it("stops after an uncertain response without retrying or sending the next item", async () => {
    send
      .mockResolvedValueOnce({ data: { id: "A" } })
      .mockRejectedValueOnce(new Error("connection lost"));
    const result = await createReviewedVehicleBatch({
      owner: "owner",
      role: "ADMIN",
      items: [item("A"), item("B"), item("C")],
      signal: new AbortController().signal,
      checkAccess: async () => {},
      recordConfirmed: async () => {},
    });
    expect(result).toMatchObject({
      stoppedAt: 1,
      reason: "uncertain",
      confirmed: [{ vehicleId: "A" }],
    });
    expect(send).toHaveBeenCalledTimes(2);
    expect(state.marker).toMatchObject({ kind: "pending", token: "token-2" });
  });
  it("keeps the confirmed recovery marker when the photo checkpoint fails", async () => {
    send.mockResolvedValueOnce({ data: { id: "A" } });
    const result = await createReviewedVehicleBatch({
      owner: "owner",
      role: "ADMIN",
      items: [item("A"), item("B")],
      signal: new AbortController().signal,
      checkAccess: async () => {},
      recordConfirmed: async () => {
        throw Error("checkpoint failed");
      },
    });
    expect(result).toMatchObject({ stoppedAt: 0, reason: "checkpoint", confirmed: [] });
    expect(state.marker).toMatchObject({ kind: "confirmed", vehicleId: "A" });
    expect(send).toHaveBeenCalledOnce();
  });
  it("rejects duplicate stock numbers before sending anything", async () => {
    const result = await createReviewedVehicleBatch({
      owner: "owner",
      role: "ADMIN",
      items: [item("A"), item("A")],
      signal: new AbortController().signal,
      checkAccess: async () => {},
      recordConfirmed: async () => {},
    });
    expect(result.reason).toBe("invalid");
    expect(send).not.toHaveBeenCalled();
  });
  it("does not continue after an account switch", async () => {
    send.mockResolvedValueOnce({ data: { id: "A" } });
    const result = await createReviewedVehicleBatch({
      owner: "owner",
      role: "ADMIN",
      items: [item("A"), item("B")],
      signal: new AbortController().signal,
      checkAccess: async () => {},
      recordConfirmed: async () => {
        state.identity = "other:ADMIN";
      },
    });
    expect(result.reason).toBe("checkpoint");
    expect(state.marker?.kind).toBe("confirmed");
    expect(send).toHaveBeenCalledOnce();
  });
  it("freezes the reviewed request snapshot before asynchronous access checks", async () => {
    const second = item("B");
    send.mockImplementation(async (_url, options) => ({
      data: { id: options.body.stockNumber },
    }));
    const result = await createReviewedVehicleBatch({
      owner: "owner",
      role: "ADMIN",
      items: [item("A"), second],
      signal: new AbortController().signal,
      checkAccess: async () => {
        second.body.stockNumber = "CHANGED";
      },
      recordConfirmed: async () => {},
    });
    expect(result.confirmed.map((row) => row.stockNumber)).toEqual(["A", "B"]);
    expect(send.mock.calls[1][1].body.stockNumber).toBe("B");
  });
  it("rejects an invalid photo before any vehicle request", async () => {
    const invalid = item("A");
    invalid.photos = [new File(["x"], "bad.pdf", { type: "application/pdf" })];
    const result = await createReviewedVehicleBatch({
      owner: "owner",
      role: "ADMIN",
      items: [invalid],
      signal: new AbortController().signal,
      checkAccess: async () => {},
      recordConfirmed: async () => {},
    });
    expect(result.reason).toBe("invalid");
    expect(send).not.toHaveBeenCalled();
  });
});
