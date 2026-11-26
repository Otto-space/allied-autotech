import { render } from "@testing-library/react-native";
import { OnboardingNavigationBar } from "../../src/features/onboarding/OnboardingNavigationBar";

test.each([true, false])(
  "web/iOS fallback renders no Android bar (preview=%s)",
  async (preview) => {
    const view = await render(<OnboardingNavigationBar preview={preview} />);
    expect(view.toJSON()).toBeNull();
  },
);
