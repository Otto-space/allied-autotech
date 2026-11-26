import { act, render } from "@testing-library/react-native";
import { OnboardingNavigationBar } from "../../src/features/onboarding/OnboardingNavigationBar.android";

const mockStyle = jest.fn();
const mockHidden = jest.fn();
const mockFocusHook = jest.fn();
let mockFocus: () => void;
let mockBlur: () => void;

jest.mock("expo-navigation-bar", () => ({
  NavigationBar: {
    setStyle: (style: string) => mockStyle(style),
    setHidden: (hidden: boolean) => mockHidden(hidden),
  },
}));
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => () => void) => {
    const { useEffect } = jest.requireActual("react");
    mockFocusHook();
    useEffect(() => {
      mockFocus = () => {
        mockBlur = effect();
      };
      mockFocus();
      return () => mockBlur();
    }, [effect]);
  },
}));

test("Android screen requests light visible buttons only while focused, restoring on blur and unmount", async () => {
  const view = await render(<OnboardingNavigationBar preview={false} />);
  expect(mockStyle).toHaveBeenLastCalledWith("light");
  expect(mockHidden).toHaveBeenCalledWith(false);
  await act(async () => {
    mockBlur();
  });
  expect(mockStyle).toHaveBeenLastCalledWith("auto");
  await act(async () => {
    mockFocus();
  });
  expect(mockStyle).toHaveBeenLastCalledWith("light");
  await view.unmount();
  expect(mockStyle.mock.calls.map(([style]) => style)).toEqual([
    "light",
    "auto",
    "light",
    "auto",
  ]);
  expect(mockHidden).not.toHaveBeenCalledWith(true);
});

test("preview needs no navigator and releases its override on exit", async () => {
  const view = await render(<OnboardingNavigationBar preview />);
  expect(mockFocusHook).not.toHaveBeenCalled();
  expect(mockStyle).toHaveBeenLastCalledWith("light");
  expect(mockHidden).toHaveBeenCalledWith(false);
  await view.unmount();
  expect(mockStyle).toHaveBeenLastCalledWith("auto");
});
