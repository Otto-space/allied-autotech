import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { onboardingLayout, onboardingState } from "../../src/features/onboarding/state";
import { OnboardingScreen } from "../../src/features/onboarding/OnboardingScreen";
import { secureStorage } from "../../src/auth/secure-storage";
import * as SecureStore from "expo-secure-store";
import { LaunchIntroduction } from "../../src/features/onboarding/LaunchIntroduction";
import { Text } from "../../src/components/ui";
import { Alert } from "react-native";
import * as ReactNative from "react-native";
import PendingOnboardingStep from "../../app/onboarding/[step]";
import {
  DevelopmentOnboardingPreview,
  isOnboardingPreviewEnabled,
} from "../../src/features/onboarding/DevelopmentPreview";

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ step: "3" }),
  Stack: { Screen: () => null },
  router: { push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() },
  Redirect: ({ href }: { href: string }) => {
    const { Text } = jest.requireActual("react-native");
    return <Text>{href}</Text>;
  },
}));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("expo-font", () => ({ useFonts: () => [true, null] }));
jest.mock("../../src/design/typography", () => ({ useBrandFonts: () => true }));
// RN exposes these components through lazy getters. Resolve their cold Jest/Babel
// transforms during module setup, rather than inside the first timed render.
for (const component of ["Image", "Pressable", "ScrollView"] as const) {
  void ReactNative[component];
}
beforeEach(async () => {
  await secureStorage.remove("onboarding.v1");
});
test("screen 3 route has approved copy, final pagination and only footer Back", async () => {
  await render(<PendingOnboardingStep />);
  expect(
    screen.getByRole("header", { name: "Stay Connected, Every Step." }),
  ).toBeTruthy();
  expect(
    screen.getByText(
      "Request appointments, follow booking updates, review invoices and make secure payments.",
    ),
  ).toBeTruthy();
  expect(screen.getByLabelText("Introduction, page 3 of 3")).toBeTruthy();
  expect(screen.getAllByRole("button", { name: /^Back$/ })).toHaveLength(1);
  await fireEvent.press(screen.getByRole("button", { name: /^Back$/ }));
  expect(router.dismissTo).toHaveBeenCalledWith("/onboarding/2");
  expect(await onboardingState.isComplete()).toBe(false);
});

test.each(["Get Started →", "Skip introduction and explore"])(
  "screen 3 %s persists completion before Public Home",
  async (name) => {
    await render(<OnboardingScreen step={3} />);
    await fireEvent.press(screen.getByRole("button", { name }));
    expect(await onboardingState.isComplete()).toBe(true);
    expect(router.replace).toHaveBeenCalledWith("/(tabs)");
  },
);

test("failed Get Started remains recoverable and does not enter Home", async () => {
  jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error("Unavailable"));
  await render(<OnboardingScreen step={3} />);
  await fireEvent.press(screen.getByRole("button", { name: "Get Started →" }));
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(router.replace).not.toHaveBeenCalled();
  expect(await onboardingState.isComplete()).toBe(false);
  await fireEvent.press(screen.getByRole("button", { name: "Get Started →" }));
  expect(await onboardingState.isComplete()).toBe(true);
  expect(router.replace).toHaveBeenCalledWith("/(tabs)");
});
test("Next opens the page-2 contract without completing onboarding", async () => {
  await render(<OnboardingScreen />);
  await fireEvent.press(screen.getByRole("button", { name: "Next →" }));
  expect(router.push).toHaveBeenCalledWith("/onboarding/2");
  expect(await onboardingState.isComplete()).toBe(false);
});

