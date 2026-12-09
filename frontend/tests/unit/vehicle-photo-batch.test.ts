import { describe, expect, it, vi } from "vitest";
import {
  createPhotoBatchExecutor,
  PhotoBatchPartialError,
} from "@/lib/admin/vehicle-photo-batch";

const items = [
  { assetToken: "ticket-a", altText: "Front", sortOrder: 2, isPrimary: true },
  { assetToken: "ticket-b", altText: "Rear", sortOrder: 3, isPrimary: false },
];

describe("vehicle photo batch executor", () => {
  it("attaches sequentially with the next exact version", async () => {
    const submit = vi.fn(async (body) => ({
      data: { version: body.expectedVersion + 1 },
    }));
    const batch = createPhotoBatchExecutor(7, items, submit);
    expect(await batch.execute()).toEqual({ data: { version: 9 } });
    expect(submit.mock.calls.map(([body]) => body.expectedVersion)).toEqual([7, 8]);
    expect(batch.confirmedCount).toBe(2);
    await batch.execute();
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it("resumes at the uncertain ticket with exactly the same request", async () => {
    const attempts: unknown[] = [];
    let lost = true;
    const batch = createPhotoBatchExecutor(0, items, async (body) => {
      attempts.push(body);
      if (body.assetToken === "ticket-b" && lost) {
        lost = false;
        throw new Error("connection lost");
      }
      return { data: { version: body.expectedVersion + 1 } };
    });
    await expect(batch.execute()).rejects.toBeInstanceOf(PhotoBatchPartialError);
    expect(batch.confirmedCount).toBe(1);
    await batch.execute();
    expect(attempts).toHaveLength(3);
    expect(attempts[1]).toEqual(attempts[2]);
    expect(batch.confirmedCount).toBe(2);
  });

  it("does not advance after an invalid receipt and repeats the original ticket", async () => {
    let calls = 0;
    const submit = vi.fn(async (body) => {
      calls++;
      return { data: { version: calls === 1 ? 99 : body.expectedVersion + 1 } };
    });
    const batch = createPhotoBatchExecutor(3, [items[0]], submit);
    await expect(batch.execute()).rejects.toThrow("receipt");
    expect(batch.confirmedCount).toBe(0);
    await batch.execute();
    expect(submit.mock.calls[0][0]).toEqual(submit.mock.calls[1][0]);
  });

  it("stops after cancellation and preserves the last unconfirmed request for safe replay", async () => {
    const controller = new AbortController();
    const submit = vi.fn(async (body) => {
      controller.abort();
      return { data: { version: body.expectedVersion + 1 } };
    });
    const batch = createPhotoBatchExecutor(0, items, submit);
    await expect(batch.execute(controller.signal)).rejects.toThrow();
    expect(batch.confirmedCount).toBe(0);
    expect(submit).toHaveBeenCalledTimes(1);
    await batch.execute();
    expect(submit.mock.calls[0][0]).toEqual(submit.mock.calls[1][0]);
    expect(batch.confirmedCount).toBe(2);
  });
  it("rejects duplicate tickets, multiple primary photos and invalid versions", () => {
    expect(() => createPhotoBatchExecutor(0, [items[0], items[0]], vi.fn())).toThrow();
    expect(() =>
      createPhotoBatchExecutor(0, [items[0], { ...items[1], isPrimary: true }], vi.fn()),
    ).toThrow();
    expect(() => createPhotoBatchExecutor(-1, items, vi.fn())).toThrow();
  });
});
