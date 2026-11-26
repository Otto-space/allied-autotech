import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useEffect } from "react";
import {
  AccessibilityInfo,
  Animated,
  AppState,
  View,
  type AppStateStatus,
} from "react-native";
import { Text } from "../../src/components/ui";
import { BootStartup } from "../../src/features/splash/BootStartup";
import { useStartupDestination } from "../../src/features/splash/StartupReadiness";
import * as NativeSplash from "expo-splash-screen";
import * as gate from "../../src/features/splash/useBootGate";

jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(async () => true),
  hideAsync: jest.fn(async () => {}),
}));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("expo-router", () => ({ usePathname: () => "/" }));
const mockMounted = jest.fn();
let fadeStartedAt = 0;
let appStateChange: (state: AppStateStatus) => void;
const advance = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

function Destination({ ready = true }: { ready?: boolean }) {
  const destination = useStartupDestination("/");
  useEffect(() => {
    mockMounted();
  }, []);
  return (
    <View
      testID="destination-probe"
      onLayout={() => {
        if (ready) destination.ready();
      }}
    >
      <Text>Destination</Text>
    </View>
  );
}
async function paintSplash() {
  await fireEvent(screen.getByRole("image", { name: "Allied AutoTech" }), "load");
  await fireEvent(screen.getByTestId("boot-splash"), "layout", {
    nativeEvent: { layout: { width: 390, height: 844 } },
  });
  await advance(32);
}
async function paintDestination() {
  const probe = screen.getByTestId("destination-probe", { includeHiddenElements: true });
  await act(async () => {
    probe.props.onLayout();
  });
}
beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.useFakeTimers();
  jest.setSystemTime(0);
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
  jest
    .spyOn(AccessibilityInfo, "addEventListener")
    .mockReturnValue({ remove: jest.fn() });
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    appStateChange = listener as (state: AppStateStatus) => void;
    return { remove: jest.fn() };
  });
  jest.spyOn(Animated, "timing").mockImplementation((value, config) => {
    const opacity = value as Animated.Value;
    let timer: ReturnType<typeof setTimeout>;
    return {
      start(callback) {
        fadeStartedAt = Date.now();
        timer = setTimeout(() => {
          opacity.setValue(0);
          callback?.({ finished: true });
        }, config.duration);
      },
      stop() {
        clearTimeout(timer);
      },
      reset() {
        opacity.setValue(1);
      },
    };
  });
});
afterEach(() => {
  expect(console.error).not.toHaveBeenCalled();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test("holds an actually painted splash for 3000ms, then fades 400ms over a mounted ready destination", async () => {
  await render(
    <BootStartup>
      <Destination />
    </BootStartup>,
  );
  expect(mockMounted).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Destination")).toBeNull(); // Inaccessible behind cover.
  await paintSplash();
  await paintDestination();
  await advance(2999);
  expect(Animated.timing).not.toHaveBeenCalled();
  await advance(1);
  await settleReveal();
  expect(Animated.timing).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ duration: 400, toValue: 0, useNativeDriver: true }),
  );
  await advance(Math.max(0, fadeStartedAt + 399 - Date.now()));
  expect(screen.getByTestId("boot-splash")).toBeTruthy();
  await advance(1);
  expect(screen.queryByTestId("boot-splash")).toBeNull();
  expect(screen.getByText("Destination")).toBeTruthy();
  expect(mockMounted).toHaveBeenCalledTimes(1); // No unmount/jump at handoff.
  expect(NativeSplash.hideAsync).toHaveBeenCalledTimes(1);
});

test("a slow destination keeps the splash opaque after the minimum", async () => {
  const view = await render(
    <BootStartup>
      <Destination ready={false} />
    </BootStartup>,
  );
  await paintSplash();
  await advance(5000);
  expect(Animated.timing).not.toHaveBeenCalled();
  await view.rerender(
    <BootStartup>
      <Destination />
    </BootStartup>,
  );
  await paintDestination();
  await settleReveal();
  expect(Animated.timing).toHaveBeenCalledTimes(1);
  await finishFade();
  expect(screen.queryByTestId("boot-splash")).toBeNull();
});

test("reduced motion keeps the hold and reveals without a fade", async () => {
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(true);
  await render(
    <BootStartup>
      <Destination />
    </BootStartup>,
  );
  await paintSplash();
  await paintDestination();
  await advance(2999);
  expect(screen.getByTestId("boot-splash")).toBeTruthy();
  await advance(1);
  await settleReveal();
  expect(screen.queryByTestId("boot-splash")).toBeNull();
  expect(Animated.timing).not.toHaveBeenCalled();
});

test("background reopening replays the hold without remounting the destination or double-holding native splash", async () => {
  const view = await render(
    <BootStartup>
      <Destination />
    </BootStartup>,
  );
  await paintSplash();
  await paintDestination();
  await advance(3000);
  await settleReveal();
  await finishFade();
  await view.rerender(
    <BootStartup>
      <Destination />
    </BootStartup>,
  );
  expect(screen.queryByTestId("boot-splash")).toBeNull();
  await act(async () => appStateChange("background"));
  await act(async () => appStateChange("active"));
  expect(screen.getByTestId("boot-splash")).toBeTruthy();
  await paintSplash();
  await advance(2999);
  expect(screen.getByTestId("boot-splash")).toBeTruthy();
  await advance(1);
  await settleReveal();
  await finishFade();
  expect(screen.queryByTestId("boot-splash")).toBeNull();
  expect(mockMounted).toHaveBeenCalledTimes(1);
  expect(NativeSplash.hideAsync).toHaveBeenCalledTimes(1);
});

test("a rejected session check reveals a recoverable error, never mounting the destination", async () => {
  const retry = jest.fn();
  const check = jest.spyOn(gate, "useBootGate").mockReturnValue({
    status: "error",
    holdComplete: true,
    initializationStatus: "error",
    retry,
  });
  try {
    await render(
      <BootStartup>
        <Destination />
      </BootStartup>,
    );
    await paintSplash();
    await act(async () =>
      screen
        .getByTestId("startup-error", { includeHiddenElements: true })
        .props.onLayout(),
    );
    await settleReveal();
    await finishFade();
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(mockMounted).not.toHaveBeenCalled();
    const calls = check.mock.calls.length;
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(check.mock.calls.length).toBeGreaterThan(calls);
  } finally {
    check.mockRestore();
  }
});

async function settleReveal() {
  for (let frame = 0; frame < 4; frame++) await advance(16);
}
async function finishFade() {
  await advance(Math.max(0, fadeStartedAt + 400 - Date.now()));
}