test("Garage page keeps the supplied copy, second indicator and page-3 destination", async () => {
  await render(<OnboardingScreen step={2} />);
  expect(screen.getByRole("header", { name: "Your Garage. Your Way." })).toBeTruthy();
  expect(
    screen.getByText(
      "Save your vehicles, keep their details organized and make future service bookings easier.",
    ),
  ).toBeTruthy();
  expect(screen.getByLabelText("Introduction, page 2 of 3")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Next →" }));
  expect(router.push).toHaveBeenCalledWith("/onboarding/3");
  expect(await onboardingState.isComplete()).toBe(false);
});

test("Garage has only the footer Back and returns to screen 1 without completing", async () => {
  await render(<OnboardingScreen step={2} />);
  expect(
    screen.queryByRole("button", { name: "Back to onboarding screen 1" }),
  ).toBeNull();
  expect(screen.getAllByRole("button", { name: /^Back$/ })).toHaveLength(1);
  await fireEvent.press(screen.getByRole("button", { name: /^Back$/ }));
  expect(router.dismissTo).toHaveBeenCalledWith("/onboarding");
  expect(await onboardingState.isComplete()).toBe(false);
});

test("Garage Skip uses the same persisted completion and signed-out destination", async () => {
  await render(<OnboardingScreen step={2} />);
  await fireEvent.press(
    screen.getByRole("button", { name: "Skip introduction and explore" }),
  );
  expect(await onboardingState.isComplete()).toBe(true);
  expect(router.replace).toHaveBeenCalledWith("/(tabs)");
});

test.each([null, "complete"])(
  "direct step-3 preview preserves %s preference",
  async (saved) => {
    if (saved) await secureStorage.set("onboarding.v1", saved);
    const initial = process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_STEP;
    process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_STEP = "3";
    const notice = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    try {
      await render(<DevelopmentOnboardingPreview />);
      expect(
        screen.getByRole("header", { name: "Stay Connected, Every Step." }),
      ).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: "Get Started →" }));
      await fireEvent.press(
        screen.getByRole("button", { name: "Skip introduction and explore" }),
      );
      expect(await secureStorage.get("onboarding.v1")).toBe(saved);
      expect(router.replace).not.toHaveBeenCalled();
      expect(notice).toHaveBeenCalledTimes(2);
    } finally {
      notice.mockRestore();
      if (initial === undefined) delete process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_STEP;
      else process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_STEP = initial;
    }
  },
);

