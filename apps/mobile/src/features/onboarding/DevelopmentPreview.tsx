import { useEffect, useState } from "react";
import { OnboardingScreen } from "./OnboardingScreen";
import { onboardingState } from "./state";

export function isOnboardingPreviewEnabled() {
  // The production build ignores this public development flag unconditionally.
  return __DEV__ && process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_01 === "1";
}

export function DevelopmentOnboardingPreview() {
  const [step, setStep] = useState<1 | 2 | 3>(() =>
    process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_STEP === "3"
      ? 3
      : process.env.EXPO_PUBLIC_PREVIEW_ONBOARDING_STEP === "2"
        ? 2
        : 1,
  );
  useEffect(() => {
    // Read only the non-sensitive introduction preference, never credentials.
    void onboardingState.isComplete().then(
      (complete) =>
        console.info(
          `[onboarding preview] saved preference=${complete ? "complete" : "incomplete"}; unchanged`,
        ),
      () =>
        console.warn(
          "[onboarding preview] preference read failed; unchanged; normal entry retains retry",
        ),
    );
  }, []);
  return <OnboardingScreen preview step={step} onPreviewStep={setStep} />;
}
