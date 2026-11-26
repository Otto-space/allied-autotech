import { act, renderHook } from "@testing-library/react-native";
import { getStoredSession, useBootGate } from "../../src/features/splash/useBootGate";

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});
const advance = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

test("D04 development stub returns no session", async () => {
  expect(await getStoredSession()).toBeNull();
});

test("no resolution before 3000ms; a completed null check resolves at 3000ms", async () => {
  const check = jest.fn(async () => null);
  const { result } = await renderHook(() => useBootGate(check));
  await advance(2999);
  expect(result.current.status).toBe("pending");
  await advance(1);
  expect(result.current).toMatchObject({ status: "ready", destination: "/onboarding" });
  expect(check).toHaveBeenCalledTimes(1);
});

test("a slow check keeps the splash past the minimum", async () => {
  let resolve!: (session: null) => void;
  const check = () =>
    new Promise<null>((done) => {
      resolve = done;
    });
  const { result } = await renderHook(() => useBootGate(check));
  await advance(4000);
  expect(result.current.status).toBe("pending");
  await act(async () => {
    resolve(null);
  });
  expect(result.current).toMatchObject({ status: "ready", destination: "/onboarding" });
});

test("an injected non-null test result gives a tabs intent without implementing auth", async () => {
  const check = async () => ({ fixture: true });
  const { result } = await renderHook(() => useBootGate(check));
  await advance(3000);
  expect(result.current).toMatchObject({ status: "ready", destination: "/(tabs)" });
});

test("rerenders do not restart the timer or check", async () => {
  const check = jest.fn(async () => null);
  const { result, rerender } = await renderHook(() => useBootGate(check));
  await advance(1000);
  await rerender(undefined);
  await advance(2000);
  expect(result.current.status).toBe("ready");
  expect(check).toHaveBeenCalledTimes(1);
});

test("failed session checks do not route; retry recovers without resetting the minimum", async () => {
  const check = jest
    .fn()
    .mockRejectedValueOnce(new Error("Unavailable"))
    .mockResolvedValueOnce(null);
  const { result } = await renderHook(() => useBootGate(check));
  expect(result.current.status).toBe("error");
  expect(result.current.holdComplete).toBe(false);
  expect(result.current).not.toHaveProperty("destination");
  await advance(1000);
  await act(async () => {
    result.current.retry();
  });
  await advance(1999);
  expect(result.current.status).toBe("pending");
  await advance(1);
  expect(result.current).toMatchObject({ status: "ready", destination: "/onboarding" });
});

test("JS loading time does not count before the splash becomes visible", async () => {
  const check = jest.fn(async () => null);
  const { result, rerender } = await renderHook(
    (visible: boolean) => useBootGate(check, visible),
    { initialProps: false },
  );
  await advance(5000);
  expect(result.current.status).toBe("pending");
  await rerender(true);
  await advance(2999);
  expect(result.current.status).toBe("pending");
  await advance(1);
  expect(result.current.status).toBe("ready");
  expect(check).toHaveBeenCalledTimes(1);
});

test("time spent inactive does not count toward the visible hold", async () => {
  const check = async () => null;
  const { result, rerender } = await renderHook(
    (visible: boolean) => useBootGate(check, visible),
    { initialProps: true },
  );
  await advance(1000);
  await rerender(false);
  await advance(5000);
  await rerender(true);
  await advance(1999);
  expect(result.current.status).toBe("pending");
  await advance(1);
  expect(result.current.status).toBe("ready");
});