test("development preview can start on Garage without writing an incomplete preference", async () => {
  const initial = process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_STEP;
  process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_STEP = "2";
  try {
    await render(<DevelopmentOnboardingPreview />);
    expect(screen.getByRole("header", { name: "Your Garage. Your Way." })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Introduction, page 1 of 3")).toBeTruthy();
    expect(await onboardingState.isComplete()).toBe(false);
    expect(router.dismissTo).not.toHaveBeenCalled();
  } finally {
    if (initial === undefined) delete process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_STEP;
    else process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_STEP = initial;
  }
});

test("development preview moves through all screens without preference or router writes", async () => {
  await onboardingState.complete();
  const initial = process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_STEP;
  delete process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_STEP;
  const notice = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  try {
    await render(<DevelopmentOnboardingPreview />);
    await fireEvent.press(screen.getByRole("button", { name: "Next →" }));
    expect(screen.getByRole("header", { name: "Your Garage. Your Way." })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Next →" }));
    expect(
      screen.getByRole("header", { name: "Stay Connected, Every Step." }),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Get Started →" }));
    await fireEvent.press(
      screen.getByRole("button", { name: "Skip introduction and explore" }),
    );
    expect(notice).toHaveBeenCalledTimes(2);
    await fireEvent.press(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("header", { name: "Your Garage. Your Way." })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Introduction, page 1 of 3")).toBeTruthy();
    expect(await onboardingState.isComplete()).toBe(true);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.dismissTo).not.toHaveBeenCalled();
  } finally {
    notice.mockRestore();
    if (initial === undefined) delete process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_STEP;
    else process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_STEP = initial;
  }
});
test("Skip persists completion before returning to signed-out tabs", async () => {
  await render(<OnboardingScreen />);
  await fireEvent.press(
    screen.getByRole("button", { name: "Skip introduction and explore" }),
  );
  expect(await onboardingState.isComplete()).toBe(true);
  expect(router.replace).toHaveBeenCalledWith("/(tabs)");
});

test("a failed preference write keeps the user on onboarding with recovery", async () => {
  jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error("Unavailable"));
  await render(<OnboardingScreen />);
  await fireEvent.press(
    screen.getByRole("button", { name: "Skip introduction and explore" }),
  );
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(router.replace).not.toHaveBeenCalled();
  expect(await onboardingState.isComplete()).toBe(false);
});
test.each([
  [320, 568, false],
  [430, 932, false],
  [768, 1024, false],
  [1366, 1024, true],
])("responsive composition at %sx%s", (width, height, split) => {
  expect(onboardingLayout(width, height).split).toBe(split);
});

test("a fresh Home entry redirects to onboarding", async () => {
  await render(
    <LaunchIntroduction>
      <Text>Home content</Text>
    </LaunchIntroduction>,
  );
  await waitFor(() => expect(screen.getByText("/onboarding")).toBeTruthy());
  expect(screen.queryByText("Home content")).toBeNull();
});

test("saved completion allows Home on a subsequent mount", async () => {
  await onboardingState.complete();
  await render(
    <LaunchIntroduction>
      <Text>Home content</Text>
    </LaunchIntroduction>,
  );
  await waitFor(() => expect(screen.getByText("Home content")).toBeTruthy());
});

test("read failures stay blocked and Try again recovers without completing", async () => {
  jest.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error("Unavailable"));
  await render(
    <LaunchIntroduction>
      <Text>Home content</Text>
    </LaunchIntroduction>,
  );
  await waitFor(() =>
    expect(
      screen.getByText("Your introduction preference could not be read."),
    ).toBeTruthy(),
  );
  expect(screen.queryByText("Home content")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.getByText("/onboarding")).toBeTruthy());
  expect(await onboardingState.isComplete()).toBe(false);
});

test("malformed preference is preserved and does not count as completion", async () => {
  await secureStorage.set("onboarding.v1", "invalid-fixture");
  await expect(onboardingState.isComplete()).rejects.toThrow("could not be verified");
  expect(await secureStorage.get("onboarding.v1")).toBe("invalid-fixture");
});

test.each([null, "complete"])(
  "development preview preserves preference %s and cannot enter the app",
  async (saved) => {
    if (saved) await secureStorage.set("onboarding.v1", saved);
    const notice = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const complete = jest.spyOn(onboardingState, "complete");
    try {
      await render(<OnboardingScreen preview />);
      await fireEvent.press(screen.getByRole("button", { name: "Next →" }));
      await fireEvent.press(
        screen.getByRole("button", { name: "Skip introduction and explore" }),
      );
      expect(complete).not.toHaveBeenCalled();
      expect(router.push).not.toHaveBeenCalled();
      expect(router.replace).not.toHaveBeenCalled();
      expect(await secureStorage.get("onboarding.v1")).toBe(saved);
      expect(notice).toHaveBeenCalledTimes(2);
    } finally {
      notice.mockRestore();
      complete.mockRestore();
    }
  },
);

test("preview requires both a development build and explicit environment opt-in", () => {
  const flag = process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_01;
  const development = Object.getOwnPropertyDescriptor(globalThis, "__DEV__")!;
  try {
    process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_01 = "1";
    Object.defineProperty(globalThis, "__DEV__", { ...development, value: true });
    expect(isOnboardingPreviewEnabled()).toBe(true);
    process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_01 = "0";
    expect(isOnboardingPreviewEnabled()).toBe(false);
    process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_01 = "1";
    Object.defineProperty(globalThis, "__DEV__", { ...development, value: false });
    expect(isOnboardingPreviewEnabled()).toBe(false);
  } finally {
    Object.defineProperty(globalThis, "__DEV__", development);
    if (flag === undefined) delete process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_01;
    else process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_01 = flag;
  }
});
