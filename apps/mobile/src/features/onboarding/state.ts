import { readOnboardingPreference, writeOnboardingCompletion } from "./storage";

// Separate from credentials; never use advancing a page as completion.
export const onboardingState = {
  isComplete: async () => {
    const value = await readOnboardingPreference();
    if (value === null) return false;
    if (value === "complete") return true;
    throw new Error("The introduction preference could not be verified.");
  },
  complete: writeOnboardingCompletion,
};

export function onboardingLayout(width: number, height: number) {
  return {
    split: width >= 900 && width > height,
    gutter: width >= 600 ? 48 : 24,
    headline: width >= 600 ? 40 : width < 360 ? 28 : 32,
  };
}
